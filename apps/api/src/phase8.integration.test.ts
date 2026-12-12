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
import {
  computeBoundedDiscountPaise,
  computeLateFeePaise,
  computeProratedRent,
  computeUtilityMeterCharge,
  daysInMonth,
  fromPaise,
  resolveBillingPeriodBounds,
  splitAmountInPaise,
  toPaise,
} from './lib/billing-math.js';
import { InMemoryEmailAdapter } from './lib/email.js';
import { withTenantContext } from './lib/prisma.js';
import { InMemoryLogoStorageAdapter } from './lib/storage.js';
import { BillingService } from './services/billing.service.js';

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

describe('Phase 8: Rent Management, Proration, Billing Engine, Utilities, Discounts, Late Fees, Ledgers, RBAC & RLS', () => {
  let db: PGlite;
  let socketServer: PGLiteSocketServer;
  let prisma: PrismaClient;
  let app: FastifyInstance;
  let billingService: BillingService;

  beforeAll(async () => {
    const port = await getAvailablePort();
    db = new PGlite();
    await db.waitReady;

    // Clean upgrade test: Phases 1..7 (0001..0037 + seed) -> Phase 8 (0038..0045 + seed)
    const migrations = loadOrderedMigrations();
    for (const m of migrations.filter((m) => m.name <= '0037_phase7_indexes_and_constraints.sql')) {
      await db.exec(m.sql);
    }
    const seedSql = readFileSync(path.resolve(process.cwd(), '../../supabase/seed.sql'), 'utf-8');
    await db.exec(seedSql);

    for (const m of migrations.filter((m) => m.name >= '0038_')) {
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
      API_PORT: '4018',
      API_VERSION: '0.1.0',
      LOG_LEVEL: 'silent',
      CORS_ORIGIN: 'http://localhost:5173',
      DATABASE_URL: databaseUrl,
      DB_APP_ROLE: 'roomorah_app',
      JWT_ACCESS_SECRET: 'test-phase8-jwt-secret-key-at-least-32-chars',
      EMAIL_PROVIDER: 'local',
      STORAGE_PROVIDER: 'memory',
      APP_PUBLIC_URL: 'http://localhost:5173',
    });

    billingService = new BillingService(prisma, env);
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

  async function registerOrgMemberWithRole(
    owner: { userId: string; orgId: string; token: string },
    email: string,
    roleName: string,
  ) {
    const other = await registerOwner(email, `${roleName} Personal PG`);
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

  it('verifies decimal-safe integer-paise arithmetic, leap-year calendar cycles, proration & utility splits', () => {
    // Classic float drift value 19.99 / 0.1 + 0.2
    expect(toPaise('19.99')).toBe(1999);
    expect(fromPaise(toPaise('0.10') + toPaise('0.20'))).toBe('0.30');

    // Leap years & month lengths
    expect(daysInMonth(2024, 2)).toBe(29);
    expect(daysInMonth(2026, 2)).toBe(28);
    expect(daysInMonth(2100, 2)).toBe(28);
    expect(daysInMonth(2026, 12)).toBe(31);

    const febLeap = resolveBillingPeriodBounds({
      year: 2024,
      month: 2,
      cycleType: 'calendar_month',
      generationDay: 1,
      dueDay: 5,
    });
    expect(febLeap).toMatchObject({
      billingPeriodKey: '2024-02',
      periodStart: '2024-02-01',
      periodEnd: '2024-02-29',
    });

    // Fixed monthly date crossing month end
    const customCycle = resolveBillingPeriodBounds({
      year: 2026,
      month: 1,
      cycleType: 'fixed_monthly_date',
      billingStartDay: 15,
      generationDay: 15,
      dueDay: 20,
    });
    expect(customCycle).toMatchObject({
      periodStart: '2026-01-15',
      periodEnd: '2026-02-14',
      generationDate: '2026-01-15',
      dueDate: '2026-01-20',
    });

    // Actual days proration (16 days out of 31 in Dec)
    const proratedActual = computeProratedRent({
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      method: 'actual_days',
      segments: [
        {
          label: 'Dec stay',
          startDate: '2026-12-16',
          endDate: '2026-12-31',
          monthlyRentPaise: 930000,
        },
      ],
    });
    expect(proratedActual.details.isProrated).toBe(true);
    expect(proratedActual.details.eligibleDays).toBe(16);
    expect(proratedActual.proratedRentPaise).toBe(480000); // 9300 * 16 / 31 = 4800.00

    // Fixed 30-day proration (15 days out of 30)
    const proratedFixed = computeProratedRent({
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      method: 'fixed_30',
      segments: [
        {
          label: 'Half month',
          startDate: '2026-12-17',
          endDate: '2026-12-31',
          monthlyRentPaise: 900000,
        },
      ],
    });
    expect(proratedFixed.proratedRentPaise).toBe(450000);

    // Exact paise splitting with remainder distribution (100.00 / 3 beds -> 33.34 + 33.33 + 33.33)
    const split = splitAmountInPaise(10000, [1, 1, 1]);
    expect(split).toEqual([3334, 3333, 3333]);
    expect(split.reduce((a, b) => a + b, 0)).toBe(10000);

    // Meter calculation
    const util = computeUtilityMeterCharge({
      previousReading: '1000.00',
      currentReading: '1125.50',
      pricePerUnit: '8.00',
    });
    expect(util.unitsConsumed).toBe('125.50');
    expect(util.totalCharge).toBe('1004.00');

    // Discount bounded calculation
    const disc = computeBoundedDiscountPaise({
      discountType: 'percentage',
      value: '25.00',
      baseAmountPaise: 100000,
      maxDiscountPercent: '15.00',
      maxDiscountAmount: '500.00',
    });
    expect(disc.exceedsPolicyCap).toBe(true);

    // Late fee calculations
    expect(
      computeLateFeePaise({
        feeType: 'daily',
        feeValue: '50.00',
        invoiceBalancePaise: 850000,
        overdueDaysBeyondGrace: 4,
        maxCapAmount: '150.00',
      }),
    ).toBe(15000);
  });

  it('executes complete Phase 8 rent configuration, utility splitting, idempotent prorated billing, transfers, PDF, adjustments, late fees, ledger, RBAC & RLS', async () => {
    const ownerA = await registerOwner('phase8.owner.a@roomorah.in', 'Velachery Alpha PG');
    const ownerB = await registerOwner('phase8.owner.b@roomorah.in', 'Madipakkam Beta PG');
    const tenantMember = await registerOrgMemberWithRole(
      ownerA,
      'phase8.tenant.role@roomorah.in',
      'TENANT',
    );
    const receptionistMember = await registerOrgMemberWithRole(
      ownerA,
      'phase8.receptionist@roomorah.in',
      'RECEPTIONIST',
    );

    // 1. Setup Property -> Building -> Floor -> Rooms (101, 102) -> Beds (B1, B2, B3)
    const propRes = await app.inject({
      method: 'POST',
      url: '/api/v1/properties',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        propertyName: 'Alpha Towers',
        propertyCode: 'ALP01',
        propertyType: 'pg_accommodation',
        contactPerson: 'Suresh',
        contactPhone: '+919876543210',
        addressLine1: '12 Velachery Main Road',
        city: 'Chennai',
        district: 'Chennai',
        state: 'Tamil Nadu',
        postalCode: '600042',
        accommodationType: 'co_ed',
      },
    });
    expect(propRes.statusCode).toBe(201);
    const propertyId = propRes.json().data.property.id as string;

    const bldRes = await app.inject({
      method: 'POST',
      url: '/api/v1/buildings',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: { propertyId, buildingName: 'Block A', buildingCode: 'BA' },
    });
    const buildingId = bldRes.json().data.building.id as string;

    const flrRes = await app.inject({
      method: 'POST',
      url: '/api/v1/floors',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: { propertyId, buildingId, floorNumber: 1, floorName: 'First Floor' },
    });
    expect(flrRes.statusCode).toBe(201);
    const floorId = flrRes.json().data.floor.id as string;

    const room101Res = await app.inject({
      method: 'POST',
      url: '/api/v1/rooms',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        propertyId,
        buildingId,
        floorId,
        roomNumber: '101',
        roomName: 'Room 101 Double',
        roomType: 'double',
        maxCapacity: 2,
        monthlyRent: '9000.00',
        securityDeposit: '15000.00',
        initialBedsCount: 2,
      },
    });
    expect(room101Res.statusCode).toBe(201);
    const room101Id = room101Res.json().data.room.id as string;
    const bed1 = room101Res.json().data.room.beds[0].id as string;
    const bed2 = room101Res.json().data.room.beds[1].id as string;

    const room102Res = await app.inject({
      method: 'POST',
      url: '/api/v1/rooms',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        propertyId,
        buildingId,
        floorId,
        roomNumber: '102',
        roomName: 'Room 102 Single',
        roomType: 'single',
        maxCapacity: 1,
        monthlyRent: '11000.00',
        securityDeposit: '20000.00',
        initialBedsCount: 1,
      },
    });
    expect(room102Res.statusCode).toBe(201);
    const bed3 = room102Res.json().data.room.beds[0].id as string;

    // 2. Register & activate 2 tenants
    const createActiveTenant = async (fullName: string, phone: string) => {
      const tRes = await app.inject({
        method: 'POST',
        url: '/api/v1/tenants',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: { fullName, phoneNumber: phone, propertyId },
      });
      expect(tRes.statusCode).toBe(201);
      const tId = tRes.json().data.tenant.id as string;
      const stRes = await app.inject({
        method: 'PATCH',
        url: `/api/v1/tenants/${tId}/status`,
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: { status: 'active', reason: 'Verified for occupancy' },
      });
      expect(stRes.statusCode).toBe(200);
      return tId;
    };

    const t1Id = await createActiveTenant('Karthik Sundaram', '+919840011223');
    const t2Id = await createActiveTenant('Ananya Krishnan', '+919840044556');

    // 3. Allocate & check-in T1 (full Dec 2026 @ 8500.00) & T2 (mid-month check-in Dec 16 @ 9300.00)
    const allocAndCheckin = async (
      tenantId: string,
      bedId: string,
      startDate: string,
      rent: string,
    ) => {
      const aRes = await app.inject({
        method: 'POST',
        url: '/api/v1/allocations',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: {
          tenantId,
          bedId,
          startDate,
          agreedMonthlyRent: rent,
          securityDeposit: '15000.00',
          initialStatus: 'confirmed',
        },
      });
      expect(aRes.statusCode).toBe(201);
      const allocId = aRes.json().data.allocation.id as string;

      const chkRes = await app.inject({
        method: 'POST',
        url: `/api/v1/allocations/${allocId}/check-in`,
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: {
          checkinAt: `${startDate}T09:00:00.000Z`,
          identityConfirmed: true,
          documentsVerified: true,
          bedAvailabilityConfirmed: true,
          roomConditionConfirmed: true,
        },
      });
      expect(chkRes.statusCode).toBe(200);
      return allocId;
    };

    const alloc1Id = await allocAndCheckin(t1Id, bed1, '2026-12-01', '8500.00');
    const alloc2Id = await allocAndCheckin(t2Id, bed2, '2026-12-16', '9300.00');

    // 4. Configure hierarchical Rent Settings (org 12% GST, max 20% discount, property override)
    // Verify existing Phase 7 allocation agreedMonthlyRent is NEVER mutated when property/room rent changes!
    const orgSetRes = await app.inject({
      method: 'PUT',
      url: '/api/v1/rent/settings',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        scopeType: 'organization',
        monthlyRent: '10000.00',
        prorationMethod: 'actual_days',
        taxRatePercent: '10.00',
        taxLabel: 'GST',
        maxDiscountPercent: '20.00',
        maxDiscountAmount: '2500.00',
        lateFeeType: 'fixed',
        lateFeeValue: '250.00',
        gracePeriodDays: 3,
        reason: 'Initial org billing baseline',
      },
    });
    expect(orgSetRes.statusCode).toBe(200);
    expect(orgSetRes.json().data.revision.newMonthlyRent).toBe('10000.00');

    const alloc1Detail = await app.inject({
      method: 'GET',
      url: `/api/v1/allocations/${alloc1Id}`,
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(alloc1Detail.json().data.allocation.agreedMonthlyRent).toBe('8500.00');

    // Upsert billing cycle
    const cycleRes = await app.inject({
      method: 'PUT',
      url: '/api/v1/billing/cycles',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        propertyId,
        cycleName: 'December 2026',
        cycleType: 'calendar_month',
        billingPeriodKey: '2026-12',
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        generationDate: '2026-12-01',
        dueDate: '2026-12-05',
      },
    });
    expect(cycleRes.statusCode).toBe(200);

    // 5. Additional charge (Food recurring for T1: 1500.00)
    const chgRes = await app.inject({
      method: 'POST',
      url: '/api/v1/billing/charges',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        propertyId,
        categoryKey: 'food',
        description: 'Veg + Non-Veg Mess Subscription',
        chargeScope: 'per_tenant',
        recurrence: 'recurring',
        amount: '1500.00',
        billingPeriodKey: '2026-12',
        tenantId: t1Id,
        allocationId: alloc1Id,
        includeInMonthlyInvoice: true,
      },
    });
    expect(chgRes.statusCode).toBe(201);

    // 6. Utility meter + readings (prevent lower reading without correction + equal split across 2 beds -> 100.00 = 50.00 + 50.00)
    const meterRes = await app.inject({
      method: 'POST',
      url: '/api/v1/utilities/meters',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        propertyId,
        roomId: room101Id,
        meterNumber: 'EB-101',
        utilityType: 'electricity',
        meterName: 'Room 101 AC Submeter',
        allocationMethod: 'equal',
        unitRate: '10.00',
      },
    });
    expect(meterRes.statusCode).toBe(201);
    const meterId = meterRes.json().data.meter.id as string;

    const firstReadingRes = await app.inject({
      method: 'POST',
      url: '/api/v1/utilities/readings',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        meterId,
        billingPeriodKey: '2026-12',
        readingDate: '2026-12-28',
        previousReading: '100.00',
        currentReading: '110.00',
      },
    });
    expect(firstReadingRes.statusCode).toBe(201);
    const readingData = firstReadingRes.json().data.reading;
    expect(readingData.unitsConsumed).toBe('10.00');
    expect(readingData.totalCharge).toBe('100.00');
    expect(readingData.allocations).toHaveLength(2);
    expect(readingData.allocations[0].shareAmount).toBe('50.00');

    // Attempt backward reading without authorized correction -> MUST block (400)
    const badReadingRes = await app.inject({
      method: 'POST',
      url: '/api/v1/utilities/readings',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        meterId,
        billingPeriodKey: '2026-12',
        readingDate: '2026-12-29',
        currentReading: '105.00',
        isCorrection: false,
      },
    });
    expect(badReadingRes.statusCode).toBe(400);

    // 7. Discount policy limit validation
    const excessiveDiscRes = await app.inject({
      method: 'POST',
      url: '/api/v1/billing/discounts',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        tenantId: t1Id,
        discountType: 'percentage',
        value: '35.00', // Exceeds maxDiscountPercent = 20.00!
        reason: 'Exceeds policy limit test',
      },
    });
    expect(excessiveDiscRes.statusCode).toBe(400);

    const validDiscRes = await app.inject({
      method: 'POST',
      url: '/api/v1/billing/discounts',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        tenantId: t1Id,
        allocationId: alloc1Id,
        discountType: 'fixed',
        value: '550.00',
        reason: 'Early move-in goodwill credit',
      },
    });
    expect(validDiscRes.statusCode).toBe(201);

    // 8. Single Invoice Generation & Idempotency (T1: 8500 rent + 1500 food + 50 electricity - 550 discount = 9500 subtotal + 10% GST 950 = 10450.00)
    const idempKey = 'single-dec-2026-t1';
    const inv1Res = await app.inject({
      method: 'POST',
      url: '/api/v1/billing/generate',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        allocationId: alloc1Id,
        billingPeriodKey: '2026-12',
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        dueDate: '2026-12-05',
        issueImmediately: false,
        idempotencyKey: idempKey,
      },
    });
    expect(inv1Res.statusCode).toBe(201);
    const inv1 = inv1Res.json().data.invoice;
    expect(inv1.baseMonthlyRent).toBe('8500.00');
    expect(inv1.proratedRent).toBe('8500.00');
    expect(inv1.additionalChargesTotal).toBe('1550.00');
    expect(inv1.discountTotal).toBe('550.00');
    expect(inv1.taxAmount).toBe('950.00');
    expect(inv1.totalAmount).toBe('10450.00');
    expect(inv1.status).toBe('draft');

    // Retry with same idempotencyKey -> returns existing invoice (200, created: false)
    const inv1DupIdemp = await app.inject({
      method: 'POST',
      url: '/api/v1/billing/generate',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        allocationId: alloc1Id,
        billingPeriodKey: '2026-12',
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        idempotencyKey: idempKey,
      },
    });
    expect(inv1DupIdemp.statusCode).toBe(200);
    expect(inv1DupIdemp.json().data.created).toBe(false);
    expect(inv1DupIdemp.json().data.invoice.id).toBe(inv1.id);

    // Retry WITHOUT idempotency key -> 409 conflict prevents duplicate period billing
    const inv1DupPeriod = await app.inject({
      method: 'POST',
      url: '/api/v1/billing/generate',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        allocationId: alloc1Id,
        billingPeriodKey: '2026-12',
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
      },
    });
    expect(inv1DupPeriod.statusCode).toBe(409);

    // Issue T1 invoice & verify PDF output
    const issueRes = await app.inject({
      method: 'POST',
      url: `/api/v1/billing/invoices/${inv1.id}/issue`,
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(issueRes.statusCode).toBe(200);
    expect(issueRes.json().data.invoice.status).toBe('overdue'); // dueDate 2026-12-05 < 2026-12-12 IST

    const pdfRes = await app.inject({
      method: 'GET',
      url: `/api/v1/billing/invoices/${inv1.id}/pdf`,
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(pdfRes.statusCode).toBe(200);
    expect(pdfRes.headers['content-type']).toBe('application/pdf');
    expect(pdfRes.body.startsWith('%PDF-1.4')).toBe(true);
    expect(pdfRes.body).toContain(inv1.invoiceNumber);

    // 9. Bulk Generation bills T2 mid-month prorated stay (9300 * 16/31 = 4800 + 50 electricity = 4850 + 485 GST = 5335.00) and skips already-billed T1!
    const bulkRes = await app.inject({
      method: 'POST',
      url: '/api/v1/billing/generate/bulk',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        propertyId,
        billingPeriodKey: '2026-12',
        periodStart: '2026-12-01',
        periodEnd: '2026-12-31',
        dueDate: '2026-12-05',
        issueImmediately: true,
      },
    });
    expect(bulkRes.statusCode).toBe(201);
    expect(bulkRes.json().data.invoicesCreated).toBe(1);
    expect(bulkRes.json().data.invoicesSkipped).toBe(1);
    const inv2 = bulkRes.json().data.invoices[0];
    expect(inv2.allocationId).toBe(alloc2Id);
    expect(inv2.proratedRent).toBe('4800.00');
    expect(inv2.additionalChargesTotal).toBe('50.00');
    expect(inv2.taxAmount).toBe('485.00');
    expect(inv2.totalAmount).toBe('5335.00');

    // Retry generation job -> skips both cleanly
    const retryRes = await app.inject({
      method: 'POST',
      url: `/api/v1/billing/jobs/${bulkRes.json().data.job.id}/retry`,
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(retryRes.statusCode).toBe(200);
    expect(retryRes.json().data.invoicesCreated).toBe(0);

    // 10. Room Transfer mid-month without double billing (Transfer T1 on 2027-01-11 -> Bed 3)
    const transferRes = await app.inject({
      method: 'POST',
      url: `/api/v1/allocations/${alloc1Id}/transfer`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        toBedId: bed3,
        effectiveDate: '2027-01-11',
        transferReason: 'Upgraded to single room',
        agreedMonthlyRent: '11000.00',
      },
    });
    expect(transferRes.statusCode).toBe(200);
    const alloc3Id = transferRes.json().data.newAllocation.id as string;

    const janBulkRes = await app.inject({
      method: 'POST',
      url: '/api/v1/billing/generate/bulk',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        propertyId,
        billingPeriodKey: '2027-01',
        periodStart: '2027-01-01',
        periodEnd: '2027-01-31',
        issueImmediately: false,
      },
    });
    expect(janBulkRes.statusCode).toBe(201);
    const janOldAllocInv = janBulkRes
      .json()
      .data.invoices.find((i: { allocationId: string }) => i.allocationId === alloc1Id);
    const janNewAllocInv = janBulkRes
      .json()
      .data.invoices.find((i: { allocationId: string }) => i.allocationId === alloc3Id);
    // Jan 1..10 (10/31) + Jan 11..31 (21/31) -> zero overlap!
    expect(janOldAllocInv.prorationDetails.eligibleDays).toBe(10);
    expect(janNewAllocInv.prorationDetails.eligibleDays).toBe(21);
    // Cancel draft Jan invoice & verify balance zeroed cleanly
    const cancelRes = await app.inject({
      method: 'POST',
      url: `/api/v1/billing/invoices/${janOldAllocInv.id}/cancel`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: { reason: 'Consolidated into manual settlement' },
    });
    expect(cancelRes.statusCode).toBe(200);
    expect(cancelRes.json().data.invoice.status).toBe('cancelled');
    expect(cancelRes.json().data.invoice.balanceDue).toBe('0.00');

    // 11. Late Fee Policy, Duplicate Prevention & Waiver + Credit Note Adjustment
    const lfRes = await app.inject({
      method: 'POST',
      url: '/api/v1/billing/late-fees',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        invoiceId: inv1.id,
        appliedForDate: '2026-12-10', // Due 2026-12-05 + 3 grace = 2026-12-08 -> overdue!
      },
    });
    expect(lfRes.statusCode).toBe(200);
    expect(lfRes.json().data.appliedCount).toBe(1);
    const lfRecordId = lfRes.json().data.records[0].id as string;

    // Duplicate late fee run for same fixed/date must NOT double-charge
    const lfDupRes = await app.inject({
      method: 'POST',
      url: '/api/v1/billing/late-fees',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: { invoiceId: inv1.id, appliedForDate: '2026-12-10' },
    });
    expect(lfDupRes.statusCode).toBe(200);
    expect(lfDupRes.json().data.appliedCount).toBe(0);

    // Waive late fee & add INR 450 credit note -> total 10450 - 450 = 10000.00
    const waiveRes = await app.inject({
      method: 'POST',
      url: `/api/v1/billing/late-fees/${lfRecordId}/waive`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: { reason: 'First-time courtesy waiver' },
    });
    expect(waiveRes.statusCode).toBe(200);
    expect(waiveRes.json().data.record.status).toBe('waived');

    const adjRes = await app.inject({
      method: 'POST',
      url: `/api/v1/billing/invoices/${inv1.id}/adjust`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        adjustmentType: 'credit_note',
        amount: '450.00',
        reason: 'Approved plumbing disruption credit note',
      },
    });
    expect(adjRes.statusCode).toBe(201);
    expect(adjRes.json().data.invoice.balanceDue).toBe('10000.00');
    expect(adjRes.json().data.invoice.proratedRent).toBe('8500.00'); // Snapshot untouched!

    // 12. Ledger, Billing Reports, Phase 4 Dashboard & Phase 6 Tenant Profile Integrations
    const ledgerRes = await app.inject({
      method: 'GET',
      url: `/api/v1/tenants/${t1Id}/ledger`,
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(ledgerRes.statusCode).toBe(200);
    expect(ledgerRes.json().data.summary.outstandingAmount).not.toBe('0.00');

    const reportRes = await app.inject({
      method: 'GET',
      url: '/api/v1/billing/reports/summary',
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(reportRes.statusCode).toBe(200);
    expect(Number(reportRes.json().data.totalRentBilled)).toBeGreaterThan(0);
    expect(reportRes.json().data.paidAmount).toBe('0.00'); // Phase 9 activates receipts!

    const dashRes = await app.inject({
      method: 'GET',
      url: '/api/v1/dashboard/overview',
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(dashRes.statusCode).toBe(200);
    expect(dashRes.json().data.financialOverview.rentModuleAvailable).toBe(true);
    expect(dashRes.json().data.billingSummary).not.toBeNull();

    const tenantDetailRes = await app.inject({
      method: 'GET',
      url: `/api/v1/tenants/${t1Id}`,
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(tenantDetailRes.statusCode).toBe(200);
    expect(tenantDetailRes.json().data.tenant.billingSummary.totalInvoices).toBeGreaterThan(0);

    // 13. Scheduler tick test executes cleanly without duplicating existing invoices
    const schedRes = await billingService.runScheduledBillingTick();
    expect(schedRes.organizationsProcessed).toBeGreaterThanOrEqual(2);

    // 14. RBAC & Cross-Tenant Isolation + PostgreSQL Forced RLS across all 16 Phase 8 tables
    const tenantBlocked = await app.inject({
      method: 'PUT',
      url: '/api/v1/rent/settings',
      headers: { authorization: `Bearer ${tenantMember.token}` },
      payload: { scopeType: 'organization', monthlyRent: '5000.00' },
    });
    expect(tenantBlocked.statusCode).toBe(403);

    const recepAdjustBlocked = await app.inject({
      method: 'POST',
      url: `/api/v1/billing/invoices/${inv1.id}/adjust`,
      headers: { authorization: `Bearer ${receptionistMember.token}` },
      payload: { adjustmentType: 'credit_note', amount: '100.00', reason: 'Unauthorized attempt' },
    });
    expect(recepAdjustBlocked.statusCode).toBe(403);

    const crossTenantInvoice = await app.inject({
      method: 'GET',
      url: `/api/v1/billing/invoices/${inv1.id}`,
      headers: { authorization: `Bearer ${ownerB.token}` },
    });
    expect(crossTenantInvoice.statusCode).toBe(404);

    // Direct DB RLS verification under `roomorah_app`
    const orgBVisibleCounts = await withTenantContext(
      prisma,
      'roomorah_app',
      { userId: ownerB.userId, organizationId: ownerB.orgId },
      async (tx) => {
        const [rs, rrh, bc, inv, ii, ia, ac, um, ur, uca, bd, lfp, lfr, tbl, igl] =
          await Promise.all([
            tx.rentSetting.count({ where: { organizationId: ownerA.orgId } }),
            tx.rentRevisionHistory.count({ where: { organizationId: ownerA.orgId } }),
            tx.billingCycle.count({ where: { organizationId: ownerA.orgId } }),
            tx.invoice.count({ where: { organizationId: ownerA.orgId } }),
            tx.invoiceItem.count({ where: { organizationId: ownerA.orgId } }),
            tx.invoiceAdjustment.count({ where: { organizationId: ownerA.orgId } }),
            tx.additionalCharge.count({ where: { organizationId: ownerA.orgId } }),
            tx.utilityMeter.count({ where: { organizationId: ownerA.orgId } }),
            tx.utilityReading.count({ where: { organizationId: ownerA.orgId } }),
            tx.utilityChargeAllocation.count({ where: { organizationId: ownerA.orgId } }),
            tx.billingDiscount.count({ where: { organizationId: ownerA.orgId } }),
            tx.lateFeePolicy.count({ where: { organizationId: ownerA.orgId } }),
            tx.lateFeeRecord.count({ where: { organizationId: ownerA.orgId } }),
            tx.tenantBillingLedger.count({ where: { organizationId: ownerA.orgId } }),
            tx.invoiceGenerationLog.count({ where: { organizationId: ownerA.orgId } }),
          ]);
        return { rs, rrh, bc, inv, ii, ia, ac, um, ur, uca, bd, lfp, lfr, tbl, igl };
      },
    );
    expect(Object.values(orgBVisibleCounts).every((count) => count === 0)).toBe(true);
  });
});
