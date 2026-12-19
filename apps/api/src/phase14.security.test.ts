import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { PrismaClient } from '@prisma/client';
import { passwordPolicySchema } from '@roomorah/validation';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { EnvValidationError, parseEnv } from './config/env.js';
import { InMemoryEmailAdapter } from './lib/email.js';
import { withTenantContext } from './lib/prisma.js';
import { signAccessToken, verifyAccessToken } from './lib/security.js';
import {
  InMemoryLogoStorageAdapter,
  resolveSafeRequestOrigin,
  sanitizeDownloadFilename,
} from './lib/storage.js';

const migrationsDir = path.resolve(process.cwd(), '../../supabase/migrations');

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

async function applyAllMigrations(db: PGlite) {
  await db.exec(`
    CREATE TABLE IF NOT EXISTS public.schema_migrations (
      version    VARCHAR(128) PRIMARY KEY,
      checksum   VARCHAR(64)  NOT NULL,
      applied_at TIMESTAMPTZ  NOT NULL DEFAULT now()
    );
  `);
  const files = readdirSync(migrationsDir)
    .filter((f) => /^\d{4}_.+\.sql$/.test(f))
    .sort();
  for (const f of files) {
    await db.exec(readFileSync(path.join(migrationsDir, f), 'utf8'));
  }
}

describe('Phase 14: Comprehensive Security Audit & Hardening Verification', () => {
  let db: PGlite;
  let socketServer: PGLiteSocketServer;
  let prisma: PrismaClient;
  let emailAdapter: InMemoryEmailAdapter;
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    const port = await getAvailablePort();
    db = new PGlite();
    await db.waitReady;
    await applyAllMigrations(db);
    socketServer = new PGLiteSocketServer({ db, host: '127.0.0.1', port, maxConnections: 10 });
    await socketServer.start();

    const databaseUrl = `postgresql://postgres:postgres@127.0.0.1:${port}/postgres?schema=public&sslmode=disable&connection_limit=5`;
    prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
    emailAdapter = new InMemoryEmailAdapter();

    const env = parseEnv({
      NODE_ENV: 'test',
      API_HOST: '127.0.0.1',
      API_PORT: '4024',
      API_VERSION: '0.1.0',
      LOG_LEVEL: 'silent',
      CORS_ORIGIN: 'https://roomorah.pages.dev',
      DATABASE_URL: databaseUrl,
      DB_APP_ROLE: 'roomorah_app',
      JWT_ACCESS_SECRET: 'phase14-security-audit-secret-key-at-least-32-chars',
      ENABLE_SWAGGER: 'false',
      EMAIL_PROVIDER: 'local',
      STORAGE_PROVIDER: 'memory',
      APP_PUBLIC_URL: 'https://roomorah.pages.dev',
    });

    app = await buildApp({
      env,
      prisma,
      emailAdapter,
      logoStorage: new InMemoryLogoStorageAdapter(),
      logger: false,
    });
    await app.ready();
  });

  afterAll(async () => {
    if (app) await app.close();
    if (prisma) await prisma.$disconnect();
    if (socketServer) await socketServer.stop();
    if (db) await db.close();
  });

  it('rejects weak passwords, alg:none/tampered JWTs, wildcard production CORS, and host/filename injection', () => {
    expect(passwordPolicySchema.safeParse('12345678').success).toBe(false);
    expect(passwordPolicySchema.safeParse('alllowercase9').success).toBe(false);
    expect(passwordPolicySchema.safeParse('OnlyLettersPass').success).toBe(false);
    expect(passwordPolicySchema.safeParse('StrongPass9').success).toBe(true);

    // JWT alg header forgery (alg: none) & signature tampering fail
    const secret = 'phase14-security-audit-secret-key-at-least-32-chars';
    const fakeHeader = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString(
      'base64url',
    );
    const fakePayload = Buffer.from(
      JSON.stringify({ sub: 'u1', sid: 's1', orgId: null, iat: 1, exp: 9999999999 }),
    ).toString('base64url');
    expect(verifyAccessToken(`${fakeHeader}.${fakePayload}.`, secret)).toBeNull();
    const valid = signAccessToken({ sub: 'u1', sid: 's1', orgId: null }, secret, 600);
    expect(verifyAccessToken(`${valid.slice(0, -1)}X`, secret)).toBeNull();

    // Production env rejects wildcard CORS
    expect(() =>
      parseEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'postgresql://u:p@localhost:5432/db?sslmode=require',
        JWT_ACCESS_SECRET: 'production-super-strong-jwt-secret-key-at-least-32-chars',
        CORS_ORIGIN: 'https://roomorah.pages.dev, *',
      }),
    ).toThrow(EnvValidationError);

    // Sanitizer blocks CRLF / quote header injection and Host header spoofing
    expect(sanitizeDownloadFilename('evil"\r\nX-Injected: yes\n.pdf')).not.toMatch(/[\r\n"';]/);
    expect(sanitizeDownloadFilename('../../../../etc/passwd')).toBe('passwd');
    expect(
      resolveSafeRequestOrigin(
        { protocol: 'https', headers: { host: 'evil.com\r\n/attack' } },
        4024,
      ),
    ).toBe('https://127.0.0.1:4024');
  });

  it('escapes HTML in transactional emails, enforces brute-force lockout, blocks cross-PG/tenant IDOR, enforces upload guards & DB RLS', async () => {
    emailAdapter.clear();

    // 1. HTML injection neutralized in transactional email HTML body
    const xssReg = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      headers: { 'x-client-type': 'mobile' },
      payload: {
        fullName: 'Owner <script>alert(1)</script> PG',
        email: 'owner.a.sec@roomorah.in',
        phoneNumber: '+919840500001',
        password: 'Password@123!',
        confirmPassword: 'Password@123!',
        acceptTerms: true,
        organizationName: 'Sec Alpha PG',
      },
    });
    expect(xssReg.statusCode).toBe(201);
    const ownerA = xssReg.json().data;
    const ownerAToken = ownerA.tokens.accessToken as string;
    const ownerAOrgId = ownerA.activeWorkspace.organization.id as string;

    const verifyEmail = emailAdapter.getLatestFor('owner.a.sec@roomorah.in', 'verify_email');
    expect(verifyEmail?.html).not.toContain('<script>');
    expect(verifyEmail?.html).toContain('&lt;script&gt;');

    // Register Organization B owner cleanly
    const regB = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      headers: { 'x-client-type': 'mobile' },
      payload: {
        fullName: 'Owner Beta',
        email: 'owner.b.sec@roomorah.in',
        phoneNumber: '+919840500002',
        password: 'Password@123!',
        confirmPassword: 'Password@123!',
        acceptTerms: true,
        organizationName: 'Sec Beta PG',
      },
    });
    expect(regB.statusCode).toBe(201);
    const ownerBToken = regB.json().data.tokens.accessToken as string;
    const ownerBOrgId = regB.json().data.activeWorkspace.organization.id as string;

    // 2. Security headers verified (CSP & HSTS/Helmet)
    const secHeaderRes = await app.inject({ method: 'GET', url: '/api/v1/version' });
    expect(secHeaderRes.statusCode).toBe(200);
    expect(secHeaderRes.headers['x-content-type-options']).toBe('nosniff');
    expect(secHeaderRes.headers['content-security-policy']).toContain("default-src 'none'");

    // 3. Unauthenticated & invalid token access rejected
    expect((await app.inject({ method: 'GET', url: '/api/v1/properties' })).statusCode).toBe(401);
    expect(
      (
        await app.inject({
          method: 'GET',
          url: '/api/v1/properties',
          headers: { authorization: 'Bearer forged.jwt.token' },
        })
      ).statusCode,
    ).toBe(401);

    // 4. Create Prop A + Tenant A in Org A, verify Org B cannot access via API OR PostgreSQL RLS
    const propARes = await app.inject({
      method: 'POST',
      url: '/api/v1/properties',
      headers: { authorization: `Bearer ${ownerAToken}` },
      payload: {
        propertyName: 'Alpha Sec Block',
        propertyCode: 'SECA1',
        propertyType: 'pg_accommodation',
        contactPerson: 'Alpha Manager',
        contactPhone: '+919840500001',
        addressLine1: '10 Anna Salai',
        city: 'Chennai',
        district: 'Chennai',
        state: 'Tamil Nadu',
        postalCode: '600002',
        accommodationType: 'male',
      },
    });
    expect(propARes.statusCode).toBe(201);
    const propAId = propARes.json().data.property.id as string;

    const tenARes = await app.inject({
      method: 'POST',
      url: '/api/v1/tenants',
      headers: { authorization: `Bearer ${ownerAToken}` },
      payload: {
        fullName: 'Resident Secret',
        phoneNumber: '+919840500099',
        propertyId: propAId,
      },
    });
    expect(tenARes.statusCode).toBe(201);
    const tenantAId = tenARes.json().data.tenant.id as string;

    // Cross-PG / Cross-Owner IDOR blocked (404/403)
    const crossPropRes = await app.inject({
      method: 'GET',
      url: `/api/v1/properties/${propAId}`,
      headers: { authorization: `Bearer ${ownerBToken}` },
    });
    expect(crossPropRes.statusCode).toBe(404);

    const crossTenRes = await app.inject({
      method: 'GET',
      url: `/api/v1/tenants/${tenantAId}`,
      headers: { authorization: `Bearer ${ownerBToken}` },
    });
    expect(crossTenRes.statusCode).toBe(404);

    // Malicious SQL-injection style search query safely parameterized
    const sqliRes = await app.inject({
      method: 'GET',
      url: `/api/v1/tenants?search=${encodeURIComponent("' OR '1'='1'; DROP TABLE tenants; --")}`,
      headers: { authorization: `Bearer ${ownerBToken}` },
    });
    expect(sqliRes.statusCode).toBe(200);
    expect(sqliRes.json().data.items).toHaveLength(0);

    // Malicious SVG/script file disguised as PNG upload rejected by magic bytes
    const boundary = '----RoomorahSecTestBoundary';
    const svgPayload = Buffer.from('<svg onload="alert(1)"></svg>', 'utf8');
    const badUploadBody = Buffer.concat([
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="documentType"\r\n\r\naadhaar\r\n` +
          `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="evil"\r\nX-Evil: 1.png"\r\nContent-Type: image/png\r\n\r\n`,
      ),
      svgPayload,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);
    const badDocRes = await app.inject({
      method: 'POST',
      url: `/api/v1/tenants/${tenantAId}/documents`,
      headers: {
        authorization: `Bearer ${ownerAToken}`,
        'content-type': `multipart/form-data; boundary=${boundary}`,
      },
      payload: badUploadBody,
    });
    expect(badDocRes.statusCode).toBe(400);

    // Direct PostgreSQL roomorah_app RLS check: Org B context sees ZERO Org A tenants/properties
    const rlsLeakedTenants = await withTenantContext(
      prisma,
      'roomorah_app',
      { userId: randomUUID(), organizationId: ownerBOrgId },
      async (tx) => tx.tenant.findMany({ where: { organizationId: ownerAOrgId } }),
    );
    expect(rlsLeakedTenants).toHaveLength(0);

    // 5. Per-account brute-force login lockout after 8 consecutive failed attempts -> 429
    for (let i = 0; i < 8; i++) {
      const failRes = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        headers: { 'x-client-type': 'mobile' },
        payload: { email: 'owner.a.sec@roomorah.in', password: 'WrongPassword1!' },
      });
      expect(failRes.statusCode).toBe(401);
    }

    const lockedRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { 'x-client-type': 'mobile' },
      payload: { email: 'owner.a.sec@roomorah.in', password: 'Password@123!' },
    });
    expect(lockedRes.statusCode).toBe(429);
    expect(lockedRes.json().error.code).toBe('TOO_MANY_REQUESTS');

    // Password reset unlocks the account cleanly after revoking sessions
    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/forgot-password',
      payload: { email: 'owner.a.sec@roomorah.in' },
    });
    const resetMail = emailAdapter.getLatestFor('owner.a.sec@roomorah.in', 'password_reset');
    expect(resetMail?.extractedToken).toBeTruthy();

    const resetRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/reset-password',
      payload: {
        token: resetMail!.extractedToken,
        newPassword: 'NewStrongPass@2026!',
        confirmPassword: 'NewStrongPass@2026!',
      },
    });
    expect(resetRes.statusCode).toBe(200);

    // Login succeeds with the new strong password
    const postResetLogin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { 'x-client-type': 'mobile' },
      payload: { email: 'owner.a.sec@roomorah.in', password: 'NewStrongPass@2026!' },
    });
    expect(postResetLogin.statusCode).toBe(200);
  });
});
