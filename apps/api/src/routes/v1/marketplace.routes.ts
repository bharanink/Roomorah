import type { EnquiryStatus, ListingReviewStatus, PgListingStatus } from '@roomorah/shared-types';
import {
  createListingReviewSchema,
  createMarketplaceEnquirySchema,
  createMarketplaceLocationSchema,
  createOwnerReferralSchema,
  enquiryStatusSchema,
  marketplaceSearchQuerySchema,
  moderateListingSchema,
  moderateReviewSchema,
  pgListingStatusSchema,
  reportContentSchema,
  updateListingReviewSchema,
  updateMarketplaceEnquirySchema,
  upsertPgListingSchema,
  uuidParamSchema,
} from '@roomorah/validation';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AppEnv } from '../../config/env.js';
import { badRequest, forbidden } from '../../lib/errors.js';
import { buildSuccessResponse } from '../../lib/response.js';
import { verifyCsrfIfCookieAuth } from '../../plugins/auth.js';
import type { MarketplaceService } from '../../services/marketplace.service.js';

interface MarketplaceRoutesOptions {
  env: AppEnv;
  marketplaceService: MarketplaceService;
  authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
}

function parseUuid(raw: string, label: string): string {
  const res = uuidParamSchema.safeParse(raw);
  if (!res.success) {
    throw badRequest(`Invalid ${label} UUID`);
  }
  return res.data;
}

function requireOrg(request: FastifyRequest): string {
  const orgId = request.auth?.activeOrganizationId;
  if (!orgId) {
    throw forbidden('An active organization context is required');
  }
  return orgId;
}

export async function registerMarketplaceRoutes(
  fastify: FastifyInstance,
  options: MarketplaceRoutesOptions,
): Promise<void> {
  const { env, marketplaceService, authenticate } = options;

  // =========================================================================
  // Public Discovery, Listing Pages, Photo Delivery & Enquiries
  // =========================================================================

  fastify.get(
    '/marketplace/listings',
    { schema: { tags: ['Marketplace'], summary: 'Search and filter published PG listings' } },
    async (request) => {
      const parsed = marketplaceSearchQuerySchema.safeParse(request.query ?? {});
      if (!parsed.success) {
        throw badRequest(
          'Invalid marketplace search query',
          parsed.error.issues.map((i) => ({
            field: i.path.join('.') || 'query',
            message: i.message,
            code: i.code,
          })),
        );
      }
      const data = await marketplaceService.searchListings(parsed.data);
      return buildSuccessResponse(data, request.id, env.API_VERSION);
    },
  );

  fastify.get(
    '/marketplace/pg/:stateSlug/:citySlug/:localitySlug/:listingSlug',
    { schema: { tags: ['Marketplace'], summary: 'Fetch SEO-friendly published PG detail page' } },
    async (request) => {
      const params = request.params as {
        stateSlug: string;
        citySlug: string;
        localitySlug: string;
        listingSlug: string;
      };
      const listing = await marketplaceService.getPublicListingDetail(
        params.stateSlug,
        params.citySlug,
        params.localitySlug,
        params.listingSlug,
      );
      return buildSuccessResponse({ listing }, request.id, env.API_VERSION);
    },
  );

  fastify.get(
    '/marketplace/listings/:listingId/photos/:photoId',
    { schema: { tags: ['Marketplace'], summary: 'Serve PG listing photograph' } },
    async (request, reply) => {
      const { listingId, photoId } = request.params as { listingId: string; photoId: string };
      const validListingId = parseUuid(listingId, 'listing');
      const validPhotoId = parseUuid(photoId, 'photo');

      if (request.headers.authorization || request.cookies?.rmh_access) {
        try {
          await authenticate(request, reply);
        } catch {
          // Treat invalid/expired optional auth as anonymous visitor
        }
      }

      const photo = await marketplaceService.getPublicListingPhoto(
        validListingId,
        validPhotoId,
        request.auth
          ? {
              userId: request.auth.userId,
              organizationId: request.auth.activeOrganizationId,
            }
          : undefined,
      );

      return reply
        .header('Content-Type', photo.mimeType)
        .header('Cache-Control', 'public, max-age=300')
        .send(photo.data);
    },
  );

  fastify.get(
    '/marketplace/locations',
    { schema: { tags: ['Marketplace'], summary: 'List active marketplace cities and localities' } },
    async (request) => {
      const locations = await marketplaceService.getLocations();
      return buildSuccessResponse({ locations }, request.id, env.API_VERSION);
    },
  );

  fastify.get(
    '/marketplace/sitemap',
    { schema: { tags: ['Marketplace'], summary: 'Indexable PG listing and city sitemap entries' } },
    async (request) => {
      const entries = await marketplaceService.getSitemapEntries();
      return buildSuccessResponse({ entries }, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/marketplace/listings/:listingId/enquiries',
    {
      config: { rateLimit: { max: 15, timeWindow: '1 minute' } },
      schema: { tags: ['Marketplace'], summary: 'Submit a public tenant enquiry for a PG' },
    },
    async (request, reply) => {
      const { listingId } = request.params as { listingId: string };
      const validListingId = parseUuid(listingId, 'listing');
      const parsed = createMarketplaceEnquirySchema.safeParse(request.body);
      if (!parsed.success) {
        throw badRequest(
          'Enquiry validation failed',
          parsed.error.issues.map((i) => ({
            field: i.path.join('.') || 'body',
            message: i.message,
            code: i.code,
          })),
        );
      }
      const receipt = await marketplaceService.submitPublicEnquiry(validListingId, parsed.data, {
        ipAddress: request.ip,
      });
      return reply.status(201).send(buildSuccessResponse(receipt, request.id, env.API_VERSION));
    },
  );

  fastify.post(
    '/marketplace/listings/:listingId/report',
    {
      config: { rateLimit: { max: 10, timeWindow: '1 minute' } },
      schema: { tags: ['Marketplace'], summary: 'Report suspicious public PG listing' },
    },
    async (request, reply) => {
      const { listingId } = request.params as { listingId: string };
      const validListingId = parseUuid(listingId, 'listing');
      const parsed = reportContentSchema.safeParse(request.body);
      if (!parsed.success) {
        throw badRequest('Invalid report details');
      }
      const result = await marketplaceService.reportPublicListing(validListingId, parsed.data);
      return reply.status(201).send(buildSuccessResponse(result, request.id, env.API_VERSION));
    },
  );

  // =========================================================================
  // Owner Publishing, Enquiries, Referrals & Analytics
  // =========================================================================

  fastify.get('/marketplace/owner/listings', { preHandler: [authenticate] }, async (request) => {
    const orgId = requireOrg(request);
    const listings = await marketplaceService.listOwnerListings(request.auth!.userId, orgId);
    return buildSuccessResponse({ listings }, request.id, env.API_VERSION);
  });

  fastify.put('/marketplace/owner/listings', { preHandler: [authenticate] }, async (request) => {
    verifyCsrfIfCookieAuth(request);
    const orgId = requireOrg(request);
    const parsed = upsertPgListingSchema.safeParse(request.body);
    if (!parsed.success) {
      throw badRequest(
        'PG listing validation failed',
        parsed.error.issues.map((i) => ({
          field: i.path.join('.') || 'body',
          message: i.message,
          code: i.code,
        })),
      );
    }
    const listing = await marketplaceService.upsertOwnerListing(
      request.auth!.userId,
      orgId,
      parsed.data,
      { ipAddress: request.ip },
    );
    return buildSuccessResponse({ listing }, request.id, env.API_VERSION);
  });

  fastify.post(
    '/marketplace/owner/listings/:listingId/publish',
    { preHandler: [authenticate] },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireOrg(request);
      const { listingId } = request.params as { listingId: string };
      const listing = await marketplaceService.publishOwnerListing(
        request.auth!.userId,
        orgId,
        parseUuid(listingId, 'listing'),
        { ipAddress: request.ip },
      );
      return buildSuccessResponse({ listing }, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/marketplace/owner/listings/:listingId/unpublish',
    { preHandler: [authenticate] },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireOrg(request);
      const { listingId } = request.params as { listingId: string };
      const listing = await marketplaceService.unpublishOwnerListing(
        request.auth!.userId,
        orgId,
        parseUuid(listingId, 'listing'),
        { ipAddress: request.ip },
      );
      return buildSuccessResponse({ listing }, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/marketplace/owner/listings/:listingId/sync-availability',
    { preHandler: [authenticate] },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireOrg(request);
      const { listingId } = request.params as { listingId: string };
      const listing = await marketplaceService.syncOwnerListingAvailability(
        request.auth!.userId,
        orgId,
        parseUuid(listingId, 'listing'),
      );
      return buildSuccessResponse({ listing }, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/marketplace/owner/listings/:listingId/photos',
    { preHandler: [authenticate] },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireOrg(request);
      const { listingId } = request.params as { listingId: string };
      const validId = parseUuid(listingId, 'listing');

      const data = await request.file();
      if (!data) {
        throw badRequest('Photo file is required');
      }
      const buffer = await data.toBuffer();
      const fields = data.fields as Record<string, { value?: string } | undefined>;
      const altText = typeof fields.altText?.value === 'string' ? fields.altText.value : undefined;
      const isCover = fields.isCover?.value === 'true';

      const photo = await marketplaceService.uploadListingPhoto(
        request.auth!.userId,
        orgId,
        validId,
        { fileName: data.filename, buffer, mimeType: data.mimetype },
        altText,
        isCover,
      );
      return reply.status(201).send(buildSuccessResponse({ photo }, request.id, env.API_VERSION));
    },
  );

  fastify.delete(
    '/marketplace/owner/listings/:listingId/photos/:photoId',
    { preHandler: [authenticate] },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireOrg(request);
      const { listingId, photoId } = request.params as { listingId: string; photoId: string };
      const result = await marketplaceService.deleteListingPhoto(
        request.auth!.userId,
        orgId,
        parseUuid(listingId, 'listing'),
        parseUuid(photoId, 'photo'),
      );
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  fastify.get('/marketplace/owner/analytics', { preHandler: [authenticate] }, async (request) => {
    const orgId = requireOrg(request);
    const analytics = await marketplaceService.getOwnerAnalytics(request.auth!.userId, orgId);
    return buildSuccessResponse({ analytics }, request.id, env.API_VERSION);
  });

  fastify.get('/marketplace/owner/enquiries', { preHandler: [authenticate] }, async (request) => {
    const orgId = requireOrg(request);
    const q = (request.query ?? {}) as Record<string, unknown>;
    const parsed = z
      .object({
        status: enquiryStatusSchema.optional(),
        listingId: z.string().uuid().optional(),
        search: z.string().trim().max(120).optional(),
        page: z.coerce.number().int().min(1).default(1),
        limit: z.coerce.number().int().min(1).max(100).default(20),
      })
      .safeParse(q);
    if (!parsed.success) throw badRequest('Invalid enquiry filter parameters');

    const data = await marketplaceService.listOwnerEnquiries(request.auth!.userId, orgId, {
      status: parsed.data.status as EnquiryStatus | undefined,
      listingId: parsed.data.listingId,
      search: parsed.data.search,
      page: parsed.data.page,
      limit: parsed.data.limit,
    });
    return buildSuccessResponse(data, request.id, env.API_VERSION);
  });

  fastify.patch(
    '/marketplace/owner/enquiries/:enquiryId',
    { preHandler: [authenticate] },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireOrg(request);
      const { enquiryId } = request.params as { enquiryId: string };
      const parsed = updateMarketplaceEnquirySchema.safeParse(request.body);
      if (!parsed.success) throw badRequest('Invalid enquiry update payload');

      const enquiry = await marketplaceService.updateOwnerEnquiry(
        request.auth!.userId,
        orgId,
        parseUuid(enquiryId, 'enquiry'),
        parsed.data,
        { ipAddress: request.ip },
      );
      return buildSuccessResponse({ enquiry }, request.id, env.API_VERSION);
    },
  );

  // =========================================================================
  // Verified Tenant Reviews & Referrals
  // =========================================================================

  fastify.get(
    '/marketplace/listings/:listingId/reviews/eligibility',
    { preHandler: [authenticate] },
    async (request) => {
      const { listingId } = request.params as { listingId: string };
      const payload = await marketplaceService.getReviewEligibility(
        request.auth!.userId,
        parseUuid(listingId, 'listing'),
      );
      return buildSuccessResponse(payload, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/marketplace/listings/:listingId/reviews',
    { preHandler: [authenticate] },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const { listingId } = request.params as { listingId: string };
      const parsed = createListingReviewSchema.safeParse(request.body);
      if (!parsed.success) {
        throw badRequest(
          'Review validation failed',
          parsed.error.issues.map((i) => ({
            field: i.path.join('.') || 'body',
            message: i.message,
            code: i.code,
          })),
        );
      }
      const review = await marketplaceService.createListingReview(
        request.auth!.userId,
        parseUuid(listingId, 'listing'),
        parsed.data,
        { ipAddress: request.ip },
      );
      return reply.status(201).send(buildSuccessResponse({ review }, request.id, env.API_VERSION));
    },
  );

  fastify.patch(
    '/marketplace/reviews/:reviewId',
    { preHandler: [authenticate] },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const { reviewId } = request.params as { reviewId: string };
      const parsed = updateListingReviewSchema.safeParse(request.body);
      if (!parsed.success) throw badRequest('Review update validation failed');
      const review = await marketplaceService.updateListingReview(
        request.auth!.userId,
        parseUuid(reviewId, 'review'),
        parsed.data,
      );
      return buildSuccessResponse({ review }, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/marketplace/owner/reviews/:reviewId/reply',
    { preHandler: [authenticate] },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireOrg(request);
      const { reviewId } = request.params as { reviewId: string };
      const body = request.body as { ownerResponse?: string };
      const review = await marketplaceService.replyToReview(
        request.auth!.userId,
        orgId,
        parseUuid(reviewId, 'review'),
        body?.ownerResponse ?? '',
      );
      return buildSuccessResponse({ review }, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/marketplace/reviews/:reviewId/report',
    { preHandler: [authenticate] },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const { reviewId } = request.params as { reviewId: string };
      const body = request.body as { reason?: string };
      const result = await marketplaceService.reportReview(
        parseUuid(reviewId, 'review'),
        body?.reason ?? '',
        request.auth?.userId,
      );
      return reply.status(201).send(buildSuccessResponse(result, request.id, env.API_VERSION));
    },
  );

  fastify.get('/marketplace/owner/referrals', { preHandler: [authenticate] }, async (request) => {
    const orgId = requireOrg(request);
    const data = await marketplaceService.listReferrals(request.auth!.userId, orgId);
    return buildSuccessResponse(data, request.id, env.API_VERSION);
  });

  fastify.post(
    '/marketplace/owner/referrals',
    { preHandler: [authenticate] },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireOrg(request);
      const parsed = createOwnerReferralSchema.safeParse(request.body);
      if (!parsed.success) throw badRequest('Invalid referral email or name');
      const referral = await marketplaceService.createReferral(
        request.auth!.userId,
        orgId,
        parsed.data,
      );
      return reply
        .status(201)
        .send(buildSuccessResponse({ referral }, request.id, env.API_VERSION));
    },
  );

  // =========================================================================
  // Platform Admin Moderation & Analytics (SUPER_ADMIN Only)
  // =========================================================================

  fastify.get('/marketplace/admin/listings', { preHandler: [authenticate] }, async (request) => {
    const orgId = requireOrg(request);
    const parsed = z
      .object({
        status: pgListingStatusSchema.optional(),
        city: z.string().trim().max(100).optional(),
        page: z.coerce.number().int().min(1).default(1),
        limit: z.coerce.number().int().min(1).max(100).default(20),
      })
      .safeParse(request.query ?? {});
    if (!parsed.success) throw badRequest('Invalid admin query');
    const data = await marketplaceService.listAdminListings(request.auth!.userId, orgId, {
      status: parsed.data.status as PgListingStatus | undefined,
      city: parsed.data.city,
      page: parsed.data.page,
      limit: parsed.data.limit,
    });
    return buildSuccessResponse(data, request.id, env.API_VERSION);
  });

  fastify.post(
    '/marketplace/admin/listings/:listingId/moderate',
    { preHandler: [authenticate] },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireOrg(request);
      const { listingId } = request.params as { listingId: string };
      const parsed = moderateListingSchema.safeParse(request.body);
      if (!parsed.success) throw badRequest('Invalid moderation action');
      const listing = await marketplaceService.moderateListing(
        request.auth!.userId,
        orgId,
        parseUuid(listingId, 'listing'),
        parsed.data,
        { ipAddress: request.ip },
      );
      return buildSuccessResponse({ listing }, request.id, env.API_VERSION);
    },
  );

  fastify.get('/marketplace/admin/reviews', { preHandler: [authenticate] }, async (request) => {
    const orgId = requireOrg(request);
    const parsed = z
      .object({
        status: z.enum(['pending_moderation', 'published', 'rejected', 'flagged']).optional(),
        page: z.coerce.number().int().min(1).default(1),
        limit: z.coerce.number().int().min(1).max(100).default(20),
      })
      .safeParse(request.query ?? {});
    if (!parsed.success) throw badRequest('Invalid review query');
    const data = await marketplaceService.listAdminReviews(request.auth!.userId, orgId, {
      status: parsed.data.status as ListingReviewStatus | undefined,
      page: parsed.data.page,
      limit: parsed.data.limit,
    });
    return buildSuccessResponse(data, request.id, env.API_VERSION);
  });

  fastify.post(
    '/marketplace/admin/reviews/:reviewId/moderate',
    { preHandler: [authenticate] },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireOrg(request);
      const { reviewId } = request.params as { reviewId: string };
      const parsed = moderateReviewSchema.safeParse(request.body);
      if (!parsed.success) throw badRequest('Invalid review moderation action');
      const review = await marketplaceService.moderateReview(
        request.auth!.userId,
        orgId,
        parseUuid(reviewId, 'review'),
        parsed.data,
        { ipAddress: request.ip },
      );
      return buildSuccessResponse({ review }, request.id, env.API_VERSION);
    },
  );

  fastify.get('/marketplace/admin/reports', { preHandler: [authenticate] }, async (request) => {
    const orgId = requireOrg(request);
    const reports = await marketplaceService.listAdminListingReports(request.auth!.userId, orgId);
    return buildSuccessResponse({ reports }, request.id, env.API_VERSION);
  });

  fastify.post(
    '/marketplace/admin/reports/:reportId/resolve',
    { preHandler: [authenticate] },
    async (request) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireOrg(request);
      const { reportId } = request.params as { reportId: string };
      const body = request.body as { status?: 'reviewed' | 'dismissed'; resolutionNote?: string };
      if (body?.status !== 'reviewed' && body?.status !== 'dismissed') {
        throw badRequest('Invalid report resolution status');
      }
      const result = await marketplaceService.resolveAdminListingReport(
        request.auth!.userId,
        orgId,
        parseUuid(reportId, 'report'),
        body.status,
        body.resolutionNote,
      );
      return buildSuccessResponse(result, request.id, env.API_VERSION);
    },
  );

  fastify.post(
    '/marketplace/admin/locations',
    { preHandler: [authenticate] },
    async (request, reply) => {
      verifyCsrfIfCookieAuth(request);
      const orgId = requireOrg(request);
      const parsed = createMarketplaceLocationSchema.safeParse(request.body);
      if (!parsed.success) throw badRequest('Invalid location payload');
      const location = await marketplaceService.createAdminMarketplaceLocation(
        request.auth!.userId,
        orgId,
        parsed.data,
      );
      return reply
        .status(201)
        .send(buildSuccessResponse({ location }, request.id, env.API_VERSION));
    },
  );

  fastify.get('/marketplace/admin/analytics', { preHandler: [authenticate] }, async (request) => {
    const orgId = requireOrg(request);
    const analytics = await marketplaceService.getAdminAnalytics(request.auth!.userId, orgId);
    return buildSuccessResponse({ analytics }, request.id, env.API_VERSION);
  });
}
