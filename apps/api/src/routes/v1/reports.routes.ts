import {
  biExportQuerySchema,
  biPaginatedReportQuerySchema,
  biReportQuerySchema,
  biRevenueQuerySchema,
} from '@roomorah/validation';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { z, ZodTypeAny } from 'zod';
import type { AppEnv } from '../../config/env.js';
import { badRequest, forbidden } from '../../lib/errors.js';
import { buildSuccessResponse } from '../../lib/response.js';
import type { ReportsService } from '../../services/reports.service.js';

interface ReportsRoutesOptions {
  env: AppEnv;
  reportsService: ReportsService;
  authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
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
        field: issue.path.join('.') || 'query',
        message: issue.message,
        code: issue.code,
      })),
    );
  }
  return parsed.data as z.output<TSchema>;
}

/**
 * Registers Phase 12 Reports, Analytics & Business Intelligence endpoints under /api/v1/reports.
 */
export async function registerReportsRoutes(
  fastify: FastifyInstance,
  options: ReportsRoutesOptions,
): Promise<void> {
  const { env, reportsService, authenticate } = options;

  fastify.get(
    '/reports/overview',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Reports'],
        summary:
          'Get Business Overview KPIs across properties, occupancy, tenants, revenue & profit',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        biReportQuerySchema,
        request.query,
        'Business overview query validation failed',
      );
      const result = await reportsService.getBusinessOverview(request.auth!.userId, orgId, {
        preset: query.preset,
        propertyId: query.propertyId,
        fromDate: query.fromDate ?? undefined,
        toDate: query.toDate ?? undefined,
      });
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  fastify.get(
    '/reports/revenue',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Reports'],
        summary:
          'Get Revenue Analytics (daily/weekly/monthly/annual trends, period comparison & breakdown)',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        biRevenueQuerySchema,
        request.query,
        'Revenue analytics query validation failed',
      );
      const result = await reportsService.getRevenueAnalytics(request.auth!.userId, orgId, {
        preset: query.preset,
        propertyId: query.propertyId,
        fromDate: query.fromDate ?? undefined,
        toDate: query.toDate ?? undefined,
        granularity: query.granularity,
      });
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  fastify.get(
    '/reports/payments',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Reports'],
        summary:
          'Get Payment Analytics (collected, pending, overdue, partial, advance, refunds & tenant ledger)',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        biPaginatedReportQuerySchema,
        request.query,
        'Payment analytics query validation failed',
      );
      const result = await reportsService.getPaymentAnalytics(request.auth!.userId, orgId, {
        preset: query.preset,
        propertyId: query.propertyId,
        fromDate: query.fromDate ?? undefined,
        toDate: query.toDate ?? undefined,
        search: query.search,
        page: query.page,
        limit: query.limit,
      });
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  fastify.get(
    '/reports/occupancy',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Reports'],
        summary: 'Get Occupancy Analytics by property, room and historical monthly trend',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        biPaginatedReportQuerySchema,
        request.query,
        'Occupancy analytics query validation failed',
      );
      const result = await reportsService.getOccupancyAnalytics(request.auth!.userId, orgId, {
        preset: query.preset,
        propertyId: query.propertyId,
        fromDate: query.fromDate ?? undefined,
        toDate: query.toDate ?? undefined,
        search: query.search,
        page: query.page,
        limit: query.limit,
      });
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  fastify.get(
    '/reports/expenses',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Reports'],
        summary:
          'Get Expense Analytics across electricity, water, maintenance, food, staff & property',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        biReportQuerySchema,
        request.query,
        'Expense analytics query validation failed',
      );
      const result = await reportsService.getExpenseAnalytics(request.auth!.userId, orgId, {
        preset: query.preset,
        propertyId: query.propertyId,
        fromDate: query.fromDate ?? undefined,
        toDate: query.toDate ?? undefined,
      });
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  fastify.get(
    '/reports/financial',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Reports'],
        summary:
          'Get Financial Reports (income, expenses, NOI, property profitability & outstanding rent)',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        biPaginatedReportQuerySchema,
        request.query,
        'Financial reports query validation failed',
      );
      const result = await reportsService.getFinancialReports(request.auth!.userId, orgId, {
        preset: query.preset,
        propertyId: query.propertyId,
        fromDate: query.fromDate ?? undefined,
        toDate: query.toDate ?? undefined,
        search: query.search,
        page: query.page,
        limit: query.limit,
      });
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  fastify.get(
    '/reports/tenants',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Reports'],
        summary:
          'Get Tenant BI Reports (active/inactive, registrations, check-ins/outs & property distribution)',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        biPaginatedReportQuerySchema,
        request.query,
        'Tenant reports query validation failed',
      );
      const result = await reportsService.getTenantReports(request.auth!.userId, orgId, {
        preset: query.preset,
        propertyId: query.propertyId,
        fromDate: query.fromDate ?? undefined,
        toDate: query.toDate ?? undefined,
        search: query.search,
        status: query.status,
        page: query.page,
        limit: query.limit,
      });
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  fastify.get(
    '/reports/staff',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Reports'],
        summary:
          'Get Staff BI Reports (attendance, leave, payroll summary & property distribution)',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        biPaginatedReportQuerySchema,
        request.query,
        'Staff reports query validation failed',
      );
      const result = await reportsService.getStaffReports(request.auth!.userId, orgId, {
        preset: query.preset,
        propertyId: query.propertyId,
        fromDate: query.fromDate ?? undefined,
        toDate: query.toDate ?? undefined,
        search: query.search,
        page: query.page,
        limit: query.limit,
      });
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  fastify.get(
    '/reports/export',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Reports'],
        summary: 'Export branded Phase 12 BI report in PDF, XLSX or CSV with audit logging',
      },
    },
    async (request, reply) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        biExportQuerySchema,
        request.query,
        'Report export query validation failed',
      );
      const exported = await reportsService.exportReport(
        request.auth!.userId,
        orgId,
        {
          reportType: query.reportType,
          format: query.format,
          preset: query.preset,
          propertyId: query.propertyId,
          fromDate: query.fromDate ?? undefined,
          toDate: query.toDate ?? undefined,
          granularity: query.granularity,
        },
        { ipAddress: request.ip },
      );

      reply.header('Content-Type', exported.mimeType);
      reply.header('Content-Disposition', `attachment; filename="${exported.filename}"`);
      reply.header('Cache-Control', 'private, no-store');
      reply.header('X-Content-Type-Options', 'nosniff');
      return reply.send(exported.buffer);
    },
  );
}
