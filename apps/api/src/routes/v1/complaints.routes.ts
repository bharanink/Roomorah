import {
  complaintListQuerySchema,
  createComplaintCommentSchema,
  createComplaintSchema,
  reopenComplaintSchema,
  updateComplaintSchema,
  uuidParamSchema,
} from '@roomorah/validation';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { AppEnv } from '../../config/env.js';
import { badRequest, forbidden } from '../../lib/errors.js';
import { buildSuccessResponse } from '../../lib/response.js';
import { sanitizeDownloadFilename } from '../../lib/storage.js';
import { verifyCsrfIfCookieAuth } from '../../plugins/auth.js';
import type { ComplaintService } from '../../services/complaint.service.js';

interface ComplaintRoutesOptions {
  env: AppEnv;
  complaintService: ComplaintService;
  authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
}

function requireOrg(request: FastifyRequest): string {
  const orgId = request.auth?.activeOrganizationId;
  if (!orgId) {
    throw forbidden('An active organization context is required');
  }
  return orgId;
}

function parseUuid(raw: string, label: string): string {
  const res = uuidParamSchema.safeParse(raw);
  if (!res.success) {
    throw badRequest(`Invalid ${label} UUID`);
  }
  return res.data;
}

export async function registerComplaintRoutes(
  fastify: FastifyInstance,
  options: ComplaintRoutesOptions,
): Promise<void> {
  const { env, complaintService, authenticate } = options;

  fastify.get(
    '/complaints',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Complaints'],
        summary: 'List complaints and summary counts scoped to tenant or organization',
      },
    },
    async (request) => {
      const orgId = requireOrg(request);
      const parsed = complaintListQuerySchema.safeParse(request.query ?? {});
      if (!parsed.success) {
        throw badRequest(
          'Invalid complaint filter parameters',
          parsed.error.issues.map((issue) => ({
            field: issue.path.join('.') || 'query',
            message: issue.message,
            code: issue.code,
          })),
        );
      }
      const data = await complaintService.listComplaints(request.auth!.userId, orgId, parsed.data);
      return buildSuccessResponse(data, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/complaints',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Complaints'],
        summary: 'Submit a new PG complaint',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireOrg(request);
      const parsed = createComplaintSchema.safeParse(request.body);
      if (!parsed.success) {
        throw badRequest(
          'Complaint validation failed',
          parsed.error.issues.map((issue) => ({
            field: issue.path.join('.') || 'body',
            message: issue.message,
            code: issue.code,
          })),
        );
      }
      const complaint = await complaintService.createComplaint(
        request.auth!.userId,
        orgId,
        parsed.data,
        { ipAddress: request.ip },
      );
      return reply
        .status(201)
        .send(buildSuccessResponse({ complaint }, request.id, env.API_VERSION));
    },
  );

  fastify.get<{ Params: { complaintId: string } }>(
    '/complaints/:complaintId',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Complaints'],
        summary: 'Get detailed complaint timeline, comments, and attachments',
      },
    },
    async (request) => {
      const orgId = requireOrg(request);
      const complaintId = parseUuid(request.params.complaintId, 'complaintId');
      const complaint = await complaintService.getComplaint(
        request.auth!.userId,
        orgId,
        complaintId,
      );
      return buildSuccessResponse({ complaint }, request.id, env.API_VERSION);
    },
  );

  fastify.patch<{ Params: { complaintId: string } }>(
    '/complaints/:complaintId',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Complaints'],
        summary: 'Update complaint status, priority, or owner response',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireOrg(request);
      const complaintId = parseUuid(request.params.complaintId, 'complaintId');
      const parsed = updateComplaintSchema.safeParse(request.body);
      if (!parsed.success) {
        throw badRequest(
          'Complaint update validation failed',
          parsed.error.issues.map((issue) => ({
            field: issue.path.join('.') || 'body',
            message: issue.message,
            code: issue.code,
          })),
        );
      }
      const complaint = await complaintService.updateComplaint(
        request.auth!.userId,
        orgId,
        complaintId,
        parsed.data,
        { ipAddress: request.ip },
      );
      return buildSuccessResponse({ complaint }, request.id, env.API_VERSION);
    },
  );

  fastify.post<{ Params: { complaintId: string } }>(
    '/complaints/:complaintId/reopen',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Complaints'],
        summary: 'Reopen a resolved complaint when an issue persists',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireOrg(request);
      const complaintId = parseUuid(request.params.complaintId, 'complaintId');
      const parsed = reopenComplaintSchema.safeParse(request.body);
      if (!parsed.success) {
        throw badRequest(
          'Please provide a reason to reopen this complaint',
          parsed.error.issues.map((issue) => ({
            field: issue.path.join('.') || 'body',
            message: issue.message,
            code: issue.code,
          })),
        );
      }
      const complaint = await complaintService.reopenComplaint(
        request.auth!.userId,
        orgId,
        complaintId,
        parsed.data,
        { ipAddress: request.ip },
      );
      return buildSuccessResponse({ complaint }, request.id, env.API_VERSION);
    },
  );

  fastify.post<{ Params: { complaintId: string } }>(
    '/complaints/:complaintId/comments',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Complaints'],
        summary: 'Add a follow-up comment to a complaint',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireOrg(request);
      const complaintId = parseUuid(request.params.complaintId, 'complaintId');
      const parsed = createComplaintCommentSchema.safeParse(request.body);
      if (!parsed.success) {
        throw badRequest(
          'Comment cannot be empty',
          parsed.error.issues.map((issue) => ({
            field: issue.path.join('.') || 'body',
            message: issue.message,
            code: issue.code,
          })),
        );
      }
      const comment = await complaintService.addComment(
        request.auth!.userId,
        orgId,
        complaintId,
        parsed.data,
        { ipAddress: request.ip },
      );
      return reply.status(201).send(buildSuccessResponse({ comment }, request.id, env.API_VERSION));
    },
  );

  fastify.post<{ Params: { complaintId: string } }>(
    '/complaints/:complaintId/attachments',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Complaints'],
        summary: 'Upload supporting image attachment for a complaint',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireOrg(request);
      const complaintId = parseUuid(request.params.complaintId, 'complaintId');
      const filePart = await request.file();
      if (!filePart) {
        throw badRequest('Image file is required under multipart field "file"');
      }
      const buffer = await filePart.toBuffer();
      const attachment = await complaintService.uploadAttachment(
        request.auth!.userId,
        orgId,
        complaintId,
        {
          fileName: filePart.filename || 'complaint-photo.png',
          mimeType: filePart.mimetype,
          buffer,
        },
        { ipAddress: request.ip },
      );
      return reply
        .status(201)
        .send(buildSuccessResponse({ attachment }, request.id, env.API_VERSION));
    },
  );

  fastify.get<{ Params: { complaintId: string; attachmentId: string } }>(
    '/complaints/:complaintId/attachments/:attachmentId/download',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Complaints'],
        summary: 'Download private complaint attachment binary cleanly',
      },
    },
    async (request, reply) => {
      const orgId = requireOrg(request);
      const complaintId = parseUuid(request.params.complaintId, 'complaintId');
      const attachmentId = parseUuid(request.params.attachmentId, 'attachmentId');
      const file = await complaintService.getAttachmentContent(
        request.auth!.userId,
        orgId,
        complaintId,
        attachmentId,
      );
      return reply
        .header('Content-Type', file.mimeType)
        .header(
          'Content-Disposition',
          `attachment; filename="${sanitizeDownloadFilename(file.fileName)}"`,
        )
        .header('Cache-Control', 'private, no-store')
        .header('X-Content-Type-Options', 'nosniff')
        .send(file.data);
    },
  );
}
