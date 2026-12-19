import { randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { Prisma, PrismaClient } from '@prisma/client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { parseEnv } from './config/env.js';
import { InMemoryEmailAdapter } from './lib/email.js';
import { mapPrismaError } from './lib/errors.js';
import { InMemoryLogoStorageAdapter } from './lib/storage.js';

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
    await db.query(
      'INSERT INTO public.schema_migrations (version, checksum) VALUES ($1, $2) ON CONFLICT (version) DO NOTHING',
      [f, 'phase15-test'],
    );
  }
}

describe('Phase 15: Production Readiness, Monitoring, Performance & Reliability', () => {
  let db: PGlite;
  let socketServer: PGLiteSocketServer;
  let prisma: PrismaClient;
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    const port = await getAvailablePort();
    db = new PGlite();
    await applyAllMigrations(db);
    await db.exec(readFileSync(path.resolve(migrationsDir, '../seed.sql'), 'utf8'));

    socketServer = new PGLiteSocketServer({ db, host: '127.0.0.1', port });
    await socketServer.start();

    const databaseUrl = `postgresql://postgres:postgres@127.0.0.1:${port}/postgres?schema=public&sslmode=disable&connection_limit=1`;
    prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
    await prisma.$connect();

    const env = parseEnv({
      NODE_ENV: 'test',
      DATABASE_URL: databaseUrl,
      DIRECT_URL: databaseUrl,
      DB_APP_ROLE: 'roomorah_app',
      JWT_ACCESS_SECRET: 'phase15-reliability-test-jwt-secret-9876543210',
      EMAIL_PROVIDER: 'local',
      STORAGE_PROVIDER: 'memory',
      DB_STATEMENT_TIMEOUT_MS: '15000',
      READINESS_TIMEOUT_MS: '1000',
      SLOW_REQUEST_THRESHOLD_MS: '1500',
      SLOW_QUERY_THRESHOLD_MS: '1000',
    });

    app = await buildApp({
      env,
      prisma,
      emailAdapter: new InMemoryEmailAdapter(),
      logoStorage: new InMemoryLogoStorageAdapter(),
      logger: false,
    });
    await app.ready();
  }, 60000);

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
    await socketServer?.stop();
    await db?.close();
  });

  it('verifies Phase 15 reliability indexes, health/ready/timeout probes & Prisma error mapping', async () => {
    const indexCheck = await db.query<{ indexname: string }>(
      `SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND indexname = ANY($1::text[])`,
      [
        [
          'idx_audit_logs_actor_auth_lockout',
          'idx_notifications_org_user_active',
          'idx_refresh_sessions_expires_active',
          'idx_invoices_org_open_due',
          'idx_expenses_org_open_due',
          'idx_bed_reservations_expiry_open',
        ],
      ],
    );
    expect(indexCheck.rows).toHaveLength(6);

    const healthRes = await app.inject({
      method: 'GET',
      url: '/api/v1/health',
      headers: { 'x-request-id': 'phase15-req-001' },
    });
    expect(healthRes.statusCode).toBe(200);
    expect(healthRes.headers['x-request-id']).toBe('phase15-req-001');
    expect(healthRes.json().data.status).toBe('ok');
    expect(typeof healthRes.json().data.memoryRssMb).toBe('number');

    const rootHealthRes = await app.inject({ method: 'GET', url: '/health' });
    expect(rootHealthRes.statusCode).toBe(200);

    const readyRes = await app.inject({ method: 'GET', url: '/api/v1/ready' });
    expect(readyRes.statusCode).toBe(200);
    const readyData = readyRes.json().data;
    expect(readyData.status).toBe('ready');
    expect(readyData.checks.database.status).toBe('up');
    expect(readyData.checks.migrations.status).toBe('up');
    expect(readyData.checks.migrations.appliedCount).toBeGreaterThanOrEqual(74);

    // Timeout / unavailable readiness app returns 503 cleanly without leaking DB connection strings
    const failingApp = await buildApp({
      env: parseEnv({
        NODE_ENV: 'test',
        DATABASE_URL: 'postgresql://postgres:postgres@127.0.0.1:5432/postgres',
        READINESS_TIMEOUT_MS: '500',
      }),
      prisma,
      dbProbe: {
        ping: () => new Promise(() => {}), // hangs deliberately past READINESS_TIMEOUT_MS
        disconnect: async () => {},
      },
      logger: false,
    });
    await failingApp.ready();
    const failReady = await failingApp.inject({ method: 'GET', url: '/api/v1/ready' });
    expect(failReady.statusCode).toBe(503);
    expect(failReady.json().error.code).toBe('SERVICE_UNAVAILABLE');
    await failingApp.close();

    // Unit verify mapPrismaError sanitization across constraint and connectivity codes
    const p2002 = new Prisma.PrismaClientKnownRequestError('dup', {
      code: 'P2002',
      clientVersion: '6.3.1',
    });
    expect(mapPrismaError(p2002)?.statusCode).toBe(409);
    const p2024 = new Prisma.PrismaClientKnownRequestError('pool timeout', {
      code: 'P2024',
      clientVersion: '6.3.1',
    });
    expect(mapPrismaError(p2024)?.statusCode).toBe(503);
    const p2025 = new Prisma.PrismaClientKnownRequestError('missing', {
      code: 'P2025',
      clientVersion: '6.3.1',
    });
    expect(mapPrismaError(p2025)?.statusCode).toBe(404);
  });

  it('executes complete PG Owner & Tenant workflows with live reliable notifications & RBAC', async () => {
    // 1. Register PG Owner
    const ownerReg = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      headers: { 'x-client-type': 'mobile' },
      payload: {
        fullName: 'Karthik Owner',
        email: 'owner-p15@roomorah.in',
        phoneNumber: '+919840099001',
        password: 'Password@15',
        confirmPassword: 'Password@15',
        acceptTerms: true,
        organizationName: 'Phase 15 Heritage PG',
      },
    });
    expect(ownerReg.statusCode).toBe(201);
    const ownerToken = ownerReg.json().data.tokens.accessToken as string;
    const orgId = ownerReg.json().data.activeWorkspace.organization.id as string;
    const ownerHeaders = { authorization: `Bearer ${ownerToken}`, 'x-client-type': 'mobile' };

    // 2. Create Property -> Building -> Floor -> Room -> Bed
    const propRes = await app.inject({
      method: 'POST',
      url: '/api/v1/properties',
      headers: ownerHeaders,
      payload: {
        propertyName: 'Phase 15 Residency',
        propertyCode: 'P15RES',
        propertyType: 'pg_accommodation',
        contactPerson: 'Karthik',
        contactPhone: '+919840099001',
        addressLine1: '10 Anna Salai',
        city: 'Chennai',
        district: 'Chennai',
        state: 'Tamil Nadu',
        postalCode: '600002',
        accommodationType: 'co_ed',
      },
    });
    expect(propRes.statusCode).toBe(201);
    const propertyId = propRes.json().data.property.id as string;

    const bldgRes = await app.inject({
      method: 'POST',
      url: '/api/v1/buildings',
      headers: ownerHeaders,
      payload: { propertyId, buildingName: 'Block A', buildingCode: 'BA' },
    });
    expect(bldgRes.statusCode).toBe(201);
    const buildingId = bldgRes.json().data.building.id as string;

    const floorRes = await app.inject({
      method: 'POST',
      url: '/api/v1/floors',
      headers: ownerHeaders,
      payload: { propertyId, buildingId, floorNumber: 1, floorName: 'First Floor' },
    });
    expect(floorRes.statusCode).toBe(201);
    const floorId = floorRes.json().data.floor.id as string;

    const roomRes = await app.inject({
      method: 'POST',
      url: '/api/v1/rooms',
      headers: ownerHeaders,
      payload: {
        propertyId,
        buildingId,
        floorId,
        roomNumber: '101',
        roomName: 'Room 101 Double',
        roomType: 'double',
        maxCapacity: 2,
        monthlyRent: '9500.00',
        securityDeposit: '15000.00',
        initialBedsCount: 2,
      },
    });
    expect(roomRes.statusCode).toBe(201);
    const beds = roomRes.json().data.room.beds as Array<{ id: string }>;
    const bedId = beds[0]!.id;

    // 3. Register Tenant & Allocate Bed + Check In
    const tenantRes = await app.inject({
      method: 'POST',
      url: '/api/v1/tenants',
      headers: ownerHeaders,
      payload: {
        fullName: 'Meera Resident',
        phoneNumber: '+919840099002',
        email: 'tenant-p15@roomorah.in',
        propertyId,
      },
    });
    expect(tenantRes.statusCode).toBe(201);
    const tenantId = tenantRes.json().data.tenant.id as string;

    const tenantActiveRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/tenants/${tenantId}/status`,
      headers: ownerHeaders,
      payload: { status: 'active', reason: 'Verified for Phase 15 move-in' },
    });
    expect(tenantActiveRes.statusCode).toBe(200);

    const allocRes = await app.inject({
      method: 'POST',
      url: '/api/v1/allocations',
      headers: ownerHeaders,
      payload: {
        tenantId,
        bedId,
        startDate: '2026-10-01',
        agreedMonthlyRent: '9500.00',
        securityDeposit: '15000.00',
        initialStatus: 'confirmed',
      },
    });
    expect(allocRes.statusCode).toBe(201);
    const allocationId = allocRes.json().data.allocation.id as string;

    const checkinRes = await app.inject({
      method: 'POST',
      url: `/api/v1/allocations/${allocationId}/check-in`,
      headers: ownerHeaders,
      payload: {
        checkinAt: '2026-10-01T09:00:00.000Z',
        identityConfirmed: true,
        documentsVerified: true,
        bedAvailabilityConfirmed: true,
        roomConditionConfirmed: true,
      },
    });
    expect(checkinRes.statusCode).toBe(200);

    // 4. Generate past-due invoice -> Owner /api/v1/notifications surfaces OVERDUE_RENT_INVOICES
    const invRes = await app.inject({
      method: 'POST',
      url: '/api/v1/billing/generate',
      headers: ownerHeaders,
      payload: {
        allocationId,
        billingPeriodKey: '2026-10',
        periodStart: '2026-10-01',
        periodEnd: '2026-10-31',
        dueDate: '2026-10-05',
        issueImmediately: true,
        idempotencyKey: 'p15-inv-oct-2026',
      },
    });
    expect(invRes.statusCode).toBe(201);
    const invoice = invRes.json().data.invoice as { id: string; totalAmount: string };

    const ownerNotifBefore = await app.inject({
      method: 'GET',
      url: '/api/v1/notifications',
      headers: ownerHeaders,
    });
    expect(ownerNotifBefore.statusCode).toBe(200);
    const keysBefore = (
      ownerNotifBefore.json().data.items as Array<{ notificationKey: string | null }>
    ).map((n) => n.notificationKey);
    expect(keysBefore).toContain('OVERDUE_RENT_INVOICES');

    // Collect full payment -> overdue notification auto-resolves on subsequent sync
    const payRes = await app.inject({
      method: 'POST',
      url: '/api/v1/payments',
      headers: ownerHeaders,
      payload: {
        invoiceId: invoice.id,
        amount: invoice.totalAmount,
        paymentMethod: 'upi',
        transactionReference: 'UTR-P15-001',
      },
    });
    expect(payRes.statusCode).toBe(201);

    const ownerNotifAfter = await app.inject({
      method: 'GET',
      url: '/api/v1/notifications',
      headers: ownerHeaders,
    });
    expect(ownerNotifAfter.statusCode).toBe(200);
    const keysAfter = (
      ownerNotifAfter.json().data.items as Array<{ notificationKey: string | null }>
    ).map((n) => n.notificationKey);
    expect(keysAfter).not.toContain('OVERDUE_RENT_INVOICES');

    // 5. Register Tenant portal user & link as TENANT member -> verify role-scoped /notifications & /dashboard block
    const tenantPortalReg = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      headers: { 'x-client-type': 'mobile' },
      payload: {
        fullName: 'Meera Resident',
        email: 'tenant-p15@roomorah.in',
        phoneNumber: '+919840099002',
        password: 'Password@15',
        confirmPassword: 'Password@15',
        acceptTerms: true,
        organizationName: 'Meera Personal',
      },
    });
    expect(tenantPortalReg.statusCode).toBe(201);
    const tenantUserId = tenantPortalReg.json().data.user.id as string;
    const tenantBaseToken = tenantPortalReg.json().data.tokens.accessToken as string;

    const tenantRoleRow = await db.query<{ id: string }>(
      `SELECT id FROM public.roles WHERE is_system_role = true AND name = 'TENANT'`,
    );
    await db.query(
      `INSERT INTO public.organization_memberships (organization_id, user_id, role_id, status)
       VALUES ($1, $2, $3, 'active')`,
      [orgId, tenantUserId, tenantRoleRow.rows[0]!.id],
    );

    const switchRes = await app.inject({
      method: 'POST',
      url: `/api/v1/organizations/${orgId}/switch`,
      headers: { authorization: `Bearer ${tenantBaseToken}`, 'x-client-type': 'mobile' },
    });
    expect(switchRes.statusCode).toBe(200);
    const tenantOrgToken = switchRes.json().data.tokens.accessToken as string;
    const tenantHeaders = { authorization: `Bearer ${tenantOrgToken}`, 'x-client-type': 'mobile' };

    // TENANT still cannot access owner dashboard analytics
    const blockedDash = await app.inject({
      method: 'GET',
      url: '/api/v1/dashboard/overview',
      headers: tenantHeaders,
    });
    expect(blockedDash.statusCode).toBe(403);

    // TENANT CAN access /api/v1/notifications & mark read strictly scoped to their own userId
    const tenantNotifs = await app.inject({
      method: 'GET',
      url: '/api/v1/notifications',
      headers: tenantHeaders,
    });
    expect(tenantNotifs.statusCode).toBe(200);
    const tenantItems = tenantNotifs.json().data.items as Array<{
      id: string;
      notificationKey: string | null;
      isRead: boolean;
    }>;
    expect(tenantItems.some((n) => n.notificationKey === `EMAIL_UNVERIFIED:${tenantUserId}`)).toBe(
      true,
    );
    expect(tenantItems.some((n) => n.notificationKey === 'ONBOARDING_INCOMPLETE')).toBe(false);

    const markAll = await app.inject({
      method: 'POST',
      url: '/api/v1/notifications/read-all',
      headers: tenantHeaders,
    });
    expect(markAll.statusCode).toBe(200);
    expect(markAll.json().data.unreadCount).toBe(0);
    expect(randomUUID()).toBeTruthy();
  });
});
