import {
  dashboardActivityQuerySchema,
  dashboardFilterQuerySchema,
  dashboardPreferencesUpdateSchema,
  dashboardPropertiesQuerySchema,
  uuidParamSchema,
} from '@roomorah/validation';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { z, ZodTypeAny } from 'zod';
import type { AppEnv } from '../../config/env.js';
import { badRequest, forbidden } from '../../lib/errors.js';
import { buildSuccessResponse } from '../../lib/response.js';
import { verifyCsrfIfCookieAuth } from '../../plugins/auth.js';
import type { DashboardService } from '../../services/dashboard.service.js';

interface DashboardRoutesOptions {
  env: AppEnv;
  dashboardService: DashboardService;
  authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
}

function requireActiveOrganizationId(request: FastifyRequest): string {
  const orgId = request.auth?.activeOrganizationId;
  if (!orgId) {
    throw forbidden('An active organization context is required');
  }
  return orgId;
}

function parseUuidParam(raw: string, label: string): string {
  const parsed = uuidParamSchema.safeParse(raw);
  if (!parsed.success) {
    throw badRequest(`Invalid ${label} UUID`);
  }
  return parsed.data;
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
        field: issue.path.join('.') || 'query',
        message: issue.message,
        code: issue.code,
      })),
    );
  }
  return parsed.data as z.output<TSchema>;
}

export async function registerDashboardRoutes(
  fastify: FastifyInstance,
  options: DashboardRoutesOptions,
): Promise<void> {
  const { env, dashboardService, authenticate } = options;

  fastify.get(
    '/dashboard/overview',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Dashboard'],
        summary:
          'Get real-time owner dashboard overview, KPIs, property summary, financials, alerts & activity',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        dashboardFilterQuerySchema,
        request.query ?? {},
        'Dashboard overview filter validation failed',
      );
      const overview = await dashboardService.getOverview(request.auth!.userId, orgId, query);
      return buildSuccessResponse(overview, request.id, env.API_VERSION);
    },
  );

  fastify.get(
    '/dashboard/kpis',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Dashboard'],
        summary: 'Get real database KPIs and future-phase metric placeholders',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        dashboardFilterQuerySchema,
        request.query ?? {},
        'Dashboard KPI filter validation failed',
      );
      const payload = await dashboardService.getKpis(request.auth!.userId, orgId, query);
      return buildSuccessResponse(payload, request.id, env.API_VERSION);
    },
  );

  fastify.get(
    '/dashboard/properties',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Dashboard'],
        summary: 'List, filter, search, and sort properties for the owner dashboard overview',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        dashboardPropertiesQuerySchema,
        request.query ?? {},
        'Dashboard properties filter validation failed',
      );
      const payload = await dashboardService.getProperties(request.auth!.userId, orgId, query);
      return buildSuccessResponse(payload, request.id, env.API_VERSION);
    },
  );

  fastify.get(
    '/dashboard/activity',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Dashboard'],
        summary: 'Paginated organization-scoped audited activity center',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        dashboardActivityQuerySchema,
        request.query ?? {},
        'Dashboard activity filter validation failed',
      );
      const payload = await dashboardService.getActivity(request.auth!.userId, orgId, query);
      return buildSuccessResponse(payload, request.id, env.API_VERSION);
    },
  );

  fastify.get(
    '/dashboard/notifications',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Dashboard'],
        summary: 'List active actionable alerts and unread notifications for the organization',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const payload = await dashboardService.getNotifications(request.auth!.userId, orgId);
      return buildSuccessResponse(payload, request.id, env.API_VERSION);
    },
  );

  fastify.patch<{ Params: { notificationId: string } }>(
    '/dashboard/notifications/:notificationId/read',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Dashboard'],
        summary: 'Mark a notification as read in PostgreSQL',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const notificationId = parseUuidParam(request.params.notificationId, 'notificationId');
      const payload = await dashboardService.markNotificationRead(
        request.auth!.userId,
        orgId,
        notificationId,
      );
      return buildSuccessResponse(payload, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/dashboard/notifications/read-all',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Dashboard'],
        summary: 'Mark all active notifications as read for the active user/organization',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const payload = await dashboardService.markAllNotificationsRead(request.auth!.userId, orgId);
      return buildSuccessResponse(payload, request.id, env.API_VERSION);
    },
  );

  fastify.get(
    '/dashboard/analytics',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Dashboard'],
        summary:
          'Combined property distribution, comparison, and future-module analytics availability',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        dashboardFilterQuerySchema,
        request.query ?? {},
        'Dashboard analytics filter validation failed',
      );
      const payload = await dashboardService.getAnalytics(request.auth!.userId, orgId, query);
      return buildSuccessResponse(payload, request.id, env.API_VERSION);
    },
  );

  fastify.get(
    '/dashboard/analytics/property-distribution',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Dashboard'],
        summary: 'Property breakdown by status, accommodation category, city, and type',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        dashboardFilterQuerySchema,
        request.query ?? {},
        'Property distribution filter validation failed',
      );
      const payload = await dashboardService.getPropertyDistribution(
        request.auth!.userId,
        orgId,
        query.propertyId,
      );
      return buildSuccessResponse(payload, request.id, env.API_VERSION);
    },
  );

  fastify.get(
    '/dashboard/analytics/financial',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Dashboard'],
        summary: 'Financial analytics and rent comparison (RBAC-restricted)',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        dashboardFilterQuerySchema,
        request.query ?? {},
        'Financial analytics filter validation failed',
      );
      const payload = await dashboardService.getFinancialAnalytics(
        request.auth!.userId,
        orgId,
        query,
      );
      return buildSuccessResponse(payload, request.id, env.API_VERSION);
    },
  );

  fastify.get(
    '/dashboard/analytics/occupancy',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Dashboard'],
        summary: 'Occupancy trend analytics readiness endpoint',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        dashboardFilterQuerySchema,
        request.query ?? {},
        'Occupancy analytics filter validation failed',
      );
      const payload = await dashboardService.getOccupancyAnalytics(
        request.auth!.userId,
        orgId,
        query,
      );
      return buildSuccessResponse(payload, request.id, env.API_VERSION);
    },
  );

  fastify.put(
    '/dashboard/preferences',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Dashboard'],
        summary:
          'Persist selected property filter and default date period for the current user and organization',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(
        dashboardPreferencesUpdateSchema,
        request.body,
        'Dashboard preference validation failed',
      );
      const preference = await dashboardService.updatePreferences(
        request.auth!.userId,
        orgId,
        input,
      );
      return buildSuccessResponse({ preference }, request.id, env.API_VERSION);
    },
  );

  // Role-aware in-app notifications accessible to all active workspace members (Owners, Staff & Tenants)
  fastify.get(
    '/notifications',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Dashboard'],
        summary: 'List role-scoped active in-app notifications for the current member',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const payload = await dashboardService.getMemberNotifications(request.auth!.userId, orgId);
      return buildSuccessResponse(payload, request.id, env.API_VERSION);
    },
  );

  fastify.patch<{ Params: { notificationId: string } }>(
    '/notifications/:notificationId/read',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Dashboard'],
        summary: 'Mark an in-app member notification as read',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const notificationId = parseUuidParam(request.params.notificationId, 'notificationId');
      const payload = await dashboardService.markMemberNotificationRead(
        request.auth!.userId,
        orgId,
        notificationId,
      );
      return buildSuccessResponse(payload, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/notifications/read-all',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Dashboard'],
        summary: 'Mark all active in-app notifications for the current member as read',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const payload = await dashboardService.markAllMemberNotificationsRead(
        request.auth!.userId,
        orgId,
      );
      return buildSuccessResponse(payload, request.id, env.API_VERSION);
    },
  );
}
