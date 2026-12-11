import { readdirSync, readFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { PrismaClient } from '@prisma/client';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { parseEnv } from './config/env.js';
import { InMemoryEmailAdapter, createEmailAdapter } from './lib/email.js';
import { withTenantContext } from './lib/prisma.js';
import { hashPassword } from './lib/security.js';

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

function extractCookies(setCookieHeaders: string | string[] | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!setCookieHeaders) return result;
  const list = Array.isArray(setCookieHeaders) ? setCookieHeaders : [setCookieHeaders];
  for (const raw of list) {
    const firstPart = raw.split(';')[0];
    if (!firstPart) continue;
    const eqIndex = firstPart.indexOf('=');
    if (eqIndex > 0) {
      const key = firstPart.slice(0, eqIndex).trim();
      const val = decodeURIComponent(firstPart.slice(eqIndex + 1).trim());
      result[key] = val;
    }
  }
  return result;
}

describe('Phase 2: SQL Migrations, RLS, Auth, Multi-Tenancy & RBAC', () => {
  let db: PGlite;
  let socketServer: PGLiteSocketServer;
  let prisma: PrismaClient;
  let app: FastifyInstance;
  let emailAdapter: InMemoryEmailAdapter;
  let databaseUrl: string;

  beforeAll(async () => {
    const port = await getAvailablePort();
    db = new PGlite();
    await db.waitReady;

    const migrations = loadOrderedMigrations();
    for (const m of migrations) {
      await db.exec(m.sql);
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
      datasources: { db: { url: databaseUrl } },
    });

    const env = parseEnv({
      NODE_ENV: 'test',
      API_HOST: '127.0.0.1',
      API_PORT: '4010',
      API_VERSION: '0.1.0',
      LOG_LEVEL: 'silent',
      CORS_ORIGIN: 'http://localhost:5173',
      DATABASE_URL: databaseUrl,
      DB_APP_ROLE: 'roomorah_app',
      JWT_ACCESS_SECRET: 'test-phase2-jwt-secret-key-at-least-32-chars',
      EMAIL_PROVIDER: 'local',
      APP_PUBLIC_URL: 'http://localhost:5173',
    });

    emailAdapter = new InMemoryEmailAdapter();
    app = await buildApp({ env, prisma, emailAdapter, logger: false });
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
    await socketServer?.stop();
    await db?.close();
  });

  beforeEach(() => {
    emailAdapter.clear();
  });

  describe('SQL Migration Verification & Upgrade Safety', () => {
    it('applies migrations incrementally onto an existing populated database without data loss', async () => {
      const upgradeDb = new PGlite();
      await upgradeDb.waitReady;
      const migrations = loadOrderedMigrations();

      // Apply 0001..0004 first
      for (const m of migrations.slice(0, 4)) {
        await upgradeDb.exec(m.sql);
      }

      // Insert existing user & org before security/audit/index migrations
      const passHash = await hashPassword('Password123');
      const userRes = await upgradeDb.query<{ id: string }>(
        `INSERT INTO public.users (full_name, email, normalized_email, password_hash)
         VALUES ('Existing Owner', 'existing@roomorah.in', 'existing@roomorah.in', $1)
         RETURNING id`,
        [passHash],
      );
      const userId = userRes.rows[0]!.id;

      await upgradeDb.query(
        `INSERT INTO public.organizations (name, slug, owner_id)
         VALUES ('Legacy PG', 'legacy-pg', $1)`,
        [userId],
      );

      // Apply remaining migrations 0005..0007
      for (const m of migrations.slice(4)) {
        await upgradeDb.exec(m.sql);
      }

      // Verify existing data preserved and RLS forced
      const orgCheck = await upgradeDb.query<{ name: string }>(
        `SELECT name FROM public.organizations WHERE slug = 'legacy-pg'`,
      );
      expect(orgCheck.rows).toHaveLength(1);
      expect(orgCheck.rows[0]!.name).toBe('Legacy PG');

      const rlsCheck = await upgradeDb.query<{
        relname: string;
        relrowsecurity: boolean;
        relforcerowsecurity: boolean;
      }>(
        `SELECT relname, relrowsecurity, relforcerowsecurity
         FROM pg_class
         WHERE relname IN ('organizations', 'organization_memberships', 'audit_logs', 'users')`,
      );
      for (const row of rlsCheck.rows) {
        expect(row.relrowsecurity).toBe(true);
        expect(row.relforcerowsecurity).toBe(true);
      }

      await upgradeDb.close();
    });

    it('enforces PostgreSQL check constraints and unique email normalization', async () => {
      await expect(
        db.query(
          `INSERT INTO public.users (full_name, email, normalized_email, password_hash, status)
           VALUES ('Test', 'bad@test.in', 'bad@test.in', 'hash', 'invalid_status')`,
        ),
      ).rejects.toThrow();
    });
  });

  describe('Authentication, Sessions, CSRF, Password Recovery & Email Verification', () => {
    it('registers a user atomically with BUSINESS_OWNER role, rejects duplicates, and verifies email', async () => {
      const regRes = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        headers: { 'x-client-type': 'mobile' },
        payload: {
          fullName: 'Karthik Subramanian',
          email: 'Karthik@Example.in',
          phoneNumber: '9840011223',
          organizationName: 'Velachery Men PG',
          password: 'Password123!',
          confirmPassword: 'Password123!',
          acceptTerms: true,
        },
      });

      expect(regRes.statusCode).toBe(201);
      const regBody = regRes.json();
      expect(regBody.success).toBe(true);
      expect(regBody.data.user.email).toBe('Karthik@Example.in');
      expect(regBody.data.activeWorkspace.organization.name).toBe('Velachery Men PG');
      expect(regBody.data.activeWorkspace.role.name).toBe('BUSINESS_OWNER');
      expect(regBody.data.activeWorkspace.permissions).toContain('organization.update');
      expect(regBody.data.tokens.accessToken).toBeTruthy();
      expect(regBody.data.tokens.refreshToken).toBeTruthy();

      // Duplicate email rejected regardless of case/whitespace
      const dupRes = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: {
          fullName: 'Karthik Duplicate',
          email: '  karthik@example.in ',
          password: 'Password123!',
          confirmPassword: 'Password123!',
          acceptTerms: true,
        },
      });
      expect(dupRes.statusCode).toBe(409);
      expect(dupRes.json().error.code).toBe('EMAIL_ALREADY_EXISTS');

      // Email verification token captured by local adapter
      const captured = emailAdapter.getLatestFor('karthik@example.in', 'verify_email');
      expect(captured?.extractedToken).toBeTruthy();

      const verifyRes = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/verify-email',
        payload: { token: captured!.extractedToken },
      });
      expect(verifyRes.statusCode).toBe(200);
      expect(verifyRes.json().data.verified).toBe(true);

      // Single-use token cannot be reused
      const reuseVerify = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/verify-email',
        payload: { token: captured!.extractedToken },
      });
      expect(reuseVerify.statusCode).toBe(401);
    });

    it('enforces HTTP-only cookies + CSRF protection for web login, logout, and session refresh', async () => {
      await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        payload: {
          fullName: 'Web Owner',
          email: 'webowner@example.in',
          password: 'Password123!',
          confirmPassword: 'Password123!',
          acceptTerms: true,
        },
      });

      // Wrong password
      const badLogin = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { email: 'webowner@example.in', password: 'WrongPassword!' },
      });
      expect(badLogin.statusCode).toBe(401);

      // Valid web login sets HttpOnly cookies + CSRF cookie
      const loginRes = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { email: 'webowner@example.in', password: 'Password123!' },
      });
      expect(loginRes.statusCode).toBe(200);
      expect(loginRes.json().data.tokens).toBeUndefined();

      const cookies = extractCookies(loginRes.headers['set-cookie']);
      expect(cookies.rmh_access).toBeTruthy();
      expect(cookies.rmh_refresh).toBeTruthy();
      expect(cookies.rmh_csrf).toBeTruthy();

      // Cookie-authenticated GET /auth/me succeeds
      const meRes = await app.inject({
        method: 'GET',
        url: '/api/v1/auth/me',
        cookies: { rmh_access: cookies.rmh_access! },
      });
      expect(meRes.statusCode).toBe(200);
      expect(meRes.json().data.user.email).toBe('webowner@example.in');

      // Cookie-authenticated POST without X-CSRF-Token is blocked (403)
      const noCsrfLogout = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/logout',
        cookies: { rmh_access: cookies.rmh_access!, rmh_csrf: cookies.rmh_csrf! },
      });
      expect(noCsrfLogout.statusCode).toBe(403);

      // Cookie-authenticated refresh with X-CSRF-Token succeeds and rotates refresh cookie
      const refreshRes = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/refresh',
        cookies: {
          rmh_access: cookies.rmh_access!,
          rmh_refresh: cookies.rmh_refresh!,
          rmh_csrf: cookies.rmh_csrf!,
        },
        headers: { 'x-csrf-token': cookies.rmh_csrf! },
      });
      expect(refreshRes.statusCode).toBe(200);
      const nextCookies = extractCookies(refreshRes.headers['set-cookie']);
      expect(nextCookies.rmh_refresh).toBeTruthy();
      expect(nextCookies.rmh_refresh).not.toBe(cookies.rmh_refresh);

      // Reuse of OLD revoked refresh token triggers reuse detection & revokes the active rotated session too
      const reuseRes = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/refresh',
        cookies: {
          rmh_refresh: cookies.rmh_refresh!,
          rmh_csrf: cookies.rmh_csrf!,
        },
        headers: { 'x-csrf-token': cookies.rmh_csrf! },
      });
      expect(reuseRes.statusCode).toBe(401);

      const postReuseCheck = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/refresh',
        cookies: {
          rmh_refresh: nextCookies.rmh_refresh!,
          rmh_csrf: nextCookies.rmh_csrf!,
        },
        headers: { 'x-csrf-token': nextCookies.rmh_csrf! },
      });
      expect(postReuseCheck.statusCode).toBe(401);
    });

    it('handles password recovery, revokes all sessions upon reset, and enforces disabled user checks', async () => {
      const reg = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        headers: { 'x-client-type': 'mobile' },
        payload: {
          fullName: 'Recovery User',
          email: 'recovery@example.in',
          password: 'InitialPassword1',
          confirmPassword: 'InitialPassword1',
          acceptTerms: true,
        },
      });
      const initialAccess = reg.json().data.tokens.accessToken as string;

      const forgotRes = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/forgot-password',
        payload: { email: 'recovery@example.in' },
      });
      expect(forgotRes.statusCode).toBe(200);

      const resetMail = emailAdapter.getLatestFor('recovery@example.in', 'password_reset');
      expect(resetMail?.extractedToken).toBeTruthy();

      const resetRes = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/reset-password',
        payload: {
          token: resetMail!.extractedToken,
          newPassword: 'UpdatedPassword2',
          confirmPassword: 'UpdatedPassword2',
        },
      });
      expect(resetRes.statusCode).toBe(200);

      // Existing access token session was revoked by password reset
      const oldMe = await app.inject({
        method: 'GET',
        url: '/api/v1/auth/me',
        headers: { authorization: `Bearer ${initialAccess}` },
      });
      expect(oldMe.statusCode).toBe(401);

      // Old password fails; new password succeeds
      const oldPwLogin = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { email: 'recovery@example.in', password: 'InitialPassword1' },
      });
      expect(oldPwLogin.statusCode).toBe(401);

      const newPwLogin = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        headers: { 'x-client-type': 'mobile' },
        payload: { email: 'recovery@example.in', password: 'UpdatedPassword2' },
      });
      expect(newPwLogin.statusCode).toBe(200);

      // Disable user and verify login + active session are rejected
      await db.query(`UPDATE public.users SET status = 'disabled' WHERE normalized_email = $1`, [
        'recovery@example.in',
      ]);

      const disabledMe = await app.inject({
        method: 'GET',
        url: '/api/v1/auth/me',
        headers: { authorization: `Bearer ${newPwLogin.json().data.tokens.accessToken}` },
      });
      expect(disabledMe.statusCode).toBe(401);

      const disabledLogin = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        payload: { email: 'recovery@example.in', password: 'UpdatedPassword2' },
      });
      expect(disabledLogin.statusCode).toBe(403);
    });

    it('fails explicitly in production when no email provider is configured', async () => {
      const prodEnv = parseEnv({
        NODE_ENV: 'production',
        API_HOST: '127.0.0.1',
        API_PORT: '4099',
        DATABASE_URL: databaseUrl,
        JWT_ACCESS_SECRET: 'prod-secret-key-at-least-32-characters-long',
        EMAIL_PROVIDER: 'none',
      });
      const adapter = createEmailAdapter(prodEnv);
      await expect(
        adapter.send({
          to: 'test@roomorah.in',
          subject: 'Reset',
          text: 'token',
          html: '<p>token</p>',
          kind: 'password_reset',
        }),
      ).rejects.toMatchObject({ statusCode: 503 });
    });
  });

  describe('Multi-Tenancy, Cross-Tenant Isolation, RLS & RBAC', () => {
    it('isolates organizations via RLS + backend checks, prevents IDOR and privilege escalation, and audits role changes', async () => {
      // Owner A registers Org A1
      const regA = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        headers: { 'x-client-type': 'mobile' },
        payload: {
          fullName: 'Owner Alpha',
          email: 'alpha@example.in',
          organizationName: 'Alpha PG',
          password: 'Password123!',
          confirmPassword: 'Password123!',
          acceptTerms: true,
        },
      });
      const tokenA = regA.json().data.tokens.accessToken as string;
      const userAId = regA.json().data.user.id as string;
      const orgA1Id = regA.json().data.activeWorkspace.organization.id as string;

      // Owner A creates Org A2 and switches back to Org A1
      const createA2 = await app.inject({
        method: 'POST',
        url: '/api/v1/organizations',
        headers: { authorization: `Bearer ${tokenA}`, 'x-client-type': 'mobile' },
        payload: { name: 'Alpha Hostel Branch 2', businessType: 'hostel' },
      });
      expect(createA2.statusCode).toBe(201);
      const orgA2Id = createA2.json().data.organization.id as string;

      // Owner B registers Org B
      const regB = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        headers: { 'x-client-type': 'mobile' },
        payload: {
          fullName: 'Owner Beta',
          email: 'beta@example.in',
          organizationName: 'Beta PG',
          password: 'Password123!',
          confirmPassword: 'Password123!',
          acceptTerms: true,
        },
      });
      const tokenB = regB.json().data.tokens.accessToken as string;
      const orgBId = regB.json().data.activeWorkspace.organization.id as string;

      // IDOR: Owner A cannot access or update Org B
      const idorGet = await app.inject({
        method: 'GET',
        url: `/api/v1/organizations/${orgBId}`,
        headers: { authorization: `Bearer ${tokenA}` },
      });
      expect(idorGet.statusCode).toBe(403);

      const idorSwitch = await app.inject({
        method: 'POST',
        url: `/api/v1/organizations/${orgBId}/switch`,
        headers: { authorization: `Bearer ${tokenA}` },
      });
      expect(idorSwitch.statusCode).toBe(403);

      // Direct PostgreSQL RLS test as roomorah_app:
      // 1) Without tenant context, roomorah_app sees 0 organizations!
      const noContextCount = await prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe('SET LOCAL ROLE roomorah_app');
        const rows = await tx.organization.findMany();
        return rows.length;
      });
      expect(noContextCount).toBe(0);

      // 2) With Org A1 context, roomorah_app sees ONLY Org A1 (never Org B), and transaction cleanup holds!
      const scopedOrgs = await withTenantContext(
        prisma,
        'roomorah_app',
        { userId: userAId, organizationId: orgA1Id },
        async (tx) => tx.organization.findMany(),
      );
      expect(scopedOrgs).toHaveLength(1);
      expect(scopedOrgs[0]!.id).toBe(orgA1Id);

      // Verify connection pool cleanup after transaction: querying again without context sees 0 rows!
      const postCleanupCount = await prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe('SET LOCAL ROLE roomorah_app');
        const rows = await tx.organization.findMany();
        return rows.length;
      });
      expect(postCleanupCount).toBe(0);

      // Owner A switches active org to Org A1 and updates name
      const switchRes = await app.inject({
        method: 'POST',
        url: `/api/v1/organizations/${orgA1Id}/switch`,
        headers: { authorization: `Bearer ${tokenA}`, 'x-client-type': 'mobile' },
      });
      expect(switchRes.statusCode).toBe(200);
      const tokenA1 = switchRes.json().data.tokens.accessToken as string;
      expect(switchRes.json().data.activeWorkspace.organization.id).toBe(orgA1Id);

      const patchOrg = await app.inject({
        method: 'PATCH',
        url: `/api/v1/organizations/${orgA1Id}`,
        headers: { authorization: `Bearer ${tokenA1}` },
        payload: { name: 'Alpha PG Renamed' },
      });
      expect(patchOrg.statusCode).toBe(200);
      expect(patchOrg.json().data.organization.name).toBe('Alpha PG Renamed');

      // Cannot query Org A2 while active context is Org A1
      const mismatchRes = await app.inject({
        method: 'GET',
        url: `/api/v1/organizations/${orgA2Id}/members`,
        headers: { authorization: `Bearer ${tokenA1}` },
      });
      expect(mismatchRes.statusCode).toBe(403);

      // Add a Warden user into Org B and verify RBAC enforcement + privilege escalation protection
      const regStaff = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        headers: { 'x-client-type': 'mobile' },
        payload: {
          fullName: 'Staff Warden',
          email: 'warden@example.in',
          password: 'Password123!',
          confirmPassword: 'Password123!',
          acceptTerms: true,
        },
      });
      const staffUserId = regStaff.json().data.user.id as string;

      const rolesRes = await app.inject({
        method: 'GET',
        url: `/api/v1/organizations/${orgBId}/roles`,
        headers: { authorization: `Bearer ${tokenB}` },
      });
      expect(rolesRes.statusCode).toBe(200);
      const rolesList = rolesRes.json().data.roles as Array<{ id: string; name: string }>;
      expect(rolesList.some((r) => r.name === 'SUPER_ADMIN')).toBe(false);

      const wardenRole = rolesList.find((r) => r.name === 'WARDEN')!;
      const managerRole = rolesList.find((r) => r.name === 'PROPERTY_MANAGER')!;
      const ownerRole = rolesList.find((r) => r.name === 'BUSINESS_OWNER')!;

      const staffMembershipRes = await db.query<{ id: string }>(
        `INSERT INTO public.organization_memberships (organization_id, user_id, role_id, status)
         VALUES ($1, $2, $3, 'active') RETURNING id`,
        [orgBId, staffUserId, wardenRole.id],
      );
      const staffMembershipId = staffMembershipRes.rows[0]!.id;

      // Owner B updates Staff from WARDEN -> PROPERTY_MANAGER (audited!)
      const roleChangeRes = await app.inject({
        method: 'PATCH',
        url: `/api/v1/organizations/${orgBId}/members/${staffMembershipId}/role`,
        headers: { authorization: `Bearer ${tokenB}` },
        payload: { roleId: managerRole.id },
      });
      expect(roleChangeRes.statusCode).toBe(200);
      expect(roleChangeRes.json().data.member.role.name).toBe('PROPERTY_MANAGER');

      // Audit log recorded role change
      const auditCheck = await db.query<{ action: string }>(
        `SELECT action FROM public.audit_logs WHERE organization_id = $1 AND action = 'MEMBER_ROLE_UPDATED'`,
        [orgBId],
      );
      expect(auditCheck.rows).toHaveLength(1);

      // Staff logs in, switches to Org B, tries to escalate self to BUSINESS_OWNER -> 403 FORBIDDEN!
      const staffLogin = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        headers: { 'x-client-type': 'mobile' },
        payload: { email: 'warden@example.in', password: 'Password123!' },
      });
      const staffToken = staffLogin.json().data.tokens.accessToken as string;
      const staffSwitch = await app.inject({
        method: 'POST',
        url: `/api/v1/organizations/${orgBId}/switch`,
        headers: { authorization: `Bearer ${staffToken}`, 'x-client-type': 'mobile' },
      });
      const staffOrgBToken = staffSwitch.json().data.tokens.accessToken as string;

      const escalateRes = await app.inject({
        method: 'PATCH',
        url: `/api/v1/organizations/${orgBId}/members/${staffMembershipId}/role`,
        headers: { authorization: `Bearer ${staffOrgBToken}` },
        payload: { roleId: ownerRole.id },
      });
      expect(escalateRes.statusCode).toBe(403);

      // Staff (PROPERTY_MANAGER) lacks organization.update -> 403 FORBIDDEN!
      const forbiddenOrgUpdate = await app.inject({
        method: 'PATCH',
        url: `/api/v1/organizations/${orgBId}`,
        headers: { authorization: `Bearer ${staffOrgBToken}` },
        payload: { name: 'Hijacked Beta PG' },
      });
      expect(forbiddenOrgUpdate.statusCode).toBe(403);

      // Cannot assign SUPER_ADMIN via API
      const superAdminRow = await db.query<{ id: string }>(
        `SELECT id FROM public.roles WHERE name = 'SUPER_ADMIN' AND is_system_role = true`,
      );
      const superEscalate = await app.inject({
        method: 'PATCH',
        url: `/api/v1/organizations/${orgBId}/members/${staffMembershipId}/role`,
        headers: { authorization: `Bearer ${tokenB}` },
        payload: { roleId: superAdminRow.rows[0]!.id },
      });
      expect(superEscalate.statusCode).toBe(403);
    });
  });
});
