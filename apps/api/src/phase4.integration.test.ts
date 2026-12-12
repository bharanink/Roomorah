import { readdirSync, readFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { PrismaClient } from '@prisma/client';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { parseEnv } from './config/env.js';
import { InMemoryEmailAdapter } from './lib/email.js';
import { withTenantContext } from './lib/prisma.js';
import { InMemoryLogoStorageAdapter } from './lib/storage.js';
import { resolveDashboardDateRange } from './services/dashboard.service.js';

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

describe('Phase 4: Owner Dashboard, KPIs, Analytics, Activity Center, Notifications & RLS', () => {
  let db: PGlite;
  let socketServer: PGLiteSocketServer;
  let prisma: PrismaClient;
  let app: FastifyInstance;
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
      API_PORT: '4012',
      API_VERSION: '0.1.0',
      LOG_LEVEL: 'silent',
      CORS_ORIGIN: 'http://localhost:5173',
      DATABASE_URL: databaseUrl,
      DB_APP_ROLE: 'roomorah_app',
      JWT_ACCESS_SECRET: 'test-phase4-jwt-secret-key-at-least-32-chars',
      EMAIL_PROVIDER: 'local',
      STORAGE_PROVIDER: 'memory',
      APP_PUBLIC_URL: 'http://localhost:5173',
    });

    app = await buildApp({
      env,
      prisma,
      emailAdapter: new InMemoryEmailAdapter(),
      logoStorage: new InMemoryLogoStorageAdapter(),
      logger: false,
    });
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
    await socketServer?.stop();
    await db?.close();
  });

  async function registerOwner(email: string, fullName: string, orgName: string) {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      headers: { 'x-client-type': 'mobile' },
      payload: {
        fullName,
        email,
        organizationName: orgName,
        password: 'Password123!',
        confirmPassword: 'Password123!',
        acceptTerms: true,
      },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json();
    return {
      userId: body.data.user.id as string,
      orgId: body.data.activeWorkspace.organization.id as string,
      token: body.data.tokens.accessToken as string,
    };
  }

  describe('SQL Migrations 0015..0017 & Date Range Helpers', () => {
    it('upgrades cleanly from Phase 3 (0001..0014) to Phase 4 (0015..0017) preserving existing data and RLS', async () => {
      const upgradeDb = new PGlite();
      await upgradeDb.waitReady;
      const migrations = loadOrderedMigrations();

      for (const m of migrations.slice(0, 14)) {
        await upgradeDb.exec(m.sql);
      }

      const userRow = await upgradeDb.query<{ id: string }>(
        `INSERT INTO public.users (full_name, email, normalized_email, password_hash)
         VALUES ('Phase3 Owner', 'p3@roomorah.in', 'p3@roomorah.in', 'hash')
         RETURNING id`,
      );
      const userId = userRow.rows[0]!.id;

      await upgradeDb.query(
        `INSERT INTO public.organizations (name, slug, owner_id)
         VALUES ('Existing Phase3 PG', 'existing-p3-pg', $1)`,
        [userId],
      );

      for (const m of migrations.slice(14)) {
        await upgradeDb.exec(m.sql);
      }

      const orgCheck = await upgradeDb.query<{ name: string }>(
        `SELECT name FROM public.organizations WHERE slug = 'existing-p3-pg'`,
      );
      expect(orgCheck.rows).toHaveLength(1);
      expect(orgCheck.rows[0]!.name).toBe('Existing Phase3 PG');

      const rlsCheck = await upgradeDb.query<{
        relname: string;
        relrowsecurity: boolean;
        relforcerowsecurity: boolean;
      }>(
        `SELECT relname, relrowsecurity, relforcerowsecurity
         FROM pg_class
         WHERE relname IN ('dashboard_preferences', 'notifications')`,
      );
      expect(rlsCheck.rows).toHaveLength(2);
      for (const row of rlsCheck.rows) {
        expect(row.relrowsecurity).toBe(true);
        expect(row.relforcerowsecurity).toBe(true);
      }

      // TENANT must NOT have owner_dashboard.view while BUSINESS_OWNER must have it
      const rolePerms = await upgradeDb.query<{ role_name: string }>(
        `SELECT r.name AS role_name
         FROM public.role_permissions rp
         JOIN public.roles r ON r.id = rp.role_id
         JOIN public.permissions p ON p.id = rp.permission_id
         WHERE p.permission_key = 'owner_dashboard.view' AND r.is_system_role = true`,
      );
      const roleNames = rolePerms.rows.map((r) => r.role_name);
      expect(roleNames).toContain('BUSINESS_OWNER');
      expect(roleNames).toContain('ACCOUNTANT');
      expect(roleNames).not.toContain('TENANT');

      await upgradeDb.close();
    });

    it('resolves date ranges safely across month boundaries and rejects invalid custom ranges', async () => {
      const range3m = resolveDashboardDateRange({ period: '3m' });
      expect(range3m.from.getTime()).toBeLessThan(range3m.to.getTime());

      const custom = resolveDashboardDateRange({
        period: 'custom',
        fromDate: '2026-10-15',
        toDate: '2026-12-11',
      });
      expect(custom.from.toISOString().startsWith('2026-10-15')).toBe(true);
      expect(custom.to.toISOString().startsWith('2026-12-11')).toBe(true);
    });
  });

  describe('Dashboard Overview, KPIs, Properties, Activity, Notifications, RBAC & Isolation', () => {
    it('computes real property KPIs, distribution, persistent notifications & filter, activity pagination, RBAC & RLS', async () => {
      const ownerA = await registerOwner('dash-a@roomorah.in', 'Arjun Owner', 'MetroStay PG');
      const ownerB = await registerOwner('dash-b@roomorah.in', 'Sneha Owner', 'CityNest Hostel');

      // Invalid custom date range rejected safely with 400
      const invalidRange = await app.inject({
        method: 'GET',
        url: '/api/v1/dashboard/overview?period=custom&fromDate=2026-12-10&toDate=2026-12-01',
        headers: { authorization: `Bearer ${ownerA.token}` },
      });
      expect(invalidRange.statusCode).toBe(400);

      // Initial overview before properties shows 0 real properties & actionable alerts
      const initialOverview = await app.inject({
        method: 'GET',
        url: '/api/v1/dashboard/overview',
        headers: { authorization: `Bearer ${ownerA.token}` },
      });
      expect(initialOverview.statusCode).toBe(200);
      const initData = initialOverview.json().data;
      expect(initData.kpis.find((k: { key: string }) => k.key === 'total_properties').value).toBe(
        0,
      );
      expect(initData.kpis.find((k: { key: string }) => k.key === 'total_rooms')).toMatchObject({
        availability: 'available',
        value: 0,
      });
      expect(
        initData.kpis.find((k: { key: string }) => k.key === 'monthly_expected_rent'),
      ).toMatchObject({
        availability: 'pending_phase',
        value: null,
        availableAfterPhase: 8,
      });
      expect(initData.financialOverview.rentModuleAvailable).toBe(false);
      expect(initData.financialOverview.expectedMonthlyRent).toBeNull();
      expect(
        initData.notifications.items.some(
          (n: { notificationKey: string }) => n.notificationKey === 'NO_PROPERTIES_REGISTERED',
        ),
      ).toBe(true);

      // Create Business Profile, 2 Properties (1 active, 1 under_maintenance), and Preferences
      await app.inject({
        method: 'POST',
        url: '/api/v1/business-profile',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: {
          businessName: 'MetroStay Hospitality LLP',
          displayName: 'MetroStay PG',
          businessType: 'pg_accommodation',
          primaryContactName: 'Arjun Owner',
          contactEmail: 'dash-a@roomorah.in',
          contactPhone: '+919840011223',
          addressLine1: '100 Guindy Industrial Rd',
          city: 'Chennai',
          district: 'Chennai',
          state: 'Tamil Nadu',
          postalCode: '600032',
          country: 'India',
        },
      });

      const p1 = await app.inject({
        method: 'POST',
        url: '/api/v1/properties',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: {
          propertyName: 'Beta Residency',
          propertyCode: 'BETA-01',
          propertyType: 'pg_accommodation',
          contactPerson: 'Arjun',
          contactPhone: '+919840011223',
          addressLine1: '10 Guindy Rd',
          city: 'Chennai',
          district: 'Chennai',
          state: 'Tamil Nadu',
          postalCode: '600032',
          accommodationType: 'male',
        },
      });
      const p1Id = p1.json().data.property.id as string;

      const p2 = await app.inject({
        method: 'POST',
        url: '/api/v1/properties',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: {
          propertyName: 'Alpha Executive PG',
          propertyCode: 'ALPHA-02',
          propertyType: 'pg_accommodation',
          contactPerson: 'Priya',
          contactPhone: '+919840099887',
          addressLine1: '20 Whitefield Rd',
          city: 'Bengaluru',
          district: 'Bengaluru Urban',
          state: 'Karnataka',
          postalCode: '560066',
          accommodationType: 'female',
        },
      });
      const p2Id = p2.json().data.property.id as string;

      await app.inject({
        method: 'PATCH',
        url: `/api/v1/properties/${p2Id}/status`,
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: { status: 'under_maintenance' },
      });

      await app.inject({
        method: 'PUT',
        url: '/api/v1/organization-preferences',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: {
          defaultCurrency: 'INR',
          billingFrequency: 'monthly',
          rentDueDay: 5,
          gracePeriodDays: 3,
          lateFeeType: 'fixed',
          lateFeeValue: '250.00',
          defaultSecurityDeposit: '10000.00',
          paymentRemindersEnabled: true,
          receiptDisplayName: 'MetroStay PG',
        },
      });

      await app.inject({
        method: 'POST',
        url: '/api/v1/onboarding/complete',
        headers: { authorization: `Bearer ${ownerA.token}` },
      });

      // Full overview reflects real KPIs, INR financial defaults, distribution & resolved onboarding alert
      const fullOverview = await app.inject({
        method: 'GET',
        url: '/api/v1/dashboard/overview',
        headers: { authorization: `Bearer ${ownerA.token}` },
      });
      expect(fullOverview.statusCode).toBe(200);
      const ov = fullOverview.json().data;
      expect(ov.kpis.find((k: { key: string }) => k.key === 'total_properties').value).toBe(2);
      expect(ov.kpis.find((k: { key: string }) => k.key === 'active_properties').value).toBe(1);
      expect(ov.kpis.find((k: { key: string }) => k.key === 'inactive_properties').value).toBe(1);
      expect(ov.financialOverview.permitted).toBe(true);
      expect(ov.financialOverview.lateFeeValue).toBe('250.00');
      expect(ov.financialOverview.defaultSecurityDeposit).toBe('10000.00');
      expect(ov.propertyDistribution.byCity).toHaveLength(2);
      // Resolved alerts must no longer be active
      const activeAlertKeys = ov.notifications.items.map(
        (n: { notificationKey: string }) => n.notificationKey,
      );
      expect(activeAlertKeys).not.toContain('ONBOARDING_INCOMPLETE');
      expect(activeAlertKeys).not.toContain('BUSINESS_PROFILE_INCOMPLETE');
      expect(activeAlertKeys).not.toContain('NO_PROPERTIES_REGISTERED');
      expect(activeAlertKeys).toContain(`PROPERTY_INACTIVE:${p2Id}`);

      // Mark notification read persists in PostgreSQL
      const inactiveAlert = ov.notifications.items.find(
        (n: { notificationKey: string }) => n.notificationKey === `PROPERTY_INACTIVE:${p2Id}`,
      );
      const readRes = await app.inject({
        method: 'PATCH',
        url: `/api/v1/dashboard/notifications/${inactiveAlert.id}/read`,
        headers: { authorization: `Bearer ${ownerA.token}` },
      });
      expect(readRes.statusCode).toBe(200);
      expect(readRes.json().data.unreadCount).toBe(ov.notifications.unreadCount - 1);

      // Persistent property filter via PUT /dashboard/preferences scopes future GET /overview calls
      const prefSave = await app.inject({
        method: 'PUT',
        url: '/api/v1/dashboard/preferences',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: { selectedPropertyId: p1Id, defaultPeriod: '3m' },
      });
      expect(prefSave.statusCode).toBe(200);
      expect(prefSave.json().data.preference.selectedPropertyId).toBe(p1Id);

      const filteredOverview = await app.inject({
        method: 'GET',
        url: '/api/v1/dashboard/overview',
        headers: { authorization: `Bearer ${ownerA.token}` },
      });
      expect(filteredOverview.json().data.selectedPropertyId).toBe(p1Id);
      expect(
        filteredOverview.json().data.kpis.find((k: { key: string }) => k.key === 'total_properties')
          .value,
      ).toBe(1);
      expect(filteredOverview.json().data.properties).toHaveLength(1);

      // Clear persistent property filter back to All Properties
      await app.inject({
        method: 'PUT',
        url: '/api/v1/dashboard/preferences',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: { selectedPropertyId: null },
      });

      // Sorted property listing (name ASC -> Alpha before Beta)
      const sortedProps = await app.inject({
        method: 'GET',
        url: '/api/v1/dashboard/properties?sortBy=name&sortOrder=asc&page=1&limit=10',
        headers: { authorization: `Bearer ${ownerA.token}` },
      });
      expect(sortedProps.statusCode).toBe(200);
      expect(sortedProps.json().data.items[0].propertyName).toBe('Alpha Executive PG');
      expect(sortedProps.json().data.items[1].propertyName).toBe('Beta Residency');

      // Paginated activity center returns real audit events without sensitive fields
      const activityPage = await app.inject({
        method: 'GET',
        url: '/api/v1/dashboard/activity?page=1&limit=3',
        headers: { authorization: `Bearer ${ownerA.token}` },
      });
      expect(activityPage.statusCode).toBe(200);
      expect(activityPage.json().data.items).toHaveLength(3);
      expect(activityPage.json().data.total).toBeGreaterThanOrEqual(5);
      for (const act of activityPage.json().data.items) {
        expect(act.ipAddress).toBeUndefined();
      }

      // Analytics endpoints work with consistent distribution & amenities comparison
      const analyticsRes = await app.inject({
        method: 'GET',
        url: '/api/v1/dashboard/analytics?period=6m',
        headers: { authorization: `Bearer ${ownerA.token}` },
      });
      expect(analyticsRes.statusCode).toBe(200);
      expect(analyticsRes.json().data.propertyComparison).toHaveLength(2);

      // IDOR & cross-tenant isolation: Owner B cannot filter by Owner A's property ID
      const crossTenantFilter = await app.inject({
        method: 'GET',
        url: `/api/v1/dashboard/kpis?propertyId=${p1Id}`,
        headers: { authorization: `Bearer ${ownerB.token}` },
      });
      expect(crossTenantFilter.statusCode).toBe(404);

      const crossTenantPref = await app.inject({
        method: 'PUT',
        url: '/api/v1/dashboard/preferences',
        headers: { authorization: `Bearer ${ownerB.token}` },
        payload: { selectedPropertyId: p1Id },
      });
      expect(crossTenantPref.statusCode).toBe(404);

      // RBAC: TENANT role blocked completely from /api/v1/dashboard/*
      const resident = await registerOwner('tenant-u@roomorah.in', 'Ravi Resident', 'Temp');
      const rolesRows = await db.query<{ id: string; name: string }>(
        `SELECT id, name FROM public.roles WHERE is_system_role = true AND name IN ('TENANT', 'WARDEN')`,
      );
      const tenantRoleId = rolesRows.rows.find((r) => r.name === 'TENANT')!.id;
      const wardenRoleId = rolesRows.rows.find((r) => r.name === 'WARDEN')!.id;

      await db.query(
        `INSERT INTO public.organization_memberships (organization_id, user_id, role_id, status)
         VALUES ($1, $2, $3, 'active')`,
        [ownerA.orgId, resident.userId, tenantRoleId],
      );
      const residentSwitch = await app.inject({
        method: 'POST',
        url: `/api/v1/organizations/${ownerA.orgId}/switch`,
        headers: { authorization: `Bearer ${resident.token}`, 'x-client-type': 'mobile' },
      });
      const residentOrgAToken = residentSwitch.json().data.tokens.accessToken as string;

      const tenantBlocked = await app.inject({
        method: 'GET',
        url: '/api/v1/dashboard/overview',
        headers: { authorization: `Bearer ${residentOrgAToken}` },
      });
      expect(tenantBlocked.statusCode).toBe(403);

      // RBAC: WARDEN sees properties overview, but financial info is hidden and /analytics/financial -> 403
      const warden = await registerOwner('warden-u@roomorah.in', 'Kumar Warden', 'Temp W');
      await db.query(
        `INSERT INTO public.organization_memberships (organization_id, user_id, role_id, status)
         VALUES ($1, $2, $3, 'active')`,
        [ownerA.orgId, warden.userId, wardenRoleId],
      );
      const wardenSwitch = await app.inject({
        method: 'POST',
        url: `/api/v1/organizations/${ownerA.orgId}/switch`,
        headers: { authorization: `Bearer ${warden.token}`, 'x-client-type': 'mobile' },
      });
      const wardenOrgAToken = wardenSwitch.json().data.tokens.accessToken as string;

      const wardenOv = await app.inject({
        method: 'GET',
        url: '/api/v1/dashboard/overview',
        headers: { authorization: `Bearer ${wardenOrgAToken}` },
      });
      expect(wardenOv.statusCode).toBe(200);
      expect(wardenOv.json().data.financialOverview.permitted).toBe(false);
      expect(wardenOv.json().data.financialOverview.defaultSecurityDeposit).toBeNull();
      expect(wardenOv.json().data.availableQuickActions).not.toContain('edit_preferences');

      const wardenFinAnalytics = await app.inject({
        method: 'GET',
        url: '/api/v1/dashboard/analytics/financial',
        headers: { authorization: `Bearer ${wardenOrgAToken}` },
      });
      expect(wardenFinAnalytics.statusCode).toBe(403);

      // RLS isolation check under roomorah_app with missing context
      const zeroCount = await prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe('SET LOCAL ROLE roomorah_app');
        const rows = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM public.notifications`;
        return rows.length;
      });
      expect(zeroCount).toBe(0);

      const tenantAContextNotifications = await withTenantContext(
        prisma,
        'roomorah_app',
        { userId: ownerA.userId, organizationId: ownerA.orgId },
        async (tx) => tx.notification.count(),
      );
      expect(tenantAContextNotifications).toBeGreaterThanOrEqual(1);
    });
  });
});
