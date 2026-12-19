import {
  accountingReportQuerySchema,
  approveExpenseSchema,
  createExpenseCategorySchema,
  createExpenseSchema,
  createMaintenanceRequestSchema,
  createOtherIncomeSchema,
  createRecurringExpenseSchema,
  createStaffSalaryExpenseSchema,
  createVendorSchema,
  expenseAttachmentTypeSchema,
  expenseListQuerySchema,
  expenseStatusSchema,
  maintenanceStatusSchema,
  markExpensePaidSchema,
  rejectExpenseSchema,
  updateExpenseCategorySchema,
  updateExpenseSchema,
  updateMaintenanceRequestSchema,
  updateRecurringExpenseSchema,
  updateVendorSchema,
  upsertCashFlowAccountSchema,
  upsertExpenseApprovalRuleSchema,
  uuidParamSchema,
  vendorStatusSchema,
} from '@roomorah/validation';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z, type ZodTypeAny } from 'zod';
import type { AppEnv } from '../../config/env.js';
import { badRequest, forbidden } from '../../lib/errors.js';
import { buildSuccessResponse } from '../../lib/response.js';
import { resolveSafeRequestOrigin, sanitizeDownloadFilename } from '../../lib/storage.js';
import { verifyCsrfIfCookieAuth } from '../../plugins/auth.js';
import type { ExpenseService } from '../../services/expense.service.js';

interface AccountingRoutesOptions {
  env: AppEnv;
  expenseService: ExpenseService;
  authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
}

const listCategoriesQuerySchema = z.object({
  includeInactive: z.coerce.boolean().optional().default(false),
});

const listVendorsQuerySchema = z.object({
  status: vendorStatusSchema.optional(),
  search: z.string().trim().max(120).optional(),
});

const vendorExportQuerySchema = z.object({
  format: z.enum(['csv']).optional().default('csv'),
});

const approvalRuleQuerySchema = z.object({
  propertyId: uuidParamSchema.optional(),
});

const expenseExportQuerySchema = z.object({
  propertyId: uuidParamSchema.optional(),
  status: expenseStatusSchema.optional(),
  fromDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  toDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  format: z.enum(['csv', 'pdf']).optional().default('csv'),
});

const attachmentUploadQuerySchema = z.object({
  attachmentType: expenseAttachmentTypeSchema.optional().default('supporting_doc'),
});

const downloadQuerySchema = z.object({
  token: z.string().min(10).max(2048).optional(),
});

const listMaintenanceQuerySchema = z.object({
  propertyId: uuidParamSchema.optional(),
  roomId: uuidParamSchema.optional(),
  status: maintenanceStatusSchema.optional(),
});

const listSalariesQuerySchema = z.object({
  propertyId: uuidParamSchema.optional(),
  salaryPeriodKey: z.string().trim().max(32).optional(),
});

const listOtherIncomeQuerySchema = z.object({
  propertyId: uuidParamSchema.optional(),
  fromDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  toDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});

const cashFlowAccountQuerySchema = z.object({
  propertyId: uuidParamSchema.optional(),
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
): z.output<TSchema> {
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    throw badRequest(
      message,
      parsed.error.issues.map((issue) => ({
        field: issue.path.join('.') || 'body',
        message: issue.message,
        code: issue.code,
      })),
    );
  }
  return parsed.data as z.output<TSchema>;
}

async function readMultipartAttachment(request: FastifyRequest): Promise<{
  buffer: Buffer;
  mimetype: string;
  fileName: string;
  fields: Record<string, string>;
}> {
  let fileBuffer: Buffer | null = null;
  let mimetype = 'application/octet-stream';
  let fileName = 'attachment';
  const fields: Record<string, string> = {};

  for await (const part of request.parts()) {
    if (part.type === 'file') {
      fileBuffer = await part.toBuffer();
      mimetype = part.mimetype;
      fileName = part.filename || 'attachment';
    } else {
      fields[part.fieldname] = String(part.value ?? '');
    }
  }

  if (!fileBuffer) {
    throw badRequest('Uploaded file part is required');
  }

  return { buffer: fileBuffer, mimetype, fileName, fields };
}

function normalizeReportQuery(query: {
  propertyId?: string;
  fromDate: string | null;
  toDate: string | null;
  granularity: 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'yearly';
}) {
  return {
    propertyId: query.propertyId,
    fromDate: query.fromDate ?? undefined,
    toDate: query.toDate ?? undefined,
    granularity: query.granularity,
  };
}

export async function registerAccountingRoutes(
  fastify: FastifyInstance,
  options: AccountingRoutesOptions,
): Promise<void> {
  const { env, expenseService, authenticate } = options;

  // ---------------------------------------------------------------------------
  // 1. Expense Categories & Subcategories
  // ---------------------------------------------------------------------------

  fastify.get(
    '/expense-categories',
    {
      preHandler: [authenticate],
      schema: { tags: ['Expenses'], summary: 'List expense categories and subcategories' },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        listCategoriesQuerySchema,
        request.query,
        'Invalid expense category query',
      );
      const result = await expenseService.listCategories(
        request.auth!.userId,
        orgId,
        query.includeInactive,
      );
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/expense-categories',
    {
      preHandler: [authenticate],
      schema: { tags: ['Expenses'], summary: 'Create a custom expense category or subcategory' },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(
        createExpenseCategorySchema,
        request.body,
        'Expense category validation failed',
      );
      const category = await expenseService.createCategory(request.auth!.userId, orgId, input, {
        ipAddress: request.ip,
      });
      return reply
        .status(201)
        .send(buildSuccessResponse({ category }, request.id, env.API_VERSION));
    },
  );

  fastify.patch<{ Params: { id: string } }>(
    '/expense-categories/:id',
    {
      preHandler: [authenticate],
      schema: { tags: ['Expenses'], summary: 'Update or deactivate a custom expense category' },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const categoryId = parseUuidParam(request.params.id, 'id');
      const input = parseSchema(
        updateExpenseCategorySchema,
        request.body,
        'Expense category update validation failed',
      );
      const category = await expenseService.updateCategory(
        request.auth!.userId,
        orgId,
        categoryId,
        input,
        { ipAddress: request.ip },
      );
      return buildSuccessResponse({ category }, request.id, env.API_VERSION);
    },
  );

  // ---------------------------------------------------------------------------
  // 2. Vendor Management
  // ---------------------------------------------------------------------------

  fastify.get(
    '/vendors',
    {
      preHandler: [authenticate],
      schema: { tags: ['Vendors'], summary: 'List vendors with masked or visible payment details' },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(listVendorsQuerySchema, request.query, 'Invalid vendor query');
      const result = await expenseService.listVendors(request.auth!.userId, orgId, query);
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/vendors',
    {
      preHandler: [authenticate],
      schema: { tags: ['Vendors'], summary: 'Create a vendor in active organization' },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(createVendorSchema, request.body, 'Vendor validation failed');
      const vendor = await expenseService.createVendor(request.auth!.userId, orgId, input, {
        ipAddress: request.ip,
      });
      return reply.status(201).send(buildSuccessResponse({ vendor }, request.id, env.API_VERSION));
    },
  );

  fastify.get(
    '/vendors/export',
    {
      preHandler: [authenticate],
      schema: { tags: ['Vendors'], summary: 'Export vendor statements to CSV' },
    },
    async (request, reply) => {
      const orgId = requireActiveOrganizationId(request);
      parseSchema(vendorExportQuerySchema, request.query, 'Vendor export validation failed');
      const csv = await expenseService.exportVendorsCsv(request.auth!.userId, orgId);
      reply.header('Content-Type', 'text/csv; charset=utf-8');
      reply.header('Content-Disposition', 'attachment; filename="roomorah-vendors.csv"');
      reply.header('Cache-Control', 'private, no-store');
      reply.header('X-Content-Type-Options', 'nosniff');
      return reply.send(csv);
    },
  );

  fastify.get<{ Params: { id: string } }>(
    '/vendors/:id',
    {
      preHandler: [authenticate],
      schema: { tags: ['Vendors'], summary: 'Get vendor details' },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const vendorId = parseUuidParam(request.params.id, 'id');
      const vendor = await expenseService.getVendor(request.auth!.userId, orgId, vendorId);
      return buildSuccessResponse({ vendor }, request.id, env.API_VERSION);
    },
  );

  fastify.patch<{ Params: { id: string } }>(
    '/vendors/:id',
    {
      preHandler: [authenticate],
      schema: { tags: ['Vendors'], summary: 'Update vendor details' },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const vendorId = parseUuidParam(request.params.id, 'id');
      const input = parseSchema(
        updateVendorSchema,
        request.body,
        'Vendor update validation failed',
      );
      const vendor = await expenseService.updateVendor(
        request.auth!.userId,
        orgId,
        vendorId,
        input,
        { ipAddress: request.ip },
      );
      return buildSuccessResponse({ vendor }, request.id, env.API_VERSION);
    },
  );

  fastify.get<{ Params: { id: string } }>(
    '/vendors/:id/expenses',
    {
      preHandler: [authenticate],
      schema: { tags: ['Vendors'], summary: 'Get vendor expense ledger and statement summary' },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const vendorId = parseUuidParam(request.params.id, 'id');
      const result = await expenseService.getVendorExpenses(request.auth!.userId, orgId, vendorId);
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  // ---------------------------------------------------------------------------
  // 3. Approval Rules & Expense Management
  // ---------------------------------------------------------------------------

  fastify.get(
    '/expenses/approval-rules',
    {
      preHandler: [authenticate],
      schema: { tags: ['Expenses'], summary: 'Get effective expense approval rule' },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        approvalRuleQuerySchema,
        request.query,
        'Approval rule query invalid',
      );
      const rule = await expenseService.getApprovalRule(
        request.auth!.userId,
        orgId,
        query.propertyId,
      );
      return buildSuccessResponse({ rule }, request.id, env.API_VERSION);
    },
  );

  fastify.put(
    '/expenses/approval-rules',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Expenses'],
        summary: 'Create or update expense approval thresholds and SoD policy',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(
        upsertExpenseApprovalRuleSchema,
        request.body,
        'Expense approval rule validation failed',
      );
      const rule = await expenseService.upsertApprovalRule(request.auth!.userId, orgId, input, {
        ipAddress: request.ip,
      });
      return buildSuccessResponse({ rule }, request.id, env.API_VERSION);
    },
  );

  fastify.get(
    '/expenses/export',
    {
      preHandler: [authenticate],
      schema: { tags: ['Expenses'], summary: 'Export filtered expenses as CSV or PDF' },
    },
    async (request, reply) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        expenseExportQuerySchema,
        request.query,
        'Expense export query validation failed',
      );
      const exported = await expenseService.exportExpenses(request.auth!.userId, orgId, query);
      reply.header('Content-Type', exported.contentType);
      reply.header('Content-Disposition', `attachment; filename="${exported.filename}"`);
      reply.header('Cache-Control', 'private, no-store');
      reply.header('X-Content-Type-Options', 'nosniff');
      return reply.send(exported.buffer);
    },
  );

  fastify.get(
    '/expenses',
    {
      preHandler: [authenticate],
      schema: { tags: ['Expenses'], summary: 'Search and filter paginated organization expenses' },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        expenseListQuerySchema,
        request.query,
        'Expense list query invalid',
      );
      const result = await expenseService.listExpenses(request.auth!.userId, orgId, {
        ...query,
        fromDate: query.fromDate ?? undefined,
        toDate: query.toDate ?? undefined,
      });
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/expenses',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Expenses'],
        summary: 'Create an operating, utility, maintenance, salary or asset expense',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(createExpenseSchema, request.body, 'Expense validation failed');
      const expense = await expenseService.createExpense(
        request.auth!.userId,
        orgId,
        {
          ...input,
          idempotencyKey: input.idempotencyKey ?? undefined,
        },
        { ipAddress: request.ip },
      );
      return reply.status(201).send(buildSuccessResponse({ expense }, request.id, env.API_VERSION));
    },
  );

  fastify.get<{ Params: { id: string } }>(
    '/expenses/:id',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Expenses'],
        summary: 'Get expense details including approvals, payments, attachments and audit log',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const expenseId = parseUuidParam(request.params.id, 'id');
      const expense = await expenseService.getExpenseDetails(
        request.auth!.userId,
        orgId,
        expenseId,
      );
      return buildSuccessResponse({ expense }, request.id, env.API_VERSION);
    },
  );

  fastify.patch<{ Params: { id: string } }>(
    '/expenses/:id',
    {
      preHandler: [authenticate],
      schema: { tags: ['Expenses'], summary: 'Update a draft or non-finalized expense' },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const expenseId = parseUuidParam(request.params.id, 'id');
      const input = parseSchema(
        updateExpenseSchema,
        request.body,
        'Expense update validation failed',
      );
      const expense = await expenseService.updateExpense(
        request.auth!.userId,
        orgId,
        expenseId,
        input,
        { ipAddress: request.ip },
      );
      return buildSuccessResponse({ expense }, request.id, env.API_VERSION);
    },
  );

  fastify.delete<{ Params: { id: string } }>(
    '/expenses/:id',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Expenses'],
        summary: 'Delete an eligible draft expense with zero settlements',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const expenseId = parseUuidParam(request.params.id, 'id');
      const result = await expenseService.deleteDraftExpense(
        request.auth!.userId,
        orgId,
        expenseId,
        { ipAddress: request.ip },
      );
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  fastify.post<{ Params: { id: string } }>(
    '/expenses/:id/approve',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Expenses'],
        summary: 'Approve expense (enforcing thresholds and segregation of duties)',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const expenseId = parseUuidParam(request.params.id, 'id');
      const input = parseSchema(
        approveExpenseSchema,
        request.body ?? {},
        'Expense approval validation failed',
      );
      const expense = await expenseService.approveExpense(
        request.auth!.userId,
        orgId,
        expenseId,
        input,
        { ipAddress: request.ip },
      );
      return buildSuccessResponse({ expense }, request.id, env.API_VERSION);
    },
  );

  fastify.post<{ Params: { id: string } }>(
    '/expenses/:id/reject',
    {
      preHandler: [authenticate],
      schema: { tags: ['Expenses'], summary: 'Reject an expense with a mandatory reason' },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const expenseId = parseUuidParam(request.params.id, 'id');
      const input = parseSchema(
        rejectExpenseSchema,
        request.body,
        'Expense rejection validation failed',
      );
      const expense = await expenseService.rejectExpense(
        request.auth!.userId,
        orgId,
        expenseId,
        input,
        { ipAddress: request.ip },
      );
      return buildSuccessResponse({ expense }, request.id, env.API_VERSION);
    },
  );

  fastify.post<{ Params: { id: string } }>(
    '/expenses/:id/mark-paid',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Expenses'],
        summary: 'Record a partial or full payment settlement against an approved expense',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const expenseId = parseUuidParam(request.params.id, 'id');
      const input = parseSchema(
        markExpensePaidSchema,
        request.body,
        'Expense settlement validation failed',
      );
      const expense = await expenseService.markExpensePaid(
        request.auth!.userId,
        orgId,
        expenseId,
        input,
        { ipAddress: request.ip },
      );
      return buildSuccessResponse({ expense }, request.id, env.API_VERSION);
    },
  );

  fastify.post<{ Params: { id: string } }>(
    '/expenses/:id/archive',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Expenses'],
        summary: 'Safely archive an expense without deleting financial records',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const expenseId = parseUuidParam(request.params.id, 'id');
      const expense = await expenseService.archiveExpense(request.auth!.userId, orgId, expenseId, {
        ipAddress: request.ip,
      });
      return buildSuccessResponse({ expense }, request.id, env.API_VERSION);
    },
  );

  // ---------------------------------------------------------------------------
  // 4. Private Expense Attachments & Signed URLs
  // ---------------------------------------------------------------------------

  fastify.post<{ Params: { id: string } }>(
    '/expenses/:id/attachments',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Expenses'],
        summary: 'Upload private bill, invoice or maintenance attachment',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const expenseId = parseUuidParam(request.params.id, 'id');
      const query = parseSchema(
        attachmentUploadQuerySchema,
        request.query,
        'Invalid attachment type',
      );
      const { buffer, mimetype, fileName, fields } = await readMultipartAttachment(request);
      const parsedType = fields.attachmentType
        ? parseSchema(expenseAttachmentTypeSchema, fields.attachmentType, 'Invalid attachment type')
        : query.attachmentType;

      const attachment = await expenseService.uploadAttachment(
        request.auth!.userId,
        orgId,
        expenseId,
        parsedType,
        fileName,
        buffer,
        mimetype,
        { ipAddress: request.ip },
      );
      return reply
        .status(201)
        .send(buildSuccessResponse({ attachment }, request.id, env.API_VERSION));
    },
  );

  fastify.post<{ Params: { id: string; attachmentId: string } }>(
    '/expenses/:id/attachments/:attachmentId/signed-url',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Expenses'],
        summary: 'Generate short-lived HMAC-signed attachment download URL',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const expenseId = parseUuidParam(request.params.id, 'id');
      const attachmentId = parseUuidParam(request.params.attachmentId, 'attachmentId');
      const baseUrl = resolveSafeRequestOrigin(request, env.API_PORT);
      const result = await expenseService.createSignedAttachmentUrl(
        request.auth!.userId,
        orgId,
        expenseId,
        attachmentId,
        baseUrl,
      );
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  const handleAttachmentDownload = async (
    request: FastifyRequest<{ Params: { id: string; attachmentId: string } }>,
    reply: FastifyReply,
  ) => {
    const expenseId = parseUuidParam(request.params.id, 'id');
    const attachmentId = parseUuidParam(request.params.attachmentId, 'attachmentId');
    const query = parseSchema(downloadQuerySchema, request.query, 'Download token invalid');

    let authCtx: { userId: string; organizationId: string } | undefined;
    if (!query.token) {
      await authenticate(request, reply);
      if (reply.sent) return reply;
      const orgId = requireActiveOrganizationId(request);
      authCtx = { userId: request.auth!.userId, organizationId: orgId };
    }

    const file = await expenseService.downloadAttachment({
      expenseId,
      attachmentId,
      signedToken: query.token,
      auth: authCtx,
    });

    reply.header('Content-Type', file.mimeType);
    reply.header(
      'Content-Disposition',
      `attachment; filename="${sanitizeDownloadFilename(file.filename, 'expense-attachment')}"`,
    );
    reply.header('Cache-Control', 'private, no-store');
    reply.header('X-Content-Type-Options', 'nosniff');
    return reply.send(file.data);
  };

  fastify.get<{ Params: { id: string; attachmentId: string } }>(
    '/expenses/:id/attachments/:attachmentId/download',
    {
      schema: {
        tags: ['Expenses'],
        summary: 'Download private attachment via signed token or session',
      },
    },
    handleAttachmentDownload,
  );

  fastify.get<{ Params: { id: string; attachmentId: string } }>(
    '/expenses/:id/attachments/:attachmentId',
    {
      schema: { tags: ['Expenses'], summary: 'Download private attachment directly' },
    },
    handleAttachmentDownload,
  );

  // ---------------------------------------------------------------------------
  // 5. Recurring Expense Schedules
  // ---------------------------------------------------------------------------

  fastify.get(
    '/recurring-expenses',
    {
      preHandler: [authenticate],
      schema: { tags: ['Expenses'], summary: 'List recurring expense schedules' },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const result = await expenseService.listRecurringExpenses(request.auth!.userId, orgId);
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/recurring-expenses',
    {
      preHandler: [authenticate],
      schema: { tags: ['Expenses'], summary: 'Create a recurring expense schedule' },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(
        createRecurringExpenseSchema,
        request.body,
        'Recurring expense validation failed',
      );
      const recurringExpense = await expenseService.createRecurringExpense(
        request.auth!.userId,
        orgId,
        input,
        { ipAddress: request.ip },
      );
      return reply
        .status(201)
        .send(buildSuccessResponse({ recurringExpense }, request.id, env.API_VERSION));
    },
  );

  fastify.patch<{ Params: { id: string } }>(
    '/recurring-expenses/:id',
    {
      preHandler: [authenticate],
      schema: { tags: ['Expenses'], summary: 'Update or pause a recurring expense schedule' },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const recurringId = parseUuidParam(request.params.id, 'id');
      const input = parseSchema(
        updateRecurringExpenseSchema,
        request.body,
        'Recurring expense update validation failed',
      );
      const recurringExpense = await expenseService.updateRecurringExpense(
        request.auth!.userId,
        orgId,
        recurringId,
        input,
        { ipAddress: request.ip },
      );
      return buildSuccessResponse({ recurringExpense }, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/recurring-expenses/run',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Expenses'],
        summary: 'Execute due recurring expense generation and alert evaluation',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const result = await expenseService.runRecurringExpensesForOrg(request.auth!.userId, orgId);
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  // ---------------------------------------------------------------------------
  // 6. Maintenance Requests & Asset Expenses
  // ---------------------------------------------------------------------------

  fastify.get(
    '/maintenance',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Maintenance'],
        summary: 'List room, bed and property maintenance requests',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        listMaintenanceQuerySchema,
        request.query,
        'Maintenance query invalid',
      );
      const result = await expenseService.listMaintenanceRequests(
        request.auth!.userId,
        orgId,
        query,
      );
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/maintenance',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Maintenance'],
        summary: 'Create a maintenance request with optional linked expense',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(
        createMaintenanceRequestSchema,
        request.body,
        'Maintenance request validation failed',
      );
      const reqRecord = await expenseService.createMaintenanceRequest(
        request.auth!.userId,
        orgId,
        {
          ...input,
          assetType: input.assetType ?? undefined,
        },
        { ipAddress: request.ip },
      );
      return reply
        .status(201)
        .send(buildSuccessResponse({ request: reqRecord }, request.id, env.API_VERSION));
    },
  );

  fastify.patch<{ Params: { id: string } }>(
    '/maintenance/:id',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Maintenance'],
        summary: 'Update maintenance ticket status and record actual repair cost',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const requestId = parseUuidParam(request.params.id, 'id');
      const input = parseSchema(
        updateMaintenanceRequestSchema,
        request.body,
        'Maintenance update validation failed',
      );
      const reqRecord = await expenseService.updateMaintenanceRequest(
        request.auth!.userId,
        orgId,
        requestId,
        {
          ...input,
          assetType: input.assetType ?? undefined,
        },
        { ipAddress: request.ip },
      );
      return buildSuccessResponse({ request: reqRecord }, request.id, env.API_VERSION);
    },
  );

  // ---------------------------------------------------------------------------
  // 7. Staff Salary Expense Records (Strictly RBAC-restricted)
  // ---------------------------------------------------------------------------

  fastify.get(
    '/salary-expenses',
    {
      preHandler: [authenticate],
      schema: { tags: ['Salaries'], summary: 'List restricted staff salary expense records' },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        listSalariesQuerySchema,
        request.query,
        'Salary expense query invalid',
      );
      const result = await expenseService.listStaffSalaries(request.auth!.userId, orgId, query);
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/salary-expenses',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Salaries'],
        summary: 'Record a staff salary expense record and optional linked expense',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(
        createStaffSalaryExpenseSchema,
        request.body,
        'Salary expense validation failed',
      );
      const salary = await expenseService.createStaffSalary(request.auth!.userId, orgId, input, {
        ipAddress: request.ip,
      });
      return reply.status(201).send(buildSuccessResponse({ salary }, request.id, env.API_VERSION));
    },
  );

  // ---------------------------------------------------------------------------
  // 8. Income, Cash Flow & Profit/Loss Financial Reports
  // ---------------------------------------------------------------------------

  fastify.get(
    '/accounting/other-income',
    {
      preHandler: [authenticate],
      schema: { tags: ['Accounting'], summary: 'List manually recorded non-rent income records' },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        listOtherIncomeQuerySchema,
        request.query,
        'Other income query invalid',
      );
      const result = await expenseService.listOtherIncome(request.auth!.userId, orgId, query);
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/accounting/other-income',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Accounting'],
        summary: 'Record non-rent miscellaneous PG income cleanly without duplicating rent',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(
        createOtherIncomeSchema,
        request.body,
        'Other income validation failed',
      );
      const record = await expenseService.createOtherIncome(request.auth!.userId, orgId, input, {
        ipAddress: request.ip,
      });
      return reply.status(201).send(buildSuccessResponse({ record }, request.id, env.API_VERSION));
    },
  );

  fastify.get(
    '/accounting/cash-flow/account',
    {
      preHandler: [authenticate],
      schema: { tags: ['Accounting'], summary: 'Get configured cash-flow opening balance account' },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        cashFlowAccountQuerySchema,
        request.query,
        'Cash flow account query invalid',
      );
      const account = await expenseService.getCashFlowAccount(
        request.auth!.userId,
        orgId,
        query.propertyId,
      );
      return buildSuccessResponse({ account }, request.id, env.API_VERSION);
    },
  );

  fastify.put(
    '/accounting/cash-flow/account',
    {
      preHandler: [authenticate],
      schema: { tags: ['Accounting'], summary: 'Set or update opening cash balance configuration' },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(
        upsertCashFlowAccountSchema,
        request.body,
        'Cash flow account validation failed',
      );
      const account = await expenseService.upsertCashFlowAccount(
        request.auth!.userId,
        orgId,
        input,
        { ipAddress: request.ip },
      );
      return buildSuccessResponse({ account }, request.id, env.API_VERSION);
    },
  );

  fastify.get(
    '/accounting/reports/summary',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Accounting'],
        summary: 'Get unified accounting summary (expenses, inflows & net operating cash)',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        accountingReportQuerySchema,
        request.query,
        'Accounting summary query invalid',
      );
      const summary = await expenseService.getAccountingSummary(
        request.auth!.userId,
        orgId,
        normalizeReportQuery(query),
      );
      return buildSuccessResponse(summary, request.id, env.API_VERSION);
    },
  );

  fastify.get(
    '/accounting/reports/profit-loss',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Accounting'],
        summary: 'Get transparent Accrual vs Cash Profit & Loss report',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        accountingReportQuerySchema,
        request.query,
        'Profit & Loss query invalid',
      );
      const report = await expenseService.getProfitLossReport(
        request.auth!.userId,
        orgId,
        normalizeReportQuery(query),
      );
      return buildSuccessResponse(report, request.id, env.API_VERSION);
    },
  );

  fastify.get(
    '/accounting/reports/cash-flow',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Accounting'],
        summary: 'Get Cash Flow Statement (opening, inflows, outflows, refunds, closing)',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        accountingReportQuerySchema,
        request.query,
        'Cash Flow query invalid',
      );
      const report = await expenseService.getCashFlowReport(
        request.auth!.userId,
        orgId,
        normalizeReportQuery(query),
      );
      return buildSuccessResponse(report, request.id, env.API_VERSION);
    },
  );

  fastify.get(
    '/accounting/reports/property',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Accounting'],
        summary: 'Get property-wise operational accounting breakdown',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        accountingReportQuerySchema,
        request.query,
        'Property financial report query invalid',
      );
      const report = await expenseService.getProfitLossReport(
        request.auth!.userId,
        orgId,
        normalizeReportQuery(query),
      );
      return buildSuccessResponse({ properties: report.byProperty }, request.id, env.API_VERSION);
    },
  );

  fastify.get(
    '/accounting/reports/expenses',
    {
      preHandler: [authenticate],
      schema: { tags: ['Accounting'], summary: 'Get expense breakdown and monthly analytics' },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        accountingReportQuerySchema,
        request.query,
        'Expenses analytics query invalid',
      );
      const report = await expenseService.getAccountingSummary(
        request.auth!.userId,
        orgId,
        normalizeReportQuery(query),
      );
      return buildSuccessResponse(report, request.id, env.API_VERSION);
    },
  );

  fastify.get(
    '/accounting/reports/export/pdf',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Accounting'],
        summary: 'Export combined Accrual vs Cash P&L and Cash Flow PDF report',
      },
    },
    async (request, reply) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        accountingReportQuerySchema,
        request.query,
        'Financial PDF export query invalid',
      );
      const exported = await expenseService.exportFinancialReportPdf(
        request.auth!.userId,
        orgId,
        normalizeReportQuery(query),
      );
      reply.header('Content-Type', 'application/pdf');
      reply.header('Content-Disposition', `attachment; filename="${exported.filename}"`);
      reply.header('Cache-Control', 'private, no-store');
      reply.header('X-Content-Type-Options', 'nosniff');
      return reply.send(exported.buffer);
    },
  );

  fastify.get(
    '/accounting/jobs/logs',
    {
      preHandler: [authenticate],
      schema: { tags: ['Accounting'], summary: 'List scheduled accounting job logs' },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const logs = await expenseService.listAccountingJobLogs(request.auth!.userId, orgId);
      return buildSuccessResponse(logs, request.id, env.API_VERSION);
    },
  );
}
