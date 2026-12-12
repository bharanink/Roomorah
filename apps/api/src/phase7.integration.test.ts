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
import { getTodayIstIsoDate } from './services/allocation.service.js';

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

function addDays(isoDay: string, delta: number): string {
  const dt = new Date(`${isoDay}T00:00:00.000Z`);
  dt.setUTCDate(dt.getUTCDate() + delta);
  return dt.toISOString().slice(0, 10);
}

describe('Phase 7: Bed Allocation, Reservations, Check-In, Check-Out, Transfers, Availability Calendar, RBAC & RLS', () => {
  let db: PGlite;
  let socketServer: PGLiteSocketServer;
  let prisma: PrismaClient;
  let app: FastifyInstance;

  beforeAll(async () => {
    const port = await getAvailablePort();
    db = new PGlite();
    await db.waitReady;

    // Clean upgrade path from Phases 1..6 (0001..0030) to Phase 7 (0031..0037)
    const migrations = loadOrderedMigrations();
    for (const m of migrations.filter((m) => m.name <= '0030_phase6_indexes_and_constraints.sql')) {
      await db.exec(m.sql);
    }
    const seedSql = readFileSync(path.resolve(process.cwd(), '../../supabase/seed.sql'), 'utf-8');
    await db.exec(seedSql);

    for (const m of migrations.filter((m) => m.name >= '0031_')) {
      await db.exec(m.sql);
    }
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
      API_PORT: '4017',
      API_VERSION: '0.1.0',
      LOG_LEVEL: 'silent',
      CORS_ORIGIN: 'http://localhost:5173',
      DATABASE_URL: databaseUrl,
      DB_APP_ROLE: 'roomorah_app',
      JWT_ACCESS_SECRET: 'test-phase7-jwt-secret-key-at-least-32-chars',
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

  async function setupPropertyAndRoom(
    token: string,
    propName: string,
    propCode: string,
    bedCount = 3,
  ) {
    const propRes = await app.inject({
      method: 'POST',
      url: '/api/v1/properties',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        propertyName: propName,
        propertyCode: propCode,
        propertyType: 'pg_accommodation',
        contactPerson: 'Manager',
        contactPhone: '+919840011223',
        addressLine1: '10 Residency Road',
        city: 'Bengaluru',
        district: 'Bengaluru Urban',
        state: 'Karnataka',
        postalCode: '560025',
        accommodationType: 'co_ed',
      },
    });
    expect(propRes.statusCode).toBe(201);
    const property = propRes.json().data.property;

    const bldRes = await app.inject({
      method: 'POST',
      url: '/api/v1/buildings',
      headers: { authorization: `Bearer ${token}` },
      payload: { propertyId: property.id, buildingName: 'Tower A', buildingCode: `${propCode}-A` },
    });
    expect(bldRes.statusCode).toBe(201);
    const building = bldRes.json().data.building;

    const flrRes = await app.inject({
      method: 'POST',
      url: '/api/v1/floors',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        propertyId: property.id,
        buildingId: building.id,
        floorNumber: 1,
        floorName: 'First Floor',
      },
    });
    expect(flrRes.statusCode).toBe(201);
    const floor = flrRes.json().data.floor;

    const roomRes = await app.inject({
      method: 'POST',
      url: '/api/v1/rooms',
      headers: { authorization: `Bearer ${token}` },
      payload: {
        propertyId: property.id,
        buildingId: building.id,
        floorId: floor.id,
        roomNumber: '101',
        roomName: 'Triple Sharing AC',
        roomType: 'triple',
        maxCapacity: bedCount,
        monthlyRent: '8500.00',
        securityDeposit: '15000.00',
        amenities: ['ac', 'wifi'],
        initialBedsCount: bedCount,
      },
    });
    expect(roomRes.statusCode).toBe(201);
    const room = roomRes.json().data.room;
    return {
      property,
      building,
      floor,
      room,
      beds: room.beds as Array<{ id: string; bedLabel: string }>,
    };
  }

  async function createTenantWithStatus(
    token: string,
    fullName: string,
    phoneNumber: string,
    propertyId: string,
    status: 'pending' | 'active' | 'blacklisted' = 'active',
  ) {
    const createRes = await app.inject({
      method: 'POST',
      url: '/api/v1/tenants',
      headers: { authorization: `Bearer ${token}` },
      payload: { fullName, phoneNumber, propertyId },
    });
    expect(createRes.statusCode).toBe(201);
    const tenant = createRes.json().data.tenant;
    if (status !== 'pending') {
      const statusRes = await app.inject({
        method: 'PATCH',
        url: `/api/v1/tenants/${tenant.id}/status`,
        headers: { authorization: `Bearer ${token}` },
        payload: {
          status,
          reason: status === 'blacklisted' ? 'Rule breach verification test' : 'KYC approved',
        },
      });
      expect(statusRes.statusCode).toBe(200);
    }
    return tenant as { id: string; tenantCode: string };
  }

  it('executes full lifecycle: eligibility, concurrent allocation race, reservations & expiry, check-in, transfer, check-out, calendar, dashboard & RLS', async () => {
    const ownerA = await registerOwner('owner-a@phase7.in', 'Amber Residency');
    const ownerB = await registerOwner('owner-b@phase7.in', 'Onyx Hostel');

    const {
      property: propA1,
      room: roomA1,
      beds: bedsA1,
    } = await setupPropertyAndRoom(ownerA.token, 'Amber Koramangala', 'AMB-K', 3);
    const { property: propA2, beds: bedsA2 } = await setupPropertyAndRoom(
      ownerA.token,
      'Amber Indiranagar',
      'AMB-I',
      2,
    );
    const { beds: bedsB } = await setupPropertyAndRoom(ownerB.token, 'Onyx HSR', 'ONX-1', 2);

    const pendingTenant = await createTenantWithStatus(
      ownerA.token,
      'Pending Resident',
      '+919840010001',
      propA1.id,
      'pending',
    );
    const activeTenant1 = await createTenantWithStatus(
      ownerA.token,
      'Vikram Menon',
      '+919840010002',
      propA1.id,
      'active',
    );
    const activeTenant2 = await createTenantWithStatus(
      ownerA.token,
      'Sneha Kapoor',
      '+919840010003',
      propA1.id,
      'active',
    );
    const activeTenant3 = await createTenantWithStatus(
      ownerA.token,
      'Arjun Verma',
      '+919840010004',
      propA1.id,
      'active',
    );

    const today = getTodayIstIsoDate();
    const start1 = today;
    const end1 = addDays(today, 30);

    // 1. Only active eligible tenants can be allocated (pending rejected with 409)
    const pendingReject = await app.inject({
      method: 'POST',
      url: '/api/v1/allocations',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        tenantId: pendingTenant.id,
        bedId: bedsA1[0]!.id,
        startDate: start1,
        agreedMonthlyRent: '8500.00',
      },
    });
    expect(pendingReject.statusCode).toBe(409);

    // 2. Concurrent allocation race on Bed 0 -> strictly ONE wins (201) & ONE fails (409)
    const [race1, race2] = await Promise.all([
      app.inject({
        method: 'POST',
        url: '/api/v1/allocations',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: {
          tenantId: activeTenant1.id,
          bedId: bedsA1[0]!.id,
          startDate: start1,
          expectedEndDate: end1,
          agreedMonthlyRent: '8200.00',
          securityDeposit: '12000.00',
        },
      }),
      app.inject({
        method: 'POST',
        url: '/api/v1/allocations',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: {
          tenantId: activeTenant2.id,
          bedId: bedsA1[0]!.id,
          startDate: start1,
          expectedEndDate: end1,
          agreedMonthlyRent: '8200.00',
        },
      }),
    ]);
    expect([race1.statusCode, race2.statusCode].sort()).toEqual([201, 409]);
    const winnerRes = race1.statusCode === 201 ? race1 : race2;
    const alloc1 = winnerRes.json().data.allocation;
    const winnerTenantId = alloc1.tenantId as string;
    const runnerUpTenantId =
      winnerTenantId === activeTenant1.id ? activeTenant2.id : activeTenant1.id;

    // Winner cannot be allocated a second bed while open allocation exists
    const dupTenantAlloc = await app.inject({
      method: 'POST',
      url: '/api/v1/allocations',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        tenantId: winnerTenantId,
        bedId: bedsA1[1]!.id,
        startDate: start1,
        agreedMonthlyRent: '8500.00',
      },
    });
    expect(dupTenantAlloc.statusCode).toBe(409);

    // Change default bed rent after allocation -> historical agreed rent stays 8200.00
    await app.inject({
      method: 'PATCH',
      url: `/api/v1/beds/${bedsA1[0]!.id}`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: { monthlyRent: '9900.00', pricingReason: 'New tariff increase' },
    });

    // 3. Check-in validation requires all 4 checklist boxes, then commits transactionally
    const badCheckin = await app.inject({
      method: 'POST',
      url: `/api/v1/allocations/${alloc1.id}/check-in`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        identityConfirmed: true,
        documentsVerified: true,
        bedAvailabilityConfirmed: true,
        roomConditionConfirmed: false,
      },
    });
    expect(badCheckin.statusCode).toBe(400);

    const checkinRes = await app.inject({
      method: 'POST',
      url: `/api/v1/allocations/${alloc1.id}/check-in`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        identityConfirmed: true,
        documentsVerified: true,
        bedAvailabilityConfirmed: true,
        roomConditionConfirmed: true,
        roomConditionNotes: 'Mattress and AC remote inspected',
        inventoryChecklist: [{ itemName: 'Main Gate Key', condition: 'good', returned: false }],
      },
    });
    expect(checkinRes.statusCode).toBe(200);
    const checkedInAlloc = checkinRes.json().data.allocation;
    expect(checkedInAlloc.status).toBe('checked_in');
    expect(checkedInAlloc.agreedMonthlyRent).toBe('8200.00');
    expect(checkedInAlloc.checkinRecord.identityConfirmed).toBe(true);

    // Verify Phase 6 Tenant profile reflects current allocation & Phase 5 room bed is occupied
    const [tenantProfileRes, roomDetailRes] = await Promise.all([
      app.inject({
        method: 'GET',
        url: `/api/v1/tenants/${winnerTenantId}`,
        headers: { authorization: `Bearer ${ownerA.token}` },
      }),
      app.inject({
        method: 'GET',
        url: `/api/v1/rooms/${roomA1.id}`,
        headers: { authorization: `Bearer ${ownerA.token}` },
      }),
    ]);
    expect(tenantProfileRes.statusCode).toBe(200);
    expect(tenantProfileRes.json().data.tenant.currentAllocation.allocationCode).toBe(
      alloc1.allocationCode,
    );
    expect(roomDetailRes.json().data.room.bedCounts.occupiedBeds).toBe(1);

    // 4. Reservations: overlap rejection against active allocation & reservation, auto-expiry, convert
    const futureResStart = addDays(end1, 5);
    const futureResExpiry = addDays(end1, 10);
    const overlapWithActive = await app.inject({
      method: 'POST',
      url: '/api/v1/reservations',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        tenantId: runnerUpTenantId,
        bedId: bedsA1[0]!.id,
        reservationStartDate: addDays(today, 2),
        expectedMoveInDate: addDays(today, 3),
        expiryDate: addDays(today, 6),
        agreedMonthlyRent: '9000.00',
      },
    });
    expect(overlapWithActive.statusCode).toBe(409);

    const resOk = await app.inject({
      method: 'POST',
      url: '/api/v1/reservations',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        tenantId: runnerUpTenantId,
        bedId: bedsA1[0]!.id,
        reservationStartDate: futureResStart,
        expectedMoveInDate: addDays(end1, 6),
        expiryDate: futureResExpiry,
        agreedMonthlyRent: '9100.00',
      },
    });
    expect(resOk.statusCode).toBe(201);
    const reservation1 = resOk.json().data.reservation;

    // Overlapping second reservation for another tenant on same bed & dates blocked (409)
    const overlapRes = await app.inject({
      method: 'POST',
      url: '/api/v1/reservations',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        tenantId: activeTenant3.id,
        bedId: bedsA1[0]!.id,
        reservationStartDate: addDays(futureResStart, 1),
        expectedMoveInDate: addDays(futureResStart, 2),
        expiryDate: addDays(futureResExpiry, 1),
        agreedMonthlyRent: '9200.00',
      },
    });
    expect(overlapRes.statusCode).toBe(409);

    // Create reservation on Bed 1 and convert it into a confirmed allocation
    const resConvertSeed = await app.inject({
      method: 'POST',
      url: '/api/v1/reservations',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        tenantId: activeTenant3.id,
        bedId: bedsA1[1]!.id,
        reservationStartDate: today,
        expectedMoveInDate: today,
        expiryDate: addDays(today, 2),
        agreedMonthlyRent: '8700.00',
        status: 'confirmed',
      },
    });
    expect(resConvertSeed.statusCode).toBe(201);

    const convertedRes = await app.inject({
      method: 'POST',
      url: `/api/v1/reservations/${resConvertSeed.json().data.reservation.id}/convert`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: { expectedEndDate: addDays(today, 60) },
    });
    expect(convertedRes.statusCode).toBe(200);
    expect(convertedRes.json().data.reservation.status).toBe('checked_in');
    expect(convertedRes.json().data.allocation.status).toBe('confirmed');

    // Cancel reservation1 with reason & verify overdue auto-expiry via backdated reservation row
    const cancelRes = await app.inject({
      method: 'POST',
      url: `/api/v1/reservations/${reservation1.id}/cancel`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: { reason: 'Resident moved to another city' },
    });
    expect(cancelRes.statusCode).toBe(200);
    expect(cancelRes.json().data.reservation.status).toBe('cancelled');

    const overdueRes = await app.inject({
      method: 'POST',
      url: '/api/v1/reservations',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        tenantId: runnerUpTenantId,
        bedId: bedsA1[2]!.id,
        reservationStartDate: addDays(today, -5),
        expectedMoveInDate: addDays(today, -4),
        expiryDate: addDays(today, -1),
        agreedMonthlyRent: '8500.00',
      },
    });
    expect(overdueRes.statusCode).toBe(201);

    // Query availability -> auto-expires yesterday's overdue reservation!
    const availAfterExpiry = await app.inject({
      method: 'GET',
      url: '/api/v1/availability',
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(availAfterExpiry.statusCode).toBe(200);
    const expiredCheck = await app.inject({
      method: 'GET',
      url: `/api/v1/reservations/${overdueRes.json().data.reservation.id}`,
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(expiredCheck.json().data.reservation.status).toBe('expired');

    // 5. Cross-property Bed Transfer within same organization (Prop A1 -> Prop A2)
    // Transferring into already-reserved Bed 1 fails (409)
    const badTransfer = await app.inject({
      method: 'POST',
      url: `/api/v1/allocations/${alloc1.id}/transfer`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        toBedId: bedsA1[1]!.id,
        effectiveDate: today,
        transferReason: 'Invalid occupied bed test',
      },
    });
    expect(badTransfer.statusCode).toBe(409);

    // Valid transfer from Prop A1 Bed 0 to Prop A2 Bed 0
    const transferRes = await app.inject({
      method: 'POST',
      url: `/api/v1/allocations/${alloc1.id}/transfer`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        toBedId: bedsA2[0]!.id,
        effectiveDate: today,
        transferReason: 'Requested Indiranagar branch near office',
        agreedMonthlyRent: '9400.00',
      },
    });
    expect(transferRes.statusCode).toBe(200);
    const transferData = transferRes.json().data;
    expect(transferData.previousAllocation.status).toBe('transferred');
    expect(transferData.previousAllocation.agreedMonthlyRent).toBe('8200.00');
    expect(transferData.newAllocation.status).toBe('checked_in');
    expect(transferData.newAllocation.propertyId).toBe(propA2.id);
    expect(transferData.newAllocation.agreedMonthlyRent).toBe('9400.00');
    expect(transferData.newAllocation.transferHistory).toHaveLength(1);

    // 6. Check-out workflow with damaged condition puts destination bed into maintenance
    const checkoutRes = await app.inject({
      method: 'POST',
      url: `/api/v1/allocations/${transferData.newAllocation.id}/check-out`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        checkoutReason: 'Relocated overseas',
        roomCondition: 'damaged',
        damageNotes: 'Wardrobe lock needs repair',
        outstandingBalanceReference: 'Settled manually pending Phase 9 ledger',
        inventoryReturnChecklist: [{ itemName: 'Main Gate Key', returned: true }],
      },
    });
    expect(checkoutRes.statusCode).toBe(200);
    const checkedOut = checkoutRes.json().data.allocation;
    expect(checkedOut.status).toBe('checked_out');
    expect(checkedOut.checkoutRecord.resultingBedStatus).toBe('maintenance');

    // Verify bed availability calendar (daily / weekly / monthly) & Owner Dashboard summary
    const [calWeekly, calMonthly, dashRes, tenantAllocsRes, propOccRes] = await Promise.all([
      app.inject({
        method: 'GET',
        url: `/api/v1/availability/calendar?view=weekly&anchorDate=${today}`,
        headers: { authorization: `Bearer ${ownerA.token}` },
      }),
      app.inject({
        method: 'GET',
        url: `/api/v1/availability/calendar?view=monthly&anchorDate=${today}`,
        headers: { authorization: `Bearer ${ownerA.token}` },
      }),
      app.inject({
        method: 'GET',
        url: '/api/v1/dashboard/overview',
        headers: { authorization: `Bearer ${ownerA.token}` },
      }),
      app.inject({
        method: 'GET',
        url: `/api/v1/tenants/${winnerTenantId}/allocations`,
        headers: { authorization: `Bearer ${ownerA.token}` },
      }),
      app.inject({
        method: 'GET',
        url: `/api/v1/properties/${propA2.id}/occupancy`,
        headers: { authorization: `Bearer ${ownerA.token}` },
      }),
    ]);
    expect(calWeekly.statusCode).toBe(200);
    expect(calWeekly.json().data.dates).toHaveLength(7);
    expect(calMonthly.statusCode).toBe(200);
    expect(calMonthly.json().data.dates).toHaveLength(30);

    expect(dashRes.statusCode).toBe(200);
    expect(dashRes.json().data.allocationSummary.recentTransfersCount).toBe(1);
    expect(dashRes.json().data.allocationSummary.maintenanceBeds).toBe(1);

    // Stay history preserves BOTH the transferred allocation & final checked-out allocation
    expect(tenantAllocsRes.statusCode).toBe(200);
    expect(tenantAllocsRes.json().data.allocations).toHaveLength(2);
    expect(tenantAllocsRes.json().data.transferHistory).toHaveLength(1);
    expect(propOccRes.statusCode).toBe(200);
    expect(propOccRes.json().data.summary.maintenanceBeds).toBe(1);

    // 7. Cross-tenant isolation: Owner B cannot access or allocate Owner A's beds/tenants/allocations
    const crossAlloc = await app.inject({
      method: 'POST',
      url: '/api/v1/allocations',
      headers: { authorization: `Bearer ${ownerB.token}` },
      payload: {
        tenantId: activeTenant2.id,
        bedId: bedsB[0]!.id,
        startDate: today,
        agreedMonthlyRent: '8000.00',
      },
    });
    expect(crossAlloc.statusCode).toBe(404);

    const crossRead = await app.inject({
      method: 'GET',
      url: `/api/v1/allocations/${alloc1.id}`,
      headers: { authorization: `Bearer ${ownerB.token}` },
    });
    expect(crossRead.statusCode).toBe(404);

    // Direct PostgreSQL RLS verification using roomorah_app role across all 6 new tables
    const rlsCounts = await withTenantContext(
      prisma,
      'roomorah_app',
      { userId: ownerB.userId, organizationId: ownerB.orgId },
      async (tx) => {
        const [a, r, ci, co, th, he] = await Promise.all([
          tx.bedAllocation.count(),
          tx.bedReservation.count(),
          tx.tenantCheckinRecord.count(),
          tx.tenantCheckoutRecord.count(),
          tx.bedTransferHistory.count(),
          tx.allocationHistory.count(),
        ]);
        return { a, r, ci, co, th, he };
      },
    );
    expect(rlsCounts).toEqual({ a: 0, r: 0, ci: 0, co: 0, th: 0, he: 0 });
  });

  it('enforces granular RBAC across Receptionist, Accountant, Maintenance Staff, and Tenant roles', async () => {
    const owner = await registerOwner('rbac-owner@phase7.in', 'RBAC Residency');
    const { property, beds } = await setupPropertyAndRoom(owner.token, 'RBAC PG', 'RB-1', 2);
    const tenantRec = await createTenantWithStatus(
      owner.token,
      'Eligible Guest',
      '+919840090001',
      property.id,
      'active',
    );

    const rolesRes = await app.inject({
      method: 'GET',
      url: `/api/v1/organizations/${owner.orgId}/roles`,
      headers: { authorization: `Bearer ${owner.token}` },
    });
    const roles = rolesRes.json().data.roles as Array<{ id: string; name: string }>;
    const roleMap = new Map(roles.map((r) => [r.name, r.id]));

    async function makeMember(email: string, roleName: string) {
      const reg = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/register',
        headers: { 'x-client-type': 'mobile' },
        payload: {
          fullName: roleName,
          email,
          phoneNumber: '+919800011223',
          password: 'Password@123!',
          confirmPassword: 'Password@123!',
          acceptTerms: true,
        },
      });
      const user = reg.json().data.user;
      const membership = await prisma.organizationMembership.create({
        data: {
          organizationId: owner.orgId,
          userId: user.id,
          roleId: roleMap.get(roleName)!,
          status: 'active',
        },
      });
      const sw = await app.inject({
        method: 'POST',
        url: `/api/v1/organizations/${owner.orgId}/switch`,
        headers: {
          authorization: `Bearer ${reg.json().data.tokens.accessToken}`,
          'x-client-type': 'mobile',
        },
        payload: {},
      });
      return { token: sw.json().data.tokens.accessToken as string, membershipId: membership.id };
    }

    const receptionist = await makeMember('rec-p7@phase7.in', 'RECEPTIONIST');
    const accountant = await makeMember('acc-p7@phase7.in', 'ACCOUNTANT');
    const maintenance = await makeMember('mnt-p7@phase7.in', 'MAINTENANCE_STAFF');
    const tenantUser = await makeMember('ten-p7@phase7.in', 'TENANT');

    // Receptionist CAN allocate & check in
    const today = getTodayIstIsoDate();
    const recAlloc = await app.inject({
      method: 'POST',
      url: '/api/v1/allocations',
      headers: { authorization: `Bearer ${receptionist.token}` },
      payload: {
        tenantId: tenantRec.id,
        bedId: beds[0]!.id,
        startDate: today,
        agreedMonthlyRent: '8500.00',
      },
    });
    expect(recAlloc.statusCode).toBe(201);
    const allocId = recAlloc.json().data.allocation.id as string;

    const recCheckin = await app.inject({
      method: 'POST',
      url: `/api/v1/allocations/${allocId}/check-in`,
      headers: { authorization: `Bearer ${receptionist.token}` },
      payload: {
        identityConfirmed: true,
        documentsVerified: true,
        bedAvailabilityConfirmed: true,
        roomConditionConfirmed: true,
      },
    });
    expect(recCheckin.statusCode).toBe(200);

    // Receptionist CANNOT check out or transfer (403 Forbidden)
    const recCheckout = await app.inject({
      method: 'POST',
      url: `/api/v1/allocations/${allocId}/check-out`,
      headers: { authorization: `Bearer ${receptionist.token}` },
      payload: { checkoutReason: 'Left', roomCondition: 'good' },
    });
    expect(recCheckout.statusCode).toBe(403);

    const recTransfer = await app.inject({
      method: 'POST',
      url: `/api/v1/allocations/${allocId}/transfer`,
      headers: { authorization: `Bearer ${receptionist.token}` },
      payload: { toBedId: beds[1]!.id, effectiveDate: today, transferReason: 'Move bed' },
    });
    expect(recTransfer.statusCode).toBe(403);

    // Accountant can view allocations (200) but CANNOT create or check in (403)
    const accList = await app.inject({
      method: 'GET',
      url: '/api/v1/allocations',
      headers: { authorization: `Bearer ${accountant.token}` },
    });
    expect(accList.statusCode).toBe(200);
    const accCreate = await app.inject({
      method: 'POST',
      url: '/api/v1/allocations',
      headers: { authorization: `Bearer ${accountant.token}` },
      payload: {
        tenantId: tenantRec.id,
        bedId: beds[1]!.id,
        startDate: today,
        agreedMonthlyRent: '8500.00',
      },
    });
    expect(accCreate.statusCode).toBe(403);

    // Maintenance Staff & Tenant denied access (403)
    expect(
      (
        await app.inject({
          method: 'GET',
          url: '/api/v1/allocations',
          headers: { authorization: `Bearer ${maintenance.token}` },
        })
      ).statusCode,
    ).toBe(403);

    expect(
      (
        await app.inject({
          method: 'GET',
          url: '/api/v1/availability/calendar',
          headers: { authorization: `Bearer ${tenantUser.token}` },
        })
      ).statusCode,
    ).toBe(403);
  });
});
