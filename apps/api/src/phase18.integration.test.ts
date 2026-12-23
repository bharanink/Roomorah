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
import { TestRazorpayAdapter } from './lib/razorpay.js';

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

describe('Phase 18: SaaS Subscriptions, Free Tier, Razorpay Checkout & Webhooks, GST Invoices, Lifecycle Expiry, Super Admin & Isolation', () => {
  let db: PGlite;
  let socketServer: PGLiteSocketServer;
  let prisma: PrismaClient;
  let app: FastifyInstance;
  let razorpay: TestRazorpayAdapter;

  beforeAll(async () => {
    const port = await getAvailablePort();
    db = new PGlite();
    await db.waitReady;

    const migrationsDir = path.resolve(process.cwd(), '../../supabase/migrations');
    const migrationFiles = readdirSync(migrationsDir)
      .filter((file) => /^\d{4}_.+\.sql$/.test(file))
      .sort();
    for (const file of migrationFiles) {
      const sql = readFileSync(path.join(migrationsDir, file), 'utf-8');
      await db.exec(sql);
    }
    const seedSql = readFileSync(path.resolve(process.cwd(), '../../supabase/seed.sql'), 'utf-8');
    await db.exec(seedSql);

    socketServer = new PGLiteSocketServer({ db, host: '127.0.0.1', port, maxConnections: 6 });
    await socketServer.start();

    const databaseUrl = `postgresql://postgres:postgres@127.0.0.1:${port}/postgres?schema=public&sslmode=disable&connection_limit=1`;
    prisma = new PrismaClient({ datasources: { db: { url: databaseUrl } } });
    razorpay = new TestRazorpayAdapter({
      keyId: 'rzp_test_phase18',
      keySecret: 'phase18_test_secret_123456',
      webhookSecret: 'phase18_webhook_secret_123456',
    });

    const env = parseEnv({
      NODE_ENV: 'test',
      DATABASE_URL: databaseUrl,
      DIRECT_URL: databaseUrl,
      JWT_ACCESS_SECRET: 'phase18-test-jwt-secret-key-minimum-32-chars',
      DB_APP_ROLE: 'roomorah_app',
      EMAIL_PROVIDER: 'none',
      STORAGE_PROVIDER: 'memory',
      RAZORPAY_MODE: 'test',
    });

    app = await buildApp({
      env,
      prisma,
      razorpayAdapter: razorpay,
      logger: false,
    });
    await app.ready();
  });

  afterAll(async () => {
    await app?.close();
    await prisma?.$disconnect();
    await socketServer?.stop();
    await db?.close();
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
    const data = res.json().data;
    return {
      userId: data.user.id as string,
      orgId: data.activeWorkspace.organization.id as string,
      token: data.tokens.accessToken as string,
    };
  }

  it('executes full SaaS subscription lifecycle: Free Plan onboarding, coupon preview, checkout idempotency, signature/manipulation checks, duplicate webhooks, GST PDF, grace/expiry, downgrade & Super Admin revenue console', async () => {
    const ownerA = await registerOwner('owner-a@gmail.com', 'GreenNest PG');
    const ownerB = await registerOwner('owner-b@outlook.com', 'Sunrise PG');

    // Grant SUPER_ADMIN to a dedicated platform admin user
    const superAdmin = await registerOwner('platform.admin@roomorah.in', 'Roomorah HQ');
    const superRole = await prisma.role.findFirstOrThrow({
      where: { isSystemRole: true, name: 'SUPER_ADMIN' },
    });
    await prisma.organizationMembership.updateMany({
      where: { userId: superAdmin.userId, organizationId: superAdmin.orgId },
      data: { roleId: superRole.id },
    });

    // 1. Public plans endpoint exposes configurable Free / Starter / Professional / Enterprise tiers
    const pubPlansRes = await app.inject({ method: 'GET', url: '/api/v1/subscriptions/plans' });
    expect(pubPlansRes.statusCode).toBe(200);
    const planCodes = (pubPlansRes.json().data.plans as Array<{ code: string }>).map((p) => p.code);
    expect(planCodes).toEqual(
      expect.arrayContaining(['free', 'starter', 'professional', 'enterprise']),
    );

    // 2. Owner A starts on Free Plan automatically after onboarding, with zero forced paywall
    const curARes = await app.inject({
      method: 'GET',
      url: '/api/v1/subscriptions/current',
      headers: { authorization: `Bearer ${ownerA.token}`, 'x-client-type': 'mobile' },
    });
    expect(curARes.statusCode).toBe(200);
    expect(curARes.json().data.subscription.plan.code).toBe('free');
    expect(curARes.json().data.subscription.status).toBe('active');
    expect(curARes.json().data.subscription.plan.maxProperties).toBe(1);

    // Owner A can immediately create a PG property on Free Plan
    const propRes = await app.inject({
      method: 'POST',
      url: '/api/v1/properties',
      headers: { authorization: `Bearer ${ownerA.token}`, 'x-client-type': 'mobile' },
      payload: {
        propertyName: 'GreenNest Velachery',
        propertyCode: 'GNV1',
        propertyType: 'pg_accommodation',
        contactPerson: 'Arjun',
        contactPhone: '+919840011223',
        addressLine1: '24 Velachery Bypass Rd',
        city: 'Chennai',
        district: 'Chennai',
        state: 'Tamil Nadu',
        postalCode: '600042',
        accommodationType: 'co_ed',
      },
    });
    expect(propRes.statusCode).toBe(201);

    // 3. Unauthorized non-admin owner cannot access Super Admin SaaS controls
    const unauthAdminRes = await app.inject({
      method: 'GET',
      url: '/api/v1/subscriptions/admin/analytics',
      headers: { authorization: `Bearer ${ownerA.token}`, 'x-client-type': 'mobile' },
    });
    expect(unauthAdminRes.statusCode).toBe(403);

    // 4. Coupon preview calculates exact 20% discount + 18% GST (9% CGST + 9% SGST)
    const previewRes = await app.inject({
      method: 'POST',
      url: '/api/v1/subscriptions/coupons/preview',
      headers: { authorization: `Bearer ${ownerA.token}`, 'x-client-type': 'mobile' },
      payload: { planCode: 'starter', billingCycle: 'monthly', couponCode: 'WELCOME20' },
    });
    expect(previewRes.statusCode).toBe(200);
    // 499.00 - 99.80 (20%) = 399.20 taxable; 9% CGST = 35.93 + 9% SGST = 35.93 = 71.86 GST => 471.06
    expect(previewRes.json().data.preview.subtotalAmount).toBe('499.00');
    expect(previewRes.json().data.preview.discountAmount).toBe('99.80');
    expect(previewRes.json().data.preview.taxableAmount).toBe('399.20');
    expect(previewRes.json().data.preview.totalAmount).toBe('471.06');

    // 5. Idempotent checkout creation (client cannot tamper price; duplicate key returns same order)
    const idemKey = 'checkout-ownerA-starter-1';
    const chk1 = await app.inject({
      method: 'POST',
      url: '/api/v1/subscriptions/checkout',
      headers: { authorization: `Bearer ${ownerA.token}`, 'x-client-type': 'mobile' },
      payload: {
        planCode: 'starter',
        billingCycle: 'monthly',
        couponCode: 'WELCOME20',
        preferredMethod: 'upi',
        idempotencyKey: idemKey,
      },
    });
    expect(chk1.statusCode).toBe(201);
    const orderId1 = chk1.json().data.razorpayOrder.orderId as string;
    const invoiceId1 = chk1.json().data.invoice.id as string;
    expect(chk1.json().data.invoice.totalAmount).toBe('471.06');

    const chkDup = await app.inject({
      method: 'POST',
      url: '/api/v1/subscriptions/checkout',
      headers: { authorization: `Bearer ${ownerA.token}`, 'x-client-type': 'mobile' },
      payload: {
        planCode: 'starter',
        billingCycle: 'monthly',
        couponCode: 'WELCOME20',
        idempotencyKey: idemKey,
      },
    });
    expect(chkDup.statusCode).toBe(201);
    expect(chkDup.json().data.razorpayOrder.orderId).toBe(orderId1);

    // 6. Payment signature manipulation rejected & Owner B cross-tenant verify blocked
    const forgedSigRes = await app.inject({
      method: 'POST',
      url: '/api/v1/subscriptions/payments/verify',
      headers: { authorization: `Bearer ${ownerA.token}`, 'x-client-type': 'mobile' },
      payload: {
        razorpayOrderId: orderId1,
        razorpayPaymentId: 'pay_forged_123',
        razorpaySignature: 'deadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef',
      },
    });
    expect(forgedSigRes.statusCode).toBe(400);

    const validPayId1 = 'pay_starter_ok_1';
    const validSig1 = razorpay.signTestPayment(orderId1, validPayId1);

    // Owner B cannot hijack Owner A's valid signature/order!
    const crossTenantVerify = await app.inject({
      method: 'POST',
      url: '/api/v1/subscriptions/payments/verify',
      headers: { authorization: `Bearer ${ownerB.token}`, 'x-client-type': 'mobile' },
      payload: {
        razorpayOrderId: orderId1,
        razorpayPaymentId: validPayId1,
        razorpaySignature: validSig1,
      },
    });
    expect(crossTenantVerify.statusCode).toBe(404);

    // 7. Owner A verifies authentic signature -> Starter activated + Invoice paid + PDF GST download works
    const verifyRes = await app.inject({
      method: 'POST',
      url: '/api/v1/subscriptions/payments/verify',
      headers: { authorization: `Bearer ${ownerA.token}`, 'x-client-type': 'mobile' },
      payload: {
        razorpayOrderId: orderId1,
        razorpayPaymentId: validPayId1,
        razorpaySignature: validSig1,
        paymentMethod: 'upi',
      },
    });
    expect(verifyRes.statusCode).toBe(200);
    expect(verifyRes.json().data.subscription.plan.code).toBe('starter');
    expect(verifyRes.json().data.subscription.status).toBe('active');
    expect(verifyRes.json().data.invoice.status).toBe('paid');

    // PDF Invoice download (Owner A succeeds with %PDF-1.4; Owner B gets 404 isolation block)
    const pdfRes = await app.inject({
      method: 'GET',
      url: `/api/v1/subscriptions/invoices/${invoiceId1}/pdf`,
      headers: { authorization: `Bearer ${ownerA.token}`, 'x-client-type': 'mobile' },
    });
    expect(pdfRes.statusCode).toBe(200);
    expect(pdfRes.headers['content-type']).toContain('application/pdf');
    expect(pdfRes.rawPayload.toString('ascii')).toContain('%PDF-1.4');
    expect(pdfRes.rawPayload.toString('ascii')).toContain('471.06');

    const crossPdfRes = await app.inject({
      method: 'GET',
      url: `/api/v1/subscriptions/invoices/${invoiceId1}/pdf`,
      headers: { authorization: `Bearer ${ownerB.token}`, 'x-client-type': 'mobile' },
    });
    expect(crossPdfRes.statusCode).toBe(404);

    // 8. Upgrade to Professional via signed Razorpay Webhook & test Duplicate Webhook idempotency
    const proChk = await app.inject({
      method: 'POST',
      url: '/api/v1/subscriptions/checkout',
      headers: { authorization: `Bearer ${ownerA.token}`, 'x-client-type': 'mobile' },
      payload: { planCode: 'professional', billingCycle: 'monthly', preferredMethod: 'card' },
    });
    expect(proChk.statusCode).toBe(201);
    const proOrderId = proChk.json().data.razorpayOrder.orderId as string;

    const webhookBody = JSON.stringify({
      id: 'evt_pro_cap_1',
      event: 'payment.captured',
      payload: {
        payment: {
          entity: {
            id: 'pay_pro_webhook_1',
            order_id: proOrderId,
            method: 'card',
          },
        },
      },
    });
    const badWhRes = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/razorpay/subscriptions',
      headers: {
        'content-type': 'application/json',
        'x-razorpay-signature': 'invalid-hmac',
      },
      payload: webhookBody,
    });
    expect(badWhRes.statusCode).toBe(401);

    const whSig = razorpay.signTestWebhook(webhookBody);
    const goodWh1 = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/razorpay/subscriptions',
      headers: {
        'content-type': 'application/json',
        'x-razorpay-signature': whSig,
        'x-razorpay-event-id': 'evt_pro_cap_1',
      },
      payload: webhookBody,
    });
    expect(goodWh1.statusCode).toBe(200);
    expect(goodWh1.json().data.processed).toBe(true);
    expect(goodWh1.json().data.duplicate).toBe(false);

    // Exact replay of same event returns duplicate: true without re-activating
    const goodWhDup = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/razorpay/subscriptions',
      headers: {
        'content-type': 'application/json',
        'x-razorpay-signature': whSig,
        'x-razorpay-event-id': 'evt_pro_cap_1',
      },
      payload: webhookBody,
    });
    expect(goodWhDup.statusCode).toBe(200);
    expect(goodWhDup.json().data.duplicate).toBe(true);

    // 9. Failed payment webhook for Owner B checkout order leaves Owner B on Free Plan cleanly
    const failChk = await app.inject({
      method: 'POST',
      url: '/api/v1/subscriptions/checkout',
      headers: { authorization: `Bearer ${ownerB.token}`, 'x-client-type': 'mobile' },
      payload: { planCode: 'starter', billingCycle: 'monthly' },
    });
    const failOrderId = failChk.json().data.razorpayOrder.orderId as string;
    const failWhBody = JSON.stringify({
      id: 'evt_fail_1',
      event: 'payment.failed',
      payload: {
        payment: {
          entity: {
            id: 'pay_failed_1',
            order_id: failOrderId,
            error_code: 'BAD_REQUEST_ERROR',
            error_description: 'Insufficient balance',
          },
        },
      },
    });
    const failWhRes = await app.inject({
      method: 'POST',
      url: '/api/v1/webhooks/razorpay/subscriptions',
      headers: {
        'content-type': 'application/json',
        'x-razorpay-signature': razorpay.signTestWebhook(failWhBody),
        'x-razorpay-event-id': 'evt_fail_1',
      },
      payload: failWhBody,
    });
    expect(failWhRes.statusCode).toBe(200);
    expect(failWhRes.json().data.processed).toBe(true);

    // 10. Cancel -> Withdraw/Renew -> Grace Period -> Expiry preservation -> Downgrade to Free
    const cancelRes = await app.inject({
      method: 'POST',
      url: '/api/v1/subscriptions/cancel',
      headers: { authorization: `Bearer ${ownerA.token}`, 'x-client-type': 'mobile' },
      payload: { immediate: false, reason: 'Testing period-end cancel' },
    });
    expect(cancelRes.statusCode).toBe(200);
    expect(cancelRes.json().data.subscription.cancelAtPeriodEnd).toBe(true);

    const renewWithdrawRes = await app.inject({
      method: 'POST',
      url: '/api/v1/subscriptions/renew',
      headers: { authorization: `Bearer ${ownerA.token}`, 'x-client-type': 'mobile' },
      payload: {},
    });
    expect(renewWithdrawRes.statusCode).toBe(200);
    expect(renewWithdrawRes.json().data.reactivated).toBe(true);

    // Backdate Owner A period end to test Grace Period + Expiry transitions cleanly without deleting PG data
    await prisma.ownerSubscription.update({
      where: { organizationId: ownerA.orgId },
      data: { currentPeriodEnd: new Date(Date.now() - 86_400_000) },
    });
    const graceCheck = await app.inject({
      method: 'GET',
      url: '/api/v1/subscriptions/current',
      headers: { authorization: `Bearer ${ownerA.token}`, 'x-client-type': 'mobile' },
    });
    expect(graceCheck.json().data.subscription.status).toBe('grace_period');

    await prisma.ownerSubscription.update({
      where: { organizationId: ownerA.orgId },
      data: { gracePeriodEndsAt: new Date(Date.now() - 3_600_000) },
    });
    const expCheck = await app.inject({
      method: 'GET',
      url: '/api/v1/subscriptions/current',
      headers: { authorization: `Bearer ${ownerA.token}`, 'x-client-type': 'mobile' },
    });
    expect(expCheck.json().data.subscription.status).toBe('expired');
    // Properties & invoices still fully intact!
    expect(expCheck.json().data.usage.propertiesCount).toBe(1);
    expect(expCheck.json().data.recentInvoices.length).toBeGreaterThanOrEqual(2);

    const downgradeFreeRes = await app.inject({
      method: 'POST',
      url: '/api/v1/subscriptions/downgrade',
      headers: { authorization: `Bearer ${ownerA.token}`, 'x-client-type': 'mobile' },
      payload: { targetPlanCode: 'free', immediate: true },
    });
    expect(downgradeFreeRes.statusCode).toBe(200);
    expect(downgradeFreeRes.json().data.subscription.plan.code).toBe('free');
    expect(downgradeFreeRes.json().data.subscription.status).toBe('active');

    // 11. Super Admin SaaS Console: Revenue Analytics, Custom Plan Create/Update, Extension, Coupon, Verified Refund
    const ownerASubId = downgradeFreeRes.json().data.subscription.id as string;
    const extendRes = await app.inject({
      method: 'POST',
      url: `/api/v1/subscriptions/admin/subscriptions/${ownerASubId}/extend`,
      headers: { authorization: `Bearer ${superAdmin.token}`, 'x-client-type': 'mobile' },
      payload: { extendDays: 45, targetPlanCode: 'starter', reason: 'Onboarding bonus' },
    });
    expect(extendRes.statusCode).toBe(200);
    expect(extendRes.json().data.subscription.plan.code).toBe('starter');

    const analyticsRes = await app.inject({
      method: 'GET',
      url: '/api/v1/subscriptions/admin/analytics',
      headers: { authorization: `Bearer ${superAdmin.token}`, 'x-client-type': 'mobile' },
    });
    expect(analyticsRes.statusCode).toBe(200);
    const analytics = analyticsRes.json().data.analytics;
    expect(analytics.paidSubscribers).toBe(1);
    expect(analytics.freeSubscribers).toBe(2);
    expect(Number(analytics.mrrInr)).toBe(499);
    expect(Number(analytics.arrInr)).toBe(5988);
    expect(analytics.totalSuccessfulPayments).toBe(2);
    expect(analytics.failedPaymentsCount).toBe(1);

    const newPlanRes = await app.inject({
      method: 'POST',
      url: '/api/v1/subscriptions/admin/plans',
      headers: { authorization: `Bearer ${superAdmin.token}`, 'x-client-type': 'mobile' },
      payload: {
        name: 'Hostel Scale',
        monthlyPriceInr: 2499,
        yearlyPriceInr: 24990,
        maxProperties: 25,
      },
    });
    expect(newPlanRes.statusCode).toBe(201);
    const createdPlanId = newPlanRes.json().data.plan.id as string;

    const patchPlanRes = await app.inject({
      method: 'PATCH',
      url: `/api/v1/subscriptions/admin/plans/${createdPlanId}`,
      headers: { authorization: `Bearer ${superAdmin.token}`, 'x-client-type': 'mobile' },
      payload: { monthlyPriceInr: 2299 },
    });
    expect(patchPlanRes.statusCode).toBe(200);
    expect(patchPlanRes.json().data.plan.monthlyPriceInr).toBe('2299.00');

    const couponCreate = await app.inject({
      method: 'POST',
      url: '/api/v1/subscriptions/admin/coupons',
      headers: { authorization: `Bearer ${superAdmin.token}`, 'x-client-type': 'mobile' },
      payload: { code: 'DIWALI250', discountType: 'fixed', discountValue: 250 },
    });
    expect(couponCreate.statusCode).toBe(201);

    // Issue verified refund on captured transaction
    const txListRes = await app.inject({
      method: 'GET',
      url: '/api/v1/subscriptions/admin/transactions?status=captured',
      headers: { authorization: `Bearer ${superAdmin.token}`, 'x-client-type': 'mobile' },
    });
    expect(txListRes.statusCode).toBe(200);
    const firstCapturedTxId = txListRes.json().data.items[0].id as string;

    const refundRes = await app.inject({
      method: 'POST',
      url: `/api/v1/subscriptions/admin/transactions/${firstCapturedTxId}/refund`,
      headers: { authorization: `Bearer ${superAdmin.token}`, 'x-client-type': 'mobile' },
      payload: { reason: 'Duplicate upgrade adjustment' },
    });
    expect(refundRes.statusCode).toBe(200);
    expect(refundRes.json().data.transaction.status).toBe('refunded');
  });
});
