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
import { TestRazorpayAdapter } from './lib/razorpay.js';
import { InMemoryLogoStorageAdapter } from './lib/storage.js';
import { InMemoryWhatsappAdapter } from './lib/whatsapp.js';
import { ExpenseService } from './services/expense.service.js';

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
) {
  const boundary = '----RoomorahPhase10TestBoundary';
  const head = Buffer.from(
    `--${boundary}\r\nContent-Disposition: form-data; name="${fieldName}"; filename="${filename}"\r\nContent-Type: ${mimeType}\r\n\r\n`,
    'utf8',
  );
  const tail = Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8');
  return {
    contentType: `multipart/form-data; boundary=${boundary}`,
    payload: Buffer.concat([head, content, tail]),
  };
}

// Minimal valid 1x1 PNG bytes for magic-byte upload verification
const VALID_TINY_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
);

const TODAY_ISO = new Date().toISOString().slice(0, 10);
const CURRENT_MONTH_KEY = TODAY_ISO.slice(0, 7);

describe('Phase 10: Expenses, Categories, Vendors, Multi-Level Approvals, Settlements, Recurring Jobs, Maintenance, Salaries, Accounting Reports, RBAC & RLS', () => {
  let db: PGlite;
  let socketServer: PGLiteSocketServer;
  let prisma: PrismaClient;
  let app: FastifyInstance;
  let expenseService: ExpenseService;

  beforeAll(async () => {
    const port = await getAvailablePort();
    db = new PGlite();
    await db.waitReady;

    // Clean upgrade path: apply Phases 1..9 (0001..0053 + seed) -> Phase 10 (0054..0063 + seed)
    const migrations = loadOrderedMigrations();
    for (const m of migrations.filter((m) => m.name <= '0053_phase9_indexes_and_constraints.sql')) {
      await db.exec(m.sql);
    }
    const seedSql = readFileSync(path.resolve(process.cwd(), '../../supabase/seed.sql'), 'utf-8');
    await db.exec(seedSql);

    for (const m of migrations.filter((m) => m.name >= '0054_')) {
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
      API_PORT: '4020',
      API_VERSION: '0.1.0',
      LOG_LEVEL: 'silent',
      CORS_ORIGIN: 'http://localhost:5173',
      DATABASE_URL: databaseUrl,
      DB_APP_ROLE: 'roomorah_app',
      JWT_ACCESS_SECRET: 'test-phase10-jwt-secret-key-at-least-32-chars',
      EMAIL_PROVIDER: 'local',
      STORAGE_PROVIDER: 'memory',
      RAZORPAY_MODE: 'test',
      RAZORPAY_KEY_ID: 'rzp_test_roomorah_p10',
      RAZORPAY_KEY_SECRET: 'roomorah_p10_secret_key_for_hmac_tests',
      RAZORPAY_WEBHOOK_SECRET: 'roomorah_p10_webhook_secret_hmac',
      WHATSAPP_PROVIDER: 'local',
      APP_PUBLIC_URL: 'http://localhost:5173',
    });

    const storage = new InMemoryLogoStorageAdapter();
    expenseService = new ExpenseService(prisma, env, storage);

    app = await buildApp({
      env,
      prisma,
      emailAdapter: new InMemoryEmailAdapter(),
      logoStorage: storage,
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

  it('executes end-to-end Phase 10 expenses, vendor RBAC masking, multi-level SoD approvals, settlements, attachments, recurring schedules, maintenance, restricted salaries, Accrual vs Cash P&L, Cash Flow, Dashboard & RLS', async () => {
    const ownerA = await registerOwner('phase10.owner.a@roomorah.in', 'Velachery Nest PG');
    const ownerB = await registerOwner('phase10.owner.b@roomorah.in', 'Anna Nagar Stay PG');
    const managerA = await registerOrgMemberWithRole(
      ownerA,
      'phase10.pm@roomorah.in',
      'PROPERTY_MANAGER',
    );
    const wardenA = await registerOrgMemberWithRole(ownerA, 'phase10.warden@roomorah.in', 'WARDEN');
    const tenantA = await registerOrgMemberWithRole(ownerA, 'phase10.tenant@roomorah.in', 'TENANT');

    // 1. Seed Property -> Building -> Floor -> Room -> Checked-in Tenant -> Invoice + Payment + Refund (Phase 5..9 baseline)
    const propRes = await app.inject({
      method: 'POST',
      url: '/api/v1/properties',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        propertyName: 'Velachery Flagship PG',
        propertyCode: 'VEL01',
        propertyType: 'pg_accommodation',
        contactPerson: 'Karthik',
        contactPhone: '+919840011223',
        addressLine1: '18 100ft Bypass Road',
        city: 'Chennai',
        district: 'Chennai',
        state: 'Tamil Nadu',
        postalCode: '600042',
        accommodationType: 'male',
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
    const floorId = flrRes.json().data.floor.id as string;

    const roomRes = await app.inject({
      method: 'POST',
      url: '/api/v1/rooms',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        propertyId,
        buildingId,
        floorId,
        roomNumber: '101',
        roomName: 'Room 101 Twin',
        roomType: 'double',
        maxCapacity: 2,
        monthlyRent: '10000.00',
        securityDeposit: '15000.00',
        initialBedsCount: 2,
      },
    });
    expect(roomRes.statusCode).toBe(201);
    const roomId = roomRes.json().data.room.id as string;
    const bed1Id = roomRes.json().data.room.beds[0].id as string;

    const tenantRec = await app.inject({
      method: 'POST',
      url: '/api/v1/tenants',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        fullName: 'Arjun Subramanian',
        phoneNumber: '+919876511223',
        email: 'arjun.p10@roomorah.in',
        propertyId,
      },
    });
    const tenantId = tenantRec.json().data.tenant.id as string;
    await app.inject({
      method: 'PATCH',
      url: `/api/v1/tenants/${tenantId}/status`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: { status: 'active', reason: 'Verified' },
    });
    const allocRes = await app.inject({
      method: 'POST',
      url: '/api/v1/allocations',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        tenantId,
        bedId: bed1Id,
        startDate: `${CURRENT_MONTH_KEY}-01`,
        agreedMonthlyRent: '10000.00',
        securityDeposit: '15000.00',
        initialStatus: 'confirmed',
      },
    });
    const allocId = allocRes.json().data.allocation.id as string;
    await app.inject({
      method: 'POST',
      url: `/api/v1/allocations/${allocId}/check-in`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        checkinAt: `${TODAY_ISO}T08:00:00.000Z`,
        identityConfirmed: true,
        documentsVerified: true,
        bedAvailabilityConfirmed: true,
        roomConditionConfirmed: true,
      },
    });

    // Add tenant utility charge (INR 1,200) -> verify later this is tracked as recovery, NOT double-counted as owner expense!
    const addChargeRes = await app.inject({
      method: 'POST',
      url: '/api/v1/billing/charges',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        propertyId,
        allocationId: allocId,
        tenantId,
        categoryKey: 'electricity',
        description: 'Tenant AC Meter Share',
        chargeScope: 'per_tenant',
        recurrence: 'one_time',
        amount: '1200.00',
        billingPeriodKey: CURRENT_MONTH_KEY,
        includeInMonthlyInvoice: true,
      },
    });
    expect(addChargeRes.statusCode).toBe(201);

    const invRes = await app.inject({
      method: 'POST',
      url: '/api/v1/billing/generate',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        allocationId: allocId,
        billingPeriodKey: CURRENT_MONTH_KEY,
        periodStart: `${CURRENT_MONTH_KEY}-01`,
        periodEnd: `${CURRENT_MONTH_KEY}-28`,
        invoiceDate: `${CURRENT_MONTH_KEY}-01`,
        dueDate: `${CURRENT_MONTH_KEY}-05`,
        issueImmediately: true,
      },
    });
    expect(invRes.statusCode).toBe(201);
    const invoiceId = invRes.json().data.invoice.id as string;

    // Collect INR 9,000 and refund INR 1,000 -> Net rent collected = INR 8,000.00
    const rentPayRes = await app.inject({
      method: 'POST',
      url: '/api/v1/payments',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        invoiceId,
        amount: '9000.00',
        paymentMethod: 'upi',
        paymentDate: TODAY_ISO,
        transactionReference: 'UPI-P10-9000',
      },
    });
    expect(rentPayRes.statusCode).toBe(201);
    const rentPaymentId = rentPayRes.json().data.payment.id as string;

    const refundRes = await app.inject({
      method: 'POST',
      url: `/api/v1/payments/${rentPaymentId}/refunds`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        amount: '1000.00',
        refundType: 'partial',
        refundChannel: 'offline_upi',
        reason: 'Meter adjustment credit',
        refundReference: 'REF-P10-1000',
      },
    });
    expect(refundRes.statusCode).toBe(201);

    // 2. Expense Categories & Subcategories + Role Restriction
    const catListRes = await app.inject({
      method: 'GET',
      url: '/api/v1/expense-categories',
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(catListRes.statusCode).toBe(200);
    const systemCats = catListRes.json().data.categories as Array<{
      id: string;
      categoryKey: string;
      expenseDomain: string;
    }>;
    expect(systemCats.length).toBe(17);
    const electricityCat = systemCats.find((c) => c.categoryKey === 'electricity')!;
    const repairsCat = systemCats.find((c) => c.categoryKey === 'repairs')!;
    expect(electricityCat).toBeDefined();

    // Warden cannot create categories
    const wardenCreateCatRes = await app.inject({
      method: 'POST',
      url: '/api/v1/expense-categories',
      headers: { authorization: `Bearer ${wardenA.token}` },
      payload: {
        categoryKey: 'unauthorized_cat',
        displayName: 'Should Fail',
        expenseDomain: 'operating',
      },
    });
    expect(wardenCreateCatRes.statusCode).toBe(403);

    // Owner creates custom restricted category + subcategory
    const customCatRes = await app.inject({
      method: 'POST',
      url: '/api/v1/expense-categories',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        categoryKey: 'roof_solar_ops',
        displayName: 'Rooftop Solar Maintenance',
        expenseDomain: 'utility',
        allowedRoleNames: ['BUSINESS_OWNER', 'ACCOUNTANT'],
      },
    });
    expect(customCatRes.statusCode).toBe(201);
    const customCatId = customCatRes.json().data.category.id as string;

    const wardenCatList = await app.inject({
      method: 'GET',
      url: '/api/v1/expense-categories',
      headers: { authorization: `Bearer ${wardenA.token}` },
    });
    expect(wardenCatList.statusCode).toBe(200);
    expect(
      (wardenCatList.json().data.categories as Array<{ id: string }>).some(
        (c) => c.id === customCatId,
      ),
    ).toBe(false);

    // Subcategory under electricity + deactivate test
    const subCatRes = await app.inject({
      method: 'POST',
      url: '/api/v1/expense-categories',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        parentCategoryId: electricityCat.id,
        categoryKey: 'dg_diesel',
        displayName: 'Generator Diesel',
        expenseDomain: 'utility',
      },
    });
    expect(subCatRes.statusCode).toBe(201);
    const subCatId = subCatRes.json().data.category.id as string;

    const patchCatRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/expense-categories/${subCatId}`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: { displayName: 'DG Diesel Fuel', isActive: true },
    });
    expect(patchCatRes.statusCode).toBe(200);
    expect(patchCatRes.json().data.category.displayName).toBe('DG Diesel Fuel');

    // 3. Vendors & Masked vs Unmasked Payment Details
    const vendorRes = await app.inject({
      method: 'POST',
      url: '/api/v1/vendors',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        vendorName: 'TANGEDCO Adyar EB',
        businessName: 'Tamil Nadu Electricity Board',
        contactPerson: 'Senthil Kumar',
        phoneNumber: '+919444012345',
        email: 'eb@tangedco.example.in',
        vendorCategory: 'utility',
        gstin: '33AAACT1234A1Z5',
        paymentDetails: {
          bankAccountName: 'TANGEDCO Chennai South',
          bankAccountNumber: '123456789012',
          ifscCode: 'SBIN0001234',
          upiId: 'tangedco@sbi',
          paymentPreference: 'neft',
        },
      },
    });
    expect(vendorRes.statusCode).toBe(201);
    const vendorId = vendorRes.json().data.vendor.id as string;
    expect(vendorRes.json().data.vendor.paymentDetailsMasked).toBe(false);
    expect(vendorRes.json().data.vendor.paymentDetails.bankAccountNumber).toBe('123456789012');

    // Warden can view vendor directory (has expenses.view), MUST NOT receive restricted paymentDetails!
    const wardenVendorsRes = await app.inject({
      method: 'GET',
      url: '/api/v1/vendors',
      headers: { authorization: `Bearer ${wardenA.token}` },
    });
    expect(wardenVendorsRes.statusCode).toBe(200);
    const maskedVendor = wardenVendorsRes.json().data.vendors[0];
    expect(maskedVendor.paymentDetailsMasked).toBe(true);
    expect(maskedVendor.paymentDetails).toBeNull();

    // CSV Vendor export succeeds without leaking raw bank account number
    const vendorCsvRes = await app.inject({
      method: 'GET',
      url: '/api/v1/vendors/export?format=csv',
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(vendorCsvRes.statusCode).toBe(200);
    expect(vendorCsvRes.headers['content-type']).toContain('text/csv');
    expect(vendorCsvRes.body).toContain('TANGEDCO Adyar EB');
    expect(vendorCsvRes.body).not.toContain('123456789012');

    // 4. Approval Rules, Segregation of Duties, Multi-Level Escalation, Settlements, Draft Delete & Archival
    const ruleRes = await app.inject({
      method: 'PUT',
      url: '/api/v1/expenses/approval-rules',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        ruleName: 'PG Standard Approval Thresholds',
        singleLevelMaxAmount: '2500.00',
        multiLevelThresholdAmount: '4000.00',
        enforceSegregationOfDuties: true,
        managerApprovalEnabled: true,
        isActive: true,
      },
    });
    expect(ruleRes.statusCode).toBe(200);
    expect(ruleRes.json().data.rule.multiLevelThresholdAmount).toBe('4000.00');

    // 4a. Draft expense can be edited and deleted; finalized expense cannot be deleted
    const draftRes = await app.inject({
      method: 'POST',
      url: '/api/v1/expenses',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        propertyId,
        categoryId: repairsCat.id,
        title: 'Temporary Draft Expense',
        expenseType: 'operating',
        amount: '500.00',
        expenseDate: TODAY_ISO,
        submitForApproval: false,
      },
    });
    expect(draftRes.statusCode).toBe(201);
    const draftId = draftRes.json().data.expense.id as string;
    expect(draftRes.json().data.expense.status).toBe('draft');

    const delDraftRes = await app.inject({
      method: 'DELETE',
      url: `/api/v1/expenses/${draftId}`,
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(delDraftRes.statusCode).toBe(200);
    expect(delDraftRes.json().data.deleted).toBe(true);

    // 4b. High-value Utility Expense (INR 5,000) submitted by Warden -> SoD blocks Warden self-approval ->
    // Property Manager performs L1 approval -> escalates to pending_l2 -> Owner completes L2 approval!
    const utilExpRes = await app.inject({
      method: 'POST',
      url: '/api/v1/expenses',
      headers: { authorization: `Bearer ${wardenA.token}` },
      payload: {
        propertyId,
        categoryId: electricityCat.id,
        subcategoryId: subCatId,
        vendorId,
        title: 'Monthly EB Power & DG Utility Bill',
        expenseType: 'utility',
        amount: '5000.00',
        expenseDate: TODAY_ISO,
        dueDate: TODAY_ISO,
        utilityProvider: 'TANGEDCO',
        billingPeriodKey: CURRENT_MONTH_KEY,
        submitForApproval: true,
      },
    });
    expect(utilExpRes.statusCode).toBe(201);
    const utilExpId = utilExpRes.json().data.expense.id as string;
    expect(utilExpRes.json().data.expense.status).toBe('pending_approval');

    // Manager approves L1 -> amount 5000 > multiLevelThreshold 4000 -> escalates to pending_l2
    const l1Res = await app.inject({
      method: 'POST',
      url: `/api/v1/expenses/${utilExpId}/approve`,
      headers: { authorization: `Bearer ${managerA.token}` },
      payload: { comments: 'Meter reading verified at L1' },
    });
    expect(l1Res.statusCode).toBe(200);
    expect(l1Res.json().data.expense.status).toBe('pending_approval');
    expect(l1Res.json().data.expense.approvalStage).toBe('pending_l2');

    // Manager tries to approve L2 -> blocked (403 senior approver required)
    const pmL2Fail = await app.inject({
      method: 'POST',
      url: `/api/v1/expenses/${utilExpId}/approve`,
      headers: { authorization: `Bearer ${managerA.token}` },
      payload: {},
    });
    expect(pmL2Fail.statusCode).toBe(403);

    // Owner completes L2 approval -> approved
    const l2Res = await app.inject({
      method: 'POST',
      url: `/api/v1/expenses/${utilExpId}/approve`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: { comments: 'Owner approved for settlement' },
    });
    expect(l2Res.statusCode).toBe(200);
    expect(l2Res.json().data.expense.status).toBe('approved');
    expect(l2Res.json().data.expense.approvalStage).toBe('approved');
    expect(l2Res.json().data.expense.approvals.length).toBe(2);

    // Finalized approved expense CANNOT be deleted
    const delFinalizedFail = await app.inject({
      method: 'DELETE',
      url: `/api/v1/expenses/${utilExpId}`,
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(delFinalizedFail.statusCode).toBe(409);

    // SoD blocks creator from approving their own expense when Owner creates one and tries to self-approve
    const ownerSelfExpRes = await app.inject({
      method: 'POST',
      url: '/api/v1/expenses',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        propertyId,
        categoryId: electricityCat.id,
        title: 'Owner Submitted Pending Expense',
        expenseType: 'operating',
        amount: '1500.00',
        expenseDate: TODAY_ISO,
        dueDate: '2026-01-10', // past due to verify overdue/reminder alerting too!
        submitForApproval: true,
      },
    });
    expect(ownerSelfExpRes.statusCode).toBe(201);
    const ownerSelfExpId = ownerSelfExpRes.json().data.expense.id as string;
    const selfApproveBlocked = await app.inject({
      method: 'POST',
      url: `/api/v1/expenses/${ownerSelfExpId}/approve`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {},
    });
    expect(selfApproveBlocked.statusCode).toBe(403);

    // Partial settlement (INR 3,000) -> overpay attempt rejected -> second settlement (INR 2,000) -> Paid
    const partPay1 = await app.inject({
      method: 'POST',
      url: `/api/v1/expenses/${utilExpId}/mark-paid`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        amount: '3000.00',
        paymentMethod: 'bank_transfer',
        paymentDate: TODAY_ISO,
        referenceNumber: 'NEFT-EB-PART1',
      },
    });
    expect(partPay1.statusCode).toBe(200);
    expect(partPay1.json().data.expense.status).toBe('partially_paid');
    expect(partPay1.json().data.expense.paidAmount).toBe('3000.00');
    expect(partPay1.json().data.expense.balanceDue).toBe('2000.00');

    const overPayFail = await app.inject({
      method: 'POST',
      url: `/api/v1/expenses/${utilExpId}/mark-paid`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        amount: '2500.00',
        paymentMethod: 'cash',
        paymentDate: TODAY_ISO,
      },
    });
    expect(overPayFail.statusCode).toBe(409);

    const partPay2 = await app.inject({
      method: 'POST',
      url: `/api/v1/expenses/${utilExpId}/mark-paid`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        amount: '2000.00',
        paymentMethod: 'upi',
        paymentDate: TODAY_ISO,
        referenceNumber: 'UPI-EB-PART2',
      },
    });
    expect(partPay2.statusCode).toBe(200);
    expect(partPay2.json().data.expense.status).toBe('paid');
    expect(partPay2.json().data.expense.balanceDue).toBe('0.00');

    // Rejection & Archival flow
    const rejectTarget = await app.inject({
      method: 'POST',
      url: '/api/v1/expenses',
      headers: { authorization: `Bearer ${wardenA.token}` },
      payload: {
        propertyId,
        categoryId: repairsCat.id,
        title: 'Duplicate Bill Rejected Test',
        expenseType: 'operating',
        amount: '900.00',
        expenseDate: TODAY_ISO,
        submitForApproval: true,
      },
    });
    const rejectTargetId = rejectTarget.json().data.expense.id as string;
    const rejectRes = await app.inject({
      method: 'POST',
      url: `/api/v1/expenses/${rejectTargetId}/reject`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: { reason: 'Duplicate claim already settled in petty cash' },
    });
    expect(rejectRes.statusCode).toBe(200);
    expect(rejectRes.json().data.expense.status).toBe('rejected');

    const archiveRes = await app.inject({
      method: 'POST',
      url: `/api/v1/expenses/${rejectTargetId}/archive`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {},
    });
    expect(archiveRes.statusCode).toBe(200);
    expect(archiveRes.json().data.expense.isArchived).toBe(true);

    // Check Vendor ledger & CSV/PDF exports
    const vendorLedgerRes = await app.inject({
      method: 'GET',
      url: `/api/v1/vendors/${vendorId}/expenses`,
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(vendorLedgerRes.statusCode).toBe(200);
    expect(vendorLedgerRes.json().data.expenses.length).toBe(1);
    expect(vendorLedgerRes.json().data.vendor.totalPaid).toBe('5000.00');

    const expCsvRes = await app.inject({
      method: 'GET',
      url: '/api/v1/expenses/export?format=csv',
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(expCsvRes.statusCode).toBe(200);
    expect(expCsvRes.headers['content-type']).toContain('text/csv');
    expect(expCsvRes.body).toContain('Monthly EB Power & DG Utility Bill');

    const expPdfRes = await app.inject({
      method: 'GET',
      url: '/api/v1/expenses/export?format=pdf',
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(expPdfRes.statusCode).toBe(200);
    expect(expPdfRes.headers['content-type']).toContain('application/pdf');
    expect(expPdfRes.rawPayload.toString('latin1').startsWith('%PDF-1.4')).toBe(true);

    // 5. Private Attachments & Signed URL download
    const invalidUpload = buildMultipartBody(
      'file',
      'fake.png',
      'image/png',
      Buffer.from('not-a-real-png-header'),
    );
    const badAttachRes = await app.inject({
      method: 'POST',
      url: `/api/v1/expenses/${utilExpId}/attachments?attachmentType=invoice_image`,
      headers: {
        authorization: `Bearer ${ownerA.token}`,
        'content-type': invalidUpload.contentType,
      },
      payload: invalidUpload.payload,
    });
    expect(badAttachRes.statusCode).toBe(400);

    const validUpload = buildMultipartBody('file', 'eb-bill.png', 'image/png', VALID_TINY_PNG);
    const attachRes = await app.inject({
      method: 'POST',
      url: `/api/v1/expenses/${utilExpId}/attachments?attachmentType=invoice_image`,
      headers: {
        authorization: `Bearer ${ownerA.token}`,
        'content-type': validUpload.contentType,
      },
      payload: validUpload.payload,
    });
    expect(attachRes.statusCode).toBe(201);
    const attachmentId = attachRes.json().data.attachment.id as string;

    const signedUrlRes = await app.inject({
      method: 'POST',
      url: `/api/v1/expenses/${utilExpId}/attachments/${attachmentId}/signed-url`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {},
    });
    expect(signedUrlRes.statusCode).toBe(200);
    const signedUrl = new URL(signedUrlRes.json().data.signedUrl as string);

    // Signed URL download works without Bearer header and returns private no-store headers
    const downloadRes = await app.inject({
      method: 'GET',
      url: `${signedUrl.pathname}${signedUrl.search}`,
    });
    expect(downloadRes.statusCode).toBe(200);
    expect(downloadRes.headers['cache-control']).toBe('private, no-store');
    expect(Buffer.compare(downloadRes.rawPayload, VALID_TINY_PNG)).toBe(0);

    const forgedRes = await app.inject({
      method: 'GET',
      url: `${signedUrl.pathname}?token=invalid-tampered-signature`,
    });
    expect(forgedRes.statusCode).toBe(401);

    // 6. Recurring Expenses + Background Scheduler + Deduplicated Alerts + Job Logs
    const recRes = await app.inject({
      method: 'POST',
      url: '/api/v1/recurring-expenses',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        propertyId,
        categoryId: electricityCat.id,
        vendorId,
        title: 'Fiber Internet Monthly Plan',
        expenseType: 'utility',
        frequency: 'monthly',
        expectedAmount: '2000.00',
        startDate: TODAY_ISO,
        autoApprove: false,
      },
    });
    expect(recRes.statusCode).toBe(201);

    const runRec1 = await app.inject({
      method: 'POST',
      url: '/api/v1/recurring-expenses/run',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {},
    });
    expect(runRec1.statusCode).toBe(200);
    expect(runRec1.json().data.created).toBe(1);

    // Running again on the same day produces zero duplicates (nextExecutionDate advanced + DB unique constraint)
    const runRec2 = await app.inject({
      method: 'POST',
      url: '/api/v1/recurring-expenses/run',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {},
    });
    expect(runRec2.statusCode).toBe(200);
    expect(runRec2.json().data.created).toBe(0);

    // Background scheduler tick also evaluates recurring + reminders idempotently
    const tickRes = await expenseService.runScheduledAccountingTick();
    expect(tickRes.organizationsProcessed).toBeGreaterThanOrEqual(2);

    const jobLogsRes = await app.inject({
      method: 'GET',
      url: '/api/v1/accounting/jobs/logs',
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(jobLogsRes.statusCode).toBe(200);
    expect(jobLogsRes.json().data.logs.length).toBeGreaterThanOrEqual(1);

    // 7. Room/Bed Maintenance Requests & Linked Asset/Repair Expense
    const maintCreateRes = await app.inject({
      method: 'POST',
      url: '/api/v1/maintenance',
      headers: { authorization: `Bearer ${wardenA.token}` },
      payload: {
        propertyId,
        roomId,
        bedId: bed1Id,
        vendorId,
        title: 'Room 101 Split AC Compressor Service',
        description: 'Gas refill & coil cleaning',
        maintenanceCategory: 'ac',
        priority: 'high',
        estimatedCost: '2200.00',
        recordExpense: false,
      },
    });
    expect(maintCreateRes.statusCode).toBe(201);
    const maintId = maintCreateRes.json().data.request.id as string;

    const maintUpdateRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/maintenance/${maintId}`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        status: 'completed',
        actualCost: '2500.00',
        completionDate: TODAY_ISO,
        recordExpense: true,
        expenseCategoryId: repairsCat.id,
      },
    });
    expect(maintUpdateRes.statusCode).toBe(200);
    const maintReq = maintUpdateRes.json().data.request;
    expect(maintReq.linkedExpenses.length).toBe(1);
    const linkedMaintExpId = maintReq.linkedExpenses[0].expenseId as string;

    // Approve via PM (non-creator) so it shows as approved (unpaid) in Accrual P&L,
    // verifying unpaid approved expense counts in Accrual P&L but NOT in Cash Flow!
    const maintApproveRes = await app.inject({
      method: 'POST',
      url: `/api/v1/expenses/${linkedMaintExpId}/approve`,
      headers: { authorization: `Bearer ${managerA.token}` },
      payload: { comments: 'Repair inspected in Room 101' },
    });
    expect(maintApproveRes.statusCode).toBe(200);
    expect(maintApproveRes.json().data.expense.status).toBe('approved');

    // 8. Staff Salary Expense Records (Strictly RBAC restricted)
    const wardenSalaryBlocked = await app.inject({
      method: 'GET',
      url: '/api/v1/salary-expenses',
      headers: { authorization: `Bearer ${wardenA.token}` },
    });
    expect(wardenSalaryBlocked.statusCode).toBe(403);

    const pmSalaryBlocked = await app.inject({
      method: 'POST',
      url: '/api/v1/salary-expenses',
      headers: { authorization: `Bearer ${managerA.token}` },
      payload: {
        propertyId,
        employeeReference: 'EMP-009',
        employeeName: 'Ramesh Caretaker',
        roleLabel: 'Caretaker',
        salaryPeriodKey: CURRENT_MONTH_KEY,
        baseSalary: '12000.00',
      },
    });
    expect(pmSalaryBlocked.statusCode).toBe(403);

    const salaryRes = await app.inject({
      method: 'POST',
      url: '/api/v1/salary-expenses',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        propertyId,
        employeeReference: 'EMP-001',
        employeeName: 'Murugan Caretaker',
        roleLabel: 'Resident Caretaker',
        salaryPeriodKey: CURRENT_MONTH_KEY,
        baseSalary: '10000.00',
        allowances: '1500.00',
        deductions: '500.00',
        paymentStatus: 'paid',
        paymentDate: TODAY_ISO,
        referenceNumber: 'SAL-IMPS-001',
        createLinkedExpense: true,
      },
    });
    expect(salaryRes.statusCode).toBe(201);
    const salaryRow = salaryRes.json().data.salary;
    expect(salaryRow.netPayable).toBe('11000.00');
    expect(salaryRow.expenseId).toBeTruthy();

    // 9. Other Income, Opening Cash Balance, Accrual vs Cash P&L & Cash Flow Verification
    const otherIncomeRes = await app.inject({
      method: 'POST',
      url: '/api/v1/accounting/other-income',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        propertyId,
        incomeCategory: 'laundry_extra',
        title: 'Coin Laundry Monthly Collection',
        amount: '1500.00',
        receivedDate: TODAY_ISO,
        paymentMethod: 'cash',
        referenceNumber: 'CASH-LAUNDRY-01',
      },
    });
    expect(otherIncomeRes.statusCode).toBe(201);

    const cashAccountRes = await app.inject({
      method: 'PUT',
      url: '/api/v1/accounting/cash-flow/account',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        accountName: 'Main PG Operating Reserve',
        openingBalance: '50000.00',
        openingBalanceDate: `${CURRENT_MONTH_KEY}-01`,
      },
    });
    expect(cashAccountRes.statusCode).toBe(200);
    expect(cashAccountRes.json().data.account.openingBalance).toBe('50000.00');

    // Verify Accrual vs Cash P&L:
    // - Rent billed = 10,000 (room) + 1,200 (tenant utility charge) = 11,200.00
    // - Other income = 1,500.00 -> Total Accrual Revenue = 12,700.00
    // - Approved Expenses = 5,000.00 (paid utility) + 2,500.00 (approved UNPAID maintenance) + 11,000.00 (paid salary) = 18,500.00
    //   (Pending/rejected/draft expenses of 1500 + 2000 + 900 are excluded from approved expenses!)
    // - Cash Inflows = 8,000.00 net rent (9,000 - 1,000 refund) + 1,500.00 other income = 9,500.00
    // - Cash Expense Outflows = 5,000.00 (utility paid) + 11,000.00 (salary paid) = 16,000.00 (unpaid 2,500 maintenance excluded!)
    const pnlRes = await app.inject({
      method: 'GET',
      url: `/api/v1/accounting/reports/profit-loss?fromDate=${CURRENT_MONTH_KEY}-01&toDate=${CURRENT_MONTH_KEY}-28`,
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(pnlRes.statusCode).toBe(200);
    const pnl = pnlRes.json().data;
    expect(pnl.accrualBasis.rentRevenueBilled).toBe('11200.00');
    expect(pnl.accrualBasis.otherIncomeConfirmed).toBe('1500.00');
    expect(pnl.accrualBasis.totalAccrualRevenue).toBe('12700.00');
    expect(pnl.accrualBasis.totalApprovedExpenses).toBe('18500.00');
    expect(pnl.cashBasis.rentCollectionsGross).toBe('9000.00');
    expect(pnl.cashBasis.refundsDeducted).toBe('1000.00');
    expect(pnl.cashBasis.rentCollectionsNet).toBe('8000.00');
    expect(pnl.cashBasis.otherIncomeReceived).toBe('1500.00');
    expect(pnl.cashBasis.totalCashInflows).toBe('9500.00');
    expect(pnl.cashBasis.expensePaymentsMade).toBe('16000.00');
    expect(pnl.cashBasis.netCashFlow).toBe('-6500.00');

    // Verify Cash Flow Statement: 50,000 + 9,500 - 16,000 = 43,500.00
    const cfRes = await app.inject({
      method: 'GET',
      url: `/api/v1/accounting/reports/cash-flow?fromDate=${CURRENT_MONTH_KEY}-01&toDate=${CURRENT_MONTH_KEY}-28`,
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(cfRes.statusCode).toBe(200);
    const cf = cfRes.json().data;
    expect(cf.openingCashBalance).toBe('50000.00');
    expect(cf.totalMoneyReceived).toBe('9500.00');
    expect(cf.refundsOutflow).toBe('1000.00');
    expect(cf.moneySpentExpenses).toBe('16000.00');
    expect(cf.netCashMovement).toBe('-6500.00');
    expect(cf.closingCashBalance).toBe('43500.00');

    // Financial PDF Report download
    const reportPdfRes = await app.inject({
      method: 'GET',
      url: `/api/v1/accounting/reports/export/pdf?fromDate=${CURRENT_MONTH_KEY}-01&toDate=${CURRENT_MONTH_KEY}-28`,
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(reportPdfRes.statusCode).toBe(200);
    expect(reportPdfRes.headers['content-type']).toContain('application/pdf');
    expect(reportPdfRes.rawPayload.toString('latin1').startsWith('%PDF-1.4')).toBe(true);

    // 10. Phase 4 Owner Dashboard & Analytics live integration + WARDEN restriction preserved
    const ownerDash = await app.inject({
      method: 'GET',
      url: '/api/v1/dashboard/overview',
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(ownerDash.statusCode).toBe(200);
    expect(ownerDash.json().data.financialOverview.expenseModuleAvailable).toBe(true);
    expect(ownerDash.json().data.financialOverview.monthlyExpenseTotal).toBe('18500.00');
    expect(ownerDash.json().data.financialOverview.netOperatingBalance).toBe('-6500.00');
    expect(ownerDash.json().data.accountingSummary.totalExpensesPaid).toBe('16000.00');

    const ownerAnalytics = await app.inject({
      method: 'GET',
      url: '/api/v1/dashboard/analytics',
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(ownerAnalytics.statusCode).toBe(200);
    expect(ownerAnalytics.json().data.expenseAnalytics.available).toBe(true);
    expect(ownerAnalytics.json().data.expenseAnalytics.expenseTrend.length).toBeGreaterThanOrEqual(
      1,
    );

    const wardenDash = await app.inject({
      method: 'GET',
      url: '/api/v1/dashboard/overview',
      headers: { authorization: `Bearer ${wardenA.token}` },
    });
    expect(wardenDash.statusCode).toBe(200);
    expect(wardenDash.json().data.financialOverview.permitted).toBe(false);

    // 11. RBAC Negative checks & Cross-Tenant Isolation (API + DB Forced RLS across all 15 Phase 10 tables)
    const tenantBlocked = await app.inject({
      method: 'GET',
      url: '/api/v1/expenses',
      headers: { authorization: `Bearer ${tenantA.token}` },
    });
    expect(tenantBlocked.statusCode).toBe(403);

    const crossExp = await app.inject({
      method: 'GET',
      url: `/api/v1/expenses/${utilExpId}`,
      headers: { authorization: `Bearer ${ownerB.token}` },
    });
    expect(crossExp.statusCode).toBe(404);

    const crossVendor = await app.inject({
      method: 'GET',
      url: `/api/v1/vendors/${vendorId}`,
      headers: { authorization: `Bearer ${ownerB.token}` },
    });
    expect(crossVendor.statusCode).toBe(404);

    // Direct PostgreSQL roomorah_app forced RLS isolation across all 15 Phase 10 tables
    const rlsCountsForOrgB = await withTenantContext(
      prisma,
      'roomorah_app',
      { userId: ownerB.userId, organizationId: ownerB.orgId },
      async (tx) => {
        const [
          customCats,
          vendors,
          rules,
          expenses,
          approvals,
          payments,
          attachments,
          recurring,
          jobLogs,
          maintReqs,
          maintExps,
          salaries,
          otherIncomes,
          cfAccounts,
          auditHist,
        ] = await Promise.all([
          tx.expenseCategory.count({ where: { organizationId: ownerA.orgId } }),
          tx.vendor.count({ where: { organizationId: ownerA.orgId } }),
          tx.expenseApprovalRule.count({ where: { organizationId: ownerA.orgId } }),
          tx.expense.count({ where: { organizationId: ownerA.orgId } }),
          tx.expenseApproval.count({ where: { organizationId: ownerA.orgId } }),
          tx.expensePayment.count({ where: { organizationId: ownerA.orgId } }),
          tx.expenseAttachment.count({ where: { organizationId: ownerA.orgId } }),
          tx.recurringExpense.count({ where: { organizationId: ownerA.orgId } }),
          tx.accountingJobLog.count({ where: { organizationId: ownerA.orgId } }),
          tx.maintenanceRequest.count({ where: { organizationId: ownerA.orgId } }),
          tx.maintenanceExpense.count({ where: { organizationId: ownerA.orgId } }),
          tx.staffSalaryExpense.count({ where: { organizationId: ownerA.orgId } }),
          tx.otherIncomeRecord.count({ where: { organizationId: ownerA.orgId } }),
          tx.cashFlowAccount.count({ where: { organizationId: ownerA.orgId } }),
          tx.expenseAuditHistory.count({ where: { organizationId: ownerA.orgId } }),
        ]);
        return {
          customCats,
          vendors,
          rules,
          expenses,
          approvals,
          payments,
          attachments,
          recurring,
          jobLogs,
          maintReqs,
          maintExps,
          salaries,
          otherIncomes,
          cfAccounts,
          auditHist,
        };
      },
    );

    expect(rlsCountsForOrgB).toEqual({
      customCats: 0,
      vendors: 0,
      rules: 0,
      expenses: 0,
      approvals: 0,
      payments: 0,
      attachments: 0,
      recurring: 0,
      jobLogs: 0,
      maintReqs: 0,
      maintExps: 0,
      salaries: 0,
      otherIncomes: 0,
      cfAccounts: 0,
      auditHist: 0,
    });
  });
});
