import type { SaasPaymentTransactionStatus, SubscriptionStatus } from '@roomorah/shared-types';
import {
  adminExtendSubscriptionSchema,
  adminRefundSubscriptionTxSchema,
  cancelSubscriptionSchema,
  createPromotionalCouponSchema,
  createSubscriptionCheckoutSchema,
  downgradeSubscriptionSchema,
  previewCouponSchema,
  recordSubscriptionPaymentFailureSchema,
  subscriptionStatusSchema,
  upsertSubscriptionPlanSchema,
  uuidParamSchema,
  verifySubscriptionPaymentSchema,
} from '@roomorah/validation';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AppEnv } from '../../config/env.js';
import { badRequest, forbidden } from '../../lib/errors.js';
import { buildSuccessResponse } from '../../lib/response.js';
import { sanitizeDownloadFilename } from '../../lib/storage.js';
import { verifyCsrfIfCookieAuth } from '../../plugins/auth.js';
import type { SubscriptionService } from '../../services/subscription.service.js';

interface SubscriptionRoutesOptions {
  env: AppEnv;
  subscriptionService: SubscriptionService;
  authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
}

function parseUuid(raw: string, label: string): string {
  const res = uuidParamSchema.safeParse(raw);
  if (!res.success) {
    throw badRequest(`Invalid ${label} UUID`);
  }
  return res.data;
}

function requireOrg(request: FastifyRequest): string {
  const orgId = request.auth?.activeOrganizationId;
  if (!orgId) {
    throw forbidden('An active organization context is required');
  }
  return orgId;
}

export async function registerSubscriptionRoutes(
  fastify: FastifyInstance,
  options: SubscriptionRoutesOptions,
): Promise<void> {
  const { env, subscriptionService, authenticate } = options;

  // Isolated raw-body Razorpay webhook receiver for SaaS subscriptions
  await fastify.register(async (webhookApp) => {
    webhookApp.removeAllContentTypeParsers();
    webhookApp.addContentTypeParser(
      'application/json',
      { parseAs: 'buffer' },
      (_request, body, done) => {
        done(null, body);
      },
    );

    webhookApp.post(
      '/webhooks/razorpay/subscriptions',
      {
        schema: {
          tags: ['Subscriptions', 'Webhooks'],
          summary: 'Idempotent Razorpay subscription webhook with raw-body HMAC verification',
        },
      },
      async (request) => {
        const rawBody = Buffer.isBuffer(request.body)
          ? request.body
          : Buffer.from(
              typeof request.body === 'string' ? request.body : JSON.stringify(request.body ?? {}),
              'utf8',
            );
        const signatureHeader =
          typeof request.headers['x-razorpay-signature'] === 'string'
            ? request.headers['x-razorpay-signature']
            : undefined;
        const eventIdHeader =
          typeof request.headers['x-razorpay-event-id'] === 'string'
            ? request.headers['x-razorpay-event-id']
            : undefined;

        const result = await subscriptionService.processRazorpaySubscriptionWebhook(
          rawBody,
          signatureHeader,
          eventIdHeader,
          { ipAddress: request.ip },
        );
        return buildSuccessResponse(result, request.id, env.API_VERSION);
      },
    );
  });

  // Public plans catalog (live configurable pricing)
  fastify.get(
    '/subscriptions/plans',
    { schema: { tags: ['Subscriptions'], summary: 'Public SaaS subscription plans' } },
    async (request) => {
      const plans = await subscriptionService.listPublicPlans();
      return buildSuccessResponse({ plans }, request.id, env.API_VERSION);
    },
  );

  // Owner subscription workspace endpoints
  fastify.get('/subscriptions/current', { preHandler: [authenticate] }, async (request) => {
    const orgId = requireOrg(request);
    const data = await subscriptionService.getOwnerDashboard(request.auth!.userId, orgId);
    return buildSuccessResponse(data, request.id, env.API_VERSION);
  });

  fastify.post(
    '/subscriptions/coupons/preview',
    { preHandler: [authenticate] },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireOrg(request);
      const parsed = previewCouponSchema.safeParse(request.body);
      if (!parsed.success) {
        throw badRequest(
          'Invalid coupon preview parameters',
          parsed.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
        );
      }
      const preview = await subscriptionService.previewCoupon(
        request.auth!.userId,
        orgId,
        parsed.data,
      );
      return buildSuccessResponse({ preview }, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/subscriptions/checkout',
    {
      preHandler: [authenticate],
      config: { rateLimit: { max: 20, timeWindow: '1 minute' } },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireOrg(request);
      const parsed = createSubscriptionCheckoutSchema.safeParse(request.body);
      if (!parsed.success) {
        throw badRequest(
          'Invalid checkout request',
          parsed.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
        );
      }
      const result = await subscriptionService.createCheckoutOrder(
        request.auth!.userId,
        orgId,
        parsed.data,
        { ipAddress: request.ip },
      );
      return reply.status(201).send(buildSuccessResponse(result, request.id, env.API_VERSION));
    },
  );

  fastify.post(
    '/subscriptions/payments/verify',
    {
      preHandler: [authenticate],
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireOrg(request);
      const parsed = verifySubscriptionPaymentSchema.safeParse(request.body);
      if (!parsed.success) {
        throw badRequest(
          'Invalid Razorpay verification payload',
          parsed.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
        );
      }
      const result = await subscriptionService.verifySubscriptionPayment(
        request.auth!.userId,
        orgId,
        parsed.data,
        { ipAddress: request.ip },
      );
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/subscriptions/payments/simulate-sandbox',
    {
      preHandler: [authenticate],
      config: { rateLimit: { max: 30, timeWindow: '1 minute' } },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireOrg(request);
      const bodySchema = z.object({
        razorpayOrderId: z.string().trim().min(4).max(128),
        paymentMethod: z.enum(['upi', 'card', 'netbanking', 'wallet']).optional(),
      });
      const parsed = bodySchema.safeParse(request.body);
      if (!parsed.success) {
        throw badRequest('Invalid sandbox simulation payload');
      }
      const result = await subscriptionService.simulateSandboxSubscriptionPayment(
        request.auth!.userId,
        orgId,
        parsed.data,
        { ipAddress: request.ip },
      );
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  fastify.post('/subscriptions/payments/fail', { preHandler: [authenticate] }, async (request) => {
    verifyCsrfIfCookieAuth(request);
    const orgId = requireOrg(request);
    const parsed = recordSubscriptionPaymentFailureSchema.safeParse(request.body);
    if (!parsed.success) {
      throw badRequest('Invalid failure payload');
    }
    const transaction = await subscriptionService.recordPaymentFailure(
      request.auth!.userId,
      orgId,
      {
        razorpayOrderId: parsed.data.razorpayOrderId,
        failureReason: parsed.data.failureReason,
        failureCode: parsed.data.failureCode ?? undefined,
      },
      { ipAddress: request.ip },
    );
    return buildSuccessResponse({ transaction }, request.id, env.API_VERSION);
  });

  fastify.post('/subscriptions/renew', { preHandler: [authenticate] }, async (request) => {
    verifyCsrfIfCookieAuth(request);
    const orgId = requireOrg(request);
    const body = (request.body ?? {}) as {
      preferredMethod?: 'upi' | 'card' | 'netbanking' | 'wallet';
    };
    const result = await subscriptionService.renewSubscription(
      request.auth!.userId,
      orgId,
      body.preferredMethod,
      { ipAddress: request.ip },
    );
    return buildSuccessResponse(result, request.id, env.API_VERSION);
  });

  fastify.post('/subscriptions/downgrade', { preHandler: [authenticate] }, async (request) => {
    verifyCsrfIfCookieAuth(request);
    const orgId = requireOrg(request);
    const parsed = downgradeSubscriptionSchema.safeParse(request.body);
    if (!parsed.success) {
      throw badRequest('Invalid downgrade payload');
    }
    const subscription = await subscriptionService.downgradeSubscription(
      request.auth!.userId,
      orgId,
      {
        targetPlanCode: parsed.data.targetPlanCode,
        billingCycle: parsed.data.billingCycle,
        immediate: parsed.data.immediate,
        reason: parsed.data.reason ?? undefined,
      },
      { ipAddress: request.ip },
    );
    return buildSuccessResponse({ subscription }, request.id, env.API_VERSION);
  });

  fastify.post('/subscriptions/cancel', { preHandler: [authenticate] }, async (request) => {
    verifyCsrfIfCookieAuth(request);
    const orgId = requireOrg(request);
    const parsed = cancelSubscriptionSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      throw badRequest('Invalid cancellation request');
    }
    const subscription = await subscriptionService.cancelSubscription(
      request.auth!.userId,
      orgId,
      {
        immediate: parsed.data.immediate,
        reason: parsed.data.reason ?? undefined,
      },
      { ipAddress: request.ip },
    );
    return buildSuccessResponse({ subscription }, request.id, env.API_VERSION);
  });

  // Invoices & PDF
  fastify.get('/subscriptions/invoices', { preHandler: [authenticate] }, async (request) => {
    const orgId = requireOrg(request);
    const q = z
      .object({
        page: z.coerce.number().int().min(1).default(1),
        limit: z.coerce.number().int().min(1).max(50).default(20),
      })
      .parse(request.query ?? {});
    const data = await subscriptionService.listInvoices(
      request.auth!.userId,
      orgId,
      q.page,
      q.limit,
    );
    return buildSuccessResponse(data, request.id, env.API_VERSION);
  });

  fastify.get(
    '/subscriptions/invoices/:invoiceId',
    { preHandler: [authenticate] },
    async (request) => {
      const orgId = requireOrg(request);
      const { invoiceId } = request.params as { invoiceId: string };
      const invoice = await subscriptionService.getInvoiceDetail(
        request.auth!.userId,
        orgId,
        parseUuid(invoiceId, 'invoice'),
      );
      return buildSuccessResponse({ invoice }, request.id, env.API_VERSION);
    },
  );

  fastify.get(
    '/subscriptions/invoices/:invoiceId/pdf',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const orgId = requireOrg(request);
      const { invoiceId } = request.params as { invoiceId: string };
      const { invoiceNumber, buffer } = await subscriptionService.buildInvoicePdfBuffer(
        request.auth!.userId,
        orgId,
        parseUuid(invoiceId, 'invoice'),
      );
      const fileName = sanitizeDownloadFilename(`roomorah-subscription-${invoiceNumber}.pdf`);
      return reply
        .header('Content-Type', 'application/pdf')
        .header('Content-Disposition', `attachment; filename="${fileName}"`)
        .send(buffer);
    },
  );

  // Super Admin SaaS Console endpoints
  fastify.get('/subscriptions/admin/analytics', { preHandler: [authenticate] }, async (request) => {
    const orgId = requireOrg(request);
    const analytics = await subscriptionService.getAdminRevenueAnalytics(
      request.auth!.userId,
      orgId,
    );
    return buildSuccessResponse({ analytics }, request.id, env.API_VERSION);
  });

  fastify.get('/subscriptions/admin/plans', { preHandler: [authenticate] }, async (request) => {
    const orgId = requireOrg(request);
    const plans = await subscriptionService.listAdminPlans(request.auth!.userId, orgId);
    return buildSuccessResponse({ plans }, request.id, env.API_VERSION);
  });

  fastify.post(
    '/subscriptions/admin/plans',
    { preHandler: [authenticate] },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireOrg(request);
      const parsed = upsertSubscriptionPlanSchema.safeParse(request.body);
      if (!parsed.success) {
        throw badRequest(
          'Invalid subscription plan details',
          parsed.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
        );
      }
      const plan = await subscriptionService.createAdminPlan(
        request.auth!.userId,
        orgId,
        parsed.data,
        { ipAddress: request.ip },
      );
      return reply.status(201).send(buildSuccessResponse({ plan }, request.id, env.API_VERSION));
    },
  );

  fastify.patch(
    '/subscriptions/admin/plans/:planId',
    { preHandler: [authenticate] },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireOrg(request);
      const { planId } = request.params as { planId: string };
      const parsed = upsertSubscriptionPlanSchema.partial().safeParse(request.body);
      if (!parsed.success) {
        throw badRequest('Invalid plan update payload');
      }
      const plan = await subscriptionService.updateAdminPlan(
        request.auth!.userId,
        orgId,
        parseUuid(planId, 'plan'),
        parsed.data,
        { ipAddress: request.ip },
      );
      return buildSuccessResponse({ plan }, request.id, env.API_VERSION);
    },
  );

  fastify.get(
    '/subscriptions/admin/subscriptions',
    { preHandler: [authenticate] },
    async (request) => {
      const orgId = requireOrg(request);
      const q = z
        .object({
          status: subscriptionStatusSchema.optional(),
          planCode: z.string().trim().max(40).optional(),
          page: z.coerce.number().int().min(1).default(1),
          limit: z.coerce.number().int().min(1).max(50).default(20),
        })
        .parse(request.query ?? {});
      const data = await subscriptionService.listAdminSubscriptions(request.auth!.userId, orgId, {
        status: q.status as SubscriptionStatus | undefined,
        planCode: q.planCode,
        page: q.page,
        limit: q.limit,
      });
      return buildSuccessResponse(data, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/subscriptions/admin/subscriptions/:subscriptionId/extend',
    { preHandler: [authenticate] },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireOrg(request);
      const { subscriptionId } = request.params as { subscriptionId: string };
      const parsed = adminExtendSubscriptionSchema.safeParse(request.body);
      if (!parsed.success) {
        throw badRequest('Invalid subscription extension payload');
      }
      const subscription = await subscriptionService.extendAdminSubscription(
        request.auth!.userId,
        orgId,
        parseUuid(subscriptionId, 'subscription'),
        parsed.data,
        { ipAddress: request.ip },
      );
      return buildSuccessResponse({ subscription }, request.id, env.API_VERSION);
    },
  );

  fastify.get('/subscriptions/admin/coupons', { preHandler: [authenticate] }, async (request) => {
    const orgId = requireOrg(request);
    const coupons = await subscriptionService.listAdminCoupons(request.auth!.userId, orgId);
    return buildSuccessResponse({ coupons }, request.id, env.API_VERSION);
  });

  fastify.post(
    '/subscriptions/admin/coupons',
    { preHandler: [authenticate] },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireOrg(request);
      const parsed = createPromotionalCouponSchema.safeParse(request.body);
      if (!parsed.success) {
        throw badRequest('Invalid coupon payload');
      }
      const coupon = await subscriptionService.createAdminCoupon(
        request.auth!.userId,
        orgId,
        parsed.data,
        { ipAddress: request.ip },
      );
      return reply.status(201).send(buildSuccessResponse({ coupon }, request.id, env.API_VERSION));
    },
  );

  fastify.patch(
    '/subscriptions/admin/coupons/:couponId',
    { preHandler: [authenticate] },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireOrg(request);
      const { couponId } = request.params as { couponId: string };
      const body = request.body as { isActive?: boolean };
      const coupon = await subscriptionService.toggleAdminCoupon(
        request.auth!.userId,
        orgId,
        parseUuid(couponId, 'coupon'),
        Boolean(body?.isActive),
      );
      return buildSuccessResponse({ coupon }, request.id, env.API_VERSION);
    },
  );

  fastify.get(
    '/subscriptions/admin/transactions',
    { preHandler: [authenticate] },
    async (request) => {
      const orgId = requireOrg(request);
      const q = z
        .object({
          status: z
            .enum(['created', 'pending', 'captured', 'failed', 'refunded', 'partially_refunded'])
            .optional(),
          page: z.coerce.number().int().min(1).default(1),
          limit: z.coerce.number().int().min(1).max(50).default(20),
        })
        .parse(request.query ?? {});
      const data = await subscriptionService.listAdminTransactions(request.auth!.userId, orgId, {
        status: q.status as SaasPaymentTransactionStatus | undefined,
        page: q.page,
        limit: q.limit,
      });
      return buildSuccessResponse(data, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/subscriptions/admin/transactions/:transactionId/refund',
    { preHandler: [authenticate] },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireOrg(request);
      const { transactionId } = request.params as { transactionId: string };
      const parsed = adminRefundSubscriptionTxSchema.safeParse(request.body);
      if (!parsed.success) {
        throw badRequest('Invalid refund payload');
      }
      const transaction = await subscriptionService.refundAdminTransaction(
        request.auth!.userId,
        orgId,
        parseUuid(transactionId, 'transaction'),
        parsed.data,
        { ipAddress: request.ip },
      );
      return buildSuccessResponse({ transaction }, request.id, env.API_VERSION);
    },
  );
}
