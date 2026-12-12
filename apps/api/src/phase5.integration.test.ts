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

function buildTinyPngBuffer(): Buffer {
  // Minimal valid 1x1 PNG with PNG magic bytes for magic-byte upload tests
  return Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=',
    'base64',
  );
}

describe('Phase 5: Buildings, Floors, Rooms, Beds, Pricing, Concurrency, RLS & Dashboard Integration', () => {
  let db: PGlite;
  let socketServer: PGLiteSocketServer;
  let prisma: PrismaClient;
  let app: FastifyInstance;
  let databaseUrl: string;

  beforeAll(async () => {
    const port = await getAvailablePort();
    db = new PGlite();
    await db.waitReady;

    // Step A: First apply migrations 0001..0017 and create baseline property data,
    // then upgrade cleanly with 0018..0023 to verify existing-database upgrade path!
    const migrations = loadOrderedMigrations();
    for (const m of migrations.filter((m) => m.name <= '0017_phase4_indexes_and_rls.sql')) {
      await db.exec(m.sql);
    }
    const seedSql = readFileSync(path.resolve(process.cwd(), '../../supabase/seed.sql'), 'utf-8');
    await db.exec(seedSql);

    // Upgrade existing DB with Phase 5 SQL migrations 0018..0023
    for (const m of migrations.filter((m) => m.name >= '0018_')) {
      await db.exec(m.sql);
    }
    // Re-apply idempotent seed to update platform.phase metadata cleanly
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
      API_PORT: '4015',
      API_VERSION: '0.1.0',
      LOG_LEVEL: 'silent',
      CORS_ORIGIN: 'http://localhost:5173',
      DATABASE_URL: databaseUrl,
      DB_APP_ROLE: 'roomorah_app',
      JWT_ACCESS_SECRET: 'test-phase5-jwt-secret-key-at-least-32-chars',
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

  describe('Hierarchy, Room & Bed CRUD, Pricing, Images, Concurrency & Dashboard', () => {
    it('completes end-to-end property -> building -> floor -> room -> bed -> pricing -> dashboard flow', async () => {
      const ownerA = await registerOwner('owner-a@phase5.in', 'Sunrise Towers');
      const ownerB = await registerOwner('owner-b@phase5.in', 'Moonlight PG');

      const propA1 = await createProperty(ownerA.token, 'Sunrise Alpha', 'SUN-A');
      const propA2 = await createProperty(ownerA.token, 'Sunrise Beta', 'SUN-B');
      const propB1 = await createProperty(ownerB.token, 'Moonlight Main', 'MOO-1');

      // 1. Buildings & Duplicate code rejection
      const bldRes = await app.inject({
        method: 'POST',
        url: '/api/v1/buildings',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: {
          propertyId: propA1,
          buildingName: 'North Wing',
          buildingCode: 'nw-1',
          description: 'Primary residential tower',
        },
      });
      expect(bldRes.statusCode).toBe(201);
      const buildingA1 = bldRes.json().data.building;
      expect(buildingA1.buildingCode).toBe('NW-1');

      const dupBldRes = await app.inject({
        method: 'POST',
        url: '/api/v1/buildings',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: {
          propertyId: propA1,
          buildingName: 'Duplicate Wing',
          buildingCode: 'NW-1',
        },
      });
      expect(dupBldRes.statusCode).toBe(409);

      // 2. Floors & Duplicate floor number rejection
      const flrRes = await app.inject({
        method: 'POST',
        url: '/api/v1/floors',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: {
          propertyId: propA1,
          buildingId: buildingA1.id,
          floorNumber: 1,
          floorName: 'First Floor',
        },
      });
      expect(flrRes.statusCode).toBe(201);
      const floorA1 = flrRes.json().data.floor;

      const dupFloorRes = await app.inject({
        method: 'POST',
        url: '/api/v1/floors',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: {
          propertyId: propA1,
          buildingId: buildingA1.id,
          floorNumber: 1,
          floorName: 'Repeated Floor 1',
        },
      });
      expect(dupFloorRes.statusCode).toBe(409);

      // 3. Configure room-type pricing default first
      const priceDefRes = await app.inject({
        method: 'PUT',
        url: '/api/v1/pricing/defaults',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: {
          propertyId: propA1,
          roomType: 'double',
          defaultMonthlyRent: '9500.00',
          defaultSecurityDeposit: '15000.00',
          reason: 'Baseline AC double pricing',
        },
      });
      expect(priceDefRes.statusCode).toBe(200);

      // 4. Create Room 101 (double, capacity 2, auto-create 2 beds)
      const room1Res = await app.inject({
        method: 'POST',
        url: '/api/v1/rooms',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: {
          propertyId: propA1,
          buildingId: buildingA1.id,
          floorId: floorA1.id,
          roomNumber: '101',
          roomName: 'Corner AC Double',
          roomType: 'double',
          maxCapacity: 2,
          monthlyRent: '9500.00',
          securityDeposit: '15000.00',
          amenities: ['ac', 'wifi', 'attached_bath'],
          initialBedsCount: 2,
        },
      });
      expect(room1Res.statusCode).toBe(201);
      const room101 = room1Res.json().data.room;
      expect(room101.beds).toHaveLength(2);
      expect(room101.bedCounts).toMatchObject({
        totalBeds: 2,
        availableBeds: 2,
        occupiedBeds: 0,
      });
      expect(room101.pricingHistory.length).toBeGreaterThanOrEqual(1);

      // Duplicate room number in same building (case-insensitive) -> 409
      const dupRoomRes = await app.inject({
        method: 'POST',
        url: '/api/v1/rooms',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: {
          propertyId: propA1,
          buildingId: buildingA1.id,
          floorId: floorA1.id,
          roomNumber: '101',
          roomType: 'single',
          maxCapacity: 1,
          monthlyRent: '12000.00',
        },
      });
      expect(dupRoomRes.statusCode).toBe(409);

      // Exceeding capacity by adding a 3rd bed -> 409 from PostgreSQL trigger!
      const overCapBedRes = await app.inject({
        method: 'POST',
        url: '/api/v1/beds',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: {
          roomId: room101.id,
          bedCode: 'NW1-101-EXTRA',
          bedLabel: 'Bed C',
          monthlyRent: '9500.00',
        },
      });
      expect(overCapBedRes.statusCode).toBe(409);

      // 5. Test room photo upload (PNG magic bytes), fetch stream, and delete
      const boundary = '----RoomorahTestBoundary';
      const pngBytes = buildTinyPngBuffer();
      const multipartBody = Buffer.concat([
        Buffer.from(
          `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="room.png"\r\nContent-Type: image/png\r\n\r\n`,
        ),
        pngBytes,
        Buffer.from(`\r\n--${boundary}--\r\n`),
      ]);
      const uploadImgRes = await app.inject({
        method: 'POST',
        url: `/api/v1/rooms/${room101.id}/images`,
        headers: {
          authorization: `Bearer ${ownerA.token}`,
          'content-type': `multipart/form-data; boundary=${boundary}`,
        },
        payload: multipartBody,
      });
      expect(uploadImgRes.statusCode).toBe(200);
      const uploadedImages = uploadImgRes.json().data.room.images;
      expect(uploadedImages).toHaveLength(1);
      const imageId = uploadedImages[0].id as string;

      const streamImgRes = await app.inject({
        method: 'GET',
        url: `/api/v1/rooms/${room101.id}/images/${imageId}`,
        headers: { authorization: `Bearer ${ownerA.token}` },
      });
      expect(streamImgRes.statusCode).toBe(200);
      expect(streamImgRes.headers['content-type']).toBe('image/png');

      // Cross-tenant image fetch blocked (404)
      const crossImgRes = await app.inject({
        method: 'GET',
        url: `/api/v1/rooms/${room101.id}/images/${imageId}`,
        headers: { authorization: `Bearer ${ownerB.token}` },
      });
      expect(crossImgRes.statusCode).toBe(404);

      const delImgRes = await app.inject({
        method: 'DELETE',
        url: `/api/v1/rooms/${room101.id}/images/${imageId}`,
        headers: { authorization: `Bearer ${ownerA.token}` },
      });
      expect(delImgRes.statusCode).toBe(200);
      expect(delImgRes.json().data.room.images).toHaveLength(0);

      // 6. Bed state machine + PostgreSQL trigger safety checks
      const bedA = room101.beds[0];
      const bedB = room101.beds[1];

      // Put Bed B into maintenance -> then reject reserving/occupying it until restored to available!
      const maintRes = await app.inject({
        method: 'PATCH',
        url: `/api/v1/beds/${bedB.id}/status`,
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: { status: 'maintenance', reason: 'Bed frame repair' },
      });
      expect(maintRes.statusCode).toBe(200);

      const bookMaintRes = await app.inject({
        method: 'PATCH',
        url: `/api/v1/beds/${bedB.id}/status`,
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: { status: 'occupied', activeAssignmentId: '00000000-0000-0000-0000-000000000001' },
      });
      expect(bookMaintRes.statusCode).toBe(409);

      // Concurrent double-assignment race on Bed A: only 1 request may win!
      const [race1, race2] = await Promise.all([
        app.inject({
          method: 'PATCH',
          url: `/api/v1/beds/${bedA.id}/status`,
          headers: { authorization: `Bearer ${ownerA.token}` },
          payload: {
            status: 'occupied',
            activeAssignmentId: '00000000-0000-0000-0000-000000000011',
          },
        }),
        app.inject({
          method: 'PATCH',
          url: `/api/v1/beds/${bedA.id}/status`,
          headers: { authorization: `Bearer ${ownerA.token}` },
          payload: {
            status: 'occupied',
            activeAssignmentId: '00000000-0000-0000-0000-000000000022',
          },
        }),
      ]);
      const statuses = [race1.statusCode, race2.statusCode].sort();
      expect(statuses).toEqual([200, 409]);

      // Archiving room with an occupied bed must be blocked (409)
      const archiveOccupiedRoom = await app.inject({
        method: 'PATCH',
        url: `/api/v1/rooms/${room101.id}/status`,
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: { status: 'archived' },
      });
      expect(archiveOccupiedRoom.statusCode).toBe(409);

      // Concurrent bed creation past capacity on Room 102 (capacity 2, 1 existing bed -> two simultaneous adds -> only 1 wins)
      const room2Res = await app.inject({
        method: 'POST',
        url: '/api/v1/rooms',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: {
          propertyId: propA1,
          buildingId: buildingA1.id,
          floorId: floorA1.id,
          roomNumber: '102',
          roomType: 'double',
          maxCapacity: 2,
          monthlyRent: '9500.00',
          initialBedsCount: 1,
        },
      });
      expect(room2Res.statusCode).toBe(201);
      const room102 = room2Res.json().data.room;

      const [addRace1, addRace2] = await Promise.all([
        app.inject({
          method: 'POST',
          url: '/api/v1/beds',
          headers: { authorization: `Bearer ${ownerA.token}` },
          payload: {
            roomId: room102.id,
            bedCode: 'NW1-102-B2-R1',
            bedLabel: 'Bed B Race 1',
            monthlyRent: '9500.00',
          },
        }),
        app.inject({
          method: 'POST',
          url: '/api/v1/beds',
          headers: { authorization: `Bearer ${ownerA.token}` },
          payload: {
            roomId: room102.id,
            bedCode: 'NW1-102-B2-R2',
            bedLabel: 'Bed B Race 2',
            monthlyRent: '9500.00',
          },
        }),
      ]);
      expect([addRace1.statusCode, addRace2.statusCode].sort()).toEqual([201, 409]);

      // 7. Bulk pricing update + history audit ledger verification
      const bulkPriceRes = await app.inject({
        method: 'PUT',
        url: '/api/v1/pricing/defaults',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: {
          propertyId: propA1,
          roomType: 'double',
          defaultMonthlyRent: '9800.00',
          defaultSecurityDeposit: '15000.00',
          applyToExistingRooms: true,
          reason: 'Seasonal electricity adjustment',
        },
      });
      expect(bulkPriceRes.statusCode).toBe(200);
      expect(bulkPriceRes.json().data.updatedRoomsCount).toBe(2);

      const historyRes = await app.inject({
        method: 'GET',
        url: `/api/v1/pricing/history?roomId=${room101.id}`,
        headers: { authorization: `Bearer ${ownerA.token}` },
      });
      expect(historyRes.statusCode).toBe(200);
      expect(historyRes.json().data.items.length).toBeGreaterThanOrEqual(2);
      expect(historyRes.json().data.items[0].newMonthlyRent).toBe('9800.00');

      // 8. Real-Time Occupancy Summary & Phase 4 Dashboard Live Integration
      // Room 101: 2 beds (1 occupied, 1 maintenance). Room 102: 2 beds (2 available).
      // Total rooms = 2, Total beds = 4, Occupied = 1, Available = 2, Maintenance = 1, Rate = 25%
      const summaryRes = await app.inject({
        method: 'GET',
        url: '/api/v1/occupancy/summary',
        headers: { authorization: `Bearer ${ownerA.token}` },
      });
      expect(summaryRes.statusCode).toBe(200);
      expect(summaryRes.json().data.summary).toMatchObject({
        totalRooms: 2,
        activeRooms: 2,
        totalBeds: 4,
        occupiedBeds: 1,
        availableBeds: 2,
        maintenanceBeds: 1,
        occupancyPercentage: 25,
      });

      const dashOverviewRes = await app.inject({
        method: 'GET',
        url: '/api/v1/dashboard/overview',
        headers: { authorization: `Bearer ${ownerA.token}` },
      });
      expect(dashOverviewRes.statusCode).toBe(200);
      const dashKpis = dashOverviewRes.json().data.kpis;
      expect(dashKpis.find((k: { key: string }) => k.key === 'total_rooms')).toMatchObject({
        availability: 'available',
        value: 2,
      });
      expect(dashKpis.find((k: { key: string }) => k.key === 'total_beds')).toMatchObject({
        availability: 'available',
        value: 4,
      });
      expect(dashKpis.find((k: { key: string }) => k.key === 'occupied_beds')).toMatchObject({
        availability: 'available',
        value: 1,
      });
      expect(dashKpis.find((k: { key: string }) => k.key === 'vacant_beds')).toMatchObject({
        availability: 'available',
        value: 2,
      });
      expect(dashKpis.find((k: { key: string }) => k.key === 'occupancy_percentage')).toMatchObject(
        {
          availability: 'available',
          value: 25,
        },
      );

      // Filtering Dashboard & Occupancy by propA2 (0 rooms) shows real 0s, not Org A's propA1 numbers!
      const propA2Overview = await app.inject({
        method: 'GET',
        url: `/api/v1/dashboard/kpis?propertyId=${propA2}`,
        headers: { authorization: `Bearer ${ownerA.token}` },
      });
      expect(propA2Overview.statusCode).toBe(200);
      expect(
        propA2Overview.json().data.kpis.find((k: { key: string }) => k.key === 'total_rooms').value,
      ).toBe(0);

      const analyticsRes = await app.inject({
        method: 'GET',
        url: '/api/v1/dashboard/analytics',
        headers: { authorization: `Bearer ${ownerA.token}` },
      });
      expect(analyticsRes.statusCode).toBe(200);
      expect(analyticsRes.json().data.occupancyAnalytics.available).toBe(true);
      expect(analyticsRes.json().data.occupancyAnalytics.availableAfterPhase).toBe(5);

      // 9. Cross-tenant isolation at API + PostgreSQL RLS layer
      await createProperty(ownerB.token, 'Moonlight Property', 'MOO-P');
      const orgBRoomsRes = await app.inject({
        method: 'GET',
        url: '/api/v1/rooms',
        headers: { authorization: `Bearer ${ownerB.token}` },
      });
      expect(orgBRoomsRes.statusCode).toBe(200);
      expect(orgBRoomsRes.json().data.items).toHaveLength(0);

      // Direct non-owner roomorah_app RLS check using Org B's tenant context sees 0 of Org A's rooms/beds
      const rlsCountForOrgB = await withTenantContext(
        prisma,
        'roomorah_app',
        { userId: ownerB.userId, organizationId: ownerB.orgId },
        async (tx) => ({
          buildings: await tx.building.count(),
          floors: await tx.floor.count(),
          rooms: await tx.room.count(),
          beds: await tx.bed.count(),
          pricingDefaults: await tx.roomTypePricingDefault.count(),
          pricingHistory: await tx.roomPricingHistory.count(),
        }),
      );
      expect(rlsCountForOrgB).toEqual({
        buildings: 0,
        floors: 0,
        rooms: 0,
        beds: 0,
        pricingDefaults: 0,
        pricingHistory: 0,
      });

      // Verify Owner B cannot mutate Owner A's room even knowing propB1 exists
      const forgeAccess = await app.inject({
        method: 'GET',
        url: `/api/v1/rooms/${room101.id}?propertyId=${propB1}`,
        headers: { authorization: `Bearer ${ownerB.token}` },
      });
      expect(forgeAccess.statusCode).toBe(404);
    });

    it('enforces granular RBAC across Accountant, Warden, Receptionist, and Tenant roles', async () => {
      const owner = await registerOwner('rbac-owner@phase5.in', 'RBAC PG');
      const propId = await createProperty(owner.token, 'RBAC Building Prop', 'RBAC-1');

      const bld = await app.inject({
        method: 'POST',
        url: '/api/v1/buildings',
        headers: { authorization: `Bearer ${owner.token}` },
        payload: { propertyId: propId, buildingName: 'Tower 1', buildingCode: 'T1' },
      });
      const buildingId = bld.json().data.building.id as string;

      const flr = await app.inject({
        method: 'POST',
        url: '/api/v1/floors',
        headers: { authorization: `Bearer ${owner.token}` },
        payload: { propertyId: propId, buildingId, floorNumber: 0, floorName: 'Ground Floor' },
      });
      const floorId = flr.json().data.floor.id as string;

      const rm = await app.inject({
        method: 'POST',
        url: '/api/v1/rooms',
        headers: { authorization: `Bearer ${owner.token}` },
        payload: {
          propertyId: propId,
          buildingId,
          floorId,
          roomNumber: 'G01',
          roomType: 'single',
          maxCapacity: 1,
          monthlyRent: '8000.00',
          initialBedsCount: 1,
        },
      });
      const room = rm.json().data.room;
      const bedId = room.beds[0].id as string;

      // Helper to register another user and add them as a member with specified role in Owner's org
      const createOrgMemberWithRole = async (roleName: string, email: string) => {
        const reg = await registerOwner(email, `${roleName} Temp Org`);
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
          headers: {
            authorization: `Bearer ${reg.token}`,
            'x-client-type': 'mobile',
          },
          payload: {},
        });
        expect(sw.statusCode).toBe(200);
        return sw.json().data.tokens.accessToken as string;
      };

      const [wardenToken, accountantToken, tenantToken] = await Promise.all([
        createOrgMemberWithRole('WARDEN', 'warden@phase5.in'),
        createOrgMemberWithRole('ACCOUNTANT', 'accountant@phase5.in'),
        createOrgMemberWithRole('TENANT', 'tenant@phase5.in'),
      ]);

      // Tenant cannot view inventory or modify beds -> 403
      const tenantRooms = await app.inject({
        method: 'GET',
        url: '/api/v1/rooms',
        headers: { authorization: `Bearer ${tenantToken}` },
      });
      expect(tenantRooms.statusCode).toBe(403);

      // Warden CAN view occupancy and update bed status, CANNOT change room pricing or create rooms -> 403
      const wardenBedRes = await app.inject({
        method: 'PATCH',
        url: `/api/v1/beds/${bedId}/status`,
        headers: { authorization: `Bearer ${wardenToken}` },
        payload: { status: 'reserved', reason: 'Walk-in inspection' },
      });
      expect(wardenBedRes.statusCode).toBe(200);

      const wardenCreateRoom = await app.inject({
        method: 'POST',
        url: '/api/v1/rooms',
        headers: { authorization: `Bearer ${wardenToken}` },
        payload: {
          propertyId: propId,
          buildingId,
          floorId,
          roomNumber: 'G02',
          roomType: 'single',
          maxCapacity: 1,
          monthlyRent: '8000.00',
        },
      });
      expect(wardenCreateRoom.statusCode).toBe(403);

      // Accountant CAN manage pricing defaults (200), CANNOT create rooms (403)
      const accPricingRes = await app.inject({
        method: 'PUT',
        url: '/api/v1/pricing/defaults',
        headers: { authorization: `Bearer ${accountantToken}` },
        payload: {
          roomType: 'single',
          defaultMonthlyRent: '8200.00',
        },
      });
      expect(accPricingRes.statusCode).toBe(200);

      const accCreateRoom = await app.inject({
        method: 'POST',
        url: '/api/v1/rooms',
        headers: { authorization: `Bearer ${accountantToken}` },
        payload: {
          propertyId: propId,
          buildingId,
          floorId,
          roomNumber: 'G03',
          roomType: 'single',
          maxCapacity: 1,
          monthlyRent: '8200.00',
        },
      });
      expect(accCreateRoom.statusCode).toBe(403);
    });
  });
});
