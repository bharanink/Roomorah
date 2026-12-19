import { readdirSync, readFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { PrismaClient } from '@prisma/client';
import { ALL_SUPPORTED_LOCALES } from '@roomorah/shared-types';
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

function buildMultipartBody(
  fieldName: string,
  fileName: string,
  contentType: string,
  content: Buffer,
): { payload: Buffer; contentType: string } {
  const boundary = '----RoomorahPhase16Boundary7MA4YWxkTrZu0gW';
  const head = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="${fieldName}"; filename="${fileName}"\r\nContent-Type: ${contentType}\r\n\r\n`,
    'utf-8',
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf-8');
  return {
    payload: Buffer.concat([head, content, tail]),
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}

describe('Phase 16: Personal Emails, 20-Language Preferences & Complete PG Complaints Management', () => {
  let db: PGlite;
  let socketServer: PGLiteSocketServer;
  let prisma: PrismaClient;
  let app: FastifyInstance;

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
      maxConnections: 6,
    });
    await socketServer.start();

    const databaseUrl = `postgresql://postgres:postgres@127.0.0.1:${port}/postgres?schema=public&sslmode=disable&connection_limit=3`;
    prisma = new PrismaClient({
      datasources: { db: { url: databaseUrl } },
    });

    const env = parseEnv({
      NODE_ENV: 'test',
      API_HOST: '127.0.0.1',
      API_PORT: '4026',
      API_VERSION: '0.1.0',
      LOG_LEVEL: 'silent',
      CORS_ORIGIN: 'http://localhost:5173',
      DATABASE_URL: databaseUrl,
      DB_APP_ROLE: 'roomorah_app',
      JWT_ACCESS_SECRET: 'test-phase16-jwt-secret-key-at-least-32-chars',
      EMAIL_PROVIDER: 'local',
      STORAGE_PROVIDER: 'memory',
      RAZORPAY_MODE: 'test',
      RAZORPAY_KEY_ID: 'rzp_test_roomorah_p16',
      RAZORPAY_KEY_SECRET: 'roomorah_p16_secret_key_for_hmac_tests',
      RAZORPAY_WEBHOOK_SECRET: 'roomorah_p16_webhook_secret_hmac',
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
    await app.ready();
  }, 180_000);

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
    await socketServer.stop();
    await db.close();
  });

  async function registerOwner(email: string, orgName: string) {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/register',
      headers: { 'x-client-type': 'mobile' },
      payload: {
        fullName: `${orgName} Owner`,
        email,
        phoneNumber: '+919876543210',
        password: 'Password@123!',
        confirmPassword: 'Password@123!',
        acceptTerms: true,
        organizationName: orgName,
      },
    });
    expect(res.statusCode).toBe(201);
    const body = res.json().data;
    return {
      userId: body.user.id as string,
      orgId: body.activeWorkspace.organization.id as string,
      token: body.tokens.accessToken as string,
    };
  }

  async function registerOrgMemberWithRole(
    owner: { userId: string; orgId: string; token: string },
    email: string,
    roleName: string,
  ) {
    const other = await registerOwner(email, `${roleName} Temp PG`);
    const roleRow = await prisma.role.findFirstOrThrow({
      where: { name: roleName, isSystemRole: true },
    });
    await prisma.organizationMembership.create({
      data: {
        organizationId: owner.orgId,
        userId: other.userId,
        roleId: roleRow.id,
        status: 'active',
      },
    });
    const switchRes = await app.inject({
      method: 'POST',
      url: `/api/v1/organizations/${owner.orgId}/switch`,
      headers: { authorization: `Bearer ${other.token}`, 'x-client-type': 'mobile' },
    });
    expect(switchRes.statusCode).toBe(200);
    return {
      userId: other.userId,
      token: switchRes.json().data.tokens.accessToken as string,
    };
  }

  it('allows personal emails (gmail, outlook, yahoo), persists all 20 languages via PATCH /api/v1/auth/me, and isolates full PG Complaints lifecycle cleanly', async () => {
    const ownerA = await registerOwner('lakshmi.owner@gmail.com', 'Lakshmi Ladies PG');
    const ownerB = await registerOwner('other.owner@yahoo.com', 'Other City PG');
    const tenant1 = await registerOrgMemberWithRole(
      ownerA,
      'karthik.resident@outlook.com',
      'TENANT',
    );
    const tenant2 = await registerOrgMemberWithRole(ownerA, 'arun.resident@gmail.com', 'TENANT');

    // 1. Save every supported locale (including ar RTL, ur RTL, ja, zh, ta, hi) on PATCH /api/v1/auth/me
    for (const code of ALL_SUPPORTED_LOCALES) {
      const prefRes = await app.inject({
        method: 'PATCH',
        url: '/api/v1/auth/me',
        headers: { authorization: `Bearer ${ownerA.token}`, 'x-client-type': 'mobile' },
        payload: { preferredLanguage: code },
      });
      expect(prefRes.statusCode).toBe(200);
      expect(prefRes.json().data.user.preferredLanguage).toBe(code);
    }

    // Re-login with personal gmail and verify last saved preference + dark theme persist
    await app.inject({
      method: 'PATCH',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${ownerA.token}`, 'x-client-type': 'mobile' },
      payload: { preferredLanguage: 'ar', preferredTheme: 'dark' },
    });
    const loginRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { 'x-client-type': 'mobile' },
      payload: { email: 'lakshmi.owner@gmail.com', password: 'Password@123!' },
    });
    expect(loginRes.statusCode).toBe(200);
    expect(loginRes.json().data.user.preferredLanguage).toBe('ar');
    expect(loginRes.json().data.user.preferredTheme).toBe('dark');

    // 2. Owner A creates a property
    const propRes = await app.inject({
      method: 'POST',
      url: '/api/v1/properties',
      headers: { authorization: `Bearer ${ownerA.token}`, 'x-client-type': 'mobile' },
      payload: {
        propertyName: 'Lakshmi Main Block',
        propertyCode: 'LMB01',
        propertyType: 'pg_accommodation',
        contactPerson: 'Lakshmi',
        contactPhone: '+919840012345',
        addressLine1: '12 Anna Nagar',
        city: 'Chennai',
        district: 'Chennai',
        state: 'Tamil Nadu',
        postalCode: '600040',
        accommodationType: 'female',
      },
    });
    expect(propRes.statusCode).toBe(201);
    const propId = propRes.json().data.property.id as string;

    // 3. Tenant 1 submits complaint
    const createCmp = await app.inject({
      method: 'POST',
      url: '/api/v1/complaints',
      headers: { authorization: `Bearer ${tenant1.token}`, 'x-client-type': 'mobile' },
      payload: {
        propertyId: propId,
        category: 'water_problems',
        title: 'No hot water in Bathroom 2',
        description: 'Geyser indicator is blinking red since 6 AM today.',
        priority: 'high',
      },
    });
    expect(createCmp.statusCode).toBe(201);
    const cmp = createCmp.json().data.complaint;
    expect(cmp.status).toBe('submitted');
    expect(cmp.complaintCode).toMatch(/^CMP-/);

    // 4. Tenant 2 in same PG cannot read Tenant 1's complaint, and Owner B in another PG cannot access it
    const t2Get = await app.inject({
      method: 'GET',
      url: `/api/v1/complaints/${cmp.id}`,
      headers: { authorization: `Bearer ${tenant2.token}`, 'x-client-type': 'mobile' },
    });
    expect([403, 404]).toContain(t2Get.statusCode);

    const ownerBGet = await app.inject({
      method: 'GET',
      url: `/api/v1/complaints/${cmp.id}`,
      headers: { authorization: `Bearer ${ownerB.token}`, 'x-client-type': 'mobile' },
    });
    expect([403, 404]).toContain(ownerBGet.statusCode);

    // 5. Attachment validation: reject fake text disguised as image/png, accept valid PNG magic bytes
    const badFile = buildMultipartBody(
      'file',
      'exploit.exe',
      'image/png',
      Buffer.from('MZ_NOT_PNG_BYTES'),
    );
    const badUpload = await app.inject({
      method: 'POST',
      url: `/api/v1/complaints/${cmp.id}/attachments`,
      headers: {
        authorization: `Bearer ${tenant1.token}`,
        'x-client-type': 'mobile',
        'content-type': badFile.contentType,
      },
      payload: badFile.payload,
    });
    expect(badUpload.statusCode).toBe(400);

    const pngMagic = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44,
      0x52,
    ]);
    const validFile = buildMultipartBody('file', 'geyser.png', 'image/png', pngMagic);
    const validUpload = await app.inject({
      method: 'POST',
      url: `/api/v1/complaints/${cmp.id}/attachments`,
      headers: {
        authorization: `Bearer ${tenant1.token}`,
        'x-client-type': 'mobile',
        'content-type': validFile.contentType,
      },
      payload: validFile.payload,
    });
    expect(validUpload.statusCode).toBe(201);
    const attId = validUpload.json().data.attachment.id as string;

    const ownerDl = await app.inject({
      method: 'GET',
      url: `/api/v1/complaints/${cmp.id}/attachments/${attId}/download`,
      headers: { authorization: `Bearer ${ownerA.token}`, 'x-client-type': 'mobile' },
    });
    expect(ownerDl.statusCode).toBe(200);
    expect(Buffer.compare(ownerDl.rawPayload, pngMagic)).toBe(0);

    // 6. Dashboard overview shows complaintSummary with 1 open complaint + syncs OPEN_COMPLAINTS notification
    const dashBefore = await app.inject({
      method: 'GET',
      url: '/api/v1/dashboard/overview',
      headers: { authorization: `Bearer ${ownerA.token}`, 'x-client-type': 'mobile' },
    });
    expect(dashBefore.statusCode).toBe(200);
    expect(dashBefore.json().data.complaintSummary.openComplaintsCount).toBe(1);
    expect(
      dashBefore
        .json()
        .data.notifications.items.some(
          (n: { notificationKey: string }) => n.notificationKey === 'OPEN_COMPLAINTS',
        ),
    ).toBe(true);

    // 7. Tenant cannot resolve complaint via PATCH; Owner updates priority=urgent, status=resolved + response
    const tenantPatch = await app.inject({
      method: 'PATCH',
      url: `/api/v1/complaints/${cmp.id}`,
      headers: { authorization: `Bearer ${tenant1.token}`, 'x-client-type': 'mobile' },
      payload: { status: 'resolved' },
    });
    expect(tenantPatch.statusCode).toBe(403);

    const ownerPatch = await app.inject({
      method: 'PATCH',
      url: `/api/v1/complaints/${cmp.id}`,
      headers: { authorization: `Bearer ${ownerA.token}`, 'x-client-type': 'mobile' },
      payload: {
        status: 'resolved',
        priority: 'urgent',
        ownerResponse: 'Replaced heating coil and verified hot water flow.',
      },
    });
    expect(ownerPatch.statusCode).toBe(200);
    expect(ownerPatch.json().data.complaint.status).toBe('resolved');
    expect(ownerPatch.json().data.complaint.priority).toBe('urgent');

    // 8. Comment + Tenant Reopen (resolved -> reopened)
    const commentRes = await app.inject({
      method: 'POST',
      url: `/api/v1/complaints/${cmp.id}/comments`,
      headers: { authorization: `Bearer ${tenant1.token}`, 'x-client-type': 'mobile' },
      payload: { commentText: 'Checked tonight, still lukewarm.' },
    });
    expect(commentRes.statusCode).toBe(201);

    const reopenRes = await app.inject({
      method: 'POST',
      url: `/api/v1/complaints/${cmp.id}/reopen`,
      headers: { authorization: `Bearer ${tenant1.token}`, 'x-client-type': 'mobile' },
      payload: { reason: 'Water cools down again within 5 minutes of turning on.' },
    });
    expect(reopenRes.statusCode).toBe(200);
    const reopened = reopenRes.json().data.complaint;
    expect(reopened.status).toBe('reopened');
    expect(reopened.reopenedCount).toBe(1);
    expect(reopened.statusHistory.map((h: { newStatus: string }) => h.newStatus)).toEqual([
      'submitted',
      'resolved',
      'reopened',
    ]);
  }, 120_000);
});
