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
  const boundary = '----RoomorahPhase9TestBoundary';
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

// Minimal valid 1x1 PNG header + IDAT + IEND for magic-byte upload verification
const VALID_TINY_PNG = Buffer.from(
  '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
  'hex',
);

describe('Phase 9: Payment Tracking, Razorpay Gateway, Webhooks, Partial Payments, Receipts, Refunds, Reconciliation, Reminders, RBAC & RLS', () => {
  let db: PGlite;
  let socketServer: PGLiteSocketServer;
  let prisma: PrismaClient;
  let app: FastifyInstance;
  let emailAdapter: InMemoryEmailAdapter;
  let whatsappAdapter: InMemoryWhatsappAdapter;
  let razorpayAdapter: TestRazorpayAdapter;

  beforeAll(async () => {
    const port = await getAvailablePort();
    db = new PGlite();
    await db.waitReady;

    // Clean upgrade test: Phases 1..8 (0001..0045 + seed) -> Phase 9 (0046..0053 + seed)
    const migrations = loadOrderedMigrations();
    for (const m of migrations.filter((m) => m.name <= '0045_phase8_indexes_and_constraints.sql')) {
      await db.exec(m.sql);
    }
    const seedSql = readFileSync(path.resolve(process.cwd(), '../../supabase/seed.sql'), 'utf-8');
    await db.exec(seedSql);

    for (const m of migrations.filter((m) => m.name >= '0046_')) {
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
      API_PORT: '4019',
      API_VERSION: '0.1.0',
      LOG_LEVEL: 'silent',
      CORS_ORIGIN: 'http://localhost:5173',
      DATABASE_URL: databaseUrl,
      DB_APP_ROLE: 'roomorah_app',
      JWT_ACCESS_SECRET: 'test-phase9-jwt-secret-key-at-least-32-chars',
      EMAIL_PROVIDER: 'local',
      STORAGE_PROVIDER: 'memory',
      RAZORPAY_MODE: 'test',
      RAZORPAY_KEY_ID: 'rzp_test_roomorah_p9',
      RAZORPAY_KEY_SECRET: 'roomorah_p9_secret_key_for_hmac_tests',
      RAZORPAY_WEBHOOK_SECRET: 'roomorah_p9_webhook_secret_hmac',
      WHATSAPP_PROVIDER: 'local',
      APP_PUBLIC_URL: 'http://localhost:5173',
    });

    emailAdapter = new InMemoryEmailAdapter();
    whatsappAdapter = new InMemoryWhatsappAdapter();
    razorpayAdapter = new TestRazorpayAdapter({
      keyId: env.RAZORPAY_KEY_ID,
      keySecret: env.RAZORPAY_KEY_SECRET,
      webhookSecret: env.RAZORPAY_WEBHOOK_SECRET,
    });

    app = await buildApp({
      env,
      prisma,
      emailAdapter,
      logoStorage: new InMemoryLogoStorageAdapter(),
      razorpayAdapter,
      whatsappAdapter,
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
    const other = await registerOwner(email, `${roleName} PG`);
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

  it('executes complete Phase 9 collection, partial split, Razorpay verify & webhook, refunds, reversals, receipts, reconciliation, reminders, dashboard integration, RBAC & RLS', async () => {
    const ownerA = await registerOwner('phase9.owner.a@roomorah.in', 'Adyar Grand PG');
    const ownerB = await registerOwner('phase9.owner.b@roomorah.in', 'Tambaram Crest PG');
    const tenantMember = await registerOrgMemberWithRole(
      ownerA,
      'phase9.tenant.user@roomorah.in',
      'TENANT',
    );
    const receptionistMember = await registerOrgMemberWithRole(
      ownerA,
      'phase9.receptionist@roomorah.in',
      'RECEPTIONIST',
    );

    // 1. Setup Property -> Building -> Floor -> Room (3 beds)
    const propRes = await app.inject({
      method: 'POST',
      url: '/api/v1/properties',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        propertyName: 'Adyar Residency',
        propertyCode: 'ADY01',
        propertyType: 'pg_accommodation',
        contactPerson: 'Murali',
        contactPhone: '+919876500111',
        addressLine1: '45 LB Road, Adyar',
        city: 'Chennai',
        district: 'Chennai',
        state: 'Tamil Nadu',
        postalCode: '600020',
        accommodationType: 'co_ed',
      },
    });
    expect(propRes.statusCode).toBe(201);
    const propertyId = propRes.json().data.property.id as string;

    const bldRes = await app.inject({
      method: 'POST',
      url: '/api/v1/buildings',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: { propertyId, buildingName: 'North Wing', buildingCode: 'NW' },
    });
    const buildingId = bldRes.json().data.building.id as string;

    const flrRes = await app.inject({
      method: 'POST',
      url: '/api/v1/floors',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: { propertyId, buildingId, floorNumber: 1, floorName: 'Floor 1' },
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
        roomNumber: '201',
        roomName: 'Room 201 Sharing',
        roomType: 'triple',
        maxCapacity: 3,
        monthlyRent: '8000.00',
        securityDeposit: '12000.00',
        initialBedsCount: 3,
      },
    });
    expect(roomRes.statusCode).toBe(201);
    const [bed1Id, bed2Id, bed3Id] = roomRes
      .json()
      .data.room.beds.map((b: { id: string }) => b.id) as [string, string, string];

    const seedCheckedInTenant = async (
      name: string,
      phone: string,
      email: string,
      bedId: string,
      rent: string,
    ) => {
      const tRes = await app.inject({
        method: 'POST',
        url: '/api/v1/tenants',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: { fullName: name, phoneNumber: phone, email, propertyId },
      });
      expect(tRes.statusCode).toBe(201);
      const tenantId = tRes.json().data.tenant.id as string;

      await app.inject({
        method: 'PATCH',
        url: `/api/v1/tenants/${tenantId}/status`,
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: { status: 'active', reason: 'Verified' },
      });

      const aRes = await app.inject({
        method: 'POST',
        url: '/api/v1/allocations',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: {
          tenantId,
          bedId,
          startDate: '2026-12-01',
          agreedMonthlyRent: rent,
          securityDeposit: '12000.00',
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
          checkinAt: '2026-12-01T08:00:00.000Z',
          identityConfirmed: true,
          documentsVerified: true,
          bedAvailabilityConfirmed: true,
          roomConditionConfirmed: true,
        },
      });
      expect(chkRes.statusCode).toBe(200);

      const genRes = await app.inject({
        method: 'POST',
        url: '/api/v1/billing/generate',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: {
          allocationId: allocId,
          billingPeriodKey: '2026-12',
          periodStart: '2026-12-01',
          periodEnd: '2026-12-31',
          invoiceDate: '2026-12-01',
          dueDate: '2026-12-05',
          issueImmediately: true,
        },
      });
      expect(genRes.statusCode).toBe(201);
      const invId = genRes.json().data.invoice.id as string;
      return { tenantId, allocId, invId };
    };

    // 3 residents: T1 (INR 8,000), T2 (INR 6,000), T3 (INR 5,000)
    const t1 = await seedCheckedInTenant(
      'Arjun Natarajan',
      '+919840099111',
      'arjun.tenant@roomorah.in',
      bed1Id,
      '8000.00',
    );
    const t2 = await seedCheckedInTenant(
      'Priya Subramanian',
      '+919840099222',
      'priya.tenant@roomorah.in',
      bed2Id,
      '6000.00',
    );
    const t3 = await seedCheckedInTenant(
      'Vikram Rajagopal',
      '+919840099333',
      'vikram.tenant@roomorah.in',
      bed3Id,
      '5000.00',
    );

    // 2. Partial & Multiple Payments on INR 8,000 Invoice (3,000 + 2,000 + 3,000 -> Paid)
    const p1Res = await app.inject({
      method: 'POST',
      url: '/api/v1/payments',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        invoiceId: t1.invId,
        amount: '3000.00',
        paymentMethod: 'cash',
        idempotencyKey: 'cash-t1-part1',
        notes: 'First partial cash collection',
      },
    });
    expect(p1Res.statusCode).toBe(201);
    const p1 = p1Res.json().data.payment;
    expect(p1.status).toBe('successful');
    expect(p1.invoiceBalanceDue).toBe('5000.00');
    expect(p1.receipt.previousOutstanding).toBe('8000.00');
    expect(p1.receipt.amountReceived).toBe('3000.00');
    expect(p1.receipt.remainingBalance).toBe('5000.00');

    // Idempotency retry returns same payment cleanly
    const p1RetryRes = await app.inject({
      method: 'POST',
      url: '/api/v1/payments',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        invoiceId: t1.invId,
        amount: '3000.00',
        paymentMethod: 'cash',
        idempotencyKey: 'cash-t1-part1',
      },
    });
    expect(p1RetryRes.statusCode).toBe(201);
    expect(p1RetryRes.json().data.payment.id).toBe(p1.id);

    const p2Res = await app.inject({
      method: 'POST',
      url: '/api/v1/payments',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        invoiceId: t1.invId,
        amount: '2000.00',
        paymentMethod: 'upi',
        transactionReference: 'UTR-44556677',
      },
    });
    expect(p2Res.statusCode).toBe(201);
    expect(p2Res.json().data.payment.invoiceBalanceDue).toBe('3000.00');

    // Duplicate transaction reference blocked (409)
    const dupUtrRes = await app.inject({
      method: 'POST',
      url: '/api/v1/payments',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        invoiceId: t1.invId,
        amount: '2000.00',
        paymentMethod: 'upi',
        transactionReference: 'UTR-44556677',
      },
    });
    expect(dupUtrRes.statusCode).toBe(409);

    const p3Res = await app.inject({
      method: 'POST',
      url: '/api/v1/payments',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        invoiceId: t1.invId,
        amount: '3000.00',
        paymentMethod: 'neft',
        transactionReference: 'NEFT-990011',
      },
    });
    expect(p3Res.statusCode).toBe(201);
    const p3 = p3Res.json().data.payment;
    expect(p3.invoiceBalanceDue).toBe('0.00');

    const inv1Check = await app.inject({
      method: 'GET',
      url: `/api/v1/billing/invoices/${t1.invId}`,
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(inv1Check.json().data.invoice.status).toBe('paid');
    expect(inv1Check.json().data.invoice.amountPaid).toBe('8000.00');

    // 3. Offline Proof Upload & Secure Retrieval
    const proofPart = buildMultipartBody('file', 'cash-slip.png', 'image/png', VALID_TINY_PNG);
    const uploadProofRes = await app.inject({
      method: 'POST',
      url: `/api/v1/payments/${p1.id}/proof`,
      headers: {
        authorization: `Bearer ${ownerA.token}`,
        'content-type': proofPart.contentType,
      },
      payload: proofPart.payload,
    });
    expect(uploadProofRes.statusCode).toBe(200);
    expect(uploadProofRes.json().data.payment.hasProof).toBe(true);

    const getProofRes = await app.inject({
      method: 'GET',
      url: `/api/v1/payments/${p1.id}/proof`,
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(getProofRes.statusCode).toBe(200);
    expect(getProofRes.headers['content-type']).toContain('image/png');

    // 4. PDF Receipt Download & Snapshot Integrity (%PDF-1.4)
    const pdfRes = await app.inject({
      method: 'GET',
      url: `/api/v1/payments/${p3.id}/receipt/pdf`,
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(pdfRes.statusCode).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect(pdfRes.body.startsWith('%PDF-1.4')).toBe(true);
    expect(pdfRes.body).toContain(p3.receiptNumber);

    // 5. Overpayment Prevention (409) & Concurrent Overpayment Lock Test
    const overpayDeniedRes = await app.inject({
      method: 'POST',
      url: '/api/v1/payments',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        invoiceId: t2.invId,
        amount: '6500.00',
        paymentMethod: 'cash',
      },
    });
    expect(overpayDeniedRes.statusCode).toBe(409);

    // Two concurrent INR 4,500 payments against INR 6,000 invoice -> only ONE succeeds (row lock!)
    const [raceA, raceB] = await Promise.all([
      app.inject({
        method: 'POST',
        url: '/api/v1/payments',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: { invoiceId: t2.invId, amount: '4500.00', paymentMethod: 'cash' },
      }),
      app.inject({
        method: 'POST',
        url: '/api/v1/payments',
        headers: { authorization: `Bearer ${ownerA.token}` },
        payload: { invoiceId: t2.invId, amount: '4500.00', paymentMethod: 'cash' },
      }),
    ]);
    const raceStatuses = [raceA.statusCode, raceB.statusCode].sort();
    expect(raceStatuses).toEqual([201, 409]);

    const t2PaidId = (raceA.statusCode === 201 ? raceA : raceB).json().data.payment.id as string;

    // Enable allowOverpaymentCredit in Rent Settings, then collect INR 2,500 on remaining INR 1,500 -> INR 1,000 credit balance!
    const rentCfgRes = await app.inject({
      method: 'PUT',
      url: '/api/v1/rent/settings',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        scopeType: 'organization',
        allowOverpaymentCredit: true,
        reason: 'Allow excess payment as tenant credit',
      },
    });
    expect(rentCfgRes.statusCode).toBe(200);
    expect(rentCfgRes.json().data.setting.allowOverpaymentCredit).toBe(true);

    const creditPayRes = await app.inject({
      method: 'POST',
      url: '/api/v1/payments',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        invoiceId: t2.invId,
        amount: '2500.00',
        paymentMethod: 'imps',
        transactionReference: 'IMPS-778800',
        allowOverpayment: true,
      },
    });
    expect(creditPayRes.statusCode).toBe(201);
    expect(creditPayRes.json().data.payment.creditAppliedAmount).toBe('1000.00');

    // 6. Payment Reversal preserves record, issues correction receipt, restores invoice balance
    const revRes = await app.inject({
      method: 'POST',
      url: `/api/v1/payments/${t2PaidId}/reverse`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: { reason: 'Duplicate manual cash entry correction' },
    });
    expect(revRes.statusCode).toBe(200);
    const reversedP = revRes.json().data.payment;
    expect(reversedP.status).toBe('reversed');
    expect(reversedP.reversal.reversalReference).toMatch(/^REV-/);
    expect(reversedP.receipt.isCorrection).toBe(true);
    expect(reversedP.invoiceBalanceDue).toBe('4500.00');

    // Reversing already-reversed payment fails 409
    const revAgainRes = await app.inject({
      method: 'POST',
      url: `/api/v1/payments/${t2PaidId}/reverse`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: { reason: 'Duplicate reverse' },
    });
    expect(revAgainRes.statusCode).toBe(409);

    // 7. Partial & Gateway Refunds (Prevent over-refunding)
    const partialRefundRes = await app.inject({
      method: 'POST',
      url: `/api/v1/payments/${p3.id}/refunds`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        amount: '1000.00',
        refundType: 'partial',
        refundChannel: 'offline_bank',
        reason: 'Overcharge electricity waiver refund',
        refundReference: 'BANK-RF-101',
      },
    });
    expect(partialRefundRes.statusCode).toBe(201);
    expect(partialRefundRes.json().data.refund.refundNumber).toMatch(/^RFND-/);

    const overRefundRes = await app.inject({
      method: 'POST',
      url: `/api/v1/payments/${p3.id}/refunds`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        amount: '2500.00',
        refundType: 'partial',
        refundChannel: 'offline_cash',
        reason: 'Exceeds refundable 2000.00',
      },
    });
    expect(overRefundRes.statusCode).toBe(409);

    // 8. Razorpay Online Payment Order + Signature Tampering + Valid Verify + Raw-Body Webhook
    const orderRes = await app.inject({
      method: 'POST',
      url: '/api/v1/payments/razorpay/order',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: { invoiceId: t3.invId, notes: 'Dec Rent online' },
    });
    expect(orderRes.statusCode).toBe(201);
    const gwOrder = orderRes.json().data.order;
    const initiatedPayId = orderRes.json().data.paymentId as string;
    expect(gwOrder.gatewayOrderId).toMatch(/^order_test_/);

    // Tampered callback signature rejected; invoice remains unpaid!
    const badVerifyRes = await app.inject({
      method: 'POST',
      url: '/api/v1/payments/razorpay/verify',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        razorpayOrderId: gwOrder.gatewayOrderId,
        razorpayPaymentId: 'pay_test_99001',
        razorpaySignature: '00001111222233334444555566667777',
      },
    });
    expect(badVerifyRes.statusCode).toBe(400);

    // Valid server-side HMAC verification marks payment successful & invoice paid
    const validSig = razorpayAdapter.signTestPayment(gwOrder.gatewayOrderId, 'pay_test_99001');
    const okVerifyRes = await app.inject({
      method: 'POST',
      url: '/api/v1/payments/razorpay/verify',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        razorpayOrderId: gwOrder.gatewayOrderId,
        razorpayPaymentId: 'pay_test_99001',
        razorpaySignature: validSig,
      },
    });
    expect(okVerifyRes.statusCode).toBe(200);
    expect(okVerifyRes.json().data.payment.id).toBe(initiatedPayId);
    expect(okVerifyRes.json().data.payment.status).toBe('successful');
    expect(okVerifyRes.json().data.payment.invoiceBalanceDue).toBe('0.00');

    // Webhook raw-body HMAC: test BOTH out-of-order failed event (ignored!) and duplicate capture event (idempotent!)
    const captureBodyStr = JSON.stringify({
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_test_99001',
            order_id: gwOrder.gatewayOrderId,
            amount: 500000,
            status: 'captured',
          },
        },
      },
    });
    const badWhRes = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/razorpay',
      headers: {
        'content-type': 'application/json',
        'x-razorpay-signature': 'deadbeef',
        'x-razorpay-event-id': 'evt_cap_001',
      },
      payload: captureBodyStr,
    });
    expect(badWhRes.statusCode).toBe(401);

    const whSig = razorpayAdapter.signTestWebhook(captureBodyStr);
    const okWhRes = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/razorpay',
      headers: {
        'content-type': 'application/json',
        'x-razorpay-signature': whSig,
        'x-razorpay-event-id': 'evt_cap_001',
      },
      payload: captureBodyStr,
    });
    expect(okWhRes.statusCode).toBe(200);
    expect(okWhRes.json().data.processed).toBe(true);
    expect(okWhRes.json().data.duplicate).toBe(false);

    // Repeat webhook with same event ID -> idempotent duplicate: true (zero double-credit!)
    const dupWhRes = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/razorpay',
      headers: {
        'content-type': 'application/json',
        'x-razorpay-signature': whSig,
        'x-razorpay-event-id': 'evt_cap_001',
      },
      payload: captureBodyStr,
    });
    expect(dupWhRes.statusCode).toBe(200);
    expect(dupWhRes.json().data.duplicate).toBe(true);

    // Out-of-order payment.failed event must NOT downgrade already-successful payment
    const failBodyStr = JSON.stringify({
      event: 'payment.failed',
      payload: {
        payment: {
          entity: { id: 'pay_test_99001', order_id: gwOrder.gatewayOrderId, status: 'failed' },
        },
      },
    });
    const failWhRes = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/razorpay',
      headers: {
        'content-type': 'application/json',
        'x-razorpay-signature': razorpayAdapter.signTestWebhook(failBodyStr),
        'x-razorpay-event-id': 'evt_fail_late',
      },
      payload: failBodyStr,
    });
    expect(failWhRes.statusCode).toBe(200);
    const pGwCheck = await app.inject({
      method: 'GET',
      url: `/api/v1/payments/${initiatedPayId}`,
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(pGwCheck.json().data.payment.status).toBe('successful');

    // Gateway full refund creates rfnd_test_... & marks status refunded
    const gwRefundRes = await app.inject({
      method: 'POST',
      url: `/api/v1/payments/${initiatedPayId}/refunds`,
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        amount: '5000.00',
        refundType: 'full',
        refundChannel: 'gateway_razorpay',
        reason: 'Tenant early move-out full refund',
      },
    });
    expect(gwRefundRes.statusCode).toBe(201);
    expect(gwRefundRes.json().data.refund.gatewayRefundId).toMatch(/^rfnd_test_/);

    // 9. Payment Reconciliation & Summary Reports
    const unmatchedRes = await app.inject({
      method: 'GET',
      url: '/api/v1/payments/unmatched',
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(unmatchedRes.statusCode).toBe(200);
    expect(unmatchedRes.json().data.payments.length).toBeGreaterThan(0);

    const recCreateRes = await app.inject({
      method: 'POST',
      url: '/api/v1/payments/reconciliation',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        paymentId: p1.id,
        matchSource: 'manual',
        externalReference: 'CASH-REG-DAY1',
        matchedAmount: '3000.00',
        reconciliationStatus: 'matched',
      },
    });
    expect(recCreateRes.statusCode).toBe(201);
    expect(recCreateRes.json().data.record.discrepancyAmount).toBe('0.00');

    const reportRes = await app.inject({
      method: 'GET',
      url: '/api/v1/payments/reports/summary',
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(reportRes.statusCode).toBe(200);
    const report = reportRes.json().data;
    // Gross confirmed = 3000 + 2000 + 3000 + 2500 + 5000 = 15500.00; Refunds = 1000 + 5000 = 6000.00; Net = 9500.00
    expect(report.totalGrossCollected).toBe('15500.00');
    expect(report.totalRefunds).toBe('6000.00');
    expect(report.totalNetCollected).toBe('9500.00');

    // 10. Tenant Payment Ledger & Phase 4 Dashboard + Phase 6 Tenant Detail Integration
    const ledgerRes = await app.inject({
      method: 'GET',
      url: `/api/v1/tenants/${t1.tenantId}/payment-ledger`,
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(ledgerRes.statusCode).toBe(200);
    expect(ledgerRes.json().data.summary.totalPaid).toBe('8000.00');
    expect(ledgerRes.json().data.summary.totalRefunded).toBe('1000.00');
    expect(ledgerRes.json().data.summary.netCollected).toBe('7000.00');

    const dashRes = await app.inject({
      method: 'GET',
      url: '/api/v1/dashboard/overview',
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(dashRes.statusCode).toBe(200);
    const dash = dashRes.json().data;
    const rentCollectedKpi = dash.kpis.find((k: { key: string }) => k.key === 'rent_collected');
    expect(rentCollectedKpi.availability).toBe('available');
    expect(rentCollectedKpi.value).toBe('9500.00');
    expect(dash.paymentSummary.totalNetCollected).toBe('9500.00');

    const tDetailRes = await app.inject({
      method: 'GET',
      url: `/api/v1/tenants/${t1.tenantId}`,
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(tDetailRes.statusCode).toBe(200);
    expect(tDetailRes.json().data.tenant.recentPayments.length).toBe(3);

    // 11. Reminders: In-App + Email + WhatsApp + Opt-out + Deduplication
    const remCfgRes = await app.inject({
      method: 'POST',
      url: '/api/v1/payment-reminders',
      headers: { authorization: `Bearer ${ownerA.token}` },
      payload: {
        scheduleName: 'Overdue & Partial Collection Chase',
        upcomingDueDays: 5,
        remindDueToday: true,
        overdueIntervalDays: 2,
        remindPartialBalance: true,
        channelInApp: true,
        channelEmail: true,
        channelWhatsapp: true,
        isEnabled: true,
        optedOutTenantIds: [t3.tenantId],
      },
    });
    expect(remCfgRes.statusCode).toBe(200);

    const dispatch1 = await app.inject({
      method: 'POST',
      url: '/api/v1/payment-reminders/dispatch',
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(dispatch1.statusCode).toBe(200);
    expect(dispatch1.json().data.sentCount).toBeGreaterThanOrEqual(3);
    expect(emailAdapter.sent.some((m) => m.kind === 'payment_reminder')).toBe(true);
    expect(whatsappAdapter.sent.length).toBeGreaterThan(0);

    // Repeat same-day dispatch skips duplicates cleanly
    const dispatch2 = await app.inject({
      method: 'POST',
      url: '/api/v1/payment-reminders/dispatch',
      headers: { authorization: `Bearer ${ownerA.token}` },
    });
    expect(dispatch2.statusCode).toBe(200);
    expect(dispatch2.json().data.sentCount).toBe(0);
    expect(dispatch2.json().data.skippedCount).toBeGreaterThan(0);

    // 12. RBAC & Cross-Tenant Isolation + PostgreSQL Forced RLS across all 10 Phase 9 tables
    const tenantCollectDenied = await app.inject({
      method: 'POST',
      url: '/api/v1/payments',
      headers: { authorization: `Bearer ${tenantMember.token}` },
      payload: { invoiceId: t2.invId, amount: '500.00', paymentMethod: 'cash' },
    });
    expect(tenantCollectDenied.statusCode).toBe(403);

    const recepRefundDenied = await app.inject({
      method: 'POST',
      url: `/api/v1/payments/${p1.id}/refunds`,
      headers: { authorization: `Bearer ${receptionistMember.token}` },
      payload: {
        amount: '100.00',
        refundType: 'partial',
        refundChannel: 'offline_cash',
        reason: 'Unauthorized refund attempt',
      },
    });
    expect(recepRefundDenied.statusCode).toBe(403);

    const crossTenantPayment = await app.inject({
      method: 'GET',
      url: `/api/v1/payments/${p1.id}`,
      headers: { authorization: `Bearer ${ownerB.token}` },
    });
    expect(crossTenantPayment.statusCode).toBe(404);

    // Direct DB RLS verification under non-privileged `roomorah_app`
    const orgBVisibleCounts = await withTenantContext(
      prisma,
      'roomorah_app',
      { userId: ownerB.userId, organizationId: ownerB.orgId },
      async (tx) => {
        const [p, pa, pgo, pge, pr, pref, prev, prr, prem, prl] = await Promise.all([
          tx.payment.count({ where: { organizationId: ownerA.orgId } }),
          tx.paymentAllocation.count({ where: { organizationId: ownerA.orgId } }),
          tx.paymentGatewayOrder.count({ where: { organizationId: ownerA.orgId } }),
          tx.paymentGatewayEvent.count({ where: { organizationId: ownerA.orgId } }),
          tx.paymentReceipt.count({ where: { organizationId: ownerA.orgId } }),
          tx.paymentRefund.count({ where: { organizationId: ownerA.orgId } }),
          tx.paymentReversal.count({ where: { organizationId: ownerA.orgId } }),
          tx.paymentReconciliationRecord.count({ where: { organizationId: ownerA.orgId } }),
          tx.paymentReminder.count({ where: { organizationId: ownerA.orgId } }),
          tx.paymentReminderLog.count({ where: { organizationId: ownerA.orgId } }),
        ]);
        return { p, pa, pgo, pge, pr, pref, prev, prr, prem, prl };
      },
    );
    expect(Object.values(orgBVisibleCounts).every((count) => count === 0)).toBe(true);
  });
});
