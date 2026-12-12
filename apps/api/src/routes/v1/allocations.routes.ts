import {
  allocationListQuerySchema,
  availabilityCalendarQuerySchema,
  availabilityQuerySchema,
  cancelAllocationSchema,
  checkinAllocationSchema,
  checkoutAllocationSchema,
  convertReservationSchema,
  createBedAllocationSchema,
  createBedReservationSchema,
  reservationListQuerySchema,
  transferAllocationSchema,
  updateBedAllocationSchema,
  updateBedReservationSchema,
  uuidParamSchema,
} from '@roomorah/validation';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { z, ZodTypeAny } from 'zod';
import type { AppEnv } from '../../config/env.js';
import { badRequest, forbidden } from '../../lib/errors.js';
import { buildSuccessResponse } from '../../lib/response.js';
import { verifyCsrfIfCookieAuth } from '../../plugins/auth.js';
import type { AllocationService } from '../../services/allocation.service.js';

interface AllocationsRoutesOptions {
  env: AppEnv;
  allocationService: AllocationService;
  authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
}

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

export async function registerAllocationRoutes(
  app: FastifyInstance,
  options: AllocationsRoutesOptions,
): Promise<void> {
  const { env, allocationService, authenticate } = options;

  // ===========================================================================
  // Bed Allocations CRUD & Lifecycle (Check-in, Check-out, Transfer, Cancel)
  // ===========================================================================

  app.get(
    '/allocations',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Allocations'],
        summary: 'List bed allocations with filters, pagination, and live allocation summary',
      },
    },
    async (request, reply) => {
      const organizationId = requireActiveOrganizationId(request);
      const query = parseSchema(
        allocationListQuerySchema,
        request.query ?? {},
        'Invalid allocation query parameters',
      );
      const result = await allocationService.listAllocations(
        request.auth!.userId,
        organizationId,
        query,
      );
      return reply.status(200).send(buildSuccessResponse(result, request.id, env.API_VERSION));
    },
  );

  app.post(
    '/allocations',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Allocations'],
        summary: 'Create a bed allocation for an active eligible tenant on an available bed',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const organizationId = requireActiveOrganizationId(request);
      const input = parseSchema(
        createBedAllocationSchema,
        request.body,
        'Bed allocation validation failed',
      );
      const allocation = await allocationService.createAllocation(
        request.auth!.userId,
        organizationId,
        input,
        getRequestMeta(request),
      );
      return reply
        .status(201)
        .send(buildSuccessResponse({ allocation }, request.id, env.API_VERSION));
    },
  );

  app.get<{ Params: { allocationId: string } }>(
    '/allocations/:allocationId',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Allocations'],
        summary:
          'Get full bed allocation details, check-in/out inspections, transfers, and lifecycle history',
      },
    },
    async (request, reply) => {
      const organizationId = requireActiveOrganizationId(request);
      const allocationId = parseUuidParam(request.params.allocationId, 'allocationId');
      const allocation = await allocationService.getAllocation(
        request.auth!.userId,
        organizationId,
        allocationId,
      );
      return reply
        .status(200)
        .send(buildSuccessResponse({ allocation }, request.id, env.API_VERSION));
    },
  );

  app.patch<{ Params: { allocationId: string } }>(
    '/allocations/:allocationId',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Allocations'],
        summary: 'Update an open allocation expected dates, agreed rent, deposit, or instructions',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const organizationId = requireActiveOrganizationId(request);
      const allocationId = parseUuidParam(request.params.allocationId, 'allocationId');
      const input = parseSchema(
        updateBedAllocationSchema,
        request.body,
        'Bed allocation update validation failed',
      );
      const allocation = await allocationService.updateAllocation(
        request.auth!.userId,
        organizationId,
        allocationId,
        input,
        getRequestMeta(request),
      );
      return reply
        .status(200)
        .send(buildSuccessResponse({ allocation }, request.id, env.API_VERSION));
    },
  );

  app.post<{ Params: { allocationId: string } }>(
    '/allocations/:allocationId/cancel',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Allocations'],
        summary: 'Cancel a reserved or confirmed allocation and restore bed availability',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const organizationId = requireActiveOrganizationId(request);
      const allocationId = parseUuidParam(request.params.allocationId, 'allocationId');
      const input = parseSchema(
        cancelAllocationSchema,
        request.body,
        'Cancellation reason is required',
      );
      const allocation = await allocationService.cancelAllocation(
        request.auth!.userId,
        organizationId,
        allocationId,
        input.reason,
        getRequestMeta(request),
      );
      return reply
        .status(200)
        .send(buildSuccessResponse({ allocation }, request.id, env.API_VERSION));
    },
  );

  app.post<{ Params: { allocationId: string } }>(
    '/allocations/:allocationId/check-in',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Allocations'],
        summary: 'Complete tenant check-in checklist transactionally and mark bed occupied',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const organizationId = requireActiveOrganizationId(request);
      const allocationId = parseUuidParam(request.params.allocationId, 'allocationId');
      const input = parseSchema(
        checkinAllocationSchema,
        request.body,
        'Check-in checklist validation failed',
      );
      const allocation = await allocationService.checkInAllocation(
        request.auth!.userId,
        organizationId,
        allocationId,
        input,
        getRequestMeta(request),
      );
      return reply
        .status(200)
        .send(buildSuccessResponse({ allocation }, request.id, env.API_VERSION));
    },
  );

  app.post<{ Params: { allocationId: string } }>(
    '/allocations/:allocationId/check-out',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Allocations'],
        summary: 'Process tenant check-out handover and restore or maintain bed availability',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const organizationId = requireActiveOrganizationId(request);
      const allocationId = parseUuidParam(request.params.allocationId, 'allocationId');
      const input = parseSchema(
        checkoutAllocationSchema,
        request.body,
        'Check-out validation failed',
      );
      const allocation = await allocationService.checkOutAllocation(
        request.auth!.userId,
        organizationId,
        allocationId,
        input,
        getRequestMeta(request),
      );
      return reply
        .status(200)
        .send(buildSuccessResponse({ allocation }, request.id, env.API_VERSION));
    },
  );

  app.post<{ Params: { allocationId: string } }>(
    '/allocations/:allocationId/transfer',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Allocations'],
        summary: 'Transfer a checked-in tenant to another bed/room/property transactionally',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const organizationId = requireActiveOrganizationId(request);
      const allocationId = parseUuidParam(request.params.allocationId, 'allocationId');
      const input = parseSchema(
        transferAllocationSchema,
        request.body,
        'Room/bed transfer validation failed',
      );
      const result = await allocationService.transferAllocation(
        request.auth!.userId,
        organizationId,
        allocationId,
        input,
        getRequestMeta(request),
      );
      return reply.status(200).send(buildSuccessResponse(result, request.id, env.API_VERSION));
    },
  );

  // ===========================================================================
  // Bed Reservations & Conversion
  // ===========================================================================

  app.get(
    '/reservations',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Reservations'],
        summary: 'List future bed reservations with automatic expiry checks',
      },
    },
    async (request, reply) => {
      const organizationId = requireActiveOrganizationId(request);
      const query = parseSchema(
        reservationListQuerySchema,
        request.query ?? {},
        'Invalid reservation query parameters',
      );
      const result = await allocationService.listReservations(
        request.auth!.userId,
        organizationId,
        query,
      );
      return reply.status(200).send(buildSuccessResponse(result, request.id, env.API_VERSION));
    },
  );

  app.post(
    '/reservations',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Reservations'],
        summary:
          'Create a non-overlapping future bed reservation without generating payment records',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const organizationId = requireActiveOrganizationId(request);
      const input = parseSchema(
        createBedReservationSchema,
        request.body,
        'Reservation validation failed',
      );
      const reservation = await allocationService.createReservation(
        request.auth!.userId,
        organizationId,
        input,
        getRequestMeta(request),
      );
      return reply
        .status(201)
        .send(buildSuccessResponse({ reservation }, request.id, env.API_VERSION));
    },
  );

  app.get<{ Params: { reservationId: string } }>(
    '/reservations/:reservationId',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Reservations'],
        summary: 'Get reservation details',
      },
    },
    async (request, reply) => {
      const organizationId = requireActiveOrganizationId(request);
      const reservationId = parseUuidParam(request.params.reservationId, 'reservationId');
      const reservation = await allocationService.getReservation(
        request.auth!.userId,
        organizationId,
        reservationId,
      );
      return reply
        .status(200)
        .send(buildSuccessResponse({ reservation }, request.id, env.API_VERSION));
    },
  );

  app.patch<{ Params: { reservationId: string } }>(
    '/reservations/:reservationId',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Reservations'],
        summary: 'Confirm or update a pending/confirmed bed reservation',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const organizationId = requireActiveOrganizationId(request);
      const reservationId = parseUuidParam(request.params.reservationId, 'reservationId');
      const input = parseSchema(
        updateBedReservationSchema,
        request.body,
        'Reservation update validation failed',
      );
      const reservation = await allocationService.updateReservation(
        request.auth!.userId,
        organizationId,
        reservationId,
        input,
        getRequestMeta(request),
      );
      return reply
        .status(200)
        .send(buildSuccessResponse({ reservation }, request.id, env.API_VERSION));
    },
  );

  app.post<{ Params: { reservationId: string } }>(
    '/reservations/:reservationId/cancel',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Reservations'],
        summary: 'Cancel a bed reservation with an authorized reason',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const organizationId = requireActiveOrganizationId(request);
      const reservationId = parseUuidParam(request.params.reservationId, 'reservationId');
      const input = parseSchema(
        cancelAllocationSchema,
        request.body,
        'Cancellation reason is required',
      );
      const reservation = await allocationService.cancelReservation(
        request.auth!.userId,
        organizationId,
        reservationId,
        input.reason,
        getRequestMeta(request),
      );
      return reply
        .status(200)
        .send(buildSuccessResponse({ reservation }, request.id, env.API_VERSION));
    },
  );

  app.post<{ Params: { reservationId: string } }>(
    '/reservations/:reservationId/convert',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Reservations'],
        summary: 'Convert a pending or confirmed reservation into a confirmed bed allocation',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const organizationId = requireActiveOrganizationId(request);
      const reservationId = parseUuidParam(request.params.reservationId, 'reservationId');
      const input = parseSchema(
        convertReservationSchema,
        request.body ?? {},
        'Reservation conversion validation failed',
      );
      const result = await allocationService.convertReservation(
        request.auth!.userId,
        organizationId,
        reservationId,
        input,
        getRequestMeta(request),
      );
      return reply.status(200).send(buildSuccessResponse(result, request.id, env.API_VERSION));
    },
  );

  // ===========================================================================
  // Live Availability, Calendar, Tenant Stays & Property Occupancy
  // ===========================================================================

  app.get(
    '/availability',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Availability'],
        summary:
          'Get real-time bed availability, upcoming check-ins, upcoming check-outs, and movement summary',
      },
    },
    async (request, reply) => {
      const organizationId = requireActiveOrganizationId(request);
      const query = parseSchema(
        availabilityQuerySchema,
        request.query ?? {},
        'Invalid availability query parameters',
      );
      const result = await allocationService.getAvailabilityOverview(
        request.auth!.userId,
        organizationId,
        query,
      );
      return reply.status(200).send(buildSuccessResponse(result, request.id, env.API_VERSION));
    },
  );

  app.get(
    '/availability/calendar',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Availability'],
        summary:
          'Get daily, weekly, or monthly bed availability calendar derived from allocations and reservations',
      },
    },
    async (request, reply) => {
      const organizationId = requireActiveOrganizationId(request);
      const query = parseSchema(
        availabilityCalendarQuerySchema,
        request.query ?? {},
        'Invalid calendar query parameters',
      );
      const result = await allocationService.getAvailabilityCalendar(
        request.auth!.userId,
        organizationId,
        query,
      );
      return reply.status(200).send(buildSuccessResponse(result, request.id, env.API_VERSION));
    },
  );

  app.get<{ Params: { tenantId: string } }>(
    '/tenants/:tenantId/allocations',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Allocations', 'Tenants'],
        summary:
          'Get current allocation, past stays, reservations, transfers, and lifecycle events for a tenant',
      },
    },
    async (request, reply) => {
      const organizationId = requireActiveOrganizationId(request);
      const tenantId = parseUuidParam(request.params.tenantId, 'tenantId');
      const result = await allocationService.getTenantAllocations(
        request.auth!.userId,
        organizationId,
        tenantId,
      );
      return reply.status(200).send(buildSuccessResponse(result, request.id, env.API_VERSION));
    },
  );

  app.get<{ Params: { propertyId: string } }>(
    '/properties/:propertyId/occupancy',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Availability', 'Properties'],
        summary: 'Get property-scoped occupancy summary and bed availability slots',
      },
    },
    async (request, reply) => {
      const organizationId = requireActiveOrganizationId(request);
      const propertyId = parseUuidParam(request.params.propertyId, 'propertyId');
      const result = await allocationService.getPropertyOccupancy(
        request.auth!.userId,
        organizationId,
        propertyId,
      );
      return reply.status(200).send(buildSuccessResponse(result, request.id, env.API_VERSION));
    },
  );
}
