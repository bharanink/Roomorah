import { mkdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..');
const apiPackageJson = path.join(rootDir, 'apps', 'api', 'package.json');
const require = createRequire(apiPackageJson);

const { PGlite } = require('@electric-sql/pglite');
const { PGLiteSocketServer } = require('@electric-sql/pglite-socket');

const dataDir = path.join(rootDir, '.pglite', 'roomorah-local');
mkdirSync(dataDir, { recursive: true });

const port = Number(process.env.PG_LOCAL_PORT || 5433);
const host = process.env.PG_LOCAL_HOST || '127.0.0.1';

const db = await PGlite.create(dataDir);
const server = new PGLiteSocketServer({
  db,
  host,
  port,
  maxConnections: 10,
});

await server.start();
console.log(`Roomorah non-Docker local PostgreSQL running on ${host}:${port} (data: ${dataDir})`);
console.log(`DATABASE_URL="postgresql://postgres:postgres@${host}:${port}/postgres?schema=public"`);

const shutdown = async () => {
  await server.stop();
  await db.close();
  process.exit(0);
};

process.on('SIGINT', () => {
  void shutdown();
});
process.on('SIGTERM', () => {
  void shutdown();
});
