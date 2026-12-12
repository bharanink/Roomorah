import {
  adjustInvoiceSchema,
  applyLateFeeSchema,
  billingReportQuerySchema,
  bulkGenerateInvoicesSchema,
  cancelInvoiceSchema,
  createAdditionalChargeSchema,
  createBillingDiscountSchema,
  createLateFeePolicySchema,
  createUtilityMeterSchema,
  createUtilityReadingSchema,
  generateSingleInvoiceSchema,
  invoiceListQuerySchema,
  rentSettingScopeSchema,
  updateAdditionalChargeSchema,
  upsertBillingCycleSchema,
  upsertRentSettingSchema,
  uuidParamSchema,
  waiveLateFeeSchema,
} from '@roomorah/validation';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z, type ZodTypeAny } from 'zod';
import type { AppEnv } from '../../config/env.js';
import { badRequest, forbidden } from '../../lib/errors.js';
import { buildSuccessResponse } from '../../lib/response.js';
import { verifyCsrfIfCookieAuth } from '../../plugins/auth.js';
import type { BillingService } from '../../services/billing.service.js';

interface BillingRoutesOptions {
  env: AppEnv;
  billingService: BillingService;
  authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
}

const rentSettingQuerySchema = z.object({
  scopeType: rentSettingScopeSchema.optional(),
  propertyId: z.string().uuid().optional(),
  roomId: z.string().uuid().optional(),
  bedId: z.string().uuid().optional(),
  allocationId: z.string().uuid().optional(),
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
  raw: unknown,
  errorMessage: string,
): z.output<TSchema> {
  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw badRequest(
      errorMessage,
      parsed.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'body',
        message: issue.message,
        code: issue.code,
      })),
    );
  }
  return parsed.data as z.output<TSchema>;
}

function getRequestMeta(request: FastifyRequest) {
  return {
    ipAddress: request.ip,
    userAgent: request.headers['user-agent'] ?? 'unknown',
  };
}

export async function registerBillingRoutes(
  app: FastifyInstance,
  options: BillingRoutesOptions,
): Promise<void> {
  const { env, billingService, authenticate } = options;

  // ===========================================================================
  // Rent Configuration & Revision History
  // ===========================================================================

  app.get(
    '/rent/settings',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Rent & Billing'],
        summary: 'Fetch rent settings hierarchy, effective resolution, and revision history',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        rentSettingQuerySchema,
        request.query ?? {},
        'Invalid rent settings query',
      );
      const result = await billingService.getRentSettings(request.auth!.userId, orgId, query);
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  app.put(
    '/rent/settings',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Rent & Billing'],
        summary:
          'Create or update rent configuration at org, property, room, bed, or allocation scope',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(
        upsertRentSettingSchema,
        request.body,
        'Rent configuration validation failed',
      );
      const result = await billingService.upsertRentSettings(
        request.auth!.userId,
        orgId,
        input,
        getRequestMeta(request),
      );
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  // ===========================================================================
  // Billing Cycles
  // ===========================================================================

  app.get(
    '/billing/cycles',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Rent & Billing'],
        summary: 'List billing cycles for the active organization',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const raw = (request.query ?? {}) as { propertyId?: string; billingPeriodKey?: string };
      const result = await billingService.listBillingCycles(request.auth!.userId, orgId, {
        propertyId: raw.propertyId ? parseUuidParam(raw.propertyId, 'propertyId') : undefined,
        billingPeriodKey: raw.billingPeriodKey,
      });
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  app.put(
    '/billing/cycles',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Rent & Billing'],
        summary: 'Create or update a billing cycle schedule',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(
        upsertBillingCycleSchema,
        request.body,
        'Billing cycle validation failed',
      );
      const result = await billingService.upsertBillingCycle(
        request.auth!.userId,
        orgId,
        input,
        getRequestMeta(request),
      );
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  // ===========================================================================
  // Invoice Generation (Single, Bulk, History & Retry)
  // ===========================================================================

  app.post(
    '/billing/generate',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Rent & Billing'],
        summary: 'Generate a single tenant monthly/prorated rent invoice idempotently',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(
        generateSingleInvoiceSchema,
        request.body,
        'Single invoice generation validation failed',
      );
      const result = await billingService.generateSingleInvoice(
        request.auth!.userId,
        orgId,
        input,
        getRequestMeta(request),
      );
      return reply
        .status(result.created ? 201 : 200)
        .send(buildSuccessResponse(result, request.id, env.API_VERSION));
    },
  );

  app.post(
    '/billing/generate/bulk',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Rent & Billing'],
        summary: 'Run bulk monthly rent invoice generation across eligible allocations',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(
        bulkGenerateInvoicesSchema,
        request.body,
        'Bulk invoice generation validation failed',
      );
      const result = await billingService.bulkGenerateInvoices(
        request.auth!.userId,
        orgId,
        input,
        getRequestMeta(request),
      );
      return reply.status(201).send(buildSuccessResponse(result, request.id, env.API_VERSION));
    },
  );

  app.get(
    '/billing/jobs',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Rent & Billing'],
        summary: 'List invoice generation history logs',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const result = await billingService.listGenerationJobs(request.auth!.userId, orgId);
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  app.post<{ Params: { id: string } }>(
    '/billing/jobs/:id/retry',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Rent & Billing'],
        summary: 'Safely retry an invoice generation job cleanly avoiding duplicate invoices',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const jobId = parseUuidParam(request.params.id, 'id');
      const result = await billingService.retryGenerationJob(
        request.auth!.userId,
        orgId,
        jobId,
        getRequestMeta(request),
      );
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  // ===========================================================================
  // Invoices Directory, Details, PDF Download & Lifecycle Actions
  // ===========================================================================

  app.get(
    '/billing/invoices',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Rent & Billing'],
        summary: 'List and filter tenant invoices with pagination',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        invoiceListQuerySchema,
        request.query ?? {},
        'Invalid invoice list query',
      );
      const result = await billingService.listInvoices(request.auth!.userId, orgId, query);
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  app.get<{ Params: { id: string } }>(
    '/billing/invoices/:id',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Rent & Billing'],
        summary: 'Get full invoice details, items, proration breakdown, adjustments, and late fees',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const invoiceId = parseUuidParam(request.params.id, 'id');
      const invoice = await billingService.getInvoiceDetail(request.auth!.userId, orgId, invoiceId);
      return buildSuccessResponse({ invoice }, request.id, env.API_VERSION);
    },
  );

  app.get<{ Params: { id: string } }>(
    '/billing/invoices/:id/pdf',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Rent & Billing'],
        summary: 'Download invoice as PDF document',
      },
    },
    async (request, reply) => {
      const orgId = requireActiveOrganizationId(request);
      const invoiceId = parseUuidParam(request.params.id, 'id');
      const { filename, buffer } = await billingService.getInvoicePdfBuffer(
        request.auth!.userId,
        orgId,
        invoiceId,
      );
      reply.header('Content-Type', 'application/pdf');
      reply.header('Content-Disposition', `attachment; filename="${filename}"`);
      reply.header('Cache-Control', 'no-store');
      return reply.send(buffer);
    },
  );

  app.post<{ Params: { id: string } }>(
    '/billing/invoices/:id/issue',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Rent & Billing'],
        summary: 'Issue a draft invoice and lock immutable rent snapshots',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const invoiceId = parseUuidParam(request.params.id, 'id');
      const invoice = await billingService.issueInvoice(
        request.auth!.userId,
        orgId,
        invoiceId,
        getRequestMeta(request),
      );
      return buildSuccessResponse({ invoice }, request.id, env.API_VERSION);
    },
  );

  app.post<{ Params: { id: string } }>(
    '/billing/invoices/:id/cancel',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Rent & Billing'],
        summary: 'Cancel or void an unpaid invoice cleanly with required reason',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const invoiceId = parseUuidParam(request.params.id, 'id');
      const input = parseSchema(
        cancelInvoiceSchema,
        request.body,
        'Invoice cancellation validation failed',
      );
      const invoice = await billingService.cancelInvoice(
        request.auth!.userId,
        orgId,
        invoiceId,
        { reason: input.reason, voidInvoice: input.markVoid },
        getRequestMeta(request),
      );
      return buildSuccessResponse({ invoice }, request.id, env.API_VERSION);
    },
  );

  app.post<{ Params: { id: string } }>(
    '/billing/invoices/:id/adjust',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Rent & Billing'],
        summary: 'Record a credit note, debit adjustment, or approved discount on an invoice',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const invoiceId = parseUuidParam(request.params.id, 'id');
      const input = parseSchema(
        adjustInvoiceSchema,
        request.body,
        'Invoice adjustment validation failed',
      );
      const result = await billingService.adjustInvoice(
        request.auth!.userId,
        orgId,
        invoiceId,
        input,
        getRequestMeta(request),
      );
      return reply.status(201).send(buildSuccessResponse(result, request.id, env.API_VERSION));
    },
  );

  // ===========================================================================
  // Additional Charges
  // ===========================================================================

  app.get(
    '/billing/charges',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Rent & Billing'],
        summary: 'List additional charge categories and configured charges',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const raw = (request.query ?? {}) as {
        propertyId?: string;
        tenantId?: string;
        billingPeriodKey?: string;
        categoryKey?: string;
        status?: 'pending' | 'billed' | 'cancelled';
      };
      const result = await billingService.listAdditionalCharges(request.auth!.userId, orgId, {
        propertyId: raw.propertyId ? parseUuidParam(raw.propertyId, 'propertyId') : undefined,
        tenantId: raw.tenantId ? parseUuidParam(raw.tenantId, 'tenantId') : undefined,
        billingPeriodKey: raw.billingPeriodKey,
        categoryKey: raw.categoryKey,
        status: raw.status,
      });
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  app.post(
    '/billing/charges',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Rent & Billing'],
        summary: 'Create a one-time or recurring additional charge',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(
        createAdditionalChargeSchema,
        request.body,
        'Additional charge validation failed',
      );
      const result = await billingService.createAdditionalCharge(
        request.auth!.userId,
        orgId,
        input,
        getRequestMeta(request),
      );
      return reply.status(201).send(buildSuccessResponse(result, request.id, env.API_VERSION));
    },
  );

  app.patch<{ Params: { id: string } }>(
    '/billing/charges/:id',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Rent & Billing'],
        summary: 'Update a pending additional charge',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const chargeId = parseUuidParam(request.params.id, 'id');
      const input = parseSchema(
        updateAdditionalChargeSchema,
        request.body,
        'Additional charge update validation failed',
      );
      const result = await billingService.updateAdditionalCharge(
        request.auth!.userId,
        orgId,
        chargeId,
        input,
        getRequestMeta(request),
      );
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  app.delete<{ Params: { id: string } }>(
    '/billing/charges/:id',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Rent & Billing'],
        summary: 'Delete an unbilled additional charge',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const chargeId = parseUuidParam(request.params.id, 'id');
      const result = await billingService.deleteAdditionalCharge(
        request.auth!.userId,
        orgId,
        chargeId,
        getRequestMeta(request),
      );
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  // ===========================================================================
  // Utilities & Meters
  // ===========================================================================

  app.get(
    '/utilities/meters',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Utilities'],
        summary: 'List utility meters configured across properties and rooms',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const raw = (request.query ?? {}) as { propertyId?: string; roomId?: string };
      const result = await billingService.listUtilityMeters(request.auth!.userId, orgId, {
        propertyId: raw.propertyId ? parseUuidParam(raw.propertyId, 'propertyId') : undefined,
        roomId: raw.roomId ? parseUuidParam(raw.roomId, 'roomId') : undefined,
      });
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  app.post(
    '/utilities/meters',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Utilities'],
        summary: 'Register a property or room utility meter',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(
        createUtilityMeterSchema,
        request.body,
        'Utility meter validation failed',
      );
      const result = await billingService.createUtilityMeter(
        request.auth!.userId,
        orgId,
        input,
        getRequestMeta(request),
      );
      return reply.status(201).send(buildSuccessResponse(result, request.id, env.API_VERSION));
    },
  );

  app.get(
    '/utilities/readings',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Utilities'],
        summary: 'List utility meter readings and distributed tenant shares',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const raw = (request.query ?? {}) as {
        meterId?: string;
        propertyId?: string;
        billingPeriodKey?: string;
      };
      const result = await billingService.listUtilityReadings(request.auth!.userId, orgId, {
        meterId: raw.meterId ? parseUuidParam(raw.meterId, 'meterId') : undefined,
        propertyId: raw.propertyId ? parseUuidParam(raw.propertyId, 'propertyId') : undefined,
        billingPeriodKey: raw.billingPeriodKey,
      });
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  app.post(
    '/utilities/readings',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Utilities'],
        summary: 'Record meter reading and distribute utility charges across active tenants',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(
        createUtilityReadingSchema,
        request.body,
        'Utility reading validation failed',
      );
      const result = await billingService.createUtilityReading(
        request.auth!.userId,
        orgId,
        input,
        getRequestMeta(request),
      );
      return reply.status(201).send(buildSuccessResponse(result, request.id, env.API_VERSION));
    },
  );

  app.get(
    '/utilities/charges',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Utilities'],
        summary: 'List meter-based utility charges generated from meter readings',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const raw = (request.query ?? {}) as { propertyId?: string; billingPeriodKey?: string };
      const result = await billingService.listUtilityCharges(request.auth!.userId, orgId, {
        propertyId: raw.propertyId ? parseUuidParam(raw.propertyId, 'propertyId') : undefined,
        billingPeriodKey: raw.billingPeriodKey,
      });
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  // ===========================================================================
  // Discounts, Late Fees, Tenant Ledger & Reports
  // ===========================================================================

  app.get(
    '/billing/discounts',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Rent & Billing'],
        summary: 'List discounts and promotional credits',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const raw = (request.query ?? {}) as { tenantId?: string; invoiceId?: string };
      const result = await billingService.listBillingDiscounts(request.auth!.userId, orgId, {
        tenantId: raw.tenantId ? parseUuidParam(raw.tenantId, 'tenantId') : undefined,
        invoiceId: raw.invoiceId ? parseUuidParam(raw.invoiceId, 'invoiceId') : undefined,
      });
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  app.post(
    '/billing/discounts',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Rent & Billing'],
        summary: 'Create and approve a tenant or invoice discount subject to organization limits',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(
        createBillingDiscountSchema,
        request.body,
        'Billing discount validation failed',
      );
      const result = await billingService.createBillingDiscount(
        request.auth!.userId,
        orgId,
        input,
        getRequestMeta(request),
      );
      return reply.status(201).send(buildSuccessResponse(result, request.id, env.API_VERSION));
    },
  );

  app.get(
    '/billing/late-fees',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Rent & Billing'],
        summary: 'List late fee policies and applied/waived late fee records',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const raw = (request.query ?? {}) as {
        propertyId?: string;
        invoiceId?: string;
        tenantId?: string;
      };
      const result = await billingService.listLateFees(request.auth!.userId, orgId, {
        propertyId: raw.propertyId ? parseUuidParam(raw.propertyId, 'propertyId') : undefined,
        invoiceId: raw.invoiceId ? parseUuidParam(raw.invoiceId, 'invoiceId') : undefined,
        tenantId: raw.tenantId ? parseUuidParam(raw.tenantId, 'tenantId') : undefined,
      });
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  app.post(
    '/billing/late-fees/policies',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Rent & Billing'],
        summary: 'Create a configurable late fee policy for organization or property',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(
        createLateFeePolicySchema,
        request.body,
        'Late fee policy validation failed',
      );
      const result = await billingService.upsertLateFeePolicy(
        request.auth!.userId,
        orgId,
        input,
        getRequestMeta(request),
      );
      return reply.status(201).send(buildSuccessResponse(result, request.id, env.API_VERSION));
    },
  );

  app.post(
    '/billing/late-fees',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Rent & Billing'],
        summary: 'Evaluate overdue invoices after grace period and apply late fees idempotently',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(
        applyLateFeeSchema,
        request.body ?? {},
        'Late fee evaluation validation failed',
      );
      const result = await billingService.applyLateFees(
        request.auth!.userId,
        orgId,
        input,
        getRequestMeta(request),
      );
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  app.post<{ Params: { id: string } }>(
    '/billing/late-fees/:id/waive',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Rent & Billing'],
        summary: 'Waive an applied late fee with an audited reason',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const lateFeeId = parseUuidParam(request.params.id, 'id');
      const input = parseSchema(
        waiveLateFeeSchema,
        request.body,
        'Late fee waiver validation failed',
      );
      const result = await billingService.waiveLateFee(
        request.auth!.userId,
        orgId,
        lateFeeId,
        input.reason,
        getRequestMeta(request),
      );
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  app.get<{ Params: { id: string } }>(
    '/tenants/:id/ledger',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Rent & Billing'],
        summary: 'Get reconciled billing ledger, invoices, adjustments, and late fees for a tenant',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const tenantId = parseUuidParam(request.params.id, 'id');
      const ledger = await billingService.getTenantBillingLedger(
        request.auth!.userId,
        orgId,
        tenantId,
      );
      return buildSuccessResponse(ledger, request.id, env.API_VERSION);
    },
  );

  app.get(
    '/billing/reports/summary',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Rent & Billing'],
        summary:
          'Get real-time billing dashboard KPIs, property revenue breakdown, and category totals',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        billingReportQuerySchema,
        request.query ?? {},
        'Invalid billing report query',
      );
      const summary = await billingService.getBillingReportsSummary(
        request.auth!.userId,
        orgId,
        query,
      );
      return buildSuccessResponse(summary, request.id, env.API_VERSION);
    },
  );

  app.get(
    '/billing/reports/monthly',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Rent & Billing'],
        summary: 'Get monthly billing trend series from authoritative invoices',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        billingReportQuerySchema,
        request.query ?? {},
        'Invalid monthly report query',
      );
      const result = await billingService.getBillingReportsMonthly(
        request.auth!.userId,
        orgId,
        query,
      );
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );
}
