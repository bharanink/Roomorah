import {
  createPaymentSchema,
  createRazorpayOrderSchema,
  createReconciliationSchema,
  createRefundSchema,
  paymentListQuerySchema,
  paymentReportQuerySchema,
  receiptListQuerySchema,
  refundListQuerySchema,
  reversePaymentSchema,
  upsertPaymentReminderSchema,
  uuidParamSchema,
  verifyRazorpayPaymentSchema,
} from '@roomorah/validation';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z, type ZodTypeAny } from 'zod';
import type { AppEnv } from '../../config/env.js';
import { badRequest, forbidden } from '../../lib/errors.js';
import { buildSuccessResponse } from '../../lib/response.js';
import { sanitizeDownloadFilename } from '../../lib/storage.js';
import { verifyCsrfIfCookieAuth } from '../../plugins/auth.js';
import type { PaymentService } from '../../services/payment.service.js';

interface PaymentRoutesOptions {
  env: AppEnv;
  paymentService: PaymentService;
  authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
}

const reminderHistoryQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

function parseUuidParam(raw: string, label: string): string {
  const parsed = uuidParamSchema.safeParse(raw);
  if (!parsed.success) {
    throw badRequest(`Invalid ${label} UUID`);
  }
  return parsed.data;
}

function requireActiveOrganizationId(request: FastifyRequest): string {
  const orgId = request.auth?.activeOrganizationId;
  if (!orgId) {
    throw forbidden('An active organization context is required');
  }
  return orgId;
}

function parseSchema<TSchema extends ZodTypeAny>(
  schema: TSchema,
  data: unknown,
  message: string,
): z.infer<TSchema> {
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    throw badRequest(
      message,
      parsed.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    );
  }
  return parsed.data;
}

export async function registerPaymentRoutes(
  fastify: FastifyInstance,
  options: PaymentRoutesOptions,
): Promise<void> {
  const { env, paymentService, authenticate } = options;

  // ---------------------------------------------------------------------------
  // Isolated Raw-Body Razorpay Webhook Plugin (no session auth; HMAC verified)
  // ---------------------------------------------------------------------------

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
      '/webhooks/razorpay',
      {
        schema: {
          tags: ['Payments', 'Webhooks'],
          summary: 'Idempotent Razorpay webhook receiver with strict raw-body HMAC verification',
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

        const result = await paymentService.processRazorpayWebhook(
          rawBody,
          signatureHeader,
          eventIdHeader,
          { ipAddress: request.ip },
        );
        return buildSuccessResponse(result, request.id, env.API_VERSION);
      },
    );
  });

  // ---------------------------------------------------------------------------
  // Razorpay Order & Verification
  // ---------------------------------------------------------------------------

  fastify.post(
    '/payments/razorpay/order',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Payments'],
        summary: 'Create server-verified Razorpay checkout order for an invoice',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(
        createRazorpayOrderSchema,
        request.body,
        'Razorpay order validation failed',
      );
      const result = await paymentService.createRazorpayOrder(request.auth!.userId, orgId, input, {
        ipAddress: request.ip,
      });
      return reply.status(201).send(buildSuccessResponse(result, request.id, env.API_VERSION));
    },
  );

  fastify.post(
    '/payments/razorpay/verify',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Payments'],
        summary: 'Verify Razorpay payment signature server-side and confirm payment atomically',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(
        verifyRazorpayPaymentSchema,
        request.body,
        'Razorpay payment verification payload invalid',
      );
      const payment = await paymentService.verifyRazorpayPayment(
        request.auth!.userId,
        orgId,
        input,
        { ipAddress: request.ip },
      );
      return buildSuccessResponse({ payment }, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/payments/razorpay/simulate-sandbox',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Payments'],
        summary: 'Local dev-only sandbox payment helper using TestRazorpayAdapter HMAC signing',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const body = parseSchema(
        z.object({ razorpayOrderId: z.string().trim().min(4).max(128) }),
        request.body,
        'Razorpay sandbox simulation payload invalid',
      );
      const payment = await paymentService.simulateSandboxPayment(
        request.auth!.userId,
        orgId,
        body.razorpayOrderId,
        { ipAddress: request.ip },
      );
      return buildSuccessResponse({ payment }, request.id, env.API_VERSION);
    },
  );

  // ---------------------------------------------------------------------------
  // Reconciliation & Unmatched Transactions
  // ---------------------------------------------------------------------------

  fastify.get(
    '/payments/reconciliation',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Payments', 'Reconciliation'],
        summary: 'List payment reconciliation history records',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const data = await paymentService.listReconciliations(request.auth!.userId, orgId);
      return buildSuccessResponse(data, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/payments/reconciliation',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Payments', 'Reconciliation'],
        summary: 'Record gateway, UPI, bank statement, or manual payment reconciliation match',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(
        createReconciliationSchema,
        request.body,
        'Reconciliation payload validation failed',
      );
      const record = await paymentService.createReconciliation(request.auth!.userId, orgId, input, {
        ipAddress: request.ip,
      });
      return reply.status(201).send(buildSuccessResponse({ record }, request.id, env.API_VERSION));
    },
  );

  fastify.get(
    '/payments/unmatched',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Payments', 'Reconciliation'],
        summary: 'List payments and statement entries pending reconciliation',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const data = await paymentService.listUnmatchedPayments(request.auth!.userId, orgId);
      return buildSuccessResponse(data, request.id, env.API_VERSION);
    },
  );

  // ---------------------------------------------------------------------------
  // Financial Collection Reports
  // ---------------------------------------------------------------------------

  fastify.get(
    '/payments/reports/summary',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Payments', 'Reports'],
        summary:
          'Get real-time gross, refund, net collection metrics and method/property breakdowns',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        paymentReportQuerySchema,
        request.query,
        'Invalid payment report filters',
      );
      const summary = await paymentService.getPaymentSummaryReport(request.auth!.userId, orgId, {
        propertyId: query.propertyId,
        fromDate: query.fromDate ?? undefined,
        toDate: query.toDate ?? undefined,
      });
      return buildSuccessResponse(summary, request.id, env.API_VERSION);
    },
  );

  fastify.get(
    '/payments/reports/collections',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Payments', 'Reports'],
        summary: 'Get daily and monthly collection trends separating gross payments and refunds',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        paymentReportQuerySchema,
        request.query,
        'Invalid collection report filters',
      );
      const summary = await paymentService.getPaymentSummaryReport(request.auth!.userId, orgId, {
        propertyId: query.propertyId,
        fromDate: query.fromDate ?? undefined,
        toDate: query.toDate ?? undefined,
      });
      return buildSuccessResponse(summary, request.id, env.API_VERSION);
    },
  );

  // ---------------------------------------------------------------------------
  // Core Payments (Collect Offline, List, Detail, Proof Upload/Download, Reverse)
  // ---------------------------------------------------------------------------

  fastify.post(
    '/payments',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Payments'],
        summary: 'Collect and confirm an offline/manual payment against an open invoice',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(createPaymentSchema, request.body, 'Payment validation failed');
      const payment = await paymentService.createPayment(
        request.auth!.userId,
        orgId,
        {
          ...input,
          idempotencyKey: input.idempotencyKey ?? undefined,
          customMethodLabel: input.customMethodLabel ?? undefined,
          transactionReference: input.transactionReference ?? undefined,
          notes: input.notes ?? undefined,
        },
        { ipAddress: request.ip },
      );
      return reply.status(201).send(buildSuccessResponse({ payment }, request.id, env.API_VERSION));
    },
  );

  fastify.get(
    '/payments',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Payments'],
        summary: 'List payments with pagination, search, method, status and date filters',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        paymentListQuerySchema,
        request.query,
        'Invalid payment listing query',
      );
      const data = await paymentService.listPayments(request.auth!.userId, orgId, {
        ...query,
        fromDate: query.fromDate ?? undefined,
        toDate: query.toDate ?? undefined,
      });
      return buildSuccessResponse(
        {
          ...data,
          totalPages: Math.max(1, Math.ceil(data.total / data.limit)),
        },
        request.id,
        env.API_VERSION,
      );
    },
  );

  fastify.get<{ Params: { id: string } }>(
    '/payments/:id',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Payments'],
        summary:
          'Get payment details including allocations, receipt, refunds, reversal, and reconciliation',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const paymentId = parseUuidParam(request.params.id, 'id');
      const payment = await paymentService.getPaymentDetails(
        request.auth!.userId,
        orgId,
        paymentId,
      );
      return buildSuccessResponse({ payment }, request.id, env.API_VERSION);
    },
  );

  fastify.post<{ Params: { id: string } }>(
    '/payments/:id/proof',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Payments'],
        summary: 'Upload private offline payment proof image or PDF',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const paymentId = parseUuidParam(request.params.id, 'id');
      const filePart = await request.file();
      if (!filePart) throw badRequest('Payment proof file upload is required');
      const buffer = await filePart.toBuffer();
      const payment = await paymentService.uploadPaymentProof(
        request.auth!.userId,
        orgId,
        paymentId,
        buffer,
        filePart.mimetype,
        { ipAddress: request.ip },
      );
      return buildSuccessResponse({ payment }, request.id, env.API_VERSION);
    },
  );

  fastify.get<{ Params: { id: string } }>(
    '/payments/:id/proof',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Payments'],
        summary: 'Download authorized payment proof file',
      },
    },
    async (request, reply) => {
      const orgId = requireActiveOrganizationId(request);
      const paymentId = parseUuidParam(request.params.id, 'id');
      const file = await paymentService.getPaymentProofBytes(
        request.auth!.userId,
        orgId,
        paymentId,
      );
      reply.header('Content-Type', file.mimeType);
      reply.header(
        'Content-Disposition',
        `attachment; filename="${sanitizeDownloadFilename(file.filename, 'payment-proof')}"`,
      );
      reply.header('Cache-Control', 'private, no-store');
      reply.header('X-Content-Type-Options', 'nosniff');
      return reply.send(file.data);
    },
  );

  fastify.post<{ Params: { id: string } }>(
    '/payments/:id/reverse',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Payments'],
        summary:
          'Reverse a confirmed payment preserving audit history and issuing correction receipt',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const paymentId = parseUuidParam(request.params.id, 'id');
      const input = parseSchema(
        reversePaymentSchema,
        request.body,
        'Payment reversal reason is required',
      );
      const payment = await paymentService.reversePayment(
        request.auth!.userId,
        orgId,
        paymentId,
        input,
        { ipAddress: request.ip },
      );
      return buildSuccessResponse({ payment }, request.id, env.API_VERSION);
    },
  );

  // ---------------------------------------------------------------------------
  // Receipts
  // ---------------------------------------------------------------------------

  fastify.get<{ Params: { id: string } }>(
    '/payments/:id/receipt',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Payments', 'Receipts'],
        summary: 'Get payment receipt metadata for a payment',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const paymentId = parseUuidParam(request.params.id, 'id');
      const receipt = await paymentService.getPaymentReceipt(
        request.auth!.userId,
        orgId,
        paymentId,
      );
      return buildSuccessResponse({ receipt }, request.id, env.API_VERSION);
    },
  );

  fastify.get<{ Params: { id: string } }>(
    '/payments/:id/receipt/pdf',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Payments', 'Receipts'],
        summary: 'Download %PDF-1.4 binary receipt for a payment',
      },
    },
    async (request, reply) => {
      const orgId = requireActiveOrganizationId(request);
      const paymentId = parseUuidParam(request.params.id, 'id');
      const { buffer, filename } = await paymentService.getReceiptPdf(
        request.auth!.userId,
        orgId,
        paymentId,
        true,
      );
      reply.header('Content-Type', 'application/pdf');
      reply.header('Content-Disposition', `attachment; filename="${filename}"`);
      return reply.send(buffer);
    },
  );

  fastify.get(
    '/receipts',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Receipts'],
        summary: 'List immutable payment receipts',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        receiptListQuerySchema,
        request.query,
        'Invalid receipt query filters',
      );
      const data = await paymentService.listReceipts(request.auth!.userId, orgId, query);
      return buildSuccessResponse(
        {
          ...data,
          totalPages: Math.max(1, Math.ceil(data.total / data.limit)),
        },
        request.id,
        env.API_VERSION,
      );
    },
  );

  fastify.get<{ Params: { id: string } }>(
    '/receipts/:id',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Receipts'],
        summary: 'Get payment receipt metadata by receipt ID',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const receiptId = parseUuidParam(request.params.id, 'id');
      const receipt = await paymentService.getReceiptById(request.auth!.userId, orgId, receiptId);
      return buildSuccessResponse({ receipt }, request.id, env.API_VERSION);
    },
  );

  fastify.get<{ Params: { id: string } }>(
    '/receipts/:id/pdf',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Receipts'],
        summary: 'Download %PDF-1.4 binary receipt by receipt ID',
      },
    },
    async (request, reply) => {
      const orgId = requireActiveOrganizationId(request);
      const receiptId = parseUuidParam(request.params.id, 'id');
      const { buffer, filename } = await paymentService.getReceiptPdf(
        request.auth!.userId,
        orgId,
        receiptId,
        false,
      );
      reply.header('Content-Type', 'application/pdf');
      reply.header('Content-Disposition', `attachment; filename="${filename}"`);
      return reply.send(buffer);
    },
  );

  // ---------------------------------------------------------------------------
  // Refunds
  // ---------------------------------------------------------------------------

  fastify.post<{ Params: { id: string } }>(
    '/payments/:id/refunds',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Payments', 'Refunds'],
        summary: 'Issue full or partial refund against a confirmed payment without over-refunding',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const paymentId = parseUuidParam(request.params.id, 'id');
      const input = parseSchema(createRefundSchema, request.body, 'Refund validation failed');
      const refund = await paymentService.createRefund(
        request.auth!.userId,
        orgId,
        paymentId,
        input,
        { ipAddress: request.ip },
      );
      const payment = await paymentService.getPaymentDetails(
        request.auth!.userId,
        orgId,
        paymentId,
      );
      return reply
        .status(201)
        .send(buildSuccessResponse({ refund, payment }, request.id, env.API_VERSION));
    },
  );

  fastify.get(
    '/refunds',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Refunds'],
        summary: 'List refund records',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        refundListQuerySchema,
        request.query,
        'Invalid refund query filters',
      );
      const data = await paymentService.listRefunds(request.auth!.userId, orgId, query);
      return buildSuccessResponse(
        {
          ...data,
          totalPages: Math.max(1, Math.ceil(data.total / data.limit)),
        },
        request.id,
        env.API_VERSION,
      );
    },
  );

  fastify.get<{ Params: { id: string } }>(
    '/refunds/:id',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Refunds'],
        summary: 'Get refund details by refund ID',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const refundId = parseUuidParam(request.params.id, 'id');
      const refund = await paymentService.getRefundById(request.auth!.userId, orgId, refundId);
      return buildSuccessResponse({ refund }, request.id, env.API_VERSION);
    },
  );

  // ---------------------------------------------------------------------------
  // Tenant Payment Ledger & Payment Reminders
  // ---------------------------------------------------------------------------

  fastify.get<{ Params: { id: string } }>(
    '/tenants/:id/payment-ledger',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Payments', 'Tenants'],
        summary:
          'Get complete tenant financial ledger reconciling invoices, payments, refunds and receipts',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const tenantId = parseUuidParam(request.params.id, 'id');
      const ledger = await paymentService.getTenantPaymentLedger(
        request.auth!.userId,
        orgId,
        tenantId,
      );
      return buildSuccessResponse(ledger, request.id, env.API_VERSION);
    },
  );

  fastify.get(
    '/payment-reminders',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Payments', 'Reminders'],
        summary: 'List payment reminder configurations and recent delivery history',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const data = await paymentService.listReminders(request.auth!.userId, orgId);
      return buildSuccessResponse(data, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/payment-reminders',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Payments', 'Reminders'],
        summary: 'Create or update payment reminder rules and channel preferences',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(
        upsertPaymentReminderSchema,
        request.body,
        'Payment reminder validation failed',
      );
      const reminder = await paymentService.upsertReminder(request.auth!.userId, orgId, input, {
        ipAddress: request.ip,
      });
      return buildSuccessResponse({ reminder }, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/payment-reminders/dispatch',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Payments', 'Reminders'],
        summary: 'Evaluate due/overdue/partial invoices and dispatch deduplicated reminders',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const result = await paymentService.dispatchReminders(request.auth!.userId, orgId, {
        ipAddress: request.ip,
      });
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  fastify.get(
    '/payment-reminders/history',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Payments', 'Reminders'],
        summary: 'List paginated payment reminder delivery history',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        reminderHistoryQuerySchema,
        request.query,
        'Invalid reminder history query',
      );
      const data = await paymentService.listReminderHistory(request.auth!.userId, orgId, query);
      return buildSuccessResponse(
        {
          logs: data.items,
          items: data.items,
          total: data.total,
          page: data.page,
          limit: data.limit,
          totalPages: Math.max(1, Math.ceil(data.total / data.limit)),
        },
        request.id,
        env.API_VERSION,
      );
    },
  );
}
