/**
 * Roomorah Zero-Cost Logical Backup & Scratch Restoration Verifier.
 *
 * Because Supabase Free Tier omits automated managed PITR backups, operators
 * must take regular logical exports (`pg_dump` or JSON/SQL snapshots) and
 * verify restoration into a separate dev database before relying on a backup.
 *
 * Usage:
 *   node infrastructure/scripts/backup-verify.mjs
 */
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..');
const migrationsDir = path.join(rootDir, 'supabase', 'migrations');
const seedPath = path.join(rootDir, 'supabase', 'seed.sql');
const apiPkgJson = path.join(rootDir, 'apps', 'api', 'package.json');
const require = createRequire(apiPkgJson);

const { PGlite } = require('@electric-sql/pglite');

function formatSqlLiteral(val) {
  if (val === null || val === undefined) return 'NULL';
  if (typeof val === 'number' || typeof val === 'bigint') return String(val);
  if (typeof val === 'boolean') return val ? 'TRUE' : 'FALSE';
  if (val instanceof Date) return `'${val.toISOString()}'::timestamptz`;
  if (typeof val === 'object') {
    const json = JSON.stringify(val).replace(/'/g, "''");
    return `'${json}'::jsonb`;
  }
  return `'${String(val).replace(/'/g, "''")}'`;
}

async function applyAllMigrations(db) {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS public.schema_migrations (
      version    VARCHAR(128) PRIMARY KEY,
      checksum   VARCHAR(64)  NOT NULL,
      applied_at TIMESTAMPTZ  NOT NULL DEFAULT now()
    );
  `);
  const files = readdirSync(migrationsDir)
    .filter((file) => /^\d{4}_.+\.sql$/.test(file))
    .sort();
  for (const file of files) {
    const sql = readFileSync(path.join(migrationsDir, file), 'utf8');
    await db.exec(sql);
    await db.query(
      'INSERT INTO public.schema_migrations (version, checksum) VALUES ($1, $2) ON CONFLICT (version) DO NOTHING',
      [file, 'verified-local'],
    );
  }
}

async function runVerification() {
  const backupDir = path.join(rootDir, '.pglite', 'backup-verify');
  mkdirSync(backupDir, { recursive: true });
  const backupSqlPath = path.join(backupDir, 'roomorah-logical-snapshot.sql');

  // 1. Source DB (populated dev snapshot)
  const sourceDb = await PGlite.create();
  await applyAllMigrations(sourceDb);
  await sourceDb.exec(readFileSync(seedPath, 'utf8'));

  // Seed representative organization row to verify real tenant data round-trip
  await sourceDb.query(
    `INSERT INTO public.users (id, full_name, email, normalized_email, password_hash, status)
     VALUES ('11111111-1111-4111-8111-111111111111', 'Backup Test Owner', 'backup-owner@roomorah.in', 'backup-owner@roomorah.in', 'argon2-placeholder', 'active')`,
  );

  // 2. Logical export of key tables (permissions, roles, platform_metadata, users)
  const exportTables = ['platform_metadata', 'permissions', 'roles', 'role_permissions', 'users'];
  const statements = [
    'BEGIN;',
    `TRUNCATE TABLE ${exportTables.map((t) => `public."${t}"`).join(', ')} CASCADE;`,
  ];
  for (const tbl of exportTables) {
    const res = await sourceDb.query(`SELECT * FROM public.${tbl}`);
    if (res.rows.length === 0) continue;
    const cols = res.fields.map((f) => `"${f.name}"`).join(', ');
    for (const row of res.rows) {
      const vals = res.fields.map((f) => formatSqlLiteral(row[f.name])).join(', ');
      statements.push(`INSERT INTO public."${tbl}" (${cols}) VALUES (${vals});`);
    }
  }
  statements.push('COMMIT;');
  writeFileSync(backupSqlPath, statements.join('\n'), 'utf8');

  // 3. Separate scratch Target DB: restore schema + exported data snapshot
  const restoreDb = await PGlite.create();
  await applyAllMigrations(restoreDb);
  await restoreDb.exec(readFileSync(backupSqlPath, 'utf8'));

  const tableRes = await restoreDb.query(
    `SELECT COUNT(*)::int AS cnt FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`,
  );
  const viewRes = await restoreDb.query(
    `SELECT COUNT(*)::int AS cnt FROM information_schema.views WHERE table_schema = 'public' AND table_name LIKE 'v_report_%'`,
  );
  const permRes = await restoreDb.query(`SELECT COUNT(*)::int AS cnt FROM public.permissions`);
  const userRes = await restoreDb.query(
    `SELECT email FROM public.users WHERE id = '11111111-1111-4111-8111-111111111111'`,
  );

  await sourceDb.close();
  await restoreDb.close();

  const result = {
    snapshotFile: path.relative(rootDir, backupSqlPath),
    restoredTables: tableRes.rows[0].cnt,
    restoredViews: viewRes.rows[0].cnt,
    restoredPermissions: permRes.rows[0].cnt,
    restoredSampleUser: userRes.rows[0]?.email ?? null,
  };

  if (
    result.restoredTables < 108 ||
    result.restoredViews !== 4 ||
    result.restoredPermissions !== 124 ||
    result.restoredSampleUser !== 'backup-owner@roomorah.in'
  ) {
    throw new Error(`Backup restore verification failed: ${JSON.stringify(result)}`);
  }

  console.log('Roomorah backup & scratch restore verification passed:', JSON.stringify(result));
}

runVerification().catch((err) => {
  console.error(err);
  process.exit(1);
});
