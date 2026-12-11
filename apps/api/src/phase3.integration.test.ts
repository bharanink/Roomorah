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

function buildMultipartBody(
  fieldName: string,
  filename: string,
  mimeType: string,
  content: Buffer,
): { payload: Buffer; contentType: string } {
  const boundary = '----RoomorahTestBoundary7e9a3d';
  const head = Buffer.from(
    `--${boundary}\r\n` +
      `Content-Disposition: form-data; name="${fieldName}"; filename="${filename}"\r\n` +
      `Content-Type: ${mimeType}\r\n\r\n`,
    'utf-8',
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf-8');
  return {
    payload: Buffer.concat([head, content, tail]),
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}

// Valid minimal PNG (1x1 transparent pixel header) & JPEG magic headers for upload tests
const SAMPLE_PNG_BUFFER = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('0000000DIHDR00000001', 'ascii'),
]);

const SAMPLE_JPEG_BUFFER = Buffer.concat([
  Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  Buffer.from('0010JFIF000101010048', 'ascii'),
]);

describe('Phase 3: Business Profile, Properties, Preferences, Onboarding & RLS Isolation', () => {
  let db: PGlite;
  let socketServer: PGLiteSocketServer;
  let prisma: PrismaClient;
  let app: FastifyInstance;
  let emailAdapter: InMemoryEmailAdapter;
  let logoStorage: InMemoryLogoStorageAdapter;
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
      API_PORT: '4011',
      API_VERSION: '0.1.0',
      LOG_LEVEL: 'silent',
      CORS_ORIGIN: 'http://localhost:5173',
      DATABASE_URL: databaseUrl,
      DB_APP_ROLE: 'roomorah_app',
      JWT_ACCESS_SECRET: 'test-phase3-jwt-secret-key-at-least-32-chars',
      EMAIL_PROVIDER: 'local',
      STORAGE_PROVIDER: 'memory',
      APP_PUBLIC_URL: 'http://localhost:5173',
    });

    emailAdapter = new InMemoryEmailAdapter();
    logoStorage = new InMemoryLogoStorageAdapter();
    app = await buildApp({ env, prisma, emailAdapter, logoStorage, logger: false });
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

  describe('SQL Migrations, Constraints & Composite Isolation', () => {
    it('upgrades cleanly from Phase 2 (0001..0007) to Phase 3 (0008..0014) without data loss', async () => {
      const upgradeDb = new PGlite();
      await upgradeDb.waitReady;
      const migrations = loadOrderedMigrations();

      for (const m of migrations.slice(0, 7)) {
        await upgradeDb.exec(m.sql);
      }

      const userRow = await upgradeDb.query<{ id: string }>(
        `INSERT INTO public.users (full_name, email, normalized_email, password_hash)
         VALUES ('Phase2 Owner', 'p2@roomorah.in', 'p2@roomorah.in', 'hash')
         RETURNING id`,
      );
      const userId = userRow.rows[0]!.id;

      await upgradeDb.query(
        `INSERT INTO public.organizations (name, slug, owner_id)
         VALUES ('Existing Phase2 PG', 'existing-p2-pg', $1)`,
        [userId],
      );

      for (const m of migrations.slice(7)) {
        await upgradeDb.exec(m.sql);
      }

      const orgCheck = await upgradeDb.query<{ name: string }>(
        `SELECT name FROM public.organizations WHERE slug = 'existing-p2-pg'`,
      );
      expect(orgCheck.rows).toHaveLength(1);
      expect(orgCheck.rows[0]!.name).toBe('Existing Phase2 PG');

      const rlsCheck = await upgradeDb.query<{
        relname: string;
        relrowsecurity: boolean;
        relforcerowsecurity: boolean;
      }>(
        `SELECT relname, relrowsecurity, relforcerowsecurity
         FROM pg_class
         WHERE relname IN (
           'business_profiles',
           'properties',
           'property_settings',
           'organization_preferences',
           'onboarding_progress'
         )`,
      );
      expect(rlsCheck.rows).toHaveLength(5);
      for (const row of rlsCheck.rows) {
        expect(row.relrowsecurity).toBe(true);
        expect(row.relforcerowsecurity).toBe(true);
      }

      const perms = await upgradeDb.query<{ permission_key: string }>(
        `SELECT permission_key FROM public.permissions WHERE permission_key IN (
           'business_profile.manage',
           'properties.deactivate',
           'organization_preferences.manage',
           'onboarding.manage'
         )`,
      );
      expect(perms.rows).toHaveLength(4);

      await upgradeDb.close();
    });

    it('enforces composite FK preventing property_settings from linking to another organization property', async () => {
      const ownerA = await registerOwner('compa@roomorah.in', 'Comp A', 'Comp A PG');
      const ownerB = await registerOwner('compb@roomorah.in', 'Comp B', 'Comp B PG');

      const propARes = await db.query<{ id: string }>(
        `INSERT INTO public.properties (
           organization_id, property_name, property_code, contact_person,
           contact_phone, address_line_1, city, district, state, postal_code
         ) VALUES ($1, 'Alpha Residency', 'ALPHA-FK', 'Comp A', '+919876543210',
           '12 Main Rd', 'Chennai', 'Chennai', 'Tamil Nadu', '600001')
         RETURNING id`,
        [ownerA.orgId],
      );
      const propAId = propARes.rows[0]!.id;

      await expect(
        db.query(
          `INSERT INTO public.property_settings (organization_id, property_id, check_in_policy, check_out_policy)
           VALUES ($1, $2, '10:00 AM', '11:00 AM')`,
          [ownerB.orgId, propAId],
        ),
      ).rejects.toThrow();
    });
  });

  describe('Business Profile & Private Logo Upload Workflow', () => {
    it('creates, updates, uploads/replaces/deletes logos with magic-byte validation and audit logs', async () => {
      const owner = await registerOwner('biz@roomorah.in', 'Karthik Owner', 'Sunrise PG');

      // Initially null
      const initialGet = await app.inject({
        method: 'GET',
        url: '/api/v1/business-profile',
        headers: { authorization: `Bearer ${owner.token}` },
      });
      expect(initialGet.statusCode).toBe(200);
      expect(initialGet.json().data.businessProfile).toBeNull();

      // Create business profile
      const createRes = await app.inject({
        method: 'POST',
        url: '/api/v1/business-profile',
        headers: { authorization: `Bearer ${owner.token}` },
        payload: {
          businessName: 'Sunrise Living Spaces Pvt Ltd',
          displayName: 'Sunrise PG',
          businessType: 'pg_accommodation',
          primaryContactName: 'Karthik Owner',
          contactEmail: 'contact@sunrisepg.in',
          contactPhone: '+919876543210',
          website: 'https://sunrisepg.in',
          addressLine1: '42 Velachery Main Road',
          city: 'Chennai',
          district: 'Chennai',
          state: 'Tamil Nadu',
          postalCode: '600042',
          country: 'India',
          description: 'Safe PG accommodation for students and working professionals.',
        },
      });
      expect(createRes.statusCode).toBe(201);
      expect(createRes.json().data.businessProfile.displayName).toBe('Sunrise PG');
      expect(createRes.json().data.businessProfile.hasLogo).toBe(false);
      expect(createRes.json().data.businessProfile.logoPath).toBeNull();

      // Duplicate POST returns 409
      const dupRes = await app.inject({
        method: 'POST',
        url: '/api/v1/business-profile',
        headers: { authorization: `Bearer ${owner.token}` },
        payload: {
          businessName: 'Duplicate',
          displayName: 'Duplicate',
          primaryContactName: 'Karthik',
          contactEmail: 'dup@sunrisepg.in',
          contactPhone: '+919876543210',
          addressLine1: '10 Test Rd',
          city: 'Chennai',
          district: 'Chennai',
          state: 'Tamil Nadu',
          postalCode: '600042',
        },
      });
      expect(dupRes.statusCode).toBe(409);

      // PATCH updates business profile
      const patchRes = await app.inject({
        method: 'PATCH',
        url: '/api/v1/business-profile',
        headers: { authorization: `Bearer ${owner.token}` },
        payload: { displayName: 'Sunrise Premium PG' },
      });
      expect(patchRes.statusCode).toBe(200);
      expect(patchRes.json().data.businessProfile.displayName).toBe('Sunrise Premium PG');

      // Invalid fake PNG upload rejected with 400
      const fakeMultipart = buildMultipartBody(
        'file',
        'fake.png',
        'image/png',
        Buffer.from('not-actually-a-png-file-12345', 'utf-8'),
      );
      const fakeUpload = await app.inject({
        method: 'POST',
        url: '/api/v1/business-profile/logo',
        headers: {
          authorization: `Bearer ${owner.token}`,
          'content-type': fakeMultipart.contentType,
        },
        payload: fakeMultipart.payload,
      });
      expect(fakeUpload.statusCode).toBe(400);

      // Oversized upload (> 2 MB) rejected with 400
      const oversizedPng = Buffer.concat([
        SAMPLE_PNG_BUFFER,
        Buffer.alloc(2 * 1024 * 1024 + 50, 0),
      ]);
      const largeMultipart = buildMultipartBody('file', 'huge.png', 'image/png', oversizedPng);
      const largeUpload = await app.inject({
        method: 'POST',
        url: '/api/v1/business-profile/logo',
        headers: {
          authorization: `Bearer ${owner.token}`,
          'content-type': largeMultipart.contentType,
        },
        payload: largeMultipart.payload,
      });
      expect(largeUpload.statusCode).toBe(400);

      // Valid PNG upload succeeds
      const pngMultipart = buildMultipartBody('file', 'logo.png', 'image/png', SAMPLE_PNG_BUFFER);
      const uploadRes = await app.inject({
        method: 'POST',
        url: '/api/v1/business-profile/logo',
        headers: {
          authorization: `Bearer ${owner.token}`,
          'content-type': pngMultipart.contentType,
        },
        payload: pngMultipart.payload,
      });
      expect(uploadRes.statusCode).toBe(200);
      const firstLogoPath = uploadRes.json().data.businessProfile.logoPath as string;
      expect(firstLogoPath.startsWith(`organizations/${owner.orgId}/logo/`)).toBe(true);
      expect(uploadRes.json().data.businessProfile.hasLogo).toBe(true);

      // Stream private logo
      const logoGet = await app.inject({
        method: 'GET',
        url: '/api/v1/business-profile/logo',
        headers: { authorization: `Bearer ${owner.token}` },
      });
      expect(logoGet.statusCode).toBe(200);
      expect(logoGet.headers['content-type']).toBe('image/png');
      expect(logoGet.headers['cache-control']).toBe('private, no-store');
      expect(Buffer.compare(logoGet.rawPayload, SAMPLE_PNG_BUFFER)).toBe(0);

      // Replace logo with JPEG -> old object removed from storage
      const jpgMultipart = buildMultipartBody('file', 'logo.jpg', 'image/jpeg', SAMPLE_JPEG_BUFFER);
      const replaceRes = await app.inject({
        method: 'POST',
        url: '/api/v1/business-profile/logo',
        headers: {
          authorization: `Bearer ${owner.token}`,
          'content-type': jpgMultipart.contentType,
        },
        payload: jpgMultipart.payload,
      });
      expect(replaceRes.statusCode).toBe(200);
      expect(replaceRes.json().data.businessProfile.logoPath).not.toBe(firstLogoPath);
      expect(await logoStorage.getObject(firstLogoPath)).toBeNull();

      // Delete logo
      const deleteLogoRes = await app.inject({
        method: 'DELETE',
        url: '/api/v1/business-profile/logo',
        headers: { authorization: `Bearer ${owner.token}` },
      });
      expect(deleteLogoRes.statusCode).toBe(200);
      expect(deleteLogoRes.json().data.businessProfile.logoPath).toBeNull();
      expect(deleteLogoRes.json().data.businessProfile.hasLogo).toBe(false);

      // Audit logs recorded
      const audits = await db.query<{ action: string }>(
        `SELECT action FROM public.audit_logs WHERE organization_id = $1`,
        [owner.orgId],
      );
      const actions = audits.rows.map((r) => r.action);
      expect(actions).toContain('BUSINESS_PROFILE_CREATED');
      expect(actions).toContain('BUSINESS_PROFILE_UPDATED');
      expect(actions).toContain('BUSINESS_LOGO_UPLOADED');
      expect(actions).toContain('BUSINESS_LOGO_REMOVED');
    });
  });

  describe('Properties, Settings, Preferences, Onboarding, RBAC & Tenant Isolation', () => {
    it('supports multiple PG properties, unique property code per org, settings, preferences, and onboarding completion', async () => {
      const ownerA = await registerOwner('ownera@roomorah.in', 'Arjun Owner', 'GreenLeaf PG');
      const ownerB = await registerOwner('ownerb@roomorah.in', 'Meena Owner', 'BlueSky PG');

      // Cannot complete onboarding prematurely
      const earlyComplete = await app.inject({
        method: 'POST',
        url: '/api/v1/onboarding/complete',
        headers: { authorization: `Bearer ${ownerA.token}` },
      });
      expect(earlyComplete.statusCode).toBe(400);

      // Step 2: Business profile for Owner A
      const profRes = await app.inject({
        method: 'POST',
        url: '/api/v1/business-profile',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: {
          businessName: 'GreenLeaf Hostels',
          displayName: 'GreenLeaf PG',
          businessType: 'pg_accommodation',
          primaryContactName: 'Arjun Owner',
          contactEmail: 'arjun@greenleaf.in',
          contactPhone: '+919811112222',
          addressLine1: '18 Anna Salai',
          city: 'Chennai',
          district: 'Chennai',
          state: 'Tamil Nadu',
          postalCode: '600002',
          country: 'India',
        },
      });
      expect(profRes.statusCode).toBe(201);

      // Step 3: Create two PG properties in Org A
      const p1Res = await app.inject({
        method: 'POST',
        url: '/api/v1/properties',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: {
          propertyName: 'GreenLeaf Mens PG',
          propertyCode: 'gl-mens-01',
          propertyType: 'pg_accommodation',
          contactPerson: 'Arjun Owner',
          contactPhone: '+919811112222',
          addressLine1: '18 Anna Salai',
          city: 'Chennai',
          district: 'Chennai',
          state: 'Tamil Nadu',
          postalCode: '600002',
          country: 'India',
          accommodationType: 'male',
        },
      });
      expect(p1Res.statusCode).toBe(201);
      const p1Id = p1Res.json().data.property.id as string;
      expect(p1Res.json().data.property.propertyCode).toBe('GL-MENS-01');

      const p2Res = await app.inject({
        method: 'POST',
        url: '/api/v1/properties',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: {
          propertyName: 'GreenLeaf Womens Annex',
          propertyCode: 'GL-WOMENS-02',
          propertyType: 'pg_accommodation',
          contactPerson: 'Kavya Warden',
          contactPhone: '+919811113333',
          addressLine1: '20 Anna Salai',
          city: 'Chennai',
          district: 'Chennai',
          state: 'Tamil Nadu',
          postalCode: '600002',
          country: 'India',
          accommodationType: 'female',
        },
      });
      expect(p2Res.statusCode).toBe(201);
      const p2Id = p2Res.json().data.property.id as string;

      // Duplicate property code in Org A rejected (409)
      const dupProp = await app.inject({
        method: 'POST',
        url: '/api/v1/properties',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: {
          propertyName: 'Another PG',
          propertyCode: 'GL-MENS-01',
          contactPerson: 'Arjun',
          contactPhone: '+919811112222',
          addressLine1: '18 Anna Salai',
          city: 'Chennai',
          district: 'Chennai',
          state: 'Tamil Nadu',
          postalCode: '600002',
        },
      });
      expect(dupProp.statusCode).toBe(409);

      // Same property code ALLOWED in Org B
      const orgBProp = await app.inject({
        method: 'POST',
        url: '/api/v1/properties',
        headers: { authorization: `Bearer ${ownerB.token}` },
        payload: {
          propertyName: 'BlueSky Mens PG',
          propertyCode: 'GL-MENS-01',
          contactPerson: 'Meena Owner',
          contactPhone: '+919822223333',
          addressLine1: '99 MG Road',
          city: 'Bengaluru',
          district: 'Bengaluru Urban',
          state: 'Karnataka',
          postalCode: '560001',
        },
      });
      expect(orgBProp.statusCode).toBe(201);

      // Update status of p2 -> under_maintenance, search & filter
      const statusRes = await app.inject({
        method: 'PATCH',
        url: `/api/v1/properties/${p2Id}/status`,
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: { status: 'under_maintenance' },
      });
      expect(statusRes.statusCode).toBe(200);
      expect(statusRes.json().data.property.status).toBe('under_maintenance');

      const filteredRes = await app.inject({
        method: 'GET',
        url: '/api/v1/properties?status=under_maintenance&search=Annex',
        headers: { authorization: `Bearer ${ownerA.token}` },
      });
      expect(filteredRes.statusCode).toBe(200);
      expect(filteredRes.json().data.properties).toHaveLength(1);
      expect(filteredRes.json().data.properties[0].id).toBe(p2Id);

      // Operational settings for p1
      const settingsPut = await app.inject({
        method: 'PUT',
        url: `/api/v1/properties/${p1Id}/settings`,
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: {
          checkInPolicy: '10:00 AM',
          checkOutPolicy: '11:00 AM',
          receptionPhone: '+919811112222',
          emergencyContact: '+919811119999',
          visitorPolicy: 'Visitors allowed 9 AM - 7 PM in reception lounge.',
          foodAvailable: 'available',
          wifiAvailable: true,
          laundryAvailable: true,
          parkingAvailable: false,
          houseRules: 'Main gate closes at 10:30 PM.',
        },
      });
      expect(settingsPut.statusCode).toBe(200);
      expect(settingsPut.json().data.settings.foodAvailable).toBe('available');
      expect(settingsPut.json().data.settings.wifiAvailable).toBe(true);

      // Step 5: Organization financial defaults with NUMERIC(12,2) precision
      const invalidPct = await app.inject({
        method: 'PUT',
        url: '/api/v1/organization-preferences',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: {
          defaultCurrency: 'INR',
          billingFrequency: 'monthly',
          rentDueDay: 5,
          gracePeriodDays: 3,
          lateFeeType: 'percentage',
          lateFeeValue: '125.00',
          defaultSecurityDeposit: '10000.00',
          paymentRemindersEnabled: true,
          receiptDisplayName: 'GreenLeaf PG Receipts',
        },
      });
      expect(invalidPct.statusCode).toBe(400);

      const prefsPut = await app.inject({
        method: 'PUT',
        url: '/api/v1/organization-preferences',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: {
          defaultCurrency: 'INR',
          billingFrequency: 'monthly',
          rentDueDay: 5,
          gracePeriodDays: 3,
          lateFeeType: 'percentage',
          lateFeeValue: '5.50',
          defaultSecurityDeposit: '15000.00',
          paymentRemindersEnabled: true,
          receiptDisplayName: 'GreenLeaf Living',
        },
      });
      expect(prefsPut.statusCode).toBe(200);
      expect(prefsPut.json().data.preferences.lateFeeValue).toBe('5.50');
      expect(prefsPut.json().data.preferences.defaultSecurityDeposit).toBe('15000.00');

      // Onboarding progress persists across sessions
      const progressPut = await app.inject({
        method: 'PUT',
        url: '/api/v1/onboarding/progress',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: { currentStep: 6, completedSteps: [1, 2, 3, 4, 5] },
      });
      expect(progressPut.statusCode).toBe(200);
      expect(progressPut.json().data.progress.currentStep).toBe(6);

      // Re-login and verify onboarding resume state
      const relogin = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        headers: { 'x-client-type': 'mobile' },
        payload: { email: 'ownera@roomorah.in', password: 'Password123!' },
      });
      const resumedToken = relogin.json().data.tokens.accessToken as string;

      const resumedState = await app.inject({
        method: 'GET',
        url: '/api/v1/onboarding',
        headers: { authorization: `Bearer ${resumedToken}` },
      });
      expect(resumedState.statusCode).toBe(200);
      expect(resumedState.json().data.progress.currentStep).toBe(6);
      expect(resumedState.json().data.progress.isCompleted).toBe(false);
      expect(resumedState.json().data.businessProfile).not.toBeNull();
      expect(resumedState.json().data.properties).toHaveLength(2);
      expect(resumedState.json().data.organizationPreferences).not.toBeNull();

      // Complete onboarding
      const completeRes = await app.inject({
        method: 'POST',
        url: '/api/v1/onboarding/complete',
        headers: { authorization: `Bearer ${resumedToken}` },
      });
      expect(completeRes.statusCode).toBe(200);
      expect(completeRes.json().data.progress.isCompleted).toBe(true);
      expect(completeRes.json().data.progress.completedAt).toBeTruthy();

      // Add a 3rd property AFTER completing onboarding
      const p3Res = await app.inject({
        method: 'POST',
        url: '/api/v1/properties',
        headers: { authorization: `Bearer ${resumedToken}` },
        payload: {
          propertyName: 'GreenLeaf Co-ed Block',
          propertyCode: 'GL-COED-03',
          contactPerson: 'Arjun Owner',
          contactPhone: '+919811112222',
          addressLine1: '25 Anna Salai',
          city: 'Chennai',
          district: 'Chennai',
          state: 'Tamil Nadu',
          postalCode: '600002',
          accommodationType: 'co_ed',
        },
      });
      expect(p3Res.statusCode).toBe(201);

      // Cross-tenant API isolation: Owner B cannot access Owner A property or business profile
      const crossProp = await app.inject({
        method: 'GET',
        url: `/api/v1/properties/${p1Id}`,
        headers: { authorization: `Bearer ${ownerB.token}` },
      });
      expect(crossProp.statusCode).toBe(404);

      const crossSettings = await app.inject({
        method: 'GET',
        url: `/api/v1/properties/${p1Id}/settings`,
        headers: { authorization: `Bearer ${ownerB.token}` },
      });
      expect(crossSettings.statusCode).toBe(404);

      const crossProfile = await app.inject({
        method: 'GET',
        url: '/api/v1/business-profile',
        headers: { authorization: `Bearer ${ownerB.token}` },
      });
      expect(crossProfile.statusCode).toBe(200);
      expect(crossProfile.json().data.businessProfile).toBeNull();

      // Database-level RLS test under non-owner roomorah_app role
      const noContextCount = await prisma.$transaction(async (tx) => {
        await tx.$executeRawUnsafe('SET LOCAL ROLE roomorah_app');
        const rows = await tx.$queryRaw<Array<{ id: string }>>`SELECT id FROM public.properties`;
        return rows.length;
      });
      expect(noContextCount).toBe(0);

      const tenantACount = await withTenantContext(
        prisma,
        'roomorah_app',
        { userId: ownerA.userId, organizationId: ownerA.orgId },
        async (tx) => {
          const props = await tx.property.findMany();
          const profiles = await tx.businessProfile.findMany();
          const prefs = await tx.organizationPreferences.findMany();
          return { props: props.length, profiles: profiles.length, prefs: prefs.length };
        },
      );
      expect(tenantACount).toEqual({ props: 3, profiles: 1, prefs: 1 });

      const tenantBCount = await withTenantContext(
        prisma,
        'roomorah_app',
        { userId: ownerB.userId, organizationId: ownerB.orgId },
        async (tx) => {
          const props = await tx.property.findMany();
          const profiles = await tx.businessProfile.findMany();
          return { props: props.length, profiles: profiles.length };
        },
      );
      expect(tenantBCount).toEqual({ props: 1, profiles: 0 });

      // RBAC check: Receptionist can view properties, but cannot create property, update business profile, or change financial defaults
      const staff = await registerOwner('reception@roomorah.in', 'Priya Reception', 'Temp PG');
      const receptionistRole = await db.query<{ id: string }>(
        `SELECT id FROM public.roles WHERE name = 'RECEPTIONIST' AND is_system_role = true`,
      );
      await db.query(
        `INSERT INTO public.organization_memberships (organization_id, user_id, role_id, status)
         VALUES ($1, $2, $3, 'active')`,
        [ownerA.orgId, staff.userId, receptionistRole.rows[0]!.id],
      );

      const switchRes = await app.inject({
        method: 'POST',
        url: `/api/v1/organizations/${ownerA.orgId}/switch`,
        headers: { authorization: `Bearer ${staff.token}`, 'x-client-type': 'mobile' },
      });
      expect(switchRes.statusCode).toBe(200);
      const staffOrgAToken = switchRes.json().data.tokens.accessToken as string;

      // Receptionist has properties.view
      const staffListProps = await app.inject({
        method: 'GET',
        url: '/api/v1/properties',
        headers: { authorization: `Bearer ${staffOrgAToken}` },
      });
      expect(staffListProps.statusCode).toBe(200);
      expect(staffListProps.json().data.properties).toHaveLength(3);

      // Receptionist denied properties.create
      const staffCreateProp = await app.inject({
        method: 'POST',
        url: '/api/v1/properties',
        headers: { authorization: `Bearer ${staffOrgAToken}` },
        payload: {
          propertyName: 'Unauthorized PG',
          propertyCode: 'UNAUTH-01',
          contactPerson: 'Priya',
          contactPhone: '+919800001111',
          addressLine1: '1 Test St',
          city: 'Chennai',
          district: 'Chennai',
          state: 'Tamil Nadu',
          postalCode: '600001',
        },
      });
      expect(staffCreateProp.statusCode).toBe(403);

      // Receptionist denied organization_preferences.manage & business_profile.manage
      const staffEditPrefs = await app.inject({
        method: 'PUT',
        url: '/api/v1/organization-preferences',
        headers: { authorization: `Bearer ${staffOrgAToken}` },
        payload: {
          defaultCurrency: 'INR',
          billingFrequency: 'monthly',
          rentDueDay: 1,
          gracePeriodDays: 0,
          lateFeeType: 'none',
          lateFeeValue: '0',
          defaultSecurityDeposit: '5000',
          paymentRemindersEnabled: false,
          receiptDisplayName: 'Hacked PG',
        },
      });
      expect(staffEditPrefs.statusCode).toBe(403);

      const staffEditProfile = await app.inject({
        method: 'PATCH',
        url: '/api/v1/business-profile',
        headers: { authorization: `Bearer ${staffOrgAToken}` },
        payload: { displayName: 'Unauthorized Rename' },
      });
      expect(staffEditProfile.statusCode).toBe(403);
    });
  });
});
