import { readdirSync, readFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { parseEnv } from './config/env.js';

function getAvailablePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const address = srv.address();
      if (address && typeof address === 'object') {
        const port = address.port;
        srv.close(() => resolve(port));
      } else {
        srv.close(() => reject(new Error('Could not allocate ephemeral port')));
      }
    });
  });
}

describe('PostgreSQL + SQL Migrations + Prisma Readiness Integration', () => {
  let db: PGlite;
  let socketServer: PGLiteSocketServer;
  let prisma: PrismaClient;
  let databaseUrl: string;

  beforeAll(async () => {
    const port = await getAvailablePort();
    db = new PGlite();
    await db.waitReady;

    const migrationsDir = path.resolve(process.cwd(), '../../supabase/migrations');
    const migrationFiles = readdirSync(migrationsDir)
      .filter((file) => /^\d{4}_.+\.sql$/.test(file))
      .sort();

    for (const file of migrationFiles) {
      const sql = readFileSync(path.join(migrationsDir, file), 'utf-8');
      await db.exec(sql);
    }

    const seedSql = readFileSync(path.resolve(process.cwd(), '../../supabase/seed.sql'), 'utf-8');
    await db.exec(seedSql);

    socketServer = new PGLiteSocketServer({
      db,
      host: '127.0.0.1',
      port,
      maxConnections: 5,
    });
    await socketServer.start();

    databaseUrl = `postgresql://postgres:postgres@127.0.0.1:${port}/postgres?schema=public&sslmode=disable&connection_limit=1`;
    prisma = new PrismaClient({
      datasources: {
        db: { url: databaseUrl },
      },
    });
  });

  afterAll(async () => {
    await prisma?.$disconnect();
    await socketServer?.stop();
    await db?.close();
  });

  it('verifies seeded metadata, 108 public tables, 4 reporting views, 8 system roles, and 124 permissions via PrismaClient', async () => {
    const metadata = await prisma.platformMetadata.findMany();
    expect(metadata.find((m) => m.key === 'platform.name')?.value).toBe('Roomorah');

    const roles = await prisma.role.findMany({ where: { isSystemRole: true } });
    expect(roles).toHaveLength(8);

    const permissions = await prisma.permission.findMany();
    expect(permissions).toHaveLength(124);

    const tables = await prisma.$queryRaw<Array<{ tablename: string }>>`
      SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename
    `;
    expect(tables).toHaveLength(108);

    const views = await prisma.$queryRaw<Array<{ viewname: string }>>`
      SELECT viewname FROM pg_views WHERE schemaname = 'public' ORDER BY viewname
    `;
    expect(views.map((v) => v.viewname)).toEqual(
      expect.arrayContaining([
        'v_report_property_financial_monthly',
        'v_report_property_inventory_summary',
        'v_report_staff_property_summary',
        'v_report_tenant_financial_status',
      ]),
    );
  });

  it('verifies /api/v1/ready succeeds against live PostgreSQL TCP connection', async () => {
    const env = parseEnv({
      NODE_ENV: 'test',
      API_HOST: '127.0.0.1',
      API_PORT: '4001',
      API_VERSION: '0.1.0',
      LOG_LEVEL: 'silent',
      CORS_ORIGIN: 'http://localhost:5173',
      DATABASE_URL: databaseUrl,
    });

    const app = await buildApp({ env, prisma, logger: false });
    const res = await app.inject({ method: 'GET', url: '/api/v1/ready' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.success).toBe(true);
    expect(body.data.status).toBe('ready');
    expect(body.data.checks.database.status).toBe('up');
    await app.close();
  });

  it('verifies /api/v1/ready fails safely with 503 when PostgreSQL TCP port is unreachable', async () => {
    const closedPort = await getAvailablePort();
    const env = parseEnv({
      NODE_ENV: 'test',
      API_HOST: '127.0.0.1',
      API_PORT: '4002',
      API_VERSION: '0.1.0',
      LOG_LEVEL: 'silent',
      CORS_ORIGIN: 'http://localhost:5173',
      DATABASE_URL: `postgresql://postgres:postgres@127.0.0.1:${closedPort}/postgres?connect_timeout=1`,
    });

    const app = await buildApp({ env, logger: false });
    const res = await app.inject({ method: 'GET', url: '/api/v1/ready' });
    expect(res.statusCode).toBe(503);
    const body = res.json();
    expect(body.success).toBe(false);
    expect(body.error.code).toBe('SERVICE_UNAVAILABLE');
    await app.close();
  });
});
