import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { PrismaClient } from '@prisma/client';
import net from 'node:net';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { parseEnv } from './config/env.js';
import { InMemoryEmailAdapter } from './lib/email.js';
import { TestRazorpayAdapter } from './lib/razorpay.js';
import { InMemoryLogoStorageAdapter } from './lib/storage.js';
import { InMemoryWhatsappAdapter } from './lib/whatsapp.js';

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

function loadOrderedMigrations(): Array<{ name: string; sql: string }> {
  const migrationsDir = path.resolve(process.cwd(), '../../supabase/migrations');
  return readdirSync(migrationsDir)
    .filter((file) => /^\d{4}_.+\.sql$/.test(file))
    .sort()
    .map((name) => ({
      name,
      sql: readFileSync(path.join(migrationsDir, name), 'utf-8'),
    }));
}

describe('Executable End-to-End Demo Script (run-demo-flow.mjs)', () => {
  let db: PGlite;
  let socketServer: PGLiteSocketServer;
  let prisma: PrismaClient;
  let app: FastifyInstance;
  let apiBaseUrl: string;
  let tmpOutDir: string;

  beforeAll(async () => {
    const dbPort = await getAvailablePort();
    db = new PGlite();
    await db.waitReady;

    for (const m of loadOrderedMigrations()) {
      await db.exec(m.sql);
    }
    const seedSql = readFileSync(path.resolve(process.cwd(), '../../supabase/seed.sql'), 'utf-8');
    await db.exec(seedSql);

    socketServer = new PGLiteSocketServer({
      db,
      host: '127.0.0.1',
      port: dbPort,
      maxConnections: 8,
    });
    await socketServer.start();

    const databaseUrl = `postgresql://postgres:postgres@127.0.0.1:${dbPort}/postgres?schema=public&sslmode=disable&connection_limit=3`;
    prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });

    const env = parseEnv({
      NODE_ENV: 'test',
      API_HOST: '127.0.0.1',
      API_PORT: '4029',
      API_VERSION: '0.1.0',
      LOG_LEVEL: 'silent',
      CORS_ORIGIN: 'http://localhost:5173',
      DATABASE_URL: databaseUrl,
      DB_APP_ROLE: 'roomorah_app',
      JWT_ACCESS_SECRET: 'test-demo-script-jwt-secret-key-at-least-32-chars',
      EMAIL_PROVIDER: 'local',
      STORAGE_PROVIDER: 'memory',
      RAZORPAY_MODE: 'test',
      RAZORPAY_KEY_ID: 'rzp_test_demo_runner',
      RAZORPAY_KEY_SECRET: 'roomorah_demo_runner_secret_key_hmac',
      RAZORPAY_WEBHOOK_SECRET: 'roomorah_demo_runner_webhook_secret',
      WHATSAPP_PROVIDER: 'local',
      APP_PUBLIC_URL: 'http://localhost:5173',
    });

    app = await buildApp({
      env,
      prisma,
      emailAdapter: new InMemoryEmailAdapter(),
      logoStorage: new InMemoryLogoStorageAdapter(),
      razorpayAdapter: new TestRazorpayAdapter({
        keyId: env.RAZORPAY_KEY_ID,
        keySecret: env.RAZORPAY_KEY_SECRET,
        webhookSecret: env.RAZORPAY_WEBHOOK_SECRET,
      }),
      whatsappAdapter: new InMemoryWhatsappAdapter(),
      logger: false,
    });
    const listeningUrl = await app.listen({ port: 0, host: '127.0.0.1' });
    apiBaseUrl = listeningUrl.replace(/\/$/, '');
    tmpOutDir = mkdtempSync(path.join(os.tmpdir(), 'roomorah-demo-test-'));
  }, 180_000);

  afterAll(async () => {
    if (app) await app.close();
    if (prisma) await prisma.$disconnect();
    if (socketServer) await socketServer.stop();
    if (db) await db.close();
    if (tmpOutDir) {
      rmSync(tmpOutDir, { recursive: true, force: true });
    }
  });

  it('executes the complete 12-step live demo script cleanly and outputs valid branded Invoice and Receipt PDFs', async () => {
    const scriptUrl = pathToFileURL(
      path.resolve(process.cwd(), '../../infrastructure/scripts/run-demo-flow.mjs'),
    ).href;
    const mod = (await import(/* @vite-ignore */ scriptUrl)) as {
      runDemoFlow: (opts: { apiBase: string; outputDir: string }) => Promise<{
        credentials: { email: string; password: string };
        artifacts: { invoicePdfPath: string; receiptPdfPath: string };
        createdIds: {
          invoiceNumber: string;
          receiptNumber: string;
          cookStaffCode: string;
          complaintCode: string;
          listingSlug: string;
        };
      }>;
    };

    const summary = await mod.runDemoFlow({
      apiBase: apiBaseUrl,
      outputDir: tmpOutDir,
    });

    expect(summary.credentials.email).toMatch(/@gmail\.com$/);
    expect(summary.createdIds.invoiceNumber).toMatch(/^INV-/);
    expect(summary.createdIds.receiptNumber).toMatch(/^RCPT-/);
    expect(summary.createdIds.cookStaffCode).toMatch(/^STF-/);
    expect(summary.createdIds.complaintCode).toMatch(/^CMP-/);
    expect(summary.createdIds.listingSlug).toContain('skyline-grand-pg-executive-pg');

    const invoiceBytes = readFileSync(summary.artifacts.invoicePdfPath, 'utf8');
    const receiptBytes = readFileSync(summary.artifacts.receiptPdfPath, 'utf8');
    expect(invoiceBytes.startsWith('%PDF-1.4')).toBe(true);
    expect(invoiceBytes).toContain('RENT INVOICE');
    expect(invoiceBytes).toContain(summary.createdIds.invoiceNumber);
    expect(receiptBytes.startsWith('%PDF-1.4')).toBe(true);
    expect(receiptBytes).toContain('OFFICIAL RECEIPT');
    expect(receiptBytes).toContain(summary.createdIds.receiptNumber);
  });
});
