import {
  bedListQuerySchema,
  bedSchema,
  buildingSchema,
  floorSchema,
  roomListQuerySchema,
  roomSchema,
  roomTypePricingDefaultSchema,
  updateBedSchema,
  updateBedStatusSchema,
  updateBuildingSchema,
  updateFloorSchema,
  updateRoomSchema,
  updateRoomStatusSchema,
  uuidParamSchema,
} from '@roomorah/validation';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z, type ZodTypeAny } from 'zod';
import type { AppEnv } from '../../config/env.js';
import { badRequest, forbidden } from '../../lib/errors.js';
import { buildSuccessResponse } from '../../lib/response.js';
import { verifyCsrfIfCookieAuth } from '../../plugins/auth.js';
import type { RoomInventoryService } from '../../services/room-inventory.service.js';

interface RoomsRoutesOptions {
  env: AppEnv;
  roomInventoryService: RoomInventoryService;
  authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
}

const optionalPropertyBuildingFloorQuerySchema = z.object({
  propertyId: uuidParamSchema.optional(),
  buildingId: uuidParamSchema.optional(),
  floorId: uuidParamSchema.optional(),
});

const pricingHistoryQuerySchema = z.object({
  propertyId: uuidParamSchema.optional(),
  roomId: uuidParamSchema.optional(),
  bedId: uuidParamSchema.optional(),
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(25),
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

/**
 * Registers Phase 5 Room, Building, Floor, Bed, Occupancy & Pricing REST endpoints under /api/v1.
 */
export async function registerRoomRoutes(
  fastify: FastifyInstance,
  options: RoomsRoutesOptions,
): Promise<void> {
  const { env, roomInventoryService, authenticate } = options;

  // -------------------------------------------------------------------------
  // Buildings
  // -------------------------------------------------------------------------

  fastify.get(
    '/buildings',
    {
      preHandler: [authenticate],
      schema: { tags: ['Buildings'], summary: 'List PG buildings for the active organization' },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        optionalPropertyBuildingFloorQuerySchema,
        request.query,
        'Building filter validation failed',
      );
      const buildings = await roomInventoryService.listBuildings(
        request.auth!.userId,
        orgId,
        query.propertyId,
      );
      return buildSuccessResponse({ buildings }, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/buildings',
    {
      preHandler: [authenticate],
      schema: { tags: ['Buildings'], summary: 'Create a building under a PG property' },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(buildingSchema, request.body, 'Building validation failed');
      const building = await roomInventoryService.createBuilding(
        request.auth!.userId,
        orgId,
        input,
        getRequestMeta(request),
      );
      return reply
        .status(201)
        .send(buildSuccessResponse({ building }, request.id, env.API_VERSION));
    },
  );

  fastify.patch<{ Params: { buildingId: string } }>(
    '/buildings/:buildingId',
    {
      preHandler: [authenticate],
      schema: { tags: ['Buildings'], summary: 'Update or archive a PG building' },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const buildingId = parseUuidParam(request.params.buildingId, 'buildingId');
      const input = parseSchema(updateBuildingSchema, request.body, 'Building update failed');
      const building = await roomInventoryService.updateBuilding(
        request.auth!.userId,
        orgId,
        buildingId,
        input,
        getRequestMeta(request),
      );
      return buildSuccessResponse({ building }, request.id, env.API_VERSION);
    },
  );

  // -------------------------------------------------------------------------
  // Floors
  // -------------------------------------------------------------------------

  fastify.get(
    '/floors',
    {
      preHandler: [authenticate],
      schema: { tags: ['Floors'], summary: 'List PG floors for the active organization' },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        optionalPropertyBuildingFloorQuerySchema,
        request.query,
        'Floor filter validation failed',
      );
      const floors = await roomInventoryService.listFloors(request.auth!.userId, orgId, {
        propertyId: query.propertyId,
        buildingId: query.buildingId,
      });
      return buildSuccessResponse({ floors }, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/floors',
    {
      preHandler: [authenticate],
      schema: { tags: ['Floors'], summary: 'Create a floor inside a building' },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(floorSchema, request.body, 'Floor validation failed');
      const floor = await roomInventoryService.createFloor(
        request.auth!.userId,
        orgId,
        input,
        getRequestMeta(request),
      );
      return reply.status(201).send(buildSuccessResponse({ floor }, request.id, env.API_VERSION));
    },
  );

  fastify.patch<{ Params: { floorId: string } }>(
    '/floors/:floorId',
    {
      preHandler: [authenticate],
      schema: { tags: ['Floors'], summary: 'Update or archive a floor' },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const floorId = parseUuidParam(request.params.floorId, 'floorId');
      const input = parseSchema(updateFloorSchema, request.body, 'Floor update failed');
      const floor = await roomInventoryService.updateFloor(
        request.auth!.userId,
        orgId,
        floorId,
        input,
        getRequestMeta(request),
      );
      return buildSuccessResponse({ floor }, request.id, env.API_VERSION);
    },
  );

  // -------------------------------------------------------------------------
  // Rooms & Room Images
  // -------------------------------------------------------------------------

  fastify.get(
    '/rooms',
    {
      preHandler: [authenticate],
      schema: { tags: ['Rooms'], summary: 'Search, filter, sort, and paginate PG rooms' },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        roomListQuerySchema,
        request.query,
        'Room filter validation failed',
      );
      const payload = await roomInventoryService.listRooms(request.auth!.userId, orgId, query);
      return buildSuccessResponse(payload, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/rooms',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Rooms'],
        summary: 'Create a PG room and optionally auto-generate initial beds',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(roomSchema, request.body, 'Room validation failed');
      const room = await roomInventoryService.createRoom(
        request.auth!.userId,
        orgId,
        input,
        getRequestMeta(request),
      );
      return reply.status(201).send(buildSuccessResponse({ room }, request.id, env.API_VERSION));
    },
  );

  fastify.get<{ Params: { roomId: string } }>(
    '/rooms/:roomId',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Rooms'],
        summary: 'Get room details including bed inventory and pricing history',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const roomId = parseUuidParam(request.params.roomId, 'roomId');
      const room = await roomInventoryService.getRoomDetails(request.auth!.userId, orgId, roomId);
      return buildSuccessResponse({ room }, request.id, env.API_VERSION);
    },
  );

  fastify.patch<{ Params: { roomId: string } }>(
    '/rooms/:roomId',
    {
      preHandler: [authenticate],
      schema: { tags: ['Rooms'], summary: 'Update room metadata, capacity, or pricing' },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const roomId = parseUuidParam(request.params.roomId, 'roomId');
      const input = parseSchema(updateRoomSchema, request.body, 'Room update failed');
      const room = await roomInventoryService.updateRoom(
        request.auth!.userId,
        orgId,
        roomId,
        input,
        getRequestMeta(request),
      );
      return buildSuccessResponse({ room }, request.id, env.API_VERSION);
    },
  );

  fastify.patch<{ Params: { roomId: string } }>(
    '/rooms/:roomId/status',
    {
      preHandler: [authenticate],
      schema: { tags: ['Rooms'], summary: 'Update or archive room operational status' },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const roomId = parseUuidParam(request.params.roomId, 'roomId');
      const input = parseSchema(updateRoomStatusSchema, request.body, 'Room status update failed');
      const room = await roomInventoryService.updateRoomStatus(
        request.auth!.userId,
        orgId,
        roomId,
        input.status,
        getRequestMeta(request),
      );
      return buildSuccessResponse({ room }, request.id, env.API_VERSION);
    },
  );

  fastify.post<{ Params: { roomId: string } }>(
    '/rooms/:roomId/images',
    {
      preHandler: [authenticate],
      schema: { tags: ['Rooms'], summary: 'Upload an optional photo for a PG room' },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const roomId = parseUuidParam(request.params.roomId, 'roomId');
      const filePart = await request.file();
      if (!filePart) {
        throw badRequest('Room image file upload is required');
      }
      const buffer = await filePart.toBuffer();
      const room = await roomInventoryService.uploadRoomImage(
        request.auth!.userId,
        orgId,
        roomId,
        buffer,
        filePart.mimetype,
        getRequestMeta(request),
      );
      return buildSuccessResponse({ room }, request.id, env.API_VERSION);
    },
  );

  fastify.get<{ Params: { roomId: string; imageId: string } }>(
    '/rooms/:roomId/images/:imageId',
    {
      preHandler: [authenticate],
      schema: { tags: ['Rooms'], summary: 'Stream a private room photo' },
    },
    async (request, reply) => {
      const orgId = requireActiveOrganizationId(request);
      const roomId = parseUuidParam(request.params.roomId, 'roomId');
      const imageId = parseUuidParam(request.params.imageId, 'imageId');
      const { data, mimeType } = await roomInventoryService.getRoomImageBytes(
        request.auth!.userId,
        orgId,
        roomId,
        imageId,
      );
      reply.header('Content-Type', mimeType);
      reply.header('Cache-Control', 'private, no-store');
      reply.header('X-Content-Type-Options', 'nosniff');
      return reply.send(data);
    },
  );

  fastify.delete<{ Params: { roomId: string; imageId: string } }>(
    '/rooms/:roomId/images/:imageId',
    {
      preHandler: [authenticate],
      schema: { tags: ['Rooms'], summary: 'Delete an uploaded room photo' },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const roomId = parseUuidParam(request.params.roomId, 'roomId');
      const imageId = parseUuidParam(request.params.imageId, 'imageId');
      const room = await roomInventoryService.deleteRoomImage(
        request.auth!.userId,
        orgId,
        roomId,
        imageId,
        getRequestMeta(request),
      );
      return buildSuccessResponse({ room }, request.id, env.API_VERSION);
    },
  );

  // -------------------------------------------------------------------------
  // Beds
  // -------------------------------------------------------------------------

  fastify.get(
    '/beds',
    {
      preHandler: [authenticate],
      schema: { tags: ['Beds'], summary: 'List and filter beds under the active organization' },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(bedListQuerySchema, request.query, 'Bed filter validation failed');
      const payload = await roomInventoryService.listBeds(request.auth!.userId, orgId, query);
      return buildSuccessResponse(payload, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/beds',
    {
      preHandler: [authenticate],
      schema: { tags: ['Beds'], summary: 'Create a bed inside a room (enforcing max capacity)' },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(bedSchema, request.body, 'Bed validation failed');
      const bed = await roomInventoryService.createBed(
        request.auth!.userId,
        orgId,
        input,
        getRequestMeta(request),
      );
      return reply.status(201).send(buildSuccessResponse({ bed }, request.id, env.API_VERSION));
    },
  );

  fastify.patch<{ Params: { bedId: string } }>(
    '/beds/:bedId',
    {
      preHandler: [authenticate],
      schema: { tags: ['Beds'], summary: 'Update bed details or monthly rent' },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const bedId = parseUuidParam(request.params.bedId, 'bedId');
      const input = parseSchema(updateBedSchema, request.body, 'Bed update failed');
      const bed = await roomInventoryService.updateBed(
        request.auth!.userId,
        orgId,
        bedId,
        input,
        getRequestMeta(request),
      );
      return buildSuccessResponse({ bed }, request.id, env.API_VERSION);
    },
  );

  fastify.patch<{ Params: { bedId: string } }>(
    '/beds/:bedId/status',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Beds'],
        summary: 'Update bed status safely inside an atomic database lock',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const bedId = parseUuidParam(request.params.bedId, 'bedId');
      const input = parseSchema(updateBedStatusSchema, request.body, 'Bed status update failed');
      const bed = await roomInventoryService.updateBedStatus(
        request.auth!.userId,
        orgId,
        bedId,
        input,
        getRequestMeta(request),
      );
      return buildSuccessResponse({ bed }, request.id, env.API_VERSION);
    },
  );

  // -------------------------------------------------------------------------
  // Real-Time Occupancy & Pricing Management
  // -------------------------------------------------------------------------

  fastify.get(
    '/occupancy/summary',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Occupancy'],
        summary: 'Calculate live room & bed availability summary for the organization or property',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        optionalPropertyBuildingFloorQuerySchema,
        request.query,
        'Occupancy filter validation failed',
      );
      const summary = await roomInventoryService.getOccupancySummary(
        request.auth!.userId,
        orgId,
        query,
      );
      return buildSuccessResponse({ summary }, request.id, env.API_VERSION);
    },
  );

  fastify.get(
    '/pricing/defaults',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Pricing'],
        summary: 'List configured room-type pricing defaults',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        optionalPropertyBuildingFloorQuerySchema,
        request.query,
        'Pricing defaults filter validation failed',
      );
      const defaults = await roomInventoryService.listRoomTypePricingDefaults(
        request.auth!.userId,
        orgId,
        query.propertyId,
      );
      return buildSuccessResponse({ defaults }, request.id, env.API_VERSION);
    },
  );

  fastify.put(
    '/pricing/defaults',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Pricing'],
        summary: 'Configure room-type pricing defaults and optionally apply to existing rooms',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(
        roomTypePricingDefaultSchema,
        request.body,
        'Pricing default validation failed',
      );
      const result = await roomInventoryService.upsertRoomTypePricingDefault(
        request.auth!.userId,
        orgId,
        input,
        getRequestMeta(request),
      );
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  fastify.get(
    '/pricing/history',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Pricing'],
        summary: 'List immutable room and bed pricing audit history',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        pricingHistoryQuerySchema,
        request.query,
        'Pricing history filter validation failed',
      );
      const payload = await roomInventoryService.listPricingHistory(
        request.auth!.userId,
        orgId,
        query,
      );
      return buildSuccessResponse(payload, request.id, env.API_VERSION);
    },
  );
}
