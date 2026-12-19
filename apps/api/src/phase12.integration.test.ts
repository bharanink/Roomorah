import { readdirSync, readFileSync } from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { Prisma, PrismaClient } from '@prisma/client';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { parseEnv } from './config/env.js';
import { InMemoryEmailAdapter } from './lib/email.js';
import { withTenantContext } from './lib/prisma.js';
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

function getIstTodayIso(): string {
  const istMs = Date.now() + 330 * 60_000;
  return new Date(istMs).toISOString().slice(0, 10);
}

describe('Phase 12: Reports, Analytics & Business Intelligence (Views, RBAC, Property Scoping, Exports & Performance)', () => {
  let db: PGlite;
  let socketServer: PGLiteSocketServer;
  let prisma: PrismaClient;
  let app: FastifyInstance;

  beforeAll(async () => {
    const port = await getAvailablePort();
    db = new PGlite();
    await db.waitReady;

    // Clean upgrade path: Phases 1..11 (0001..0071 + seed) -> Phase 12 (0072..0073 + seed)
    const migrations = loadOrderedMigrations();
    for (const m of migrations.filter(
      (m) => m.name <= '0071_phase11_indexes_constraints_notifications.sql',
    )) {
      await db.exec(m.sql);
    }
    const seedSql = readFileSync(path.resolve(process.cwd(), '../../supabase/seed.sql'), 'utf-8');
    await db.exec(seedSql);

    for (const m of migrations.filter((m) => m.name >= '0072_')) {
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
      API_PORT: '4022',
      API_VERSION: '0.1.0',
      LOG_LEVEL: 'silent',
      CORS_ORIGIN: 'http://localhost:5173',
      DATABASE_URL: databaseUrl,
      DB_APP_ROLE: 'roomorah_app',
      JWT_ACCESS_SECRET: 'test-phase12-jwt-secret-key-at-least-32-chars',
      EMAIL_PROVIDER: 'local',
      STORAGE_PROVIDER: 'memory',
      RAZORPAY_MODE: 'test',
      RAZORPAY_KEY_ID: 'rzp_test_roomorah_p12',
      RAZORPAY_KEY_SECRET: 'roomorah_p12_secret_key_for_hmac_tests',
      RAZORPAY_WEBHOOK_SECRET: 'roomorah_p12_webhook_secret_hmac',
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

  it('computes accurate Overview, Revenue, Payment, Occupancy, Expense, Financial, Tenant & Staff BI metrics, enforces property/RBAC scoping, exports PDF/XLSX/CSV with audit logs, isolates views via RLS, and aggregates large datasets fast', async () => {
    const ownerA = await registerOwner('phase12.owner.a@roomorah.in', 'Sholinganallur Elite PG');
    const ownerB = await registerOwner('phase12.owner.b@roomorah.in', 'Porur Stay PG');
    const accountantA = await registerOrgMemberWithRole(
      ownerA,
      'phase12.acc@roomorah.in',
      'ACCOUNTANT',
    );
    const wardenA = await registerOrgMemberWithRole(ownerA, 'phase12.warden@roomorah.in', 'WARDEN');
    const tenantUserA = await registerOrgMemberWithRole(
      ownerA,
      'phase12.tenant@roomorah.in',
      'TENANT',
    );

    const todayIso = getIstTodayIso();
    const monthKey = todayIso.slice(0, 7);

    // 1. Seed 2 properties, buildings, floors, rooms & 6 beds (Prop A: 4 beds, Prop B: 2 beds)
    const propA = (
      await app.inject({
        method: 'POST',
        url: '/api/v1/properties',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: {
          propertyName: 'Sholinganallur Block A',
          propertyCode: 'SHOL01',
          propertyType: 'pg_accommodation',
          contactPerson: 'Suresh',
          contactPhone: '+919840022001',
          addressLine1: '12 OMR',
          city: 'Chennai',
          district: 'Chennai',
          state: 'Tamil Nadu',
          postalCode: '600119',
          accommodationType: 'male',
        },
      })
    ).json().data.property;

    const propB = (
      await app.inject({
        method: 'POST',
        url: '/api/v1/properties',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: {
          propertyName: 'Navalur Block B',
          propertyCode: 'NAVL02',
          propertyType: 'pg_accommodation',
          contactPerson: 'Divya',
          contactPhone: '+919840022002',
          addressLine1: '88 OMR',
          city: 'Chennai',
          district: 'Chennai',
          state: 'Tamil Nadu',
          postalCode: '603103',
          accommodationType: 'female',
        },
      })
    ).json().data.property;

    const bldgA = (
      await app.inject({
        method: 'POST',
        url: '/api/v1/buildings',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: { propertyId: propA.id, buildingName: 'Tower A', buildingCode: 'TWR-A' },
      })
    ).json().data.building;
    const bldgB = (
      await app.inject({
        method: 'POST',
        url: '/api/v1/buildings',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: { propertyId: propB.id, buildingName: 'Tower B', buildingCode: 'TWR-B' },
      })
    ).json().data.building;

    const floorA = (
      await app.inject({
        method: 'POST',
        url: '/api/v1/floors',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: {
          propertyId: propA.id,
          buildingId: bldgA.id,
          floorNumber: 1,
          floorName: 'Floor 1',
        },
      })
    ).json().data.floor;
    const floorB = (
      await app.inject({
        method: 'POST',
        url: '/api/v1/floors',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: {
          propertyId: propB.id,
          buildingId: bldgB.id,
          floorNumber: 1,
          floorName: 'Floor 1',
        },
      })
    ).json().data.floor;

    // Room A1 (2 beds -> 1 checked_in, 1 reserved), Room A2 (2 beds -> 1 checked_in, 1 available)
    const roomA1 = (
      await app.inject({
        method: 'POST',
        url: '/api/v1/rooms',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: {
          propertyId: propA.id,
          buildingId: bldgA.id,
          floorId: floorA.id,
          roomNumber: 'A-101',
          roomType: 'double',
          maxCapacity: 2,
          initialBedsCount: 2,
          monthlyRent: '10000.00',
        },
      })
    ).json().data.room;

    const roomA2 = (
      await app.inject({
        method: 'POST',
        url: '/api/v1/rooms',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: {
          propertyId: propA.id,
          buildingId: bldgA.id,
          floorId: floorA.id,
          roomNumber: 'A-102',
          roomType: 'double',
          maxCapacity: 2,
          initialBedsCount: 2,
          monthlyRent: '8000.00',
        },
      })
    ).json().data.room;

    // Room B1 (2 beds -> 1 checked_in, 1 maintenance)
    const roomB1 = (
      await app.inject({
        method: 'POST',
        url: '/api/v1/rooms',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: {
          propertyId: propB.id,
          buildingId: bldgB.id,
          floorId: floorB.id,
          roomNumber: 'B-101',
          roomType: 'double',
          maxCapacity: 2,
          initialBedsCount: 2,
          monthlyRent: '9000.00',
        },
      })
    ).json().data.room;

    // Set second bed in Room B1 to maintenance
    const bedsB1 = roomB1.beds as Array<{ id: string }>;
    await app.inject({
      method: 'PATCH',
      url: `/api/v1/beds/${bedsB1[1]!.id}/status`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: { status: 'maintenance', reason: 'Plumbing work' },
    });

    // 2. Register Tenants (T1 on Prop A, T2 on Prop A, T3 on Prop B, T4 inactive)
    const createTenant = async (
      name: string,
      phone: string,
      propertyId: string,
      status: 'active' | 'inactive' | 'pending' = 'active',
    ) => {
      const r = await app.inject({
        method: 'POST',
        url: '/api/v1/tenants',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: { fullName: name, phoneNumber: phone, propertyId },
      });
      expect(r.statusCode).toBe(201);
      const tenant = r.json().data.tenant;
      if (status !== 'pending') {
        const sRes = await app.inject({
          method: 'PATCH',
          url: `/api/v1/tenants/${tenant.id}/status`,
          headers: { authorization: `Bearer ${ownerA.token}` },
          payload: {
            status,
            reason: status === 'inactive' ? 'Left PG earlier' : 'KYC approved for test',
          },
        });
        expect(sRes.statusCode).toBe(200);
      }
      return tenant;
    };

    const t1 = await createTenant('Arvind Krishnan', '+919840200001', propA.id, 'active');
    const t2 = await createTenant('Bala Murugan', '+919840200002', propA.id, 'active');
    const t3 = await createTenant('Meera Devi', '+919840200003', propB.id, 'active');
    await createTenant('Old Inactive Tenant', '+919840200004', propB.id, 'inactive');
    const t5 = await createTenant('Reservation Guest', '+919840200005', propA.id, 'active');

    // Allocate & Check-in T1 -> A1 bed 0, T2 -> A2 bed 0, T3 -> B1 bed 0, Reserve T5 -> A1 bed 1
    const allocateAndCheckIn = async (
      tenantId: string,
      propertyId: string,
      roomId: string,
      bedId: string,
      rent: string,
    ) => {
      const alloc = await app.inject({
        method: 'POST',
        url: '/api/v1/allocations',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: {
          tenantId,
          propertyId,
          roomId,
          bedId,
          startDate: `${monthKey}-01`,
          agreedMonthlyRent: rent,
          securityDeposit: '5000.00',
        },
      });
      expect(alloc.statusCode).toBe(201);
      const allocId = alloc.json().data.allocation.id as string;
      const ci = await app.inject({
        method: 'POST',
        url: `/api/v1/allocations/${allocId}/check-in`,
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: {
          actualCheckInAt: `${todayIso}T09:00:00.000Z`,
          identityConfirmed: true,
          documentsVerified: true,
          bedAvailabilityConfirmed: true,
          roomConditionConfirmed: true,
        },
      });
      expect(ci.statusCode).toBe(200);
      return allocId;
    };

    const bedsA1 = roomA1.beds as Array<{ id: string }>;
    const bedsA2 = roomA2.beds as Array<{ id: string }>;
    const alloc1Id = await allocateAndCheckIn(
      t1.id,
      propA.id,
      roomA1.id,
      bedsA1[0]!.id,
      '10000.00',
    );
    await allocateAndCheckIn(t2.id, propA.id, roomA2.id, bedsA2[0]!.id, '8000.00');
    const alloc3Id = await allocateAndCheckIn(t3.id, propB.id, roomB1.id, bedsB1[0]!.id, '9000.00');

    const resvRes = await app.inject({
      method: 'POST',
      url: '/api/v1/reservations',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        tenantId: t5.id,
        bedId: bedsA1[1]!.id,
        reservationStartDate: todayIso,
        expectedMoveInDate: todayIso,
        expiryDate: `${monthKey}-28`,
        agreedMonthlyRent: '10000.00',
        status: 'confirmed',
      },
    });
    expect(resvRes.statusCode).toBe(201);

    // 3. Generate & Issue Invoices + Payments + Refund + Pending Payment + Other Income
    const genInv1 = await app.inject({
      method: 'POST',
      url: '/api/v1/billing/generate',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        allocationId: alloc1Id,
        billingPeriodKey: monthKey,
        periodStart: `${monthKey}-01`,
        periodEnd: `${monthKey}-28`,
        invoiceDate: `${monthKey}-01`,
        dueDate: `${monthKey}-05`,
        issueImmediately: true,
      },
    });
    expect(genInv1.statusCode).toBe(201);
    const inv1 = genInv1.json().data.invoice;
    const inv1Total = Number(inv1.totalAmount); // 10000.00

    const genInv3 = await app.inject({
      method: 'POST',
      url: '/api/v1/billing/generate',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        allocationId: alloc3Id,
        billingPeriodKey: monthKey,
        periodStart: `${monthKey}-01`,
        periodEnd: `${monthKey}-28`,
        invoiceDate: `${monthKey}-01`,
        dueDate: `${monthKey}-05`,
        issueImmediately: true,
      },
    });
    expect(genInv3.statusCode).toBe(201);
    const inv3 = genInv3.json().data.invoice;
    const inv3Total = Number(inv3.totalAmount); // 9000.00

    // Partial UPI payment INR 8000 on Inv1 + INR 1000 refund (net 7000!)
    const pay1Res = await app.inject({
      method: 'POST',
      url: '/api/v1/payments',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        invoiceId: inv1.id,
        amount: '8000.00',
        paymentMethod: 'upi',
        transactionReference: 'UPI-P12-001',
        paymentDate: todayIso,
      },
    });
    expect(pay1Res.statusCode).toBe(201);
    const pay1Id = pay1Res.json().data.payment.id as string;

    const refund1Res = await app.inject({
      method: 'POST',
      url: `/api/v1/payments/${pay1Id}/refunds`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        amount: '1000.00',
        refundType: 'partial',
        refundChannel: 'offline_upi',
        reason: 'Electricity adjustment credit refund',
        refundReference: 'REF-P12-001',
      },
    });
    expect(refund1Res.statusCode).toBe(201);

    // Pending gateway order / pending payment on Inv3 MUST NOT count as collected revenue!
    await prisma.payment.create({
      data: {
        organizationId: ownerA.orgId,
        propertyId: propB.id,
        tenantId: t3.id,
        invoiceId: inv3.id,
        paymentCode: 'PAY-PENDING-P12',
        paymentMethod: 'payment_gateway',
        currency: 'INR',
        amount: new Prisma.Decimal('2000.00'),
        status: 'pending',
        isOffline: false,
        paymentDate: new Date(`${todayIso}T11:00:00.000Z`),
      },
    });

    // Confirmed Other Income INR 500 on Prop A
    const oiRes = await app.inject({
      method: 'POST',
      url: '/api/v1/accounting/other-income',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        propertyId: propA.id,
        incomeCategory: 'laundry_extra',
        title: 'Laundry token collection',
        amount: '500.00',
        receivedDate: todayIso,
        paymentMethod: 'cash',
      },
    });
    expect(oiRes.statusCode).toBe(201);

    // 4. Expenses across categories (Electricity 1500 paid, Water 500 approved unpaid, Food 3000 paid, Draft 9999 excluded!)
    const catRes = await app.inject({
      method: 'GET',
      url: '/api/v1/expense-categories',
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    const cats = catRes.json().data.categories as Array<{ id: string; categoryKey: string }>;
    const catElec = cats.find((c) => c.categoryKey === 'electricity')!;
    const catWater = cats.find((c) => c.categoryKey === 'water')!;
    const catFood = cats.find((c) => c.categoryKey === 'food_groceries')!;

    // Electricity 1500 paid on Prop A (created by Accountant/Staff or Owner & approved)
    const expElecRes = await app.inject({
      method: 'POST',
      url: '/api/v1/expenses',
      headers: { authorization: `Bearer ${accountantA.token}` },
      payload: {
        propertyId: propA.id,
        categoryId: catElec.id,
        title: 'EB Meter Bill Block A',
        expenseType: 'utility',
        amount: '1500.00',
        expenseDate: todayIso,
        submitForApproval: true,
      },
    });
    expect(expElecRes.statusCode).toBe(201);
    const expElecId = expElecRes.json().data.expense.id as string;
    const appElecRes = await app.inject({
      method: 'POST',
      url: `/api/v1/expenses/${expElecId}/approve`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: { comments: 'Approved EB bill' },
    });
    expect(appElecRes.statusCode).toBe(200);
    const paidElecRes = await app.inject({
      method: 'POST',
      url: `/api/v1/expenses/${expElecId}/mark-paid`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: { amount: '1500.00', paymentMethod: 'upi', paymentDate: todayIso },
    });
    expect(paidElecRes.statusCode).toBe(200);

    // Water 500 approved unpaid on Prop B
    const expWaterRes = await app.inject({
      method: 'POST',
      url: '/api/v1/expenses',
      headers: { authorization: `Bearer ${accountantA.token}` },
      payload: {
        propertyId: propB.id,
        categoryId: catWater.id,
        title: 'Metro Water Tanker Block B',
        expenseType: 'utility',
        amount: '500.00',
        expenseDate: todayIso,
        submitForApproval: true,
      },
    });
    expect(expWaterRes.statusCode).toBe(201);
    const appWaterRes = await app.inject({
      method: 'POST',
      url: `/api/v1/expenses/${expWaterRes.json().data.expense.id}/approve`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: { comments: 'Approved water bill' },
    });
    expect(appWaterRes.statusCode).toBe(200);

    // Food 3000 paid on Prop A
    const expFoodRes = await app.inject({
      method: 'POST',
      url: '/api/v1/expenses',
      headers: { authorization: `Bearer ${accountantA.token}` },
      payload: {
        propertyId: propA.id,
        categoryId: catFood.id,
        title: 'Monthly Groceries Block A',
        expenseType: 'operating',
        amount: '3000.00',
        expenseDate: todayIso,
        submitForApproval: true,
      },
    });
    expect(expFoodRes.statusCode).toBe(201);
    const expFoodId = expFoodRes.json().data.expense.id as string;
    const appFoodRes = await app.inject({
      method: 'POST',
      url: `/api/v1/expenses/${expFoodId}/approve`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: { comments: 'Approved groceries' },
    });
    expect(appFoodRes.statusCode).toBe(200);
    const paidFoodRes = await app.inject({
      method: 'POST',
      url: `/api/v1/expenses/${expFoodId}/mark-paid`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: { amount: '3000.00', paymentMethod: 'bank_transfer', paymentDate: todayIso },
    });
    expect(paidFoodRes.statusCode).toBe(200);

    // Draft 9999 MUST NOT count toward Expense Analytics or Net Profit!
    await app.inject({
      method: 'POST',
      url: '/api/v1/expenses',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        propertyId: propA.id,
        categoryId: catFood.id,
        title: 'Unapproved Draft Quote',
        expenseType: 'operating',
        amount: '9999.00',
        expenseDate: todayIso,
        submitForApproval: false,
      },
    });

    // 5. Staff & Warden Property Assignment (Warden assigned ONLY to Prop A)
    const staff1Res = await app.inject({
      method: 'POST',
      url: '/api/v1/staff',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        fullName: 'Velu Cook',
        phoneNumber: '+919840300001',
        joiningDate: '2026-01-15',
        employmentType: 'full_time',
        designation: 'Cook',
        propertyIds: [propA.id],
        primaryPropertyId: propA.id,
        initialSalary: {
          basicSalary: '15000.00',
          allowances: '1000.00',
          bonuses: '0.00',
          deductions: '0.00',
        },
      },
    });
    expect(staff1Res.statusCode).toBe(201);
    const staff1Id = staff1Res.json().data.staff.id as string;

    await app.inject({
      method: 'POST',
      url: '/api/v1/staff',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        fullName: 'Raju Security B',
        phoneNumber: '+919840300002',
        joiningDate: '2026-01-20',
        employmentType: 'full_time',
        designation: 'Security',
        propertyIds: [propB.id],
        primaryPropertyId: propB.id,
      },
    });

    // Link wardenA user to Prop A only!
    await app.inject({
      method: 'POST',
      url: '/api/v1/staff',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        userId: wardenA.userId,
        fullName: 'Senthil Warden A',
        phoneNumber: '+919840300003',
        joiningDate: '2026-01-05',
        employmentType: 'full_time',
        designation: 'Warden',
        propertyIds: [propA.id],
        primaryPropertyId: propA.id,
      },
    });

    // Attendance + Leave + Payroll + Paid disbursement
    await app.inject({
      method: 'POST',
      url: '/api/v1/staff/attendance',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        staffId: staff1Id,
        propertyId: propA.id,
        attendanceDate: todayIso,
        status: 'present',
      },
    });
    const leaveRes = await app.inject({
      method: 'POST',
      url: '/api/v1/staff/leaves',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        staffId: staff1Id,
        propertyId: propA.id,
        leaveType: 'casual',
        startDate: todayIso,
        endDate: todayIso,
        reason: 'Personal work',
      },
    });
    await app.inject({
      method: 'POST',
      url: `/api/v1/staff/leaves/${leaveRes.json().data.request.id}/review`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: { decision: 'approved' },
    });

    // -------------------------------------------------------------------------
    // VERIFY MODULE 1: Business Overview Dashboard & Date Filters
    // -------------------------------------------------------------------------
    const ovRes = await app.inject({
      method: 'GET',
      url: '/api/v1/reports/overview?preset=this_month',
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(ovRes.statusCode).toBe(200);
    const ov = ovRes.json().data.overview;
    expect(ov).toMatchObject({
      totalProperties: 2,
      totalRooms: 3,
      totalBeds: 6,
      occupiedBeds: 3,
      vacantBeds: 1,
      reservedBeds: 1,
      occupancyPercentage: '50.0',
      totalActiveTenants: 4, // t1, t2, t3, t5
      financialPermitted: true,
    });
    // Collected revenue = (8000 paid - 1000 refund) + 500 other income = 7500.00 (excludes 2000 pending!)
    expect(ov.collectedRevenue).toBe('7500.00');
    // Accrued income = inv1Total (10000) + inv3Total (9000) + 500 other income = 19500.00
    expect(ov.accruedIncome).toBe((inv1Total + inv3Total + 500).toFixed(2));
    // Approved expenses = 1500 + 500 + 3000 = 5000.00 (excludes 9999 draft!)
    expect(ov.totalExpenses).toBe('5000.00');
    expect(ov.paidExpenses).toBe('4500.00');
    expect(ov.netCashBalance).toBe('3000.00');

    // Invalid custom range rejected -> 400
    const badRangeRes = await app.inject({
      method: 'GET',
      url: '/api/v1/reports/overview?preset=custom&fromDate=2026-12-20&toDate=2026-12-01',
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(badRangeRes.statusCode).toBe(400);

    // Date presets work cleanly
    for (const preset of ['today', 'this_week', 'last_month', 'this_year'] as const) {
      const pRes = await app.inject({
        method: 'GET',
        url: `/api/v1/reports/overview?preset=${preset}`,
        headers: { authorization: `Bearer ${ownerA.token}` },
      });
      expect(pRes.statusCode).toBe(200);
      expect(pRes.json().data.overview.preset).toBe(preset);
    }

    // -------------------------------------------------------------------------
    // VERIFY MODULE 2: Revenue Analytics & Granularities
    // -------------------------------------------------------------------------
    for (const granularity of ['daily', 'weekly', 'monthly', 'annual'] as const) {
      const revRes = await app.inject({
        method: 'GET',
        url: `/api/v1/reports/revenue?preset=this_month&granularity=${granularity}`,
        headers: { authorization: `Bearer ${ownerA.token}` },
      });
      expect(revRes.statusCode).toBe(200);
      const rev = revRes.json().data.revenue;
      expect(rev.totalCollectedNet).toBe('7500.00');
      expect(rev.byProperty).toHaveLength(2);
      expect(rev.byPaymentMethod.some((m: { method: string }) => m.method === 'upi')).toBe(true);
    }

    // -------------------------------------------------------------------------
    // VERIFY MODULE 3: Payment Analytics
    // -------------------------------------------------------------------------
    const payAnalyticRes = await app.inject({
      method: 'GET',
      url: '/api/v1/reports/payments?preset=this_month&page=1&limit=10',
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(payAnalyticRes.statusCode).toBe(200);
    const payBi = payAnalyticRes.json().data.payments;
    expect(payBi.totalCollected).toBe('7000.00');
    expect(payBi.refundsTotal).toBe('1000.00');
    expect(payBi.tenantReports.length).toBeGreaterThanOrEqual(2);

    // -------------------------------------------------------------------------
    // VERIFY MODULE 4: Occupancy Analytics
    // -------------------------------------------------------------------------
    const occRes = await app.inject({
      method: 'GET',
      url: '/api/v1/reports/occupancy?preset=this_month',
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(occRes.statusCode).toBe(200);
    const occ = occRes.json().data.occupancy;
    expect(occ).toMatchObject({
      totalRooms: 3,
      totalBeds: 6,
      occupiedBeds: 3,
      vacantBeds: 1,
      reservedBeds: 1,
      maintenanceBeds: 1,
      occupancyPercentage: '50.0',
    });
    expect(occ.byRoom).toHaveLength(3);
    expect(occ.historicalTrends.length).toBeGreaterThanOrEqual(1);

    // -------------------------------------------------------------------------
    // VERIFY MODULE 5: Expense Analytics
    // -------------------------------------------------------------------------
    const expBiRes = await app.inject({
      method: 'GET',
      url: '/api/v1/reports/expenses?preset=this_month',
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(expBiRes.statusCode).toBe(200);
    const expBi = expBiRes.json().data.expenses;
    expect(expBi).toMatchObject({
      totalExpensesApproved: '5000.00',
      totalExpensesPaid: '4500.00',
      totalExpensesPayable: '500.00',
      electricityExpenses: '1500.00',
      waterExpenses: '500.00',
      foodExpenses: '3000.00',
    });

    // -------------------------------------------------------------------------
    // VERIFY MODULE 6: Financial Reports (NOI & Property Profitability)
    // -------------------------------------------------------------------------
    const finRes = await app.inject({
      method: 'GET',
      url: '/api/v1/reports/financial?preset=this_month',
      headers: { authorization: `Bearer ${accountantA.token}` },
    });
    expect(finRes.statusCode).toBe(200);
    const fin = finRes.json().data.financial;
    expect(fin.incomeSummary.totalCollectedIncome).toBe('7500.00');
    expect(fin.expenseSummary.approvedExpensesTotal).toBe('5000.00');
    expect(fin.cashOperatingSurplus).toBe('3000.00');
    expect(fin.propertyProfitability).toHaveLength(2);

    // -------------------------------------------------------------------------
    // VERIFY MODULE 7 & 8: Tenant & Staff Reports + Property/RBAC Scoping
    // -------------------------------------------------------------------------
    // Warden assigned ONLY to Prop A:
    // - Overview redacts all financial metrics
    // - Occupancy & Tenant & Staff reports scope strictly to Prop A!
    const wardenOv = await app.inject({
      method: 'GET',
      url: '/api/v1/reports/overview?preset=this_month',
      headers: { authorization: `Bearer ${wardenA.token}` },
    });
    expect(wardenOv.statusCode).toBe(200);
    expect(wardenOv.json().data.overview.financialPermitted).toBe(false);
    expect(wardenOv.json().data.overview.collectedRevenue).toBeNull();
    expect(wardenOv.json().data.overview.netProfit).toBeNull();
    expect(wardenOv.json().data.overview.totalProperties).toBe(1);
    expect(wardenOv.json().data.overview.totalBeds).toBe(4);

    // Warden blocked from querying Prop B -> 403
    const wardenPropB = await app.inject({
      method: 'GET',
      url: `/api/v1/reports/occupancy?propertyId=${propB.id}`,
      headers: { authorization: `Bearer ${wardenA.token}` },
    });
    expect(wardenPropB.statusCode).toBe(403);

    // Warden blocked from financial reports -> 403
    const wardenFin = await app.inject({
      method: 'GET',
      url: '/api/v1/reports/financial',
      headers: { authorization: `Bearer ${wardenA.token}` },
    });
    expect(wardenFin.statusCode).toBe(403);

    // Warden blocked from exporting -> 403
    const wardenExport = await app.inject({
      method: 'GET',
      url: '/api/v1/reports/export?reportType=occupancy&format=pdf',
      headers: { authorization: `Bearer ${wardenA.token}` },
    });
    expect(wardenExport.statusCode).toBe(403);

    // Warden tenant report hides financial outstanding balance & restricts to Prop A
    const wardenTen = await app.inject({
      method: 'GET',
      url: '/api/v1/reports/tenants?preset=this_month',
      headers: { authorization: `Bearer ${wardenA.token}` },
    });
    expect(wardenTen.statusCode).toBe(200);
    expect(wardenTen.json().data.tenants.totalOutstandingBalance).toBeNull();
    expect(wardenTen.json().data.tenants.totalTenants).toBe(3); // t1, t2, t5 on Prop A

    // Warden staff report hides payroll money & scopes to Prop A staff (Velu Cook + Senthil Warden)
    const wardenStf = await app.inject({
      method: 'GET',
      url: '/api/v1/reports/staff?preset=this_month',
      headers: { authorization: `Bearer ${wardenA.token}` },
    });
    expect(wardenStf.statusCode).toBe(200);
    expect(wardenStf.json().data.staff.payrollPermitted).toBe(false);
    expect(wardenStf.json().data.staff.payrollSummary.netPayableTotal).toBeNull();
    expect(wardenStf.json().data.staff.totalEmployees).toBe(2);

    // TENANT role blocked completely from BI reports -> 403
    const tenantBlocked = await app.inject({
      method: 'GET',
      url: '/api/v1/reports/overview',
      headers: { authorization: `Bearer ${tenantUserA.token}` },
    });
    expect(tenantBlocked.statusCode).toBe(403);

    // -------------------------------------------------------------------------
    // VERIFY MODULE 9 & 12: Branded PDF / XLSX / CSV Exports + Audit Logging
    // -------------------------------------------------------------------------
    const pdfExport = await app.inject({
      method: 'GET',
      url: '/api/v1/reports/export?reportType=financial&format=pdf&preset=this_month',
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(pdfExport.statusCode).toBe(200);
    expect(pdfExport.headers['content-type']).toBe('application/pdf');
    expect(pdfExport.headers['cache-control']).toBe('private, no-store');
    expect(pdfExport.payload.startsWith('%PDF-1.4')).toBe(true);
    expect(pdfExport.payload).toContain('ROOMORAH BUSINESS INTELLIGENCE');

    const xlsxExport = await app.inject({
      method: 'GET',
      url: '/api/v1/reports/export?reportType=revenue&format=xlsx&preset=this_month',
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(xlsxExport.statusCode).toBe(200);
    expect(xlsxExport.headers['content-type']).toBe(
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    expect(xlsxExport.rawPayload.subarray(0, 2).toString('utf8')).toBe('PK');

    const csvExport = await app.inject({
      method: 'GET',
      url: '/api/v1/reports/export?reportType=expenses&format=csv&preset=this_month',
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(csvExport.statusCode).toBe(200);
    expect(csvExport.headers['content-type']).toContain('text/csv');
    expect(csvExport.payload).toContain('Roomorah - Expense Analytics Report');
    expect(csvExport.payload).toContain('Electricity');

    const exportAudits = await prisma.auditLog.findMany({
      where: { organizationId: ownerA.orgId, action: 'REPORT_EXPORTED' },
    });
    expect(exportAudits).toHaveLength(3);

    // -------------------------------------------------------------------------
    // VERIFY PostgreSQL Reporting Views RLS Isolation under roomorah_app
    // -------------------------------------------------------------------------
    await withTenantContext(
      prisma,
      'roomorah_app',
      { userId: ownerB.userId, organizationId: ownerB.orgId },
      async (tx) => {
        const viewCounts = await Promise.all([
          tx.$queryRawUnsafe<Array<{ cnt: number }>>(
            'SELECT COUNT(*)::int AS cnt FROM public.v_report_property_inventory_summary',
          ),
          tx.$queryRawUnsafe<Array<{ cnt: number }>>(
            'SELECT COUNT(*)::int AS cnt FROM public.v_report_property_financial_monthly',
          ),
          tx.$queryRawUnsafe<Array<{ cnt: number }>>(
            'SELECT COUNT(*)::int AS cnt FROM public.v_report_tenant_financial_status',
          ),
          tx.$queryRawUnsafe<Array<{ cnt: number }>>(
            'SELECT COUNT(*)::int AS cnt FROM public.v_report_staff_property_summary',
          ),
        ]);
        expect(viewCounts.map((r) => r[0]!.cnt)).toEqual([0, 0, 0, 0]);
      },
    );

    // -------------------------------------------------------------------------
    // VERIFY MODULE 13: Large Dataset Performance & Pagination Benchmark (140 rows)
    // -------------------------------------------------------------------------
    const bulkTenantsData = Array.from({ length: 140 }, (_, i) => ({
      organizationId: ownerA.orgId,
      propertyId: i % 2 === 0 ? propA.id : propB.id,
      tenantCode: `TEN-PERF-${String(i + 1).padStart(4, '0')}`,
      fullName: `Benchmark Resident ${i + 1}`,
      phoneNumber: `+919899${String(100000 + i)}`,
      status: 'active',
    }));
    await prisma.tenant.createMany({ data: bulkTenantsData });

    const startMs = Date.now();
    const perfRes = await app.inject({
      method: 'GET',
      url: '/api/v1/reports/tenants?preset=this_month&page=2&limit=25',
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    const elapsedMs = Date.now() - startMs;
    expect(perfRes.statusCode).toBe(200);
    expect(perfRes.json().data.tenants.total).toBeGreaterThanOrEqual(144);
    expect(perfRes.json().data.tenants.tenants).toHaveLength(25);
    expect(perfRes.json().data.tenants.totalPages).toBeGreaterThanOrEqual(6);
    expect(elapsedMs).toBeLessThan(3000);
  }, 60_000);
});
