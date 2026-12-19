import {
  createTenantSchema,
  tenantDocumentMetaSchema,
  tenantExportQuerySchema,
  tenantListQuerySchema,
  tenantNoteSchema,
  updateTenantSchema,
  updateTenantStatusSchema,
  uuidParamSchema,
  verifyTenantDocumentSchema,
} from '@roomorah/validation';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z, type ZodTypeAny } from 'zod';
import type { AppEnv } from '../../config/env.js';
import { badRequest, forbidden } from '../../lib/errors.js';
import { buildSuccessResponse } from '../../lib/response.js';
import { resolveSafeRequestOrigin, sanitizeDownloadFilename } from '../../lib/storage.js';
import { verifyCsrfIfCookieAuth } from '../../plugins/auth.js';
import type { TenantService } from '../../services/tenant.service.js';

interface TenantsRoutesOptions {
  env: AppEnv;
  tenantService: TenantService;
  authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
}

const optionalPropertyFilterSchema = z.object({
  propertyId: uuidParamSchema.optional(),
});

const listDocsQuerySchema = z.object({
  includeArchived: z.coerce.boolean().default(false),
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
  fields: Record<string, string>;
}> {
  let fileBuffer: Buffer | null = null;
  let mimetype = 'application/octet-stream';
  const fields: Record<string, string> = {};

  for await (const part of request.parts()) {
    if (part.type === 'file') {
      fileBuffer = await part.toBuffer();
      mimetype = part.mimetype;
    } else {
      fields[part.fieldname] = String(part.value ?? '');
    }
  }

  if (!fileBuffer) {
    throw badRequest('Uploaded file part is required');
  }
  return { buffer: fileBuffer, mimetype, fields };
}

/**
 * Registers Phase 6 Tenant Management, Registration, Private Documents, Notes & Export REST endpoints under /api/v1.
 */
export async function registerTenantRoutes(
  fastify: FastifyInstance,
  options: TenantsRoutesOptions,
): Promise<void> {
  const { env, tenantService, authenticate } = options;

  // -------------------------------------------------------------------------
  // Tenant Summary, Directory & Exports
  // -------------------------------------------------------------------------

  fastify.get(
    '/tenants/summary',
    {
      preHandler: [authenticate],
      schema: { tags: ['Tenants'], summary: 'Get live tenant counts & verification summary' },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        optionalPropertyFilterSchema,
        request.query,
        'Tenant summary filter validation failed',
      );
      const summary = await tenantService.getSummary(request.auth!.userId, orgId, query.propertyId);
      return buildSuccessResponse({ summary }, request.id, env.API_VERSION);
    },
  );

  fastify.get(
    '/tenants/export',
    {
      preHandler: [authenticate],
      schema: { tags: ['Tenants'], summary: 'Export filtered tenant directory to CSV or PDF' },
    },
    async (request, reply) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        tenantExportQuerySchema,
        request.query,
        'Tenant export filter validation failed',
      );
      const exported = await tenantService.exportTenants(
        request.auth!.userId,
        orgId,
        query,
        getRequestMeta(request),
      );

      reply.header('Content-Type', exported.contentType);
      reply.header('Content-Disposition', `attachment; filename="${exported.filename}"`);
      reply.header('Cache-Control', 'private, no-store');
      reply.header('X-Content-Type-Options', 'nosniff');
      return reply.send(exported.buffer);
    },
  );

  fastify.get(
    '/tenants',
    {
      preHandler: [authenticate],
      schema: { tags: ['Tenants'], summary: 'Search, filter, sort, and paginate tenants' },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(tenantListQuerySchema, request.query, 'Tenant list query invalid');
      const payload = await tenantService.listTenants(request.auth!.userId, orgId, query);
      return buildSuccessResponse(payload, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/tenants',
    {
      preHandler: [authenticate],
      schema: { tags: ['Tenants'], summary: 'Register a new PG tenant (without allocating a bed)' },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(createTenantSchema, request.body, 'Tenant validation failed');
      const tenant = await tenantService.createTenant(
        request.auth!.userId,
        orgId,
        input,
        getRequestMeta(request),
      );
      return reply.status(201).send(buildSuccessResponse({ tenant }, request.id, env.API_VERSION));
    },
  );

  fastify.get<{ Params: { id: string } }>(
    '/tenants/:id',
    {
      preHandler: [authenticate],
      schema: { tags: ['Tenants'], summary: 'Get detailed tenant profile' },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const tenantId = parseUuidParam(request.params.id, 'id');
      const tenant = await tenantService.getTenantDetails(request.auth!.userId, orgId, tenantId);
      return buildSuccessResponse({ tenant }, request.id, env.API_VERSION);
    },
  );

  fastify.patch<{ Params: { id: string } }>(
    '/tenants/:id',
    {
      preHandler: [authenticate],
      schema: { tags: ['Tenants'], summary: 'Update tenant details, contacts, and guardians' },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const tenantId = parseUuidParam(request.params.id, 'id');
      const input = parseSchema(updateTenantSchema, request.body, 'Tenant update failed');
      const tenant = await tenantService.updateTenant(
        request.auth!.userId,
        orgId,
        tenantId,
        input,
        getRequestMeta(request),
      );
      return buildSuccessResponse({ tenant }, request.id, env.API_VERSION);
    },
  );

  fastify.patch<{ Params: { id: string } }>(
    '/tenants/:id/status',
    {
      preHandler: [authenticate],
      schema: { tags: ['Tenants'], summary: 'Update tenant operational status with audit trail' },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const tenantId = parseUuidParam(request.params.id, 'id');
      const input = parseSchema(updateTenantStatusSchema, request.body, 'Tenant status invalid');
      const tenant = await tenantService.updateTenantStatus(
        request.auth!.userId,
        orgId,
        tenantId,
        input,
        getRequestMeta(request),
      );
      return buildSuccessResponse({ tenant }, request.id, env.API_VERSION);
    },
  );

  fastify.get<{ Params: { id: string } }>(
    '/tenants/:id/history',
    {
      preHandler: [authenticate],
      schema: { tags: ['Tenants'], summary: 'Get tenant status, document & activity history' },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const tenantId = parseUuidParam(request.params.id, 'id');
      const history = await tenantService.getTenantHistory(request.auth!.userId, orgId, tenantId);
      return buildSuccessResponse(history, request.id, env.API_VERSION);
    },
  );

  // -------------------------------------------------------------------------
  // Tenant Profile Photo
  // -------------------------------------------------------------------------

  fastify.post<{ Params: { id: string } }>(
    '/tenants/:id/photo',
    {
      preHandler: [authenticate],
      schema: { tags: ['Tenants'], summary: 'Upload private profile photo for tenant' },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const tenantId = parseUuidParam(request.params.id, 'id');
      const filePart = await request.file();
      if (!filePart) throw badRequest('Profile photo upload is required');
      const buffer = await filePart.toBuffer();
      const tenant = await tenantService.uploadPhoto(
        request.auth!.userId,
        orgId,
        tenantId,
        buffer,
        filePart.mimetype,
        getRequestMeta(request),
      );
      return buildSuccessResponse({ tenant }, request.id, env.API_VERSION);
    },
  );

  fastify.get<{ Params: { id: string } }>(
    '/tenants/:id/photo',
    {
      preHandler: [authenticate],
      schema: { tags: ['Tenants'], summary: 'Stream tenant profile photo privately' },
    },
    async (request, reply) => {
      const orgId = requireActiveOrganizationId(request);
      const tenantId = parseUuidParam(request.params.id, 'id');
      const { data, mimeType } = await tenantService.getPhotoBytes(
        request.auth!.userId,
        orgId,
        tenantId,
      );
      reply.header('Content-Type', mimeType);
      reply.header('Cache-Control', 'private, no-store');
      reply.header('X-Content-Type-Options', 'nosniff');
      return reply.send(data);
    },
  );

  fastify.delete<{ Params: { id: string } }>(
    '/tenants/:id/photo',
    {
      preHandler: [authenticate],
      schema: { tags: ['Tenants'], summary: 'Remove tenant profile photo' },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const tenantId = parseUuidParam(request.params.id, 'id');
      const tenant = await tenantService.deletePhoto(
        request.auth!.userId,
        orgId,
        tenantId,
        getRequestMeta(request),
      );
      return buildSuccessResponse({ tenant }, request.id, env.API_VERSION);
    },
  );

  // -------------------------------------------------------------------------
  // Private Identity Documents & Signed URLs
  // -------------------------------------------------------------------------

  fastify.get<{ Params: { id: string } }>(
    '/tenants/:id/documents',
    {
      preHandler: [authenticate],
      schema: { tags: ['Tenant Documents'], summary: 'List tenant documents' },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const tenantId = parseUuidParam(request.params.id, 'id');
      const query = parseSchema(listDocsQuerySchema, request.query, 'Document filter invalid');
      const documents = await tenantService.listDocuments(
        request.auth!.userId,
        orgId,
        tenantId,
        query.includeArchived,
      );
      return buildSuccessResponse({ documents }, request.id, env.API_VERSION);
    },
  );

  fastify.post<{ Params: { id: string } }>(
    '/tenants/:id/documents',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Tenant Documents'],
        summary: 'Upload private tenant verification document',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const tenantId = parseUuidParam(request.params.id, 'id');
      const { buffer, mimetype, fields } = await readMultipartUpload(request);
      const metaInput = parseSchema(
        tenantDocumentMetaSchema,
        fields,
        'Document metadata validation failed',
      );
      const document = await tenantService.uploadDocument(
        request.auth!.userId,
        orgId,
        tenantId,
        metaInput,
        buffer,
        mimetype,
        getRequestMeta(request),
      );
      return reply
        .status(201)
        .send(buildSuccessResponse({ document }, request.id, env.API_VERSION));
    },
  );

  fastify.post<{ Params: { id: string; documentId: string } }>(
    '/tenants/:id/documents/:documentId/replace',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Tenant Documents'],
        summary: 'Upload replacement document and archive previous version',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const tenantId = parseUuidParam(request.params.id, 'id');
      const documentId = parseUuidParam(request.params.documentId, 'documentId');
      const { buffer, mimetype, fields } = await readMultipartUpload(request);
      const metaInput = parseSchema(
        tenantDocumentMetaSchema,
        fields,
        'Document metadata validation failed',
      );
      const document = await tenantService.uploadDocument(
        request.auth!.userId,
        orgId,
        tenantId,
        metaInput,
        buffer,
        mimetype,
        getRequestMeta(request),
        documentId,
      );
      return reply
        .status(201)
        .send(buildSuccessResponse({ document }, request.id, env.API_VERSION));
    },
  );

  fastify.patch<{ Params: { id: string; documentId: string } }>(
    '/tenants/:id/documents/:documentId/verify',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Tenant Documents'],
        summary: 'Verify or reject a tenant verification document',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const tenantId = parseUuidParam(request.params.id, 'id');
      const documentId = parseUuidParam(request.params.documentId, 'documentId');
      const input = parseSchema(
        verifyTenantDocumentSchema,
        request.body,
        'Document verification validation failed',
      );
      const document = await tenantService.verifyDocument(
        request.auth!.userId,
        orgId,
        tenantId,
        documentId,
        input,
        getRequestMeta(request),
      );
      return buildSuccessResponse({ document }, request.id, env.API_VERSION);
    },
  );

  fastify.post<{ Params: { id: string; documentId: string } }>(
    '/tenants/:id/documents/:documentId/signed-url',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Tenant Documents'],
        summary: 'Issue short-lived HMAC-signed private download URL for authorized staff',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const tenantId = parseUuidParam(request.params.id, 'id');
      const documentId = parseUuidParam(request.params.documentId, 'documentId');
      const baseUrl = resolveSafeRequestOrigin(request, env.API_PORT);
      const result = await tenantService.createSignedDocumentUrl(
        request.auth!.userId,
        orgId,
        tenantId,
        documentId,
        baseUrl,
      );
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  fastify.get<{ Params: { id: string; documentId: string } }>(
    '/tenants/:id/documents/:documentId/download',
    {
      schema: {
        tags: ['Tenant Documents'],
        summary: 'Download private tenant document via signed URL token or authenticated session',
      },
    },
    async (request, reply) => {
      const tenantId = parseUuidParam(request.params.id, 'id');
      const documentId = parseUuidParam(request.params.documentId, 'documentId');
      const query = parseSchema(downloadQuerySchema, request.query, 'Download token invalid');

      let authCtx: { userId: string; organizationId: string } | undefined;
      if (!query.token) {
        await authenticate(request, reply);
        if (reply.sent) return reply;
        const orgId = requireActiveOrganizationId(request);
        authCtx = { userId: request.auth!.userId, organizationId: orgId };
      }

      const file = await tenantService.downloadDocument({
        tenantId,
        documentId,
        signedToken: query.token,
        auth: authCtx,
      });

      reply.header('Content-Type', file.mimeType);
      reply.header(
        'Content-Disposition',
        `attachment; filename="${sanitizeDownloadFilename(file.filename, 'tenant-document')}"`,
      );
      reply.header('Cache-Control', 'private, no-store');
      reply.header('X-Content-Type-Options', 'nosniff');
      return reply.send(file.data);
    },
  );

  fastify.delete<{ Params: { id: string; documentId: string } }>(
    '/tenants/:id/documents/:documentId',
    {
      preHandler: [authenticate],
      schema: { tags: ['Tenant Documents'], summary: 'Archive a tenant document safely' },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const tenantId = parseUuidParam(request.params.id, 'id');
      const documentId = parseUuidParam(request.params.documentId, 'documentId');
      const document = await tenantService.archiveDocument(
        request.auth!.userId,
        orgId,
        tenantId,
        documentId,
        getRequestMeta(request),
      );
      return buildSuccessResponse({ document }, request.id, env.API_VERSION);
    },
  );

  // -------------------------------------------------------------------------
  // Private Staff Notes
  // -------------------------------------------------------------------------

  fastify.get<{ Params: { id: string } }>(
    '/tenants/:id/notes',
    {
      preHandler: [authenticate],
      schema: { tags: ['Tenants'], summary: 'List private staff notes for tenant' },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const tenantId = parseUuidParam(request.params.id, 'id');
      const notes = await tenantService.listNotes(request.auth!.userId, orgId, tenantId);
      return buildSuccessResponse({ notes }, request.id, env.API_VERSION);
    },
  );

  fastify.post<{ Params: { id: string } }>(
    '/tenants/:id/notes',
    {
      preHandler: [authenticate],
      schema: { tags: ['Tenants'], summary: 'Add a private staff note to tenant' },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const tenantId = parseUuidParam(request.params.id, 'id');
      const input = parseSchema(tenantNoteSchema, request.body, 'Note validation failed');
      const note = await tenantService.createNote(
        request.auth!.userId,
        orgId,
        tenantId,
        input.content,
        getRequestMeta(request),
      );
      return reply.status(201).send(buildSuccessResponse({ note }, request.id, env.API_VERSION));
    },
  );

  fastify.patch<{ Params: { id: string; noteId: string } }>(
    '/tenants/:id/notes/:noteId',
    {
      preHandler: [authenticate],
      schema: { tags: ['Tenants'], summary: 'Edit a private staff note' },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const tenantId = parseUuidParam(request.params.id, 'id');
      const noteId = parseUuidParam(request.params.noteId, 'noteId');
      const input = parseSchema(tenantNoteSchema, request.body, 'Note validation failed');
      const note = await tenantService.updateNote(
        request.auth!.userId,
        orgId,
        tenantId,
        noteId,
        input.content,
      );
      return buildSuccessResponse({ note }, request.id, env.API_VERSION);
    },
  );

  fastify.delete<{ Params: { id: string; noteId: string } }>(
    '/tenants/:id/notes/:noteId',
    {
      preHandler: [authenticate],
      schema: { tags: ['Tenants'], summary: 'Delete a private staff note' },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const tenantId = parseUuidParam(request.params.id, 'id');
      const noteId = parseUuidParam(request.params.noteId, 'noteId');
      const result = await tenantService.deleteNote(
        request.auth!.userId,
        orgId,
        tenantId,
        noteId,
        getRequestMeta(request),
      );
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );
}
