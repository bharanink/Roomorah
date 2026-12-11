import {
  businessProfileSchema,
  onboardingProgressSchema,
  organizationPreferencesSchema,
  propertySchema,
  propertySettingsSchema,
  propertyStatusSchema,
  updateBusinessProfileSchema,
  updatePropertySchema,
  updatePropertyStatusSchema,
  uuidParamSchema,
} from '@roomorah/validation';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z, type ZodTypeAny } from 'zod';
import type { AppEnv } from '../../config/env.js';
import { badRequest, forbidden } from '../../lib/errors.js';
import { buildSuccessResponse } from '../../lib/response.js';
import { verifyCsrfIfCookieAuth } from '../../plugins/auth.js';
import type { BusinessProfileService } from '../../services/business-profile.service.js';
import type { OnboardingService } from '../../services/onboarding.service.js';
import type { PreferencesService } from '../../services/preferences.service.js';
import type { PropertyService } from '../../services/property.service.js';

interface BusinessRoutesOptions {
  env: AppEnv;
  businessProfileService: BusinessProfileService;
  propertyService: PropertyService;
  preferencesService: PreferencesService;
  onboardingService: OnboardingService;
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
    userAgent: request.headers['user-agent'],
  };
}

const propertyListQuerySchema = z.object({
  search: z.string().trim().max(120).optional(),
  status: propertyStatusSchema.optional(),
});

export async function registerBusinessRoutes(
  fastify: FastifyInstance,
  options: BusinessRoutesOptions,
): Promise<void> {
  const {
    env,
    businessProfileService,
    propertyService,
    preferencesService,
    onboardingService,
    authenticate,
  } = options;

  // -------------------------------------------------------------------------
  // Business Profile & Private Logo Routes
  // -------------------------------------------------------------------------

  fastify.get(
    '/business-profile',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Business Profile'],
        summary: 'Get the business profile for the active organization',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const profile = await businessProfileService.getBusinessProfile(request.auth!.userId, orgId);
      return buildSuccessResponse({ businessProfile: profile }, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/business-profile',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Business Profile'],
        summary: 'Create the business profile for the active organization',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(
        businessProfileSchema,
        request.body,
        'Business profile validation failed',
      );
      const profile = await businessProfileService.createBusinessProfile(
        request.auth!.userId,
        orgId,
        input,
        getRequestMeta(request),
      );
      return reply
        .status(201)
        .send(buildSuccessResponse({ businessProfile: profile }, request.id, env.API_VERSION));
    },
  );

  fastify.patch(
    '/business-profile',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Business Profile'],
        summary: 'Update the business profile for the active organization',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(
        updateBusinessProfileSchema,
        request.body,
        'Business profile update validation failed',
      );
      const profile = await businessProfileService.updateBusinessProfile(
        request.auth!.userId,
        orgId,
        input,
        getRequestMeta(request),
      );
      return buildSuccessResponse({ businessProfile: profile }, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/business-profile/logo',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Business Profile'],
        summary: 'Upload or replace the organization business logo',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);

      let filePart;
      try {
        filePart = await request.file();
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Invalid multipart upload';
        throw badRequest(message);
      }

      if (!filePart) {
        throw badRequest('Logo file is required');
      }

      let buffer: Buffer;
      try {
        buffer = await filePart.toBuffer();
      } catch {
        throw badRequest('Logo image must be 2 MB or smaller');
      }

      const profile = await businessProfileService.uploadLogo(
        request.auth!.userId,
        orgId,
        buffer,
        filePart.mimetype,
        getRequestMeta(request),
      );

      return buildSuccessResponse({ businessProfile: profile }, request.id, env.API_VERSION);
    },
  );

  fastify.get(
    '/business-profile/logo',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Business Profile'],
        summary: 'Stream the private business logo for the active organization',
      },
    },
    async (request, reply) => {
      const orgId = requireActiveOrganizationId(request);
      const { data, mimeType } = await businessProfileService.getLogoBytes(
        request.auth!.userId,
        orgId,
      );
      reply.header('Content-Type', mimeType);
      reply.header('Cache-Control', 'private, no-store');
      reply.header('X-Content-Type-Options', 'nosniff');
      return reply.send(data);
    },
  );

  fastify.delete(
    '/business-profile/logo',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Business Profile'],
        summary: 'Remove the business logo for the active organization',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const profile = await businessProfileService.deleteLogo(
        request.auth!.userId,
        orgId,
        getRequestMeta(request),
      );
      return buildSuccessResponse({ businessProfile: profile }, request.id, env.API_VERSION);
    },
  );

  // -------------------------------------------------------------------------
  // PG Properties & Operational Settings Routes
  // -------------------------------------------------------------------------

  fastify.post(
    '/properties',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Properties'],
        summary: 'Register a new PG property under the active organization',
      },
    },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(propertySchema, request.body, 'Property validation failed');
      const property = await propertyService.createProperty(
        request.auth!.userId,
        orgId,
        input,
        getRequestMeta(request),
      );
      return reply
        .status(201)
        .send(buildSuccessResponse({ property }, request.id, env.API_VERSION));
    },
  );

  fastify.get(
    '/properties',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Properties'],
        summary: 'List PG properties belonging to the active organization',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const query = parseSchema(
        propertyListQuerySchema,
        request.query ?? {},
        'Property filter validation failed',
      );
      const properties = await propertyService.listProperties(request.auth!.userId, orgId, query);
      return buildSuccessResponse({ properties }, request.id, env.API_VERSION);
    },
  );

  fastify.get<{ Params: { propertyId: string } }>(
    '/properties/:propertyId',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Properties'],
        summary: 'Get details for a specific PG property in the active organization',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const propertyId = parseUuidParam(request.params.propertyId, 'propertyId');
      const property = await propertyService.getProperty(request.auth!.userId, orgId, propertyId);
      return buildSuccessResponse({ property }, request.id, env.API_VERSION);
    },
  );

  fastify.patch<{ Params: { propertyId: string } }>(
    '/properties/:propertyId',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Properties'],
        summary: 'Update a PG property in the active organization',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const propertyId = parseUuidParam(request.params.propertyId, 'propertyId');
      const input = parseSchema(
        updatePropertySchema,
        request.body,
        'Property update validation failed',
      );
      const property = await propertyService.updateProperty(
        request.auth!.userId,
        orgId,
        propertyId,
        input,
        getRequestMeta(request),
      );
      return buildSuccessResponse({ property }, request.id, env.API_VERSION);
    },
  );

  fastify.patch<{ Params: { propertyId: string } }>(
    '/properties/:propertyId/status',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Properties'],
        summary: 'Activate, deactivate, or mark under maintenance a PG property',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const propertyId = parseUuidParam(request.params.propertyId, 'propertyId');
      const input = parseSchema(
        updatePropertyStatusSchema,
        request.body,
        'Property status validation failed',
      );
      const property = await propertyService.updatePropertyStatus(
        request.auth!.userId,
        orgId,
        propertyId,
        input.status,
        getRequestMeta(request),
      );
      return buildSuccessResponse({ property }, request.id, env.API_VERSION);
    },
  );

  fastify.get<{ Params: { propertyId: string } }>(
    '/properties/:propertyId/settings',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Property Settings'],
        summary: 'Get operational settings for a PG property',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const propertyId = parseUuidParam(request.params.propertyId, 'propertyId');
      const settings = await propertyService.getPropertySettings(
        request.auth!.userId,
        orgId,
        propertyId,
      );
      return buildSuccessResponse({ settings }, request.id, env.API_VERSION);
    },
  );

  fastify.put<{ Params: { propertyId: string } }>(
    '/properties/:propertyId/settings',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Property Settings'],
        summary: 'Create or update operational settings for a PG property',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const propertyId = parseUuidParam(request.params.propertyId, 'propertyId');
      const input = parseSchema(
        propertySettingsSchema,
        request.body,
        'Property settings validation failed',
      );
      const settings = await propertyService.upsertPropertySettings(
        request.auth!.userId,
        orgId,
        propertyId,
        input,
        getRequestMeta(request),
      );
      return buildSuccessResponse({ settings }, request.id, env.API_VERSION);
    },
  );

  // -------------------------------------------------------------------------
  // Organization Financial Defaults Routes
  // -------------------------------------------------------------------------

  fastify.get(
    '/organization-preferences',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Organization Preferences'],
        summary: 'Get organization-level financial defaults for the active organization',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const preferences = await preferencesService.getPreferences(request.auth!.userId, orgId);
      return buildSuccessResponse({ preferences }, request.id, env.API_VERSION);
    },
  );

  fastify.put(
    '/organization-preferences',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Organization Preferences'],
        summary: 'Save or update organization-level financial defaults',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(
        organizationPreferencesSchema,
        request.body,
        'Organization preferences validation failed',
      );
      const preferences = await preferencesService.upsertPreferences(
        request.auth!.userId,
        orgId,
        input,
        getRequestMeta(request),
      );
      return buildSuccessResponse({ preferences }, request.id, env.API_VERSION);
    },
  );

  // -------------------------------------------------------------------------
  // Onboarding Wizard Routes
  // -------------------------------------------------------------------------

  fastify.get(
    '/onboarding',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Onboarding'],
        summary: 'Get persistent onboarding progress and completion summary',
      },
    },
    async (request) => {
      const orgId = requireActiveOrganizationId(request);
      const state = await onboardingService.getOnboardingState(request.auth!.userId, orgId);
      return buildSuccessResponse(state, request.id, env.API_VERSION);
    },
  );

  fastify.put(
    '/onboarding/progress',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Onboarding'],
        summary: 'Save current onboarding step and completed steps',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const input = parseSchema(
        onboardingProgressSchema,
        request.body,
        'Onboarding progress validation failed',
      );
      const progress = await onboardingService.updateProgress(request.auth!.userId, orgId, input);
      return buildSuccessResponse({ progress }, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/onboarding/complete',
    {
      preHandler: [authenticate],
      schema: {
        tags: ['Onboarding'],
        summary: 'Validate prerequisites and mark organization onboarding as complete',
      },
    },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireActiveOrganizationId(request);
      const progress = await onboardingService.completeOnboarding(
        request.auth!.userId,
        orgId,
        getRequestMeta(request),
      );
      return buildSuccessResponse({ progress }, request.id, env.API_VERSION);
    },
  );
}
