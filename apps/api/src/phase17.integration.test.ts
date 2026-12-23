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
  const boundary = '----RoomorahPhase17Boundary8MA4YWxkTrZu0gW';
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

describe('Phase 17: PG Discovery Marketplace, Live Bed Availability, Enquiries, Verified Reviews, Referrals & Admin Moderation', () => {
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
      API_PORT: '4027',
      API_VERSION: '0.1.0',
      LOG_LEVEL: 'silent',
      CORS_ORIGIN: 'http://localhost:5173',
      DATABASE_URL: databaseUrl,
      DB_APP_ROLE: 'roomorah_app',
      JWT_ACCESS_SECRET: 'test-phase17-jwt-secret-key-at-least-32-chars',
      EMAIL_PROVIDER: 'local',
      STORAGE_PROVIDER: 'memory',
      RAZORPAY_MODE: 'test',
      RAZORPAY_KEY_ID: 'rzp_test_roomorah_p17',
      RAZORPAY_KEY_SECRET: 'roomorah_p17_secret_key_for_hmac_tests',
      RAZORPAY_WEBHOOK_SECRET: 'roomorah_p17_webhook_secret_hmac',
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

  async function grantOrgRole(owner: { orgId: string }, email: string, roleName: string) {
    const acc = await registerOwner(email, `${roleName} Org`);
    const roleRow = await prisma.role.findFirstOrThrow({
      where: { name: roleName, isSystemRole: true },
    });
    await prisma.organizationMembership.create({
      data: {
        organizationId: owner.orgId,
        userId: acc.userId,
        roleId: roleRow.id,
        status: 'active',
      },
    });
    const switchRes = await app.inject({
      method: 'POST',
      url: `/api/v1/organizations/${owner.orgId}/switch`,
      headers: { authorization: `Bearer ${acc.token}`, 'x-client-type': 'mobile' },
    });
    expect(switchRes.statusCode).toBe(200);
    return {
      userId: acc.userId,
      token: switchRes.json().data.tokens.accessToken as string,
    };
  }

  it('executes end-to-end PG discovery search, publishing, photo upload, live bed availability sync, enquiries, verified reviews, referrals, admin moderation, sitemap & strict isolation', async () => {
    const ownerA = await registerOwner('omr.owner@gmail.com', 'OMR Nest PG');
    const ownerB = await registerOwner('rival.owner@yahoo.com', 'Rival Stay PG');
    const adminUser = await grantOrgRole(ownerA, 'platform.admin@roomorah.in', 'SUPER_ADMIN');
    const tenantVerified = await grantOrgRole(ownerA, 'stayed.tenant@gmail.com', 'TENANT');
    const tenantUnstayed = await grantOrgRole(ownerA, 'nonstayed.user@outlook.com', 'TENANT');

    // 1. Owner A sets up Property -> Building -> Floor -> Room -> 2 Beds
    const propRes = await app.inject({
      method: 'POST',
      url: '/api/v1/properties',
      headers: { authorization: `Bearer ${ownerA.token}`, 'x-client-type': 'mobile' },
      payload: {
        propertyName: 'OMR Executive Men PG',
        propertyCode: 'OMR01',
        propertyType: 'pg_accommodation',
        contactPerson: 'Karthik',
        contactPhone: '+919840012345',
        addressLine1: '18 Rajiv Gandhi Salai',
        city: 'Chennai',
        district: 'Chennai',
        state: 'Tamil Nadu',
        postalCode: '600097',
        accommodationType: 'male',
      },
    });
    expect(propRes.statusCode).toBe(201);
    const propId = propRes.json().data.property.id as string;

    const bldgRes = await app.inject({
      method: 'POST',
      url: '/api/v1/buildings',
      headers: { authorization: `Bearer ${ownerA.token}`, 'x-client-type': 'mobile' },
      payload: { propertyId: propId, buildingName: 'Tower A', buildingCode: 'TWR-A' },
    });
    const bldgId = bldgRes.json().data.building.id as string;

    const flRes = await app.inject({
      method: 'POST',
      url: '/api/v1/floors',
      headers: { authorization: `Bearer ${ownerA.token}`, 'x-client-type': 'mobile' },
      payload: { propertyId: propId, buildingId: bldgId, floorNumber: 1, floorName: 'Floor 1' },
    });
    const floorId = flRes.json().data.floor.id as string;

    const roomRes = await app.inject({
      method: 'POST',
      url: '/api/v1/rooms',
      headers: { authorization: `Bearer ${ownerA.token}`, 'x-client-type': 'mobile' },
      payload: {
        propertyId: propId,
        buildingId: bldgId,
        floorId,
        roomNumber: '101',
        roomType: 'double',
        maxCapacity: 2,
        monthlyRent: '8500.00',
        securityDeposit: '10000.00',
        initialBedsCount: 2,
      },
    });
    expect(roomRes.statusCode).toBe(201);
    const beds = roomRes.json().data.room.beds as Array<{ id: string }>;
    expect(beds).toHaveLength(2);

    // 2. Owner A creates draft PG Listing & uploads valid photo
    const draftRes = await app.inject({
      method: 'PUT',
      url: '/api/v1/marketplace/owner/listings',
      headers: { authorization: `Bearer ${ownerA.token}`, 'x-client-type': 'mobile' },
      payload: {
        propertyId: propId,
        title: 'OMR Nest Executive Boys PG',
        tagline: 'Walkable to OMR IT Corridor',
        description: 'Spacious double sharing rooms with hot home-cooked meals and fiber Wi-Fi.',
        pgType: 'boys',
        addressLine: '18 Rajiv Gandhi Salai, Thoraipakkam',
        locality: 'Thoraipakkam',
        city: 'Chennai',
        state: 'Tamil Nadu',
        pincode: '600097',
        landmark: 'Near TIDEL Park & OMR',
        contactName: 'Karthik',
        contactPhone: '+919840012345',
        foodIncluded: true,
        wifiAvailable: true,
        acAvailable: true,
        availableRoomTypes: ['double'],
      },
    });
    expect(draftRes.statusCode).toBe(200);
    const listing = draftRes.json().data.listing;
    expect(listing.status).toBe('draft');
    expect(listing.totalBeds).toBe(2);
    expect(listing.availableBeds).toBe(2);
    expect(listing.fullSlug).toBe('tamil-nadu/chennai/thoraipakkam/omr-nest-executive-boys-pg');

    // Draft must NOT be accessible publicly
    const draftPublic = await app.inject({
      method: 'GET',
      url: `/api/v1/marketplace/pg/${listing.fullSlug}`,
    });
    expect(draftPublic.statusCode).toBe(404);

    const pngMagic = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44,
      0x52,
    ]);
    const photoFile = buildMultipartBody('file', 'room1.png', 'image/png', pngMagic);
    const uploadPhoto = await app.inject({
      method: 'POST',
      url: `/api/v1/marketplace/owner/listings/${listing.id}/photos`,
      headers: {
        authorization: `Bearer ${ownerA.token}`,
        'x-client-type': 'mobile',
        'content-type': photoFile.contentType,
      },
      payload: photoFile.payload,
    });
    expect(uploadPhoto.statusCode).toBe(201);
    const photoId = uploadPhoto.json().data.photo.id as string;

    // Publish listing
    const pubRes = await app.inject({
      method: 'POST',
      url: `/api/v1/marketplace/owner/listings/${listing.id}/publish`,
      headers: { authorization: `Bearer ${ownerA.token}`, 'x-client-type': 'mobile' },
    });
    expect(pubRes.statusCode).toBe(200);
    expect(pubRes.json().data.listing.status).toBe('published');

    // 3. Public visitor searches & views listing detail + photo + sitemap
    const searchRes = await app.inject({
      method: 'GET',
      url: '/api/v1/marketplace/listings?city=Chennai&pgType=boys&foodIncluded=true&acAvailable=true&maxRent=10000',
    });
    expect(searchRes.statusCode).toBe(200);
    expect(searchRes.json().data.total).toBe(1);
    expect(searchRes.json().data.items[0].availableBeds).toBe(2);

    const detailRes = await app.inject({
      method: 'GET',
      url: `/api/v1/marketplace/pg/${listing.fullSlug}`,
    });
    expect(detailRes.statusCode).toBe(200);
    expect(detailRes.json().data.listing.availableBeds).toBe(2);
    // Zero internal IDs/emails leaked
    expect(detailRes.json().data.listing.organizationId).toBeUndefined();
    expect(detailRes.json().data.listing.propertyId).toBeUndefined();

    const photoFetch = await app.inject({
      method: 'GET',
      url: `/api/v1/marketplace/listings/${listing.id}/photos/${photoId}`,
    });
    expect(photoFetch.statusCode).toBe(200);
    expect(Buffer.compare(photoFetch.rawPayload, pngMagic)).toBe(0);

    const sitemapRes = await app.inject({ method: 'GET', url: '/api/v1/marketplace/sitemap' });
    expect(sitemapRes.statusCode).toBe(200);
    expect(
      sitemapRes
        .json()
        .data.entries.some((e: { urlPath: string }) => e.urlPath === `/pg/${listing.fullSlug}`),
    ).toBe(true);

    // 4. Register verified tenant -> allocate & check in -> LIVE availability syncs 2 -> 1 bed!
    const tCreate = await app.inject({
      method: 'POST',
      url: '/api/v1/tenants',
      headers: { authorization: `Bearer ${ownerA.token}`, 'x-client-type': 'mobile' },
      payload: {
        propertyId: propId,
        fullName: 'Stayed Tenant',
        phoneNumber: '+919840098400',
        email: 'stayed.tenant@gmail.com',
      },
    });
    expect(tCreate.statusCode).toBe(201);
    const tenantId = tCreate.json().data.tenant.id as string;

    const activateTenant = await app.inject({
      method: 'PATCH',
      url: `/api/v1/tenants/${tenantId}/status`,
      headers: { authorization: `Bearer ${ownerA.token}`, 'x-client-type': 'mobile' },
      payload: { status: 'active', reason: 'KYC approved' },
    });
    expect(activateTenant.statusCode).toBe(200);

    const allocCreate = await app.inject({
      method: 'POST',
      url: '/api/v1/allocations',
      headers: { authorization: `Bearer ${ownerA.token}`, 'x-client-type': 'mobile' },
      payload: {
        propertyId: propId,
        roomId: roomRes.json().data.room.id,
        bedId: beds[0]!.id,
        tenantId,
        startDate: '2026-12-19',
        agreedMonthlyRent: '8500.00',
        securityDepositRecorded: '10000.00',
      },
    });
    expect(allocCreate.statusCode).toBe(201);
    const allocId = allocCreate.json().data.allocation.id as string;

    const checkinRes = await app.inject({
      method: 'POST',
      url: `/api/v1/allocations/${allocId}/check-in`,
      headers: { authorization: `Bearer ${ownerA.token}`, 'x-client-type': 'mobile' },
      payload: {
        checkinAt: '2026-12-19T10:00:00.000Z',
        identityConfirmed: true,
        documentsVerified: true,
        bedAvailabilityConfirmed: true,
        roomConditionConfirmed: true,
      },
    });
    expect(checkinRes.statusCode).toBe(200);

    const afterCheckin = await app.inject({
      method: 'GET',
      url: `/api/v1/marketplace/pg/${listing.fullSlug}`,
    });
    expect(afterCheckin.json().data.listing.availableBeds).toBe(1);
    expect(afterCheckin.json().data.listing.occupiedBeds).toBe(1);

    // 5. Public Enquiry submission -> Owner receives -> Owner B blocked -> Owner A updates status
    const enqSubmit = await app.inject({
      method: 'POST',
      url: `/api/v1/marketplace/listings/${listing.id}/enquiries`,
      payload: {
        visitorName: 'Vikram Student',
        visitorEmail: 'vikram.student@gmail.com',
        visitorPhone: '+919840055555',
        preferredMoveInDate: '2027-01-01',
        preferredRoomType: 'double',
        occupantsCount: 1,
        message: 'Looking for a double sharing AC bed from Jan 1st.',
      },
    });
    expect(enqSubmit.statusCode).toBe(201);
    const enquiryCode = enqSubmit.json().data.enquiryCode as string;
    expect(enquiryCode).toMatch(/^ENQ-/);

    const ownerEnqList = await app.inject({
      method: 'GET',
      url: '/api/v1/marketplace/owner/enquiries',
      headers: { authorization: `Bearer ${ownerA.token}`, 'x-client-type': 'mobile' },
    });
    expect(ownerEnqList.statusCode).toBe(200);
    expect(ownerEnqList.json().data.items).toHaveLength(1);
    const enqId = ownerEnqList.json().data.items[0].id as string;

    const ownerBEnq = await app.inject({
      method: 'PATCH',
      url: `/api/v1/marketplace/owner/enquiries/${enqId}`,
      headers: { authorization: `Bearer ${ownerB.token}`, 'x-client-type': 'mobile' },
      payload: { status: 'contacted' },
    });
    expect([403, 404]).toContain(ownerBEnq.statusCode);

    const ownerUpdateEnq = await app.inject({
      method: 'PATCH',
      url: `/api/v1/marketplace/owner/enquiries/${enqId}`,
      headers: { authorization: `Bearer ${ownerA.token}`, 'x-client-type': 'mobile' },
      payload: { status: 'visit_scheduled', followUpNotes: 'Scheduled Saturday 4 PM tour' },
    });
    expect(ownerUpdateEnq.statusCode).toBe(200);
    expect(ownerUpdateEnq.json().data.enquiry.status).toBe('visit_scheduled');

    // 6. Verified Tenant Reviews & Moderation
    const ownerFakeReview = await app.inject({
      method: 'POST',
      url: `/api/v1/marketplace/listings/${listing.id}/reviews`,
      headers: { authorization: `Bearer ${ownerA.token}`, 'x-client-type': 'mobile' },
      payload: {
        rating: 5,
        title: 'Best PG',
        commentText: 'I am owner writing fake 5 star review',
      },
    });
    expect(ownerFakeReview.statusCode).toBe(403);

    const unstayedReview = await app.inject({
      method: 'POST',
      url: `/api/v1/marketplace/listings/${listing.id}/reviews`,
      headers: { authorization: `Bearer ${tenantUnstayed.token}`, 'x-client-type': 'mobile' },
      payload: {
        rating: 5,
        title: 'Never stayed',
        commentText: 'Trying to review without staying',
      },
    });
    expect(unstayedReview.statusCode).toBe(403);

    const verifiedReviewRes = await app.inject({
      method: 'POST',
      url: `/api/v1/marketplace/listings/${listing.id}/reviews`,
      headers: { authorization: `Bearer ${tenantVerified.token}`, 'x-client-type': 'mobile' },
      payload: {
        rating: 5,
        title: 'Clean rooms and prompt Wi-Fi',
        commentText: 'Stayed here for 6 months, hygienic meals and fast grievance redressal.',
      },
    });
    expect(verifiedReviewRes.statusCode).toBe(201);
    const reviewId = verifiedReviewRes.json().data.review.id as string;
    expect(verifiedReviewRes.json().data.review.status).toBe('pending_moderation');

    // Non-admin Owner cannot moderate reviews
    const ownerAdminAttempt = await app.inject({
      method: 'POST',
      url: `/api/v1/marketplace/admin/reviews/${reviewId}/moderate`,
      headers: { authorization: `Bearer ${ownerA.token}`, 'x-client-type': 'mobile' },
      payload: { action: 'approve' },
    });
    expect(ownerAdminAttempt.statusCode).toBe(403);

    // SUPER_ADMIN approves review -> visible publicly & updates rating
    const adminModRev = await app.inject({
      method: 'POST',
      url: `/api/v1/marketplace/admin/reviews/${reviewId}/moderate`,
      headers: { authorization: `Bearer ${adminUser.token}`, 'x-client-type': 'mobile' },
      payload: { action: 'approve', note: 'Verified residency stay confirmed' },
    });
    expect(adminModRev.statusCode).toBe(200);
    expect(adminModRev.json().data.review.status).toBe('published');

    const withReview = await app.inject({
      method: 'GET',
      url: `/api/v1/marketplace/pg/${listing.fullSlug}`,
    });
    expect(withReview.json().data.listing.reviewCount).toBe(1);
    expect(withReview.json().data.listing.averageRating).toBe(5);

    // 7. Referral Lifecycle (invited -> registered)
    const refInvite = await app.inject({
      method: 'POST',
      url: '/api/v1/marketplace/owner/referrals',
      headers: { authorization: `Bearer ${ownerA.token}`, 'x-client-type': 'mobile' },
      payload: { referredName: 'Referred Friend', referredEmail: 'referred.pg@gmail.com' },
    });
    expect(refInvite.statusCode).toBe(201);
    await registerOwner('referred.pg@gmail.com', 'Referred PG Home');
    const refList = await app.inject({
      method: 'GET',
      url: '/api/v1/marketplace/owner/referrals',
      headers: { authorization: `Bearer ${ownerA.token}`, 'x-client-type': 'mobile' },
    });
    expect(refList.json().data.referrals[0].status).toBe('registered');

    // 8. Admin Suspends Listing -> Hidden from Public -> Reinstate
    const suspendRes = await app.inject({
      method: 'POST',
      url: `/api/v1/marketplace/admin/listings/${listing.id}/moderate`,
      headers: { authorization: `Bearer ${adminUser.token}`, 'x-client-type': 'mobile' },
      payload: { action: 'suspend', reason: 'Verification check' },
    });
    expect(suspendRes.statusCode).toBe(200);
    const hiddenCheck = await app.inject({
      method: 'GET',
      url: `/api/v1/marketplace/pg/${listing.fullSlug}`,
    });
    expect(hiddenCheck.statusCode).toBe(404);
  }, 120_000);
});
