import {
  assignStaffShiftSchema,
  attendanceReportQuerySchema,
  createStaffLeaveRequestSchema,
  createStaffPerformanceNoteSchema,
  createStaffRoleSchema,
  createStaffSchema,
  createStaffShiftSchema,
  generateStaffPayrollSchema,
  leaveListQuerySchema,
  markStaffAttendanceSchema,
  payrollListQuerySchema,
  recordStaffSalaryPaymentSchema,
  reviewStaffLeaveRequestSchema,
  staffDocumentMetaSchema,
  staffDocumentTypeSchema,
  staffListQuerySchema,
  updateStaffRoleSchema,
  updateStaffSchema,
  updateStaffShiftSchema,
  updateStaffStatusSchema,
  upsertStaffSalaryStructureSchema,
  uuidParamSchema,
} from '@roomorah/validation';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z, type ZodTypeAny } from 'zod';
import type { AppEnv } from '../../config/env.js';
import { badRequest, forbidden } from '../../lib/errors.js';
import { buildSuccessResponse } from '../../lib/response.js';
import { resolveSafeRequestOrigin, sanitizeDownloadFilename } from '../../lib/storage.js';
import { verifyCsrfIfCookieAuth } from '../../plugins/auth.js';
import type { StaffService } from '../../services/staff.service.js';

interface StaffRoutesOptions {
  env: AppEnv;
  staffService: StaffService;
  authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
}

const optionalPropertyFilterSchema = z.object({
  propertyId: uuidParamSchema.optional(),
});

const listRolesQuerySchema = z.object({
  includeInactive: z.coerce.boolean().optional().default(false),
});

const listSalaryStructuresQuerySchema = z.object({
  staffId: uuidParamSchema.optional(),
});

const listSalaryPaymentsQuerySchema = z.object({
  propertyId: uuidParamSchema.optional(),
  staffId: uuidParamSchema.optional(),
});

const documentUploadQuerySchema = z.object({
  documentType: staffDocumentTypeSchema.optional().default('other'),
});

const downloadQuerySchema = z.object({
  token: z.string().min(10).max(2048).optional(),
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

async function readMultipartUpload(request: FastifyRequest): Promise<{
  buffer: Buffer;
  mimetype: string;
  filename: string;
  fields: Record<string, string>;
}> {
  let fileBuffer: Buffer | null = null;
  let mimetype = 'application/octet-stream';
  let filename = 'upload';
  const fields: Record<string, string> = {};

  for await (const part of request.parts()) {
    if (part.type === 'file') {
      fileBuffer = await part.toBuffer();
      mimetype = part.mimetype;
      filename = part.filename || 'upload';
    } else {
      fields[part.fieldname] = String(part.value ?? '');
    }
  }

  if (!fileBuffer) {
    throw badRequest('Uploaded file part is required');
  }
  return { buffer: fileBuffer, mimetype, filename, fields };
}

/**
 * Registers Phase 11 Staff & Employee Management, Attendance, Shifts, Leave, Salary Structures,
 * Payroll, Salary Payments, Private Documents, Performance Notes & Dashboard endpoints under /api/v1.
 */
export async function registerStaffRoutes(
  fastify: FastifyInstance,
  options: StaffRoutesOptions,
): Promise<void> {
  const { env, staffService, authenticate } = options;

  // -------------------------------------------------------------------------
  // Staff Dashboard
  // -------------------------------------------------------------------------

  fastify.get(
    '/staff/dashboard',
    {
      preHandler: [authenticate],
      schema: { tags: ['Staff'], summary: 'Get property-scoped staff management dashboard KPIs' },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        optionalPropertyFilterSchema,
        request.query,
        'Staff dashboard filter validation failed',
      );
      const result = await staffService.getStaffDashboard(
        request.auth!.userId,
        orgId,
        query.propertyId,
      );
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  // -------------------------------------------------------------------------
  // Staff Roles / Designations
  // -------------------------------------------------------------------------

  fastify.get(
    '/staff/roles',
    {
      preHandler: [authenticate],
      schema: { tags: ['Staff'], summary: 'List system and custom organization staff roles' },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        listRolesQuerySchema,
        request.query,
        'Staff roles query validation failed',
      );
      const result = await staffService.listRoles(
        request.auth!.userId,
        orgId,
        query.includeInactive,
      );
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/staff/roles',
    {
      preHandler: [authenticate],
      schema: { tags: ['Staff'], summary: 'Create custom staff designation role' },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(
        createStaffRoleSchema,
        request.body,
        'Create staff role validation failed',
      );
      const role = await staffService.createRole(
        request.auth!.userId,
        orgId,
        input,
        getRequestMeta(request),
      );
      return reply.status(201).send(buildSuccessResponse({ role }, request.id, env.API_VERSION));
    },
  );

  fastify.patch<{ Params: { id: string } }>(
    '/staff/roles/:id',
    {
      preHandler: [authenticate],
      schema: { tags: ['Staff'], summary: 'Update custom staff role' },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const roleId = parseUuidParam(request.params.id, 'roleId');
      const input = parseSchema(
        updateStaffRoleSchema,
        request.body,
        'Update staff role validation failed',
      );
      const role = await staffService.updateRole(request.auth!.userId, orgId, roleId, input);
      return buildSuccessResponse({ role }, request.id, env.API_VERSION);
    },
  );

  // -------------------------------------------------------------------------
  // Attendance Management
  // -------------------------------------------------------------------------

  fastify.get(
    '/staff/attendance',
    {
      preHandler: [authenticate],
      schema: { tags: ['Staff'], summary: 'List staff attendance records and summary' },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        attendanceReportQuerySchema,
        request.query,
        'Attendance query validation failed',
      );
      const report = await staffService.listAttendanceReport(request.auth!.userId, orgId, {
        propertyId: query.propertyId,
        staffId: query.staffId,
        fromDate: query.fromDate ?? undefined,
        toDate: query.toDate ?? undefined,
        status: query.status,
      });
      return buildSuccessResponse(report, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/staff/attendance',
    {
      preHandler: [authenticate],
      schema: { tags: ['Staff'], summary: 'Mark daily staff attendance' },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(
        markStaffAttendanceSchema,
        request.body,
        'Mark attendance validation failed',
      );
      const attendance = await staffService.markAttendance(
        request.auth!.userId,
        orgId,
        input,
        getRequestMeta(request),
      );
      return reply
        .status(201)
        .send(buildSuccessResponse({ attendance }, request.id, env.API_VERSION));
    },
  );

  // -------------------------------------------------------------------------
  // Shift Management
  // -------------------------------------------------------------------------

  fastify.get(
    '/staff/shifts',
    {
      preHandler: [authenticate],
      schema: { tags: ['Staff'], summary: 'List shifts and active staff shift assignments' },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        optionalPropertyFilterSchema,
        request.query,
        'Shifts query validation failed',
      );
      const result = await staffService.listShifts(request.auth!.userId, orgId, query.propertyId);
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/staff/shifts',
    {
      preHandler: [authenticate],
      schema: { tags: ['Staff'], summary: 'Create a shift schedule' },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(
        createStaffShiftSchema,
        request.body,
        'Create shift validation failed',
      );
      const shift = await staffService.createShift(request.auth!.userId, orgId, input);
      return reply.status(201).send(buildSuccessResponse({ shift }, request.id, env.API_VERSION));
    },
  );

  fastify.patch<{ Params: { id: string } }>(
    '/staff/shifts/:id',
    {
      preHandler: [authenticate],
      schema: { tags: ['Staff'], summary: 'Update a shift schedule' },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const shiftId = parseUuidParam(request.params.id, 'shiftId');
      const input = parseSchema(
        updateStaffShiftSchema,
        request.body,
        'Update shift validation failed',
      );
      const shift = await staffService.updateShift(request.auth!.userId, orgId, shiftId, input);
      return buildSuccessResponse({ shift }, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/staff/shifts/assignments',
    {
      preHandler: [authenticate],
      schema: { tags: ['Staff'], summary: 'Assign an employee to a non-overlapping shift' },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(
        assignStaffShiftSchema,
        request.body,
        'Assign shift validation failed',
      );
      const assignment = await staffService.assignShift(
        request.auth!.userId,
        orgId,
        input,
        getRequestMeta(request),
      );
      return reply
        .status(201)
        .send(buildSuccessResponse({ assignment }, request.id, env.API_VERSION));
    },
  );

  // -------------------------------------------------------------------------
  // Leave Management
  // -------------------------------------------------------------------------

  fastify.get(
    '/staff/leaves',
    {
      preHandler: [authenticate],
      schema: { tags: ['Staff'], summary: 'List staff leave requests and leave balances' },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        leaveListQuerySchema,
        request.query,
        'Leave list query validation failed',
      );
      const result = await staffService.listLeaves(request.auth!.userId, orgId, query);
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/staff/leaves',
    {
      preHandler: [authenticate],
      schema: { tags: ['Staff'], summary: 'Submit a staff leave request' },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(
        createStaffLeaveRequestSchema,
        request.body,
        'Create leave request validation failed',
      );
      const leaveRequest = await staffService.createLeaveRequest(
        request.auth!.userId,
        orgId,
        input,
        getRequestMeta(request),
      );
      return reply
        .status(201)
        .send(buildSuccessResponse({ request: leaveRequest }, request.id, env.API_VERSION));
    },
  );

  fastify.post<{ Params: { id: string } }>(
    '/staff/leaves/:id/review',
    {
      preHandler: [authenticate],
      schema: { tags: ['Staff'], summary: 'Approve, reject, or cancel a leave request' },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const requestId = parseUuidParam(request.params.id, 'requestId');
      const input = parseSchema(
        reviewStaffLeaveRequestSchema,
        request.body,
        'Review leave request validation failed',
      );
      const leaveRequest = await staffService.reviewLeaveRequest(
        request.auth!.userId,
        orgId,
        requestId,
        input,
        getRequestMeta(request),
      );
      return buildSuccessResponse({ request: leaveRequest }, request.id, env.API_VERSION);
    },
  );

  // -------------------------------------------------------------------------
  // Salary Structures
  // -------------------------------------------------------------------------

  fastify.get(
    '/staff/salary-structures',
    {
      preHandler: [authenticate],
      schema: { tags: ['Staff'], summary: 'List active staff salary structures' },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        listSalaryStructuresQuerySchema,
        request.query,
        'Salary structures query validation failed',
      );
      const result = await staffService.listSalaryStructures(
        request.auth!.userId,
        orgId,
        query.staffId,
      );
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  fastify.put(
    '/staff/salary-structures',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Staff'],
        summary: 'Upsert staff salary structure and append immutable revision log',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(
        upsertStaffSalaryStructureSchema,
        request.body,
        'Salary structure validation failed',
      );
      const structure = await staffService.upsertSalaryStructure(
        request.auth!.userId,
        orgId,
        input,
        getRequestMeta(request),
      );
      return buildSuccessResponse({ structure }, request.id, env.API_VERSION);
    },
  );

  // -------------------------------------------------------------------------
  // Payroll & Salary Payments
  // -------------------------------------------------------------------------

  fastify.get(
    '/staff/payroll',
    {
      preHandler: [authenticate],
      schema: { tags: ['Staff'], summary: 'List monthly staff payroll runs' },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        payrollListQuerySchema,
        request.query,
        'Payroll query validation failed',
      );
      const result = await staffService.listPayrolls(request.auth!.userId, orgId, query);
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/staff/payroll/generate',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Staff'],
        summary: 'Generate monthly payroll computed from attendance, leave and salary structure',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(
        generateStaffPayrollSchema,
        request.body,
        'Generate payroll validation failed',
      );
      const result = await staffService.generatePayroll(
        request.auth!.userId,
        orgId,
        input,
        getRequestMeta(request),
      );
      return reply.status(201).send(buildSuccessResponse(result, request.id, env.API_VERSION));
    },
  );

  fastify.post<{ Params: { id: string } }>(
    '/staff/payroll/:id/approve',
    {
      preHandler: [authenticate],
      schema: { tags: ['Staff'], summary: 'Approve a draft payroll run for salary disbursement' },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const payrollId = parseUuidParam(request.params.id, 'payrollId');
      const payroll = await staffService.approvePayroll(
        request.auth!.userId,
        orgId,
        payrollId,
        getRequestMeta(request),
      );
      return buildSuccessResponse({ payroll }, request.id, env.API_VERSION);
    },
  );

  fastify.get<{ Params: { id: string } }>(
    '/staff/payroll/:id/slip',
    {
      preHandler: [authenticate],
      schema: { tags: ['Staff'], summary: 'Download PDF salary slip for a payroll run' },
    },
    async (request, reply) => {
      const orgId = requireActiveOrganizationId(request);
      const payrollId = parseUuidParam(request.params.id, 'payrollId');
      const pdf = await staffService.generateSalarySlipPdf(request.auth!.userId, orgId, payrollId);
      reply.header('Content-Type', 'application/pdf');
      reply.header('Content-Disposition', `attachment; filename="${pdf.filename}"`);
      reply.header('Cache-Control', 'private, no-store');
      reply.header('X-Content-Type-Options', 'nosniff');
      return reply.send(pdf.buffer);
    },
  );

  fastify.post<{ Params: { id: string } }>(
    '/staff/payroll/:id/payments',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Staff'],
        summary: 'Record partial or full salary payment against approved payroll',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const payrollId = parseUuidParam(request.params.id, 'payrollId');
      const input = parseSchema(
        recordStaffSalaryPaymentSchema,
        request.body,
        'Salary payment validation failed',
      );
      const result = await staffService.recordSalaryPayment(
        request.auth!.userId,
        orgId,
        payrollId,
        input,
        getRequestMeta(request),
      );
      return reply.status(201).send(buildSuccessResponse(result, request.id, env.API_VERSION));
    },
  );

  fastify.get(
    '/staff/salary-payments',
    {
      preHandler: [authenticate],
      schema: { tags: ['Staff'], summary: 'List salary payment history' },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        listSalaryPaymentsQuerySchema,
        request.query,
        'Salary payments query validation failed',
      );
      const result = await staffService.listSalaryPayments(request.auth!.userId, orgId, query);
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  // -------------------------------------------------------------------------
  // Staff Directory, Profile, Photo, Documents & Notes
  // (Registered after static /staff/* paths to avoid route shadowing)
  // -------------------------------------------------------------------------

  fastify.get(
    '/staff',
    {
      preHandler: [authenticate],
      schema: { tags: ['Staff'], summary: 'List and filter staff directory' },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        staffListQuerySchema,
        request.query,
        'Staff list query validation failed',
      );
      const result = await staffService.listStaff(request.auth!.userId, orgId, query);
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/staff',
    {
      preHandler: [authenticate],
      schema: { tags: ['Staff'], summary: 'Register a new staff employee' },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(createStaffSchema, request.body, 'Create staff validation failed');
      const staff = await staffService.createStaff(
        request.auth!.userId,
        orgId,
        input,
        getRequestMeta(request),
      );
      return reply.status(201).send(buildSuccessResponse({ staff }, request.id, env.API_VERSION));
    },
  );

  fastify.get<{ Params: { id: string } }>(
    '/staff/:id',
    {
      preHandler: [authenticate],
      schema: { tags: ['Staff'], summary: 'Get detailed staff profile' },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const staffId = parseUuidParam(request.params.id, 'staffId');
      const staff = await staffService.getStaffDetails(request.auth!.userId, orgId, staffId);
      return buildSuccessResponse({ staff }, request.id, env.API_VERSION);
    },
  );

  fastify.patch<{ Params: { id: string } }>(
    '/staff/:id',
    {
      preHandler: [authenticate],
      schema: { tags: ['Staff'], summary: 'Update staff profile and property assignments' },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const staffId = parseUuidParam(request.params.id, 'staffId');
      const input = parseSchema(updateStaffSchema, request.body, 'Update staff validation failed');
      const staff = await staffService.updateStaff(
        request.auth!.userId,
        orgId,
        staffId,
        input,
        getRequestMeta(request),
      );
      return buildSuccessResponse({ staff }, request.id, env.API_VERSION);
    },
  );

  fastify.patch<{ Params: { id: string } }>(
    '/staff/:id/status',
    {
      preHandler: [authenticate],
      schema: { tags: ['Staff'], summary: 'Change staff employment status' },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const staffId = parseUuidParam(request.params.id, 'staffId');
      const input = parseSchema(
        updateStaffStatusSchema,
        request.body,
        'Update staff status validation failed',
      );
      const staff = await staffService.updateStaffStatus(
        request.auth!.userId,
        orgId,
        staffId,
        input,
        getRequestMeta(request),
      );
      return buildSuccessResponse({ staff }, request.id, env.API_VERSION);
    },
  );

  fastify.post<{ Params: { id: string } }>(
    '/staff/:id/photo',
    {
      preHandler: [authenticate],
      schema: { tags: ['Staff'], summary: 'Upload private staff profile photo' },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const staffId = parseUuidParam(request.params.id, 'staffId');
      const upload = await readMultipartUpload(request);
      const staff = await staffService.uploadStaffPhoto(
        request.auth!.userId,
        orgId,
        staffId,
        upload.buffer,
        upload.mimetype,
      );
      return buildSuccessResponse({ staff }, request.id, env.API_VERSION);
    },
  );

  fastify.get<{ Params: { id: string } }>(
    '/staff/:id/photo',
    {
      preHandler: [authenticate],
      schema: { tags: ['Staff'], summary: 'Download private staff profile photo' },
    },
    async (request, reply) => {
      const orgId = requireActiveOrganizationId(request);
      const staffId = parseUuidParam(request.params.id, 'staffId');
      const file = await staffService.getStaffPhoto(request.auth!.userId, orgId, staffId);
      reply.header('Content-Type', file.mimeType);
      reply.header('Cache-Control', 'private, no-store');
      reply.header('X-Content-Type-Options', 'nosniff');
      return reply.send(file.data);
    },
  );

  fastify.post<{ Params: { id: string } }>(
    '/staff/:id/documents',
    {
      preHandler: [authenticate],
      schema: { tags: ['Staff'], summary: 'Upload private employee document' },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const staffId = parseUuidParam(request.params.id, 'staffId');
      const query = parseSchema(
        documentUploadQuerySchema,
        request.query,
        'Document upload query invalid',
      );
      const upload = await readMultipartUpload(request);
      const metaInput = parseSchema(
        staffDocumentMetaSchema,
        {
          documentType: upload.fields.documentType ?? query.documentType,
          title: upload.fields.title || upload.filename,
          documentNumberMasked: upload.fields.documentNumberMasked ?? null,
          expiryDate: upload.fields.expiryDate ?? null,
        },
        'Staff document metadata validation failed',
      );
      const document = await staffService.uploadDocument(
        request.auth!.userId,
        orgId,
        staffId,
        metaInput,
        upload.filename,
        upload.buffer,
        upload.mimetype,
        getRequestMeta(request),
      );
      return reply
        .status(201)
        .send(buildSuccessResponse({ document }, request.id, env.API_VERSION));
    },
  );

  fastify.post<{ Params: { id: string; documentId: string } }>(
    '/staff/:id/documents/:documentId/signed-url',
    {
      preHandler: [authenticate],
      schema: { tags: ['Staff'], summary: 'Issue short-lived HMAC-signed private document URL' },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const staffId = parseUuidParam(request.params.id, 'staffId');
      const documentId = parseUuidParam(request.params.documentId, 'documentId');
      const baseUrl = resolveSafeRequestOrigin(request, env.API_PORT);
      const result = await staffService.createSignedDocumentUrl(
        request.auth!.userId,
        orgId,
        staffId,
        documentId,
        baseUrl,
      );
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  const handleDownloadDocument = async (
    request: FastifyRequest<{ Params: { id: string; documentId: string } }>,
    reply: FastifyReply,
  ) => {
    const staffId = parseUuidParam(request.params.id, 'staffId');
    const documentId = parseUuidParam(request.params.documentId, 'documentId');
    const query = parseSchema(downloadQuerySchema, request.query, 'Download token invalid');

    let authCtx: { userId: string; organizationId: string } | undefined;
    if (!query.token) {
      await authenticate(request, reply);
      if (reply.sent) return reply;
      const orgId = requireActiveOrganizationId(request);
      authCtx = { userId: request.auth!.userId, organizationId: orgId };
    }

    const file = await staffService.downloadDocument({
      staffId,
      documentId,
      signedToken: query.token,
      auth: authCtx,
    });

    reply.header('Content-Type', file.mimeType);
    reply.header(
      'Content-Disposition',
      `attachment; filename="${sanitizeDownloadFilename(file.filename, 'staff-document')}"`,
    );
    reply.header('Cache-Control', 'private, no-store');
    reply.header('X-Content-Type-Options', 'nosniff');
    return reply.send(file.data);
  };

  fastify.get<{ Params: { id: string; documentId: string } }>(
    '/staff/:id/documents/:documentId/download',
    {
      schema: {
        tags: ['Staff'],
        summary: 'Download private staff document via HMAC token or active session',
      },
    },
    handleDownloadDocument,
  );

  fastify.get<{ Params: { id: string; documentId: string } }>(
    '/staff/:id/documents/:documentId',
    {
      schema: {
        tags: ['Staff'],
        summary: 'Download private staff document via active session or token',
      },
    },
    handleDownloadDocument,
  );

  fastify.post<{ Params: { id: string; documentId: string } }>(
    '/staff/:id/documents/:documentId/archive',
    {
      preHandler: [authenticate],
      schema: { tags: ['Staff'], summary: 'Archive a staff document' },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const staffId = parseUuidParam(request.params.id, 'staffId');
      const documentId = parseUuidParam(request.params.documentId, 'documentId');
      const document = await staffService.archiveDocument(
        request.auth!.userId,
        orgId,
        staffId,
        documentId,
      );
      return buildSuccessResponse({ document }, request.id, env.API_VERSION);
    },
  );

  fastify.post<{ Params: { id: string } }>(
    '/staff/:id/notes',
    {
      preHandler: [authenticate],
      schema: { tags: ['Staff'], summary: 'Add a staff performance or administrative note' },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const staffId = parseUuidParam(request.params.id, 'staffId');
      const input = parseSchema(
        createStaffPerformanceNoteSchema,
        request.body,
        'Performance note validation failed',
      );
      const note = await staffService.addPerformanceNote(
        request.auth!.userId,
        orgId,
        staffId,
        input,
        getRequestMeta(request),
      );
      return reply.status(201).send(buildSuccessResponse({ note }, request.id, env.API_VERSION));
    },
  );
}
