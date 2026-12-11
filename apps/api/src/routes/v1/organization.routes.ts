import {
  createOrganizationSchema,
  updateMemberRoleSchema,
  updateOrganizationSchema,
  uuidParamSchema,
} from '@roomorah/validation';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { AppEnv } from '../../config/env.js';
import { badRequest, forbidden } from '../../lib/errors.js';
import { buildSuccessResponse } from '../../lib/response.js';
import { setAccessAndCsrfCookies, verifyCsrfIfCookieAuth } from '../../plugins/auth.js';
import type { OrganizationService } from '../../services/organization.service.js';
import type { RbacService } from '../../services/rbac.service.js';

interface OrganizationRoutesOptions {
  env: AppEnv;
  organizationService: OrganizationService;
  rbacService: RbacService;
  authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
}

function parseUuidParam(raw: string, label: string): string {
  const parsed = uuidParamSchema.safeParse(raw);
  if (!parsed.success) {
    throw badRequest(`Invalid ${label} UUID`);
  }
  return parsed.data;
}

function assertActiveTenantMatch(request: FastifyRequest, organizationId: string): void {
  if (!request.auth?.activeOrganizationId || request.auth.activeOrganizationId !== organizationId) {
    throw forbidden('Active organization context does not match the requested organization');
  }
}

export async function registerOrganizationRoutes(
  fastify: FastifyInstance,
  options: OrganizationRoutesOptions,
): Promise<void> {
  const { env, organizationService, rbacService, authenticate } = options;

  fastify.post(
    '/organizations',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Organizations'],
        summary: 'Create a new PG organization owned by the authenticated user',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const parsed = createOrganizationSchema.safeParse(request.body);
      if (!parsed.success) {
        throw badRequest(
          'Organization validation failed',
          parsed.error.issues.map((issue) => ({
            field: issue.path.join('.') || 'body',
            message: issue.message,
            code: issue.code,
          })),
        );
      }

      const result = await organizationService.createOrganization(
        request.auth!.userId,
        request.auth!.sessionId,
        parsed.data,
        { ipAddress: request.ip },
      );

      if (request.auth!.authTransport === 'cookie') {
        setAccessAndCsrfCookies(reply, env, result.accessToken);
      }

      return reply.status(201).send(
        buildSuccessResponse(
          {
            organization: result.organization,
            activeWorkspace: result.activeWorkspace,
            ...(request.headers['x-client-type'] === 'mobile'
              ? { accessToken: result.accessToken }
              : {}),
          },
          request.id,
          env.API_VERSION,
        ),
      );
    },
  );

  fastify.get(
    '/organizations',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Organizations'],
        summary: 'List all organizations where the authenticated user holds an active membership',
      },
    },
    async (request, reply) => {
      const organizations = await organizationService.listOrganizations(request.auth!.userId);
      return reply
        .status(200)
        .send(buildSuccessResponse({ organizations }, request.id, env.API_VERSION));
    },
  );

  fastify.get(
    '/organizations/:organizationId',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Organizations'],
        summary: 'Get active organization details',
      },
    },
    async (request, reply) => {
      const { organizationId: rawOrgId } = request.params as { organizationId: string };
      const organizationId = parseUuidParam(rawOrgId, 'organizationId');
      assertActiveTenantMatch(request, organizationId);

      const organization = await organizationService.getOrganization(
        request.auth!.userId,
        organizationId,
      );
      return reply
        .status(200)
        .send(buildSuccessResponse({ organization }, request.id, env.API_VERSION));
    },
  );

  fastify.patch(
    '/organizations/:organizationId',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Organizations'],
        summary: 'Update active organization details (requires organization.update)',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const { organizationId: rawOrgId } = request.params as { organizationId: string };
      const organizationId = parseUuidParam(rawOrgId, 'organizationId');
      assertActiveTenantMatch(request, organizationId);

      const parsed = updateOrganizationSchema.safeParse(request.body);
      if (!parsed.success) {
        throw badRequest(
          'Organization update validation failed',
          parsed.error.issues.map((issue) => ({
            field: issue.path.join('.') || 'body',
            message: issue.message,
            code: issue.code,
          })),
        );
      }

      const organization = await organizationService.updateOrganization(
        request.auth!.userId,
        organizationId,
        parsed.data,
        { ipAddress: request.ip },
      );
      return reply
        .status(200)
        .send(buildSuccessResponse({ organization }, request.id, env.API_VERSION));
    },
  );

  fastify.post(
    '/organizations/:organizationId/switch',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Organizations'],
        summary: 'Switch active organization context for the current session',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const { organizationId: rawOrgId } = request.params as { organizationId: string };
      const organizationId = parseUuidParam(rawOrgId, 'organizationId');

      const result = await organizationService.switchOrganization(
        request.auth!.userId,
        request.auth!.sessionId,
        organizationId,
        {
          ipAddress: request.ip,
          includeTokensInBody: request.headers['x-client-type'] === 'mobile',
        },
      );

      if (request.auth!.authTransport === 'cookie') {
        setAccessAndCsrfCookies(reply, env, result.accessToken);
      }

      return reply
        .status(200)
        .send(buildSuccessResponse(result.sessionData, request.id, env.API_VERSION));
    },
  );

  // Membership & RBAC endpoints
  fastify.get(
    '/organizations/:organizationId/members',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['RBAC'],
        summary: 'List members in active organization (requires users.view)',
      },
    },
    async (request, reply) => {
      const { organizationId: rawOrgId } = request.params as { organizationId: string };
      const organizationId = parseUuidParam(rawOrgId, 'organizationId');
      assertActiveTenantMatch(request, organizationId);

      const members = await rbacService.listMembers(request.auth!.userId, organizationId);
      return reply.status(200).send(buildSuccessResponse({ members }, request.id, env.API_VERSION));
    },
  );

  fastify.get(
    '/organizations/:organizationId/members/me',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['RBAC'],
        summary: 'Get authenticated user role and granted permissions in active organization',
      },
    },
    async (request, reply) => {
      const { organizationId: rawOrgId } = request.params as { organizationId: string };
      const organizationId = parseUuidParam(rawOrgId, 'organizationId');
      assertActiveTenantMatch(request, organizationId);

      const context = await rbacService.getMyMembership(request.auth!.userId, organizationId);
      return reply.status(200).send(buildSuccessResponse(context, request.id, env.API_VERSION));
    },
  );

  fastify.get(
    '/organizations/:organizationId/roles',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['RBAC'],
        summary: 'List roles available in active organization',
      },
    },
    async (request, reply) => {
      const { organizationId: rawOrgId } = request.params as { organizationId: string };
      const organizationId = parseUuidParam(rawOrgId, 'organizationId');
      assertActiveTenantMatch(request, organizationId);

      const roles = await rbacService.listRoles(request.auth!.userId, organizationId);
      return reply.status(200).send(buildSuccessResponse({ roles }, request.id, env.API_VERSION));
    },
  );

  fastify.get(
    '/organizations/:organizationId/permissions',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['RBAC'],
        summary: 'List all platform permission keys',
      },
    },
    async (request, reply) => {
      const { organizationId: rawOrgId } = request.params as { organizationId: string };
      const organizationId = parseUuidParam(rawOrgId, 'organizationId');
      assertActiveTenantMatch(request, organizationId);

      const permissions = await rbacService.listPermissions(request.auth!.userId, organizationId);
      return reply
        .status(200)
        .send(buildSuccessResponse({ permissions }, request.id, env.API_VERSION));
    },
  );

  fastify.patch(
    '/organizations/:organizationId/members/:membershipId/role',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['RBAC'],
        summary: 'Update member role inside active organization (requires users.manage)',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const { organizationId: rawOrgId, membershipId: rawMemId } = request.params as {
        organizationId: string;
        membershipId: string;
      };
      const organizationId = parseUuidParam(rawOrgId, 'organizationId');
      const membershipId = parseUuidParam(rawMemId, 'membershipId');
      assertActiveTenantMatch(request, organizationId);

      const parsed = updateMemberRoleSchema.safeParse(request.body);
      if (!parsed.success) {
        throw badRequest(
          'Role update validation failed',
          parsed.error.issues.map((issue) => ({
            field: issue.path.join('.') || 'roleId',
            message: issue.message,
            code: issue.code,
          })),
        );
      }

      const member = await rbacService.updateMemberRole(
        request.auth!.userId,
        organizationId,
        membershipId,
        parsed.data.roleId,
        { ipAddress: request.ip },
      );

      return reply.status(200).send(buildSuccessResponse({ member }, request.id, env.API_VERSION));
    },
  );
}
