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

function buildTinyPdfBuffer(): Buffer {
  return Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF\n', 'ascii');
}

function buildTinyPngBuffer(): Buffer {
  return Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  );
}

describe('Phase 6: Tenant Registration, Directory, Private Documents, Signed URLs, Notes, Exports, RBAC & RLS', () => {
  let db: PGlite;
  let socketServer: PGLiteSocketServer;
  let prisma: PrismaClient;
  let app: FastifyInstance;
  let databaseUrl: string;

  beforeAll(async () => {
    const port = await getAvailablePort();
    db = new PGlite();
    await db.waitReady;

    // Step 1: Apply Phases 1..5 (0001..0023), then cleanly upgrade to Phase 6 (0024..0030)
    const migrations = loadOrderedMigrations();
    for (const m of migrations.filter((m) => m.name <= '0023_phase5_rbac_and_indexes.sql')) {
      await db.exec(m.sql);
    }
    const seedSql = readFileSync(path.resolve(process.cwd(), '../../supabase/seed.sql'), 'utf-8');
    await db.exec(seedSql);

    for (const m of migrations.filter((m) => m.name >= '0024_')) {
      await db.exec(m.sql);
    }
    await db.exec(seedSql);

    socketServer = new PGLiteSocketServer({
      db,
      host: '127.0.0.1',
      port,
      maxConnections: 5,
    });
    await socketServer.start();

    databaseUrl = `postgresql://postgres:postgres@127.0.0.1:${port}/postgres?schema=public&sslmode=disable&connection_limit=2`;
    prisma = new PrismaClient({
      datasources: { db: { url: databaseUrl } },
    });

    const env = parseEnv({
      NODE_ENV: 'test',
      API_HOST: '127.0.0.1',
      API_PORT: '4016',
      API_VERSION: '0.1.0',
      LOG_LEVEL: 'silent',
      CORS_ORIGIN: 'http://localhost:5173',
      DATABASE_URL: databaseUrl,
      DB_APP_ROLE: 'roomorah_app',
      JWT_ACCESS_SECRET: 'test-phase6-jwt-secret-key-at-least-32-chars',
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
    await app.ready();
  });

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

  async function createProperty(token: string, name: string, code: string) {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/properties',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        propertyName: name,
        propertyCode: code,
        propertyType: 'pg_accommodation',
        contactPerson: 'Manager',
        contactPhone: '+919840011223',
        addressLine1: '10 Anna Salai',
        city: 'Chennai',
        district: 'Chennai',
        state: 'Tamil Nadu',
        postalCode: '600002',
        accommodationType: 'co_ed',
      },
    });
    expect(res.statusCode).toBe(201);
    return res.json().data.property.id as string;
  }

  function buildMultipartPayload(
    fileField: { filename: string; mimeType: string; bytes: Buffer },
    fields?: Record<string, string>,
  ) {
    const boundary = '----RoomorahPhase6Boundary';
    const chunks: Buffer[] = [];
    if (fields) {
      for (const [key, value] of Object.entries(fields)) {
        chunks.push(
          Buffer.from(
            `--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${value}\r\n`,
          ),
        );
      }
    }
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${fileField.filename}"\r\nContent-Type: ${fileField.mimeType}\r\n\r\n`,
      ),
    );
    chunks.push(fileField.bytes);
    chunks.push(Buffer.from(`\r\n--${boundary}--\r\n`));
    return {
      contentType: `multipart/form-data; boundary=${boundary}`,
      payload: Buffer.concat(chunks),
    };
  }

  it('registers tenants, blocks duplicates, uploads/verifies/replaces/signed-downloads private documents, manages notes/status, exports CSV & PDF, integrates dashboard & enforces RLS', async () => {
    const ownerA = await registerOwner('owner-a@phase6.in', 'Emerald Residency');
    const ownerB = await registerOwner('owner-b@phase6.in', 'Sapphire PG');

    const propA1 = await createProperty(ownerA.token, 'Emerald Tower', 'EMR-1');
    const propA2 = await createProperty(ownerA.token, 'Emerald Annex', 'EMR-2');

    // 1. Register tenant (starts pending with no bed allocation)
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/v1/tenants',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        propertyId: propA1,
        fullName: 'Karthik Subramanian',
        dateOfBirth: '1999-05-14',
        gender: 'male',
        phoneNumber: '+919840055511',
        email: 'Karthik@Example.IN',
        currentAddress: 'Velachery, Chennai',
        permanentAddress: 'Madurai, Tamil Nadu',
        occupation: 'Software Engineer',
        organizationOrCollege: 'Roomorah Tech Pvt Ltd',
        designationOrCourse: 'Senior Developer',
        customFields: { foodPreference: 'Vegetarian', vehicleNumber: 'TN09AB1234' },
        emergencyContacts: [
          {
            contactName: 'Ramesh Subramanian',
            relationship: 'Father',
            phoneNumber: '+919840055522',
          },
        ],
        guardians: [
          {
            guardianName: 'Lakshmi Ramesh',
            relationship: 'Mother',
            phoneNumber: '+919840055533',
          },
        ],
      },
    });
    expect(createRes.statusCode).toBe(201);
    const tenant1 = createRes.json().data.tenant;
    expect(tenant1.tenantCode).toMatch(/^TEN-\d{4}-\d{4}-/);
    expect(tenant1.status).toBe('pending');
    expect(tenant1.currentAllocation).toBeNull();
    expect(tenant1.emergencyContacts).toHaveLength(1);
    expect(tenant1.guardians).toHaveLength(1);
    expect(tenant1.statusHistory).toHaveLength(1);

    // 2. Duplicate phone or duplicate normalized email inside same org blocked (409 Conflict)
    const dupPhoneRes = await app.inject({
      method: 'POST',
      url: '/api/v1/tenants',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        fullName: 'Another Person',
        phoneNumber: '+919840055511',
      },
    });
    expect(dupPhoneRes.statusCode).toBe(409);

    const dupEmailRes = await app.inject({
      method: 'POST',
      url: '/api/v1/tenants',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        fullName: 'Duplicate Email User',
        phoneNumber: '+919840066611',
        email: 'karthik@example.in',
      },
    });
    expect(dupEmailRes.statusCode).toBe(409);

    // Second tenant for search, filter & CSV formula-injection test
    const createRes2 = await app.inject({
      method: 'POST',
      url: '/api/v1/tenants',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        propertyId: propA2,
        fullName: '=SUM(1+1) Injection Check',
        phoneNumber: '+919840077711',
        email: 'ananya@example.in',
        occupation: 'Student',
        organizationOrCollege: 'IIT Madras',
      },
    });
    expect(createRes2.statusCode).toBe(201);
    const tenant2Id = createRes2.json().data.tenant.id as string;

    // 3. Profile photo upload, stream & delete
    const photoMultipart = buildMultipartPayload({
      filename: 'profile.png',
      mimeType: 'image/png',
      bytes: buildTinyPngBuffer(),
    });
    const upPhoto = await app.inject({
      method: 'POST',
      url: `/api/v1/tenants/${tenant1.id}/photo`,
      headers: {
        authorization: `Bearer ${ownerA.token}`,
        'content-type': photoMultipart.contentType,
      },
      payload: photoMultipart.payload,
    });
    expect(upPhoto.statusCode).toBe(200);
    expect(upPhoto.json().data.tenant.hasPhoto).toBe(true);

    const getPhoto = await app.inject({
      method: 'GET',
      url: `/api/v1/tenants/${tenant1.id}/photo`,
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(getPhoto.statusCode).toBe(200);
    expect(getPhoto.headers['content-type']).toBe('image/png');

    // 4. Reject invalid executable/text pretending to be PDF
    const badDoc = buildMultipartPayload(
      { filename: 'evil.pdf', mimeType: 'application/pdf', bytes: Buffer.from('MZ_NOT_A_PDF') },
      { documentType: 'aadhaar', documentLabel: 'Aadhaar Front' },
    );
    const badDocRes = await app.inject({
      method: 'POST',
      url: `/api/v1/tenants/${tenant1.id}/documents`,
      headers: { authorization: `Bearer ${ownerA.token}`, 'content-type': badDoc.contentType },
      payload: badDoc.payload,
    });
    expect(badDocRes.statusCode).toBe(400);

    // Upload valid PDF document, verify it, replace it, generate signed URL & test signed token auth
    const goodDoc = buildMultipartPayload(
      { filename: 'aadhaar.pdf', mimeType: 'application/pdf', bytes: buildTinyPdfBuffer() },
      { documentType: 'aadhaar', documentLabel: 'Masked Aadhaar Copy', expiryDate: '2030-01-01' },
    );
    const doc1Res = await app.inject({
      method: 'POST',
      url: `/api/v1/tenants/${tenant1.id}/documents`,
      headers: { authorization: `Bearer ${ownerA.token}`, 'content-type': goodDoc.contentType },
      payload: goodDoc.payload,
    });
    expect(doc1Res.statusCode).toBe(201);
    const doc1 = doc1Res.json().data.document;

    const verifyRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/tenants/${tenant1.id}/documents/${doc1.id}/verify`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: { verificationStatus: 'verified', verificationNotes: 'Verified against original' },
    });
    expect(verifyRes.statusCode).toBe(200);
    expect(verifyRes.json().data.document.verificationStatus).toBe('verified');
    expect(verifyRes.json().data.document.verifiedAt).toBeTruthy();

    // Replace document cleanly (old archived + linked to replacement)
    const replaceUpload = buildMultipartPayload(
      { filename: 'passport.png', mimeType: 'image/png', bytes: buildTinyPngBuffer() },
      { documentType: 'passport', documentLabel: 'Passport Bio Page' },
    );
    const doc2Res = await app.inject({
      method: 'POST',
      url: `/api/v1/tenants/${tenant1.id}/documents/${doc1.id}/replace`,
      headers: {
        authorization: `Bearer ${ownerA.token}`,
        'content-type': replaceUpload.contentType,
      },
      payload: replaceUpload.payload,
    });
    expect(doc2Res.statusCode).toBe(201);
    const doc2 = doc2Res.json().data.document;

    const activeDocs = await app.inject({
      method: 'GET',
      url: `/api/v1/tenants/${tenant1.id}/documents`,
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(activeDocs.json().data.documents).toHaveLength(1);
    expect(activeDocs.json().data.documents[0].id).toBe(doc2.id);

    // Issue HMAC signed URL -> valid token streams private bytes; tampered/public request fails 401
    const signedRes = await app.inject({
      method: 'POST',
      url: `/api/v1/tenants/${tenant1.id}/documents/${doc2.id}/signed-url`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {},
    });
    expect(signedRes.statusCode).toBe(200);
    const signedUrl = signedRes.json().data.signedUrl as string;
    const urlObj = new URL(signedUrl);

    const downloadViaToken = await app.inject({
      method: 'GET',
      url: `${urlObj.pathname}${urlObj.search}`,
    });
    expect(downloadViaToken.statusCode).toBe(200);
    expect(downloadViaToken.headers['cache-control']).toBe('private, no-store');

    const unauthDownload = await app.inject({
      method: 'GET',
      url: urlObj.pathname,
    });
    expect(unauthDownload.statusCode).toBe(401);

    const tamperedDownload = await app.inject({
      method: 'GET',
      url: `${urlObj.pathname}?token=invalid.tampered`,
    });
    expect(tamperedDownload.statusCode).toBe(401);

    // 5. Private notes CRUD
    const noteRes = await app.inject({
      method: 'POST',
      url: `/api/v1/tenants/${tenant1.id}/notes`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: { content: 'Prefers vegetarian mess plan' },
    });
    expect(noteRes.statusCode).toBe(201);
    const noteId = noteRes.json().data.note.id as string;

    const notePatch = await app.inject({
      method: 'PATCH',
      url: `/api/v1/tenants/${tenant1.id}/notes/${noteId}`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: { content: 'Prefers South Indian vegetarian mess plan' },
    });
    expect(notePatch.statusCode).toBe(200);
    expect(notePatch.json().data.note.content).toContain('South Indian');

    // 6. Status governance: blacklist requires reason (>=5 chars); activating logs history
    const blacklistNoReason = await app.inject({
      method: 'PATCH',
      url: `/api/v1/tenants/${tenant1.id}/status`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: { status: 'blacklisted' },
    });
    expect(blacklistNoReason.statusCode).toBe(400);

    const activateRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/tenants/${tenant1.id}/status`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: { status: 'active', reason: 'Verified background and KYC documents' },
    });
    expect(activateRes.statusCode).toBe(200);

    const blacklistT2 = await app.inject({
      method: 'PATCH',
      url: `/api/v1/tenants/${tenant2Id}/status`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: { status: 'blacklisted', reason: 'Confirmed fraudulent documentation submitted' },
    });
    expect(blacklistT2.statusCode).toBe(200);

    const histRes = await app.inject({
      method: 'GET',
      url: `/api/v1/tenants/${tenant1.id}/history`,
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(histRes.statusCode).toBe(200);
    expect(histRes.json().data.statusHistory.length).toBeGreaterThanOrEqual(2);
    expect(histRes.json().data.stayHistory).toEqual([]);

    // 7. Search, Filter, CSV & PDF Exports
    const searchByCode = await app.inject({
      method: 'GET',
      url: `/api/v1/tenants?search=${encodeURIComponent(tenant1.tenantCode)}`,
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(searchByCode.statusCode).toBe(200);
    expect(searchByCode.json().data.items).toHaveLength(1);
    expect(searchByCode.json().data.items[0].id).toBe(tenant1.id);

    const csvRes = await app.inject({
      method: 'GET',
      url: '/api/v1/tenants/export?format=csv',
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(csvRes.statusCode).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    // Formula injection must be neutralized with leading single quote!
    expect(csvRes.body).toContain("'=SUM(1+1) Injection Check");

    const pdfRes = await app.inject({
      method: 'GET',
      url: '/api/v1/tenants/export?format=pdf',
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(pdfRes.statusCode).toBe(200);
    expect(pdfRes.headers['content-type']).toBe('application/pdf');
    expect(pdfRes.rawPayload.subarray(0, 5).toString('ascii')).toBe('%PDF-');

    // 8. Owner Dashboard Phase 4 integration reflects live tenantSummary
    const dashRes = await app.inject({
      method: 'GET',
      url: '/api/v1/dashboard/overview',
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(dashRes.statusCode).toBe(200);
    expect(dashRes.json().data.tenantSummary).toMatchObject({
      totalTenants: 2,
      activeTenants: 1,
      blacklistedTenants: 1,
      pendingTenants: 0,
    });

    // 9. Cross-tenant isolation (API + roomorah_app PostgreSQL RLS)
    const orgBList = await app.inject({
      method: 'GET',
      url: '/api/v1/tenants',
      headers: { authorization: `Bearer ${ownerB.token}` },
    });
    expect(orgBList.statusCode).toBe(200);
    expect(orgBList.json().data.items).toHaveLength(0);

    const orgBGet = await app.inject({
      method: 'GET',
      url: `/api/v1/tenants/${tenant1.id}`,
      headers: { authorization: `Bearer ${ownerB.token}` },
    });
    expect(orgBGet.statusCode).toBe(404);

    const rlsOrgBCounts = await withTenantContext(
      prisma,
      'roomorah_app',
      { userId: ownerB.userId, organizationId: ownerB.orgId },
      async (tx) => ({
        tenants: await tx.tenant.count(),
        contacts: await tx.tenantEmergencyContact.count(),
        guardians: await tx.tenantGuardian.count(),
        documents: await tx.tenantDocument.count(),
        notes: await tx.tenantNote.count(),
        history: await tx.tenantStatusHistory.count(),
      }),
    );
    expect(rlsOrgBCounts).toEqual({
      tenants: 0,
      contacts: 0,
      guardians: 0,
      documents: 0,
      notes: 0,
      history: 0,
    });
  });

  it('enforces granular RBAC across Receptionist, Accountant, Maintenance Staff, and Tenant roles', async () => {
    const owner = await registerOwner('rbac-owner@phase6.in', 'RBAC Residency');

    const createMemberToken = async (roleName: string, email: string) => {
      const reg = await registerOwner(email, `${roleName} Org`);
      await prisma.$transaction(async (tx) => {
        const role = await tx.role.findFirstOrThrow({
          where: { name: roleName, isSystemRole: true },
        });
        await tx.organizationMembership.create({
          data: {
            organizationId: owner.orgId,
            userId: reg.userId,
            roleId: role.id,
            status: 'active',
          },
        });
      });
      const sw = await app.inject({
        method: 'POST',
        url: `/api/v1/organizations/${owner.orgId}/switch`,
        headers: { authorization: `Bearer ${reg.token}`, 'x-client-type': 'mobile' },
        payload: {},
      });
      return sw.json().data.tokens.accessToken as string;
    };

    const [receptionistToken, accountantToken, maintenanceToken, tenantToken] = await Promise.all([
      createMemberToken('RECEPTIONIST', 'rec@phase6.in'),
      createMemberToken('ACCOUNTANT', 'acc@phase6.in'),
      createMemberToken('MAINTENANCE_STAFF', 'mnt@phase6.in'),
      createMemberToken('TENANT', 'ten@phase6.in'),
    ]);

    // Receptionist CAN register tenant & add notes, CANNOT blacklist/archive
    const recCreate = await app.inject({
      method: 'POST',
      url: '/api/v1/tenants',
      headers: { authorization: `Bearer ${receptionistToken}` },
      payload: { fullName: 'Priya Nair', phoneNumber: '+919840099111' },
    });
    expect(recCreate.statusCode).toBe(201);
    const tenantId = recCreate.json().data.tenant.id as string;

    const recBlacklist = await app.inject({
      method: 'PATCH',
      url: `/api/v1/tenants/${tenantId}/status`,
      headers: { authorization: `Bearer ${receptionistToken}` },
      payload: { status: 'blacklisted', reason: 'Attempt without authority' },
    });
    expect(recBlacklist.statusCode).toBe(403);

    // Accountant CAN export (200), CANNOT register or create notes (403)
    const accExport = await app.inject({
      method: 'GET',
      url: '/api/v1/tenants/export?format=csv',
      headers: { authorization: `Bearer ${accountantToken}` },
    });
    expect(accExport.statusCode).toBe(200);

    const accNote = await app.inject({
      method: 'POST',
      url: `/api/v1/tenants/${tenantId}/notes`,
      headers: { authorization: `Bearer ${accountantToken}` },
      payload: { content: 'Unauthorized financial note attempt' },
    });
    expect(accNote.statusCode).toBe(403);

    // Maintenance Staff & Tenant CANNOT view directory -> 403
    const mntList = await app.inject({
      method: 'GET',
      url: '/api/v1/tenants',
      headers: { authorization: `Bearer ${maintenanceToken}` },
    });
    expect(mntList.statusCode).toBe(403);

    const tenList = await app.inject({
      method: 'GET',
      url: '/api/v1/tenants',
      headers: { authorization: `Bearer ${tenantToken}` },
    });
    expect(tenList.statusCode).toBe(403);
  });
});
