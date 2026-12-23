import { randomBytes, randomUUID } from 'node:crypto';
import type { Prisma, PrismaClient } from '@prisma/client';
import type {
  CreateListingReviewInput,
  CreateMarketplaceEnquiryInput,
  CreateMarketplaceLocationInput,
  CreateOwnerReferralInput,
  EnquiryStatus,
  ListingReviewStatus,
  MarketplaceAdminAnalyticsData,
  MarketplaceEnquiryData,
  MarketplaceLocationData,
  MarketplaceOwnerAnalyticsData,
  MarketplaceRoomType,
  MarketplaceSearchPayload,
  MarketplaceSearchQuery,
  MarketplaceSitemapEntry,
  ModerateListingInput,
  ModerateReviewInput,
  OwnerPgListingData,
  OwnerReferralData,
  PgListingPhotoData,
  PgListingReportItem,
  PgListingReviewData,
  PgListingStatus,
  PgMarketplaceType,
  PublicPgListingCardData,
  PublicPgListingDetailData,
  ReportListingOrReviewInput,
  ReviewEligibilityPayload,
  RoomAvailabilityBreakdownItem,
  SupportedLocale,
  UpdateListingReviewInput,
  UpdateMarketplaceEnquiryInput,
  UpsertPgListingInput,
} from '@roomorah/shared-types';
import type { AppEnv } from '../config/env.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import { slugifySegment, syncMarketplaceListingAvailability } from '../lib/marketplace-sync.js';
import { type DbClient, withSystemAuthContext, withTenantContext } from '../lib/prisma.js';
import {
  buildListingPhotoObjectPath,
  validateLogoFile,
  type LogoStorageAdapter,
} from '../lib/storage.js';
import { writeAuditLog } from './audit.service.js';
import type { RequestMetadata } from './auth.service.js';
import { loadActiveMembershipContext } from './rbac.service.js';

function getIstTodayDate(): Date {
  const istMs = Date.now() + 330 * 60_000;
  const iso = new Date(istMs).toISOString().slice(0, 10);
  return new Date(`${iso}T00:00:00.000Z`);
}

function generateShortCode(prefix: string): string {
  return `${prefix}-${randomBytes(3).toString('hex').toUpperCase()}`;
}

export class MarketplaceService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly env: AppEnv,
    private readonly photoStorage: LogoStorageAdapter,
  ) {}

  private photoUrl(listingId: string, photoId: string): string {
    return `/api/v1/marketplace/listings/${listingId}/photos/${photoId}`;
  }

  private mapPhoto(row: {
    id: string;
    listingId: string;
    fileName: string;
    mimeType: string;
    sizeBytes: number;
    altText: string;
    isCover: boolean;
    sortOrder: number;
    createdAt: Date;
  }): PgListingPhotoData {
    return {
      id: row.id,
      listingId: row.listingId,
      fileName: row.fileName,
      mimeType: row.mimeType,
      sizeBytes: row.sizeBytes,
      altText: row.altText,
      isCover: row.isCover,
      sortOrder: row.sortOrder,
      url: this.photoUrl(row.listingId, row.id),
      createdAt: row.createdAt.toISOString(),
    };
  }

  private mapPublicCard(
    row: {
      id: string;
      stateSlug: string;
      citySlug: string;
      localitySlug: string;
      listingSlug: string;
      fullSlug: string;
      title: string;
      tagline: string | null;
      description: string;
      pgType: string;
      locality: string;
      city: string;
      state: string;
      pincode: string;
      landmark: string | null;
      monthlyRentMin: Prisma.Decimal;
      monthlyRentMax: Prisma.Decimal;
      securityDeposit: Prisma.Decimal;
      foodIncluded: boolean;
      wifiAvailable: boolean;
      laundryAvailable: boolean;
      parkingAvailable: boolean;
      acAvailable: boolean;
      attachedBathroom: boolean;
      availableRoomTypes: string[];
      facilities: string[];
      totalBeds: number;
      occupiedBeds: number;
      availableBeds: number;
      availabilityUpdatedAt: Date;
      averageRating: Prisma.Decimal;
      reviewCount: number;
      sourceLocale: string;
      publishedAt: Date | null;
    },
    photos: readonly PgListingPhotoData[],
  ): PublicPgListingCardData {
    const cover = photos.find((p) => p.isCover) ?? photos[0] ?? null;
    return {
      id: row.id,
      stateSlug: row.stateSlug,
      citySlug: row.citySlug,
      localitySlug: row.localitySlug,
      listingSlug: row.listingSlug,
      fullSlug: row.fullSlug,
      title: row.title,
      tagline: row.tagline,
      description: row.description,
      pgType: row.pgType as PgMarketplaceType,
      locality: row.locality,
      city: row.city,
      state: row.state,
      pincode: row.pincode,
      landmark: row.landmark,
      monthlyRentMin: Number(row.monthlyRentMin),
      monthlyRentMax: Number(row.monthlyRentMax),
      securityDeposit: Number(row.securityDeposit),
      foodIncluded: row.foodIncluded,
      wifiAvailable: row.wifiAvailable,
      laundryAvailable: row.laundryAvailable,
      parkingAvailable: row.parkingAvailable,
      acAvailable: row.acAvailable,
      attachedBathroom: row.attachedBathroom,
      availableRoomTypes: row.availableRoomTypes as MarketplaceRoomType[],
      facilities: row.facilities,
      totalBeds: row.totalBeds,
      occupiedBeds: row.occupiedBeds,
      availableBeds: row.availableBeds,
      availabilityUpdatedAt: row.availabilityUpdatedAt.toISOString(),
      averageRating: Number(row.averageRating),
      reviewCount: row.reviewCount,
      coverPhoto: cover,
      sourceLocale: row.sourceLocale as SupportedLocale,
      publishedAt: row.publishedAt?.toISOString() ?? null,
    };
  }

  private mapReview(row: {
    id: string;
    listingId: string;
    reviewerName: string;
    rating: number;
    title: string;
    commentText: string;
    isVerifiedStay: boolean;
    status: string;
    ownerResponse: string | null;
    ownerRespondedAt: Date | null;
    moderationNote: string | null;
    reportCount: number;
    editCount: number;
    createdAt: Date;
    updatedAt: Date;
    listing?: { title: string } | null;
  }): PgListingReviewData {
    return {
      id: row.id,
      listingId: row.listingId,
      listingTitle: row.listing?.title,
      reviewerName: row.reviewerName,
      rating: row.rating,
      title: row.title,
      commentText: row.commentText,
      isVerifiedStay: row.isVerifiedStay,
      status: row.status as ListingReviewStatus,
      ownerResponse: row.ownerResponse,
      ownerRespondedAt: row.ownerRespondedAt?.toISOString() ?? null,
      moderationNote: row.moderationNote,
      reportCount: row.reportCount,
      editCount: row.editCount,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private mapOwnerListing(row: {
    id: string;
    organizationId: string;
    propertyId: string;
    stateSlug: string;
    citySlug: string;
    localitySlug: string;
    listingSlug: string;
    fullSlug: string;
    title: string;
    tagline: string | null;
    description: string;
    pgType: string;
    addressLine: string;
    locality: string;
    city: string;
    state: string;
    pincode: string;
    landmark: string | null;
    googleMapsUrl: string | null;
    latitude: Prisma.Decimal | null;
    longitude: Prisma.Decimal | null;
    contactName: string;
    contactPhone: string;
    contactWhatsapp: string | null;
    contactEmail: string | null;
    monthlyRentMin: Prisma.Decimal;
    monthlyRentMax: Prisma.Decimal;
    securityDeposit: Prisma.Decimal;
    foodIncluded: boolean;
    wifiAvailable: boolean;
    laundryAvailable: boolean;
    parkingAvailable: boolean;
    acAvailable: boolean;
    attachedBathroom: boolean;
    availableRoomTypes: string[];
    facilities: string[];
    rules: string[];
    totalBeds: number;
    occupiedBeds: number;
    availableBeds: number;
    roomAvailabilityJson: Prisma.JsonValue;
    availabilityUpdatedAt: Date;
    status: string;
    moderationReason: string | null;
    moderatedAt: Date | null;
    publishedAt: Date | null;
    viewCount: number;
    enquiryCount: number;
    averageRating: Prisma.Decimal;
    reviewCount: number;
    sourceLocale: string;
    createdAt: Date;
    updatedAt: Date;
    property?: { propertyName: string } | null;
    photos: Array<{
      id: string;
      listingId: string;
      fileName: string;
      mimeType: string;
      sizeBytes: number;
      altText: string;
      isCover: boolean;
      sortOrder: number;
      createdAt: Date;
    }>;
  }): OwnerPgListingData {
    const photos = row.photos.map((p) => this.mapPhoto(p));
    const card = this.mapPublicCard(row, photos);
    return {
      ...card,
      organizationId: row.organizationId,
      propertyId: row.propertyId,
      propertyName: row.property?.propertyName ?? row.title,
      addressLine: row.addressLine,
      googleMapsUrl: row.googleMapsUrl,
      latitude: row.latitude !== null ? Number(row.latitude) : null,
      longitude: row.longitude !== null ? Number(row.longitude) : null,
      contactName: row.contactName,
      contactPhone: row.contactPhone,
      contactWhatsapp: row.contactWhatsapp,
      contactEmail: row.contactEmail,
      rules: row.rules,
      roomAvailability: Array.isArray(row.roomAvailabilityJson)
        ? (row.roomAvailabilityJson as unknown as RoomAvailabilityBreakdownItem[])
        : [],
      photos,
      status: row.status as PgListingStatus,
      moderationReason: row.moderationReason,
      moderatedAt: row.moderatedAt?.toISOString() ?? null,
      viewCount: row.viewCount,
      enquiryCount: row.enquiryCount,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private async ensureUniqueFullSlug(
    tx: DbClient,
    stateSlug: string,
    citySlug: string,
    localitySlug: string,
    title: string,
    excludeListingId?: string,
  ): Promise<{ listingSlug: string; fullSlug: string }> {
    const base = slugifySegment(title);
    for (let i = 0; i < 20; i += 1) {
      const candidate = i === 0 ? base : `${base}-${i + 1}`;
      const fullSlug = `${stateSlug}/${citySlug}/${localitySlug}/${candidate}`;
      const clash = await tx.pgListing.findFirst({
        where: {
          fullSlug,
          ...(excludeListingId ? { id: { not: excludeListingId } } : {}),
        },
        select: { id: true },
      });
      if (!clash) {
        return { listingSlug: candidate, fullSlug };
      }
    }
    const fallbackSlug = `${base}-${randomBytes(2).toString('hex')}`;
    return {
      listingSlug: fallbackSlug,
      fullSlug: `${stateSlug}/${citySlug}/${localitySlug}/${fallbackSlug}`,
    };
  }

  // =========================================================================
  // Public Marketplace Search, Detail, Enquiries, Locations & Sitemap
  // =========================================================================

  async searchListings(query: MarketplaceSearchQuery): Promise<MarketplaceSearchPayload> {
    return withSystemAuthContext(this.prisma, this.env.DB_APP_ROLE, async (tx) => {
      const page = query.page ?? 1;
      const limit = query.limit ?? 12;
      const skip = (page - 1) * limit;

      const andConditions: Prisma.PgListingWhereInput[] = [{ status: 'published' }];

      if (query.city) {
        const cSlug = slugifySegment(query.city);
        andConditions.push({
          OR: [{ citySlug: cSlug }, { city: { contains: query.city, mode: 'insensitive' } }],
        });
      }
      if (query.locality) {
        const lSlug = slugifySegment(query.locality);
        andConditions.push({
          OR: [
            { localitySlug: lSlug },
            { locality: { contains: query.locality, mode: 'insensitive' } },
          ],
        });
      }
      if (query.state) {
        andConditions.push({ stateSlug: slugifySegment(query.state) });
      }
      if (query.pincode) {
        andConditions.push({ pincode: { startsWith: query.pincode.trim() } });
      }
      if (query.landmark) {
        andConditions.push({ landmark: { contains: query.landmark.trim(), mode: 'insensitive' } });
      }
      if (query.pgType) {
        andConditions.push({ pgType: query.pgType });
      }
      if (query.minRent !== undefined) {
        andConditions.push({ monthlyRentMax: { gte: query.minRent } });
      }
      if (query.maxRent !== undefined) {
        andConditions.push({ monthlyRentMin: { lte: query.maxRent } });
      }
      if (query.minAvailableBeds !== undefined) {
        andConditions.push({ availableBeds: { gte: query.minAvailableBeds } });
      }
      if (query.foodIncluded !== undefined) {
        andConditions.push({ foodIncluded: query.foodIncluded });
      }
      if (query.wifiAvailable !== undefined) {
        andConditions.push({ wifiAvailable: query.wifiAvailable });
      }
      if (query.laundryAvailable !== undefined) {
        andConditions.push({ laundryAvailable: query.laundryAvailable });
      }
      if (query.parkingAvailable !== undefined) {
        andConditions.push({ parkingAvailable: query.parkingAvailable });
      }
      if (query.acAvailable !== undefined) {
        andConditions.push({ acAvailable: query.acAvailable });
      }
      if (query.attachedBathroom !== undefined) {
        andConditions.push({ attachedBathroom: query.attachedBathroom });
      }
      if (query.roomType) {
        andConditions.push({ availableRoomTypes: { has: query.roomType } });
      }
      if (query.q && query.q.trim().length > 0) {
        const term = query.q.trim();
        andConditions.push({
          OR: [
            { title: { contains: term, mode: 'insensitive' } },
            { city: { contains: term, mode: 'insensitive' } },
            { locality: { contains: term, mode: 'insensitive' } },
            { pincode: { contains: term, mode: 'insensitive' } },
            { landmark: { contains: term, mode: 'insensitive' } },
            { description: { contains: term, mode: 'insensitive' } },
          ],
        });
      }

      const where: Prisma.PgListingWhereInput = { AND: andConditions };

      let orderBy: Prisma.PgListingOrderByWithRelationInput[];
      switch (query.sortBy) {
        case 'rent_asc':
          orderBy = [{ monthlyRentMin: 'asc' }, { availableBeds: 'desc' }];
          break;
        case 'rent_desc':
          orderBy = [{ monthlyRentMin: 'desc' }, { availableBeds: 'desc' }];
          break;
        case 'newest':
          orderBy = [{ publishedAt: 'desc' }, { createdAt: 'desc' }];
          break;
        case 'availability':
          orderBy = [{ availableBeds: 'desc' }, { monthlyRentMin: 'asc' }];
          break;
        default:
          orderBy = [{ availableBeds: 'desc' }, { averageRating: 'desc' }, { viewCount: 'desc' }];
          break;
      }

      const [rows, total, publishedCitiesRaw] = await Promise.all([
        tx.pgListing.findMany({
          where,
          orderBy,
          skip,
          take: limit,
          include: {
            photos: {
              orderBy: [{ isCover: 'desc' }, { sortOrder: 'asc' }],
              take: 3,
            },
          },
        }),
        tx.pgListing.count({ where }),
        tx.pgListing.groupBy({
          by: ['city', 'citySlug', 'stateSlug'],
          where: { status: 'published' },
          _count: { id: true },
        }),
      ]);

      let activeLocation: MarketplaceLocationData | null = null;
      if (query.city || query.locality) {
        const locRow = await tx.marketplaceLocation.findFirst({
          where: {
            isActive: true,
            ...(query.city ? { citySlug: slugifySegment(query.city) } : {}),
            ...(query.locality ? { localitySlug: slugifySegment(query.locality) } : {}),
          },
        });
        if (locRow) {
          activeLocation = {
            id: locRow.id,
            stateName: locRow.stateName,
            stateSlug: locRow.stateSlug,
            cityName: locRow.cityName,
            citySlug: locRow.citySlug,
            localityName: locRow.localityName,
            localitySlug: locRow.localitySlug,
            landmarkName: locRow.landmarkName,
            landmarkType: locRow.landmarkType as MarketplaceLocationData['landmarkType'],
            seoTitle: locRow.seoTitle,
            seoDescription: locRow.seoDescription,
            listingCount: total,
          };
        }
      }

      return {
        items: rows.map((r) =>
          this.mapPublicCard(
            r,
            r.photos.map((p) => this.mapPhoto(p)),
          ),
        ),
        activeLocation,
        availableCities: publishedCitiesRaw.map((c) => ({
          cityName: c.city,
          citySlug: c.citySlug,
          stateSlug: c.stateSlug,
          count: c._count.id,
        })),
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      };
    });
  }

  async getPublicListingDetail(
    stateSlug: string,
    citySlug: string,
    localitySlug: string,
    listingSlug: string,
  ): Promise<PublicPgListingDetailData> {
    const fullSlug = `${stateSlug}/${citySlug}/${localitySlug}/${listingSlug}`.toLowerCase();

    return withSystemAuthContext(this.prisma, this.env.DB_APP_ROLE, async (tx) => {
      const listing = await tx.pgListing.findFirst({
        where: { fullSlug, status: 'published' },
        include: {
          photos: { orderBy: [{ isCover: 'desc' }, { sortOrder: 'asc' }] },
          reviews: {
            where: { status: 'published' },
            orderBy: { createdAt: 'desc' },
            take: 25,
          },
        },
      });
      if (!listing) {
        throw notFound('PG listing was not found or is not currently published');
      }

      // Record view event cleanly
      const viewDate = getIstTodayDate();
      await tx.pgListing.update({
        where: { id: listing.id },
        data: { viewCount: { increment: 1 } },
      });
      await tx.pgListingViewEvent.upsert({
        where: { listingId_viewDate: { listingId: listing.id, viewDate } },
        create: {
          organizationId: listing.organizationId,
          listingId: listing.id,
          viewDate,
          viewCount: 1,
        },
        update: { viewCount: { increment: 1 } },
      });

      const similarRows = await tx.pgListing.findMany({
        where: {
          status: 'published',
          citySlug: listing.citySlug,
          id: { not: listing.id },
        },
        orderBy: [{ availableBeds: 'desc' }, { averageRating: 'desc' }],
        take: 4,
        include: {
          photos: { orderBy: [{ isCover: 'desc' }, { sortOrder: 'asc' }], take: 1 },
        },
      });

      const photos = listing.photos.map((p) => this.mapPhoto(p));
      const card = this.mapPublicCard(listing, photos);

      return {
        ...card,
        viewCount: undefined,
        addressLine: listing.addressLine,
        googleMapsUrl: listing.googleMapsUrl,
        latitude: listing.latitude !== null ? Number(listing.latitude) : null,
        longitude: listing.longitude !== null ? Number(listing.longitude) : null,
        contactName: listing.contactName,
        contactPhone: listing.contactPhone,
        contactWhatsapp: listing.contactWhatsapp,
        contactEmail: listing.contactEmail,
        rules: listing.rules,
        roomAvailability: Array.isArray(listing.roomAvailabilityJson)
          ? (listing.roomAvailabilityJson as unknown as RoomAvailabilityBreakdownItem[])
          : [],
        photos,
        reviews: listing.reviews.map((r) => this.mapReview(r)),
        similarListings: similarRows.map((s) =>
          this.mapPublicCard(
            s,
            s.photos.map((p) => this.mapPhoto(p)),
          ),
        ),
      } as PublicPgListingDetailData;
    });
  }

  async getPublicListingPhoto(
    listingId: string,
    photoId: string,
    requester?: { userId: string; organizationId: string | null },
  ): Promise<{ data: Buffer; mimeType: string; fileName: string }> {
    const meta = await withSystemAuthContext(this.prisma, this.env.DB_APP_ROLE, async (tx) => {
      const photo = await tx.pgListingPhoto.findFirst({
        where: { id: photoId, listingId },
        include: {
          listing: { select: { status: true, organizationId: true } },
        },
      });
      if (!photo) {
        throw notFound('Listing photo was not found');
      }

      const isPublished = photo.listing.status === 'published';
      if (!isPublished) {
        if (!requester) {
          throw notFound('Listing photo was not found');
        }
        const sameOrg = requester.organizationId === photo.listing.organizationId;
        if (!sameOrg) {
          const isAdmin = requester.organizationId
            ? await tx.organizationMembership
                .findFirst({
                  where: { userId: requester.userId, organizationId: requester.organizationId },
                  include: {
                    role: { include: { rolePermissions: { include: { permission: true } } } },
                  },
                })
                .then((m) =>
                  m?.role.rolePermissions.some(
                    (rp) => rp.permission.permissionKey === 'marketplace.admin',
                  ),
                )
            : false;
          if (!isAdmin) {
            throw notFound('Listing photo was not found');
          }
        }
      }
      return photo;
    });

    const obj = await this.photoStorage.getObject(meta.storagePath);
    if (!obj) {
      throw notFound('Photo file is missing from storage');
    }
    return {
      data: obj.data,
      mimeType: meta.mimeType,
      fileName: meta.fileName,
    };
  }

  async getLocations(): Promise<MarketplaceLocationData[]> {
    return withSystemAuthContext(this.prisma, this.env.DB_APP_ROLE, async (tx) => {
      const [locs, counts] = await Promise.all([
        tx.marketplaceLocation.findMany({
          where: { isActive: true },
          orderBy: [{ cityName: 'asc' }, { localityName: 'asc' }],
        }),
        tx.pgListing.groupBy({
          by: ['citySlug', 'localitySlug'],
          where: { status: 'published' },
          _count: { id: true },
        }),
      ]);

      return locs.map((loc) => {
        const matchCount = counts
          .filter((c) => {
            if (c.citySlug !== loc.citySlug) return false;
            return loc.localitySlug ? c.localitySlug === loc.localitySlug : true;
          })
          .reduce((acc, item) => acc + item._count.id, 0);

        return {
          id: loc.id,
          stateName: loc.stateName,
          stateSlug: loc.stateSlug,
          cityName: loc.cityName,
          citySlug: loc.citySlug,
          localityName: loc.localityName,
          localitySlug: loc.localitySlug,
          landmarkName: loc.landmarkName,
          landmarkType: loc.landmarkType as MarketplaceLocationData['landmarkType'],
          seoTitle: loc.seoTitle,
          seoDescription: loc.seoDescription,
          listingCount: matchCount,
        };
      });
    });
  }

  async getSitemapEntries(): Promise<MarketplaceSitemapEntry[]> {
    return withSystemAuthContext(this.prisma, this.env.DB_APP_ROLE, async (tx) => {
      const published = await tx.pgListing.findMany({
        where: { status: 'published' },
        select: {
          stateSlug: true,
          citySlug: true,
          localitySlug: true,
          fullSlug: true,
          updatedAt: true,
        },
        orderBy: { updatedAt: 'desc' },
      });

      const entries: MarketplaceSitemapEntry[] = [];
      const seenCities = new Set<string>();
      const seenLocalities = new Set<string>();

      for (const row of published) {
        entries.push({
          urlPath: `/pg/${row.fullSlug}`,
          lastModified: row.updatedAt.toISOString(),
          type: 'listing',
        });

        const cityPath = `/pgs/in/${row.stateSlug}/${row.citySlug}`;
        if (!seenCities.has(cityPath)) {
          seenCities.add(cityPath);
          entries.push({
            urlPath: cityPath,
            lastModified: row.updatedAt.toISOString(),
            type: 'city',
          });
        }

        const locPath = `/pgs/in/${row.stateSlug}/${row.citySlug}/${row.localitySlug}`;
        if (!seenLocalities.has(locPath)) {
          seenLocalities.add(locPath);
          entries.push({
            urlPath: locPath,
            lastModified: row.updatedAt.toISOString(),
            type: 'locality',
          });
        }
      }

      return entries;
    });
  }

  async submitPublicEnquiry(
    listingId: string,
    input: CreateMarketplaceEnquiryInput,
    meta: RequestMetadata,
  ): Promise<{ enquiryCode: string; submittedAt: string }> {
    return withSystemAuthContext(this.prisma, this.env.DB_APP_ROLE, async (tx) => {
      const listing = await tx.pgListing.findFirst({
        where: { id: listingId, status: 'published' },
        select: { id: true, organizationId: true, propertyId: true, title: true, fullSlug: true },
      });
      if (!listing) {
        throw notFound('Published PG listing was not found');
      }

      const code = generateShortCode('ENQ');
      const created = await tx.marketplaceEnquiry.create({
        data: {
          organizationId: listing.organizationId,
          listingId: listing.id,
          propertyId: listing.propertyId,
          enquiryCode: code,
          visitorName: input.visitorName.trim(),
          visitorEmail: input.visitorEmail.trim(),
          visitorPhone: input.visitorPhone.trim(),
          preferredMoveInDate: input.preferredMoveInDate
            ? new Date(`${input.preferredMoveInDate}T00:00:00.000Z`)
            : null,
          preferredRoomType: input.preferredRoomType ?? 'any',
          occupantsCount: input.occupantsCount ?? 1,
          message: input.message.trim(),
          status: 'new',
          sourceLocale: input.sourceLocale ?? 'en',
        },
      });

      await tx.pgListing.update({
        where: { id: listing.id },
        data: { enquiryCount: { increment: 1 } },
      });

      await tx.notification.create({
        data: {
          organizationId: listing.organizationId,
          propertyId: listing.propertyId,
          category: 'enquiry',
          severity: 'info',
          title: `New PG Enquiry: ${input.visitorName.trim()}`,
          message: `${listing.title} (${created.preferredRoomType}, move-in ${input.preferredMoveInDate ?? 'flexible'})`,
          actionPath: '/app/marketplace/enquiries',
          metadata: { enquiryId: created.id, enquiryCode: code },
        },
      });

      await writeAuditLog(tx, {
        organizationId: listing.organizationId,
        action: 'MARKETPLACE_ENQUIRY_CREATED',
        targetType: 'marketplace_enquiry',
        targetId: created.id,
        ipAddress: meta.ipAddress,
        metadata: { listingId: listing.id, enquiryCode: code },
      });

      return {
        enquiryCode: created.enquiryCode,
        submittedAt: created.createdAt.toISOString(),
      };
    });
  }

  async reportPublicListing(
    listingId: string,
    input: ReportListingOrReviewInput,
  ): Promise<{ reported: boolean }> {
    return withSystemAuthContext(this.prisma, this.env.DB_APP_ROLE, async (tx) => {
      const listing = await tx.pgListing.findFirst({
        where: { id: listingId, status: 'published' },
        select: { id: true, organizationId: true },
      });
      if (!listing) {
        throw notFound('Listing was not found');
      }

      await tx.pgListingReport.create({
        data: {
          listingId: listing.id,
          reporterName: input.reporterName.trim(),
          reporterEmail: input.reporterEmail.trim(),
          reason: input.reason.trim(),
          status: 'open',
        },
      });

      return { reported: true };
    });
  }

  // =========================================================================
  // Owner Publishing, Photos, Enquiries, Analytics & Referrals
  // =========================================================================

  async listOwnerListings(userId: string, organizationId: string): Promise<OwnerPgListingData[]> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (
          !ctx.permissions.includes('marketplace.view') &&
          !ctx.permissions.includes('marketplace.manage')
        ) {
          throw forbidden('Missing permission: marketplace.view');
        }
        const rows = await tx.pgListing.findMany({
          where: { organizationId },
          orderBy: { updatedAt: 'desc' },
          include: {
            property: { select: { propertyName: true } },
            photos: { orderBy: [{ isCover: 'desc' }, { sortOrder: 'asc' }] },
          },
        });
        return rows.map((r) => this.mapOwnerListing(r));
      },
    );
  }

  async upsertOwnerListing(
    userId: string,
    organizationId: string,
    input: UpsertPgListingInput,
    meta: RequestMetadata,
  ): Promise<OwnerPgListingData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('marketplace.manage')) {
          throw forbidden('Missing permission: marketplace.manage');
        }

        const property = await tx.property.findFirst({
          where: { id: input.propertyId, organizationId },
          select: { id: true, propertyName: true },
        });
        if (!property) {
          throw notFound('Referenced PG property was not found in active organization');
        }

        const existing = await tx.pgListing.findFirst({
          where: { organizationId, propertyId: property.id },
        });

        const stateSlug = slugifySegment(input.state);
        const citySlug = slugifySegment(input.city);
        const localitySlug = slugifySegment(input.locality);
        const { listingSlug, fullSlug } = await this.ensureUniqueFullSlug(
          tx,
          stateSlug,
          citySlug,
          localitySlug,
          input.title,
          existing?.id,
        );

        const rentMin = input.monthlyRentMin ?? Number(existing?.monthlyRentMin ?? 0);
        const rentMax = Math.max(
          rentMin,
          input.monthlyRentMax ?? Number(existing?.monthlyRentMax ?? rentMin),
        );
        const deposit = input.securityDeposit ?? Number(existing?.securityDeposit ?? 0);

        let listingId: string;
        if (existing) {
          const updated = await tx.pgListing.update({
            where: { id: existing.id },
            data: {
              stateSlug,
              citySlug,
              localitySlug,
              listingSlug,
              fullSlug,
              title: input.title.trim(),
              tagline: input.tagline ?? null,
              description: input.description.trim(),
              pgType: input.pgType,
              addressLine: input.addressLine.trim(),
              locality: input.locality.trim(),
              city: input.city.trim(),
              state: input.state.trim(),
              pincode: input.pincode.trim(),
              landmark: input.landmark ?? null,
              googleMapsUrl: input.googleMapsUrl ?? null,
              latitude: input.latitude ?? null,
              longitude: input.longitude ?? null,
              contactName: input.contactName.trim(),
              contactPhone: input.contactPhone.trim(),
              contactWhatsapp: input.contactWhatsapp ?? null,
              contactEmail: input.contactEmail ?? null,
              monthlyRentMin: rentMin,
              monthlyRentMax: rentMax,
              securityDeposit: deposit,
              foodIncluded: input.foodIncluded ?? false,
              wifiAvailable: input.wifiAvailable ?? true,
              laundryAvailable: input.laundryAvailable ?? false,
              parkingAvailable: input.parkingAvailable ?? false,
              acAvailable: input.acAvailable ?? false,
              attachedBathroom: input.attachedBathroom ?? false,
              availableRoomTypes: (input.availableRoomTypes ?? []) as string[],
              facilities: (input.facilities ?? []) as string[],
              rules: (input.rules ?? []) as string[],
              sourceLocale: input.sourceLocale ?? 'en',
            },
          });
          listingId = updated.id;
        } else {
          const created = await tx.pgListing.create({
            data: {
              organizationId,
              propertyId: property.id,
              stateSlug,
              citySlug,
              localitySlug,
              listingSlug,
              fullSlug,
              title: input.title.trim(),
              tagline: input.tagline ?? null,
              description: input.description.trim(),
              pgType: input.pgType,
              addressLine: input.addressLine.trim(),
              locality: input.locality.trim(),
              city: input.city.trim(),
              state: input.state.trim(),
              pincode: input.pincode.trim(),
              landmark: input.landmark ?? null,
              googleMapsUrl: input.googleMapsUrl ?? null,
              latitude: input.latitude ?? null,
              longitude: input.longitude ?? null,
              contactName: input.contactName.trim(),
              contactPhone: input.contactPhone.trim(),
              contactWhatsapp: input.contactWhatsapp ?? null,
              contactEmail: input.contactEmail ?? null,
              monthlyRentMin: rentMin,
              monthlyRentMax: rentMax,
              securityDeposit: deposit,
              foodIncluded: input.foodIncluded ?? false,
              wifiAvailable: input.wifiAvailable ?? true,
              laundryAvailable: input.laundryAvailable ?? false,
              parkingAvailable: input.parkingAvailable ?? false,
              acAvailable: input.acAvailable ?? false,
              attachedBathroom: input.attachedBathroom ?? false,
              availableRoomTypes: (input.availableRoomTypes ?? []) as string[],
              facilities: (input.facilities ?? []) as string[],
              rules: (input.rules ?? []) as string[],
              status: 'draft',
              sourceLocale: input.sourceLocale ?? 'en',
              createdByUserId: userId,
            },
          });
          listingId = created.id;
        }

        await syncMarketplaceListingAvailability(tx, organizationId, property.id);

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId,
          action: existing ? 'MARKETPLACE_LISTING_UPDATED' : 'MARKETPLACE_LISTING_CREATED',
          targetType: 'pg_listing',
          targetId: listingId,
          ipAddress: meta.ipAddress,
          metadata: { propertyId: property.id, fullSlug },
        });

        const full = await tx.pgListing.findUniqueOrThrow({
          where: { id: listingId },
          include: {
            property: { select: { propertyName: true } },
            photos: { orderBy: [{ isCover: 'desc' }, { sortOrder: 'asc' }] },
          },
        });
        return this.mapOwnerListing(full);
      },
    );
  }

  async publishOwnerListing(
    userId: string,
    organizationId: string,
    listingId: string,
    meta: RequestMetadata,
  ): Promise<OwnerPgListingData> {
    const updated = await withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('marketplace.manage')) {
          throw forbidden('Missing permission: marketplace.manage');
        }

        const existing = await tx.pgListing.findFirst({
          where: { id: listingId, organizationId },
        });
        if (!existing) {
          throw notFound('PG listing was not found');
        }
        if (existing.status === 'suspended') {
          throw conflict(
            'LISTING_SUSPENDED',
            'Suspended listings must be reinstated by Marketplace Admin',
          );
        }

        await syncMarketplaceListingAvailability(tx, organizationId, existing.propertyId);

        const nextStatus: PgListingStatus =
          existing.status === 'rejected' ? 'pending_review' : 'published';

        await tx.pgListing.update({
          where: { id: existing.id },
          data: {
            status: nextStatus,
            ...(nextStatus === 'published' ? { publishedAt: new Date() } : {}),
          },
        });

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId,
          action:
            nextStatus === 'published'
              ? 'MARKETPLACE_LISTING_PUBLISHED'
              : 'MARKETPLACE_LISTING_SUBMITTED_FOR_REVIEW',
          targetType: 'pg_listing',
          targetId: existing.id,
          ipAddress: meta.ipAddress,
        });

        return tx.pgListing.findUniqueOrThrow({
          where: { id: existing.id },
          include: {
            property: { select: { propertyName: true } },
            photos: { orderBy: [{ isCover: 'desc' }, { sortOrder: 'asc' }] },
          },
        });
      },
    );

    if (updated.status === 'published') {
      await withSystemAuthContext(this.prisma, this.env.DB_APP_ROLE, async (tx) => {
        await tx.ownerReferral.updateMany({
          where: {
            referredOrganizationId: organizationId,
            status: { in: ['invited', 'registered'] },
          },
          data: {
            status: 'listing_published',
            completedAt: new Date(),
          },
        });
      });
    }

    return this.mapOwnerListing(updated);
  }

  async unpublishOwnerListing(
    userId: string,
    organizationId: string,
    listingId: string,
    meta: RequestMetadata,
  ): Promise<OwnerPgListingData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('marketplace.manage')) {
          throw forbidden('Missing permission: marketplace.manage');
        }
        const existing = await tx.pgListing.findFirst({
          where: { id: listingId, organizationId },
        });
        if (!existing) throw notFound('PG listing was not found');
        if (existing.status === 'suspended') {
          throw conflict('LISTING_SUSPENDED', 'Suspended listings cannot be unpublished by owners');
        }

        const updated = await tx.pgListing.update({
          where: { id: existing.id },
          data: { status: 'draft' },
          include: {
            property: { select: { propertyName: true } },
            photos: { orderBy: [{ isCover: 'desc' }, { sortOrder: 'asc' }] },
          },
        });

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId,
          action: 'MARKETPLACE_LISTING_UNPUBLISHED',
          targetType: 'pg_listing',
          targetId: existing.id,
          ipAddress: meta.ipAddress,
        });

        return this.mapOwnerListing(updated);
      },
    );
  }

  async syncOwnerListingAvailability(
    userId: string,
    organizationId: string,
    listingId: string,
  ): Promise<OwnerPgListingData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (
          !ctx.permissions.includes('marketplace.manage') &&
          !ctx.permissions.includes('marketplace.view')
        ) {
          throw forbidden('Missing permission: marketplace.manage');
        }
        const existing = await tx.pgListing.findFirst({
          where: { id: listingId, organizationId },
        });
        if (!existing) throw notFound('PG listing was not found');

        await syncMarketplaceListingAvailability(tx, organizationId, existing.propertyId);
        const refreshed = await tx.pgListing.findUniqueOrThrow({
          where: { id: existing.id },
          include: {
            property: { select: { propertyName: true } },
            photos: { orderBy: [{ isCover: 'desc' }, { sortOrder: 'asc' }] },
          },
        });
        return this.mapOwnerListing(refreshed);
      },
    );
  }

  async uploadListingPhoto(
    userId: string,
    organizationId: string,
    listingId: string,
    file: { fileName: string; buffer: Buffer; mimeType?: string },
    altText?: string,
    isCover = false,
  ): Promise<PgListingPhotoData> {
    const validated = validateLogoFile(file.buffer, file.mimeType);
    const photoId = randomUUID();
    const storagePath = buildListingPhotoObjectPath(
      organizationId,
      listingId,
      photoId,
      validated.mimeType,
    );

    await this.photoStorage.putObject(storagePath, file.buffer, validated.mimeType);

    try {
      return await withTenantContext(
        this.prisma,
        this.env.DB_APP_ROLE,
        { userId, organizationId },
        async (tx) => {
          const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
          if (!ctx.permissions.includes('marketplace.manage')) {
            throw forbidden('Missing permission: marketplace.manage');
          }
          const listing = await tx.pgListing.findFirst({
            where: { id: listingId, organizationId },
            select: { id: true, title: true },
          });
          if (!listing) throw notFound('PG listing was not found');

          const count = await tx.pgListingPhoto.count({
            where: { organizationId, listingId: listing.id },
          });
          if (count >= 12) {
            throw conflict('MAX_PHOTOS_REACHED', 'Up to 12 photos are supported per PG listing');
          }

          if (isCover || count === 0) {
            await tx.pgListingPhoto.updateMany({
              where: { organizationId, listingId: listing.id, isCover: true },
              data: { isCover: false },
            });
          }

          const created = await tx.pgListingPhoto.create({
            data: {
              id: photoId,
              organizationId,
              listingId: listing.id,
              fileName: file.fileName.slice(0, 200) || 'pg-photo.png',
              mimeType: validated.mimeType,
              sizeBytes: validated.sizeBytes,
              storagePath,
              altText: (altText?.trim() || `${listing.title} photo`).slice(0, 200),
              isCover: isCover || count === 0,
              sortOrder: count,
            },
          });

          return this.mapPhoto(created);
        },
      );
    } catch (error) {
      await this.photoStorage.deleteObject(storagePath).catch(() => {});
      throw error;
    }
  }

  async deleteListingPhoto(
    userId: string,
    organizationId: string,
    listingId: string,
    photoId: string,
  ): Promise<{ deleted: boolean }> {
    const removedPath = await withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('marketplace.manage')) {
          throw forbidden('Missing permission: marketplace.manage');
        }
        const photo = await tx.pgListingPhoto.findFirst({
          where: { id: photoId, listingId, organizationId },
        });
        if (!photo) throw notFound('Listing photo was not found');
        await tx.pgListingPhoto.delete({ where: { id: photo.id } });
        return photo.storagePath;
      },
    );

    await this.photoStorage.deleteObject(removedPath).catch(() => {});
    return { deleted: true };
  }

  async listOwnerEnquiries(
    userId: string,
    organizationId: string,
    filters: {
      status?: EnquiryStatus;
      listingId?: string;
      search?: string;
      page: number;
      limit: number;
    },
  ) {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('enquiries.view')) {
          throw forbidden('Missing permission: enquiries.view');
        }

        const where: Prisma.MarketplaceEnquiryWhereInput = {
          organizationId,
          ...(filters.status ? { status: filters.status } : {}),
          ...(filters.listingId ? { listingId: filters.listingId } : {}),
          ...(filters.search
            ? {
                OR: [
                  { visitorName: { contains: filters.search, mode: 'insensitive' } },
                  { visitorEmail: { contains: filters.search, mode: 'insensitive' } },
                  { visitorPhone: { contains: filters.search, mode: 'insensitive' } },
                  { enquiryCode: { contains: filters.search, mode: 'insensitive' } },
                ],
              }
            : {}),
        };

        const skip = (filters.page - 1) * filters.limit;
        const [rows, total, allRows] = await Promise.all([
          tx.marketplaceEnquiry.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            skip,
            take: filters.limit,
            include: { listing: { select: { title: true, fullSlug: true } } },
          }),
          tx.marketplaceEnquiry.count({ where }),
          tx.marketplaceEnquiry.groupBy({
            by: ['status'],
            where: { organizationId },
            _count: { id: true },
          }),
        ]);

        const summary: Record<EnquiryStatus, number> & { total: number } = {
          new: 0,
          contacted: 0,
          visit_scheduled: 0,
          interested: 0,
          converted: 0,
          not_interested: 0,
          closed: 0,
          total: 0,
        };
        for (const r of allRows) {
          const st = r.status as EnquiryStatus;
          if (st in summary) {
            summary[st] = r._count.id;
            summary.total += r._count.id;
          }
        }

        const items: MarketplaceEnquiryData[] = rows.map((e) => ({
          id: e.id,
          organizationId: e.organizationId,
          listingId: e.listingId,
          listingTitle: e.listing.title,
          listingSlug: e.listing.fullSlug,
          propertyId: e.propertyId,
          enquiryCode: e.enquiryCode,
          visitorName: e.visitorName,
          visitorEmail: e.visitorEmail,
          visitorPhone: e.visitorPhone,
          preferredMoveInDate: e.preferredMoveInDate?.toISOString().slice(0, 10) ?? null,
          preferredRoomType: e.preferredRoomType as MarketplaceEnquiryData['preferredRoomType'],
          occupantsCount: e.occupantsCount,
          message: e.message,
          status: e.status as EnquiryStatus,
          followUpNotes: e.followUpNotes,
          handledByUserId: e.handledByUserId,
          lastContactedAt: e.lastContactedAt?.toISOString() ?? null,
          sourceLocale: e.sourceLocale as SupportedLocale,
          createdAt: e.createdAt.toISOString(),
          updatedAt: e.updatedAt.toISOString(),
        }));

        return {
          items,
          summary,
          page: filters.page,
          limit: filters.limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / filters.limit)),
        };
      },
    );
  }

  async updateOwnerEnquiry(
    userId: string,
    organizationId: string,
    enquiryId: string,
    input: UpdateMarketplaceEnquiryInput,
    meta: RequestMetadata,
  ): Promise<MarketplaceEnquiryData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('enquiries.manage')) {
          throw forbidden('Missing permission: enquiries.manage');
        }

        const existing = await tx.marketplaceEnquiry.findFirst({
          where: { id: enquiryId, organizationId },
        });
        if (!existing) throw notFound('Enquiry was not found');

        const updated = await tx.marketplaceEnquiry.update({
          where: { id: existing.id },
          data: {
            ...(input.status !== undefined ? { status: input.status } : {}),
            ...(input.followUpNotes !== undefined ? { followUpNotes: input.followUpNotes } : {}),
            handledByUserId: userId,
            ...(input.status && input.status !== 'new' ? { lastContactedAt: new Date() } : {}),
          },
          include: { listing: { select: { title: true, fullSlug: true } } },
        });

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId,
          action: 'MARKETPLACE_ENQUIRY_UPDATED',
          targetType: 'marketplace_enquiry',
          targetId: updated.id,
          ipAddress: meta.ipAddress,
          metadata: { previousStatus: existing.status, newStatus: updated.status },
        });

        return {
          id: updated.id,
          organizationId: updated.organizationId,
          listingId: updated.listingId,
          listingTitle: updated.listing.title,
          listingSlug: updated.listing.fullSlug,
          propertyId: updated.propertyId,
          enquiryCode: updated.enquiryCode,
          visitorName: updated.visitorName,
          visitorEmail: updated.visitorEmail,
          visitorPhone: updated.visitorPhone,
          preferredMoveInDate: updated.preferredMoveInDate?.toISOString().slice(0, 10) ?? null,
          preferredRoomType:
            updated.preferredRoomType as MarketplaceEnquiryData['preferredRoomType'],
          occupantsCount: updated.occupantsCount,
          message: updated.message,
          status: updated.status as EnquiryStatus,
          followUpNotes: updated.followUpNotes,
          handledByUserId: updated.handledByUserId,
          lastContactedAt: updated.lastContactedAt?.toISOString() ?? null,
          sourceLocale: updated.sourceLocale as SupportedLocale,
          createdAt: updated.createdAt.toISOString(),
          updatedAt: updated.updatedAt.toISOString(),
        };
      },
    );
  }

  async getOwnerAnalytics(
    userId: string,
    organizationId: string,
  ): Promise<MarketplaceOwnerAnalyticsData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('marketplace.view')) {
          throw forbidden('Missing permission: marketplace.view');
        }

        const [listings, enquiriesCount, convertedCount, dailyRows] = await Promise.all([
          tx.pgListing.findMany({
            where: { organizationId },
            orderBy: { viewCount: 'desc' },
          }),
          tx.marketplaceEnquiry.count({ where: { organizationId } }),
          tx.marketplaceEnquiry.count({ where: { organizationId, status: 'converted' } }),
          tx.pgListingViewEvent.groupBy({
            by: ['viewDate'],
            where: { organizationId },
            _sum: { viewCount: true },
            orderBy: { viewDate: 'asc' },
            take: 30,
          }),
        ]);

        const totalViews = listings.reduce((acc, l) => acc + l.viewCount, 0);
        return {
          totalListings: listings.length,
          publishedListings: listings.filter((l) => l.status === 'published').length,
          pendingReviewListings: listings.filter((l) => l.status === 'pending_review').length,
          totalViews,
          totalEnquiries: enquiriesCount,
          convertedEnquiries: convertedCount,
          conversionRatePct:
            enquiriesCount > 0 ? Math.round((convertedCount / enquiriesCount) * 1000) / 10 : 0,
          topListings: listings.map((l) => ({
            id: l.id,
            title: l.title,
            fullSlug: l.fullSlug,
            status: l.status as PgListingStatus,
            viewCount: l.viewCount,
            enquiryCount: l.enquiryCount,
            availableBeds: l.availableBeds,
            averageRating: Number(l.averageRating),
          })),
          dailyViews: dailyRows.map((d) => ({
            date: d.viewDate.toISOString().slice(0, 10),
            views: d._sum.viewCount ?? 0,
          })),
        };
      },
    );
  }

  // =========================================================================
  // Verified Tenant Reviews & Owner Responses
  // =========================================================================

  private async recalculateListingRating(tx: DbClient, listingId: string): Promise<void> {
    const publishedReviews = await tx.pgListingReview.findMany({
      where: { listingId, status: 'published' },
      select: { rating: true },
    });
    const count = publishedReviews.length;
    const avg =
      count > 0
        ? Math.round((publishedReviews.reduce((s, r) => s + r.rating, 0) / count) * 100) / 100
        : 0;

    await tx.pgListing.update({
      where: { id: listingId },
      data: { reviewCount: count, averageRating: avg },
    });
  }

  async getReviewEligibility(userId: string, listingId: string): Promise<ReviewEligibilityPayload> {
    return withSystemAuthContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      async (tx) => {
        const listing = await tx.pgListing.findFirst({
          where: { id: listingId, status: 'published' },
          select: { id: true, organizationId: true, propertyId: true },
        });
        if (!listing) throw notFound('Published listing was not found');

        const user = await tx.user.findUnique({
          where: { id: userId },
          select: { id: true, normalizedEmail: true, fullName: true },
        });
        if (!user) return { eligible: false, reason: 'Account not found', existingReview: null };

        // Owners/managers of the property cannot submit fake reviews
        const staffMembership = await tx.organizationMembership.findFirst({
          where: {
            organizationId: listing.organizationId,
            userId: user.id,
            status: 'active',
          },
          include: { role: { select: { name: true } } },
        });
        if (staffMembership && staffMembership.role.name !== 'TENANT') {
          return {
            eligible: false,
            reason: 'PG owners and staff cannot review their own property',
            existingReview: null,
          };
        }

        const stayTenant = await tx.tenant.findFirst({
          where: {
            organizationId: listing.organizationId,
            normalizedEmail: user.normalizedEmail,
            bedAllocations: {
              some: {
                propertyId: listing.propertyId,
                status: { in: ['checked_in', 'checked_out', 'transferred'] },
              },
            },
          },
          select: { id: true },
        });

        const existingReviewRow = await tx.pgListingReview.findFirst({
          where: { listingId: listing.id, authorUserId: user.id },
        });

        if (!stayTenant) {
          return {
            eligible: false,
            reason: 'Only verified tenants who have checked into this PG can submit reviews',
            existingReview: existingReviewRow ? this.mapReview(existingReviewRow) : null,
          };
        }

        return {
          eligible: true,
          existingReview: existingReviewRow ? this.mapReview(existingReviewRow) : null,
        };
      },
      userId,
    );
  }

  async createListingReview(
    userId: string,
    listingId: string,
    input: CreateListingReviewInput,
    meta: RequestMetadata,
  ): Promise<PgListingReviewData> {
    return withSystemAuthContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      async (tx) => {
        const listing = await tx.pgListing.findFirst({
          where: { id: listingId, status: 'published' },
          select: { id: true, organizationId: true, propertyId: true, title: true },
        });
        if (!listing) throw notFound('Published PG listing was not found');

        const user = await tx.user.findUnique({
          where: { id: userId },
          select: { id: true, normalizedEmail: true, fullName: true },
        });
        if (!user) throw forbidden('Account not found');

        const staffMembership = await tx.organizationMembership.findFirst({
          where: { organizationId: listing.organizationId, userId, status: 'active' },
          include: { role: { select: { name: true } } },
        });
        if (staffMembership && staffMembership.role.name !== 'TENANT') {
          throw forbidden('PG owners and staff cannot post tenant reviews for this property');
        }

        const verifiedTenant = await tx.tenant.findFirst({
          where: {
            organizationId: listing.organizationId,
            normalizedEmail: user.normalizedEmail,
            bedAllocations: {
              some: {
                propertyId: listing.propertyId,
                status: { in: ['checked_in', 'checked_out', 'transferred'] },
              },
            },
          },
          select: { id: true, fullName: true },
        });
        if (!verifiedTenant) {
          throw forbidden('Only verified PG residents with stay history can write a review');
        }

        const existing = await tx.pgListingReview.findFirst({
          where: {
            listingId: listing.id,
            OR: [{ tenantId: verifiedTenant.id }, { authorUserId: userId }],
          },
        });
        if (existing) {
          throw conflict('REVIEW_ALREADY_EXISTS', 'You have already reviewed this PG listing');
        }

        const created = await tx.pgListingReview.create({
          data: {
            organizationId: listing.organizationId,
            listingId: listing.id,
            propertyId: listing.propertyId,
            tenantId: verifiedTenant.id,
            authorUserId: userId,
            reviewerName: verifiedTenant.fullName || user.fullName,
            rating: input.rating,
            title: input.title.trim(),
            commentText: input.commentText.trim(),
            isVerifiedStay: true,
            status: 'pending_moderation',
          },
          include: { listing: { select: { title: true } } },
        });

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId: listing.organizationId,
          action: 'MARKETPLACE_REVIEW_SUBMITTED',
          targetType: 'pg_listing_review',
          targetId: created.id,
          ipAddress: meta.ipAddress,
          metadata: { listingId: listing.id, rating: created.rating },
        });

        return this.mapReview(created);
      },
      userId,
    );
  }

  async updateListingReview(
    userId: string,
    reviewId: string,
    input: UpdateListingReviewInput,
  ): Promise<PgListingReviewData> {
    return withSystemAuthContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      async (tx) => {
        const existing = await tx.pgListingReview.findFirst({
          where: { id: reviewId, authorUserId: userId },
        });
        if (!existing) throw notFound('Review was not found for your account');
        if (existing.editCount >= 3) {
          throw conflict('MAX_EDITS_EXCEEDED', 'Maximum review edit limit reached');
        }

        const updated = await tx.pgListingReview.update({
          where: { id: existing.id },
          data: {
            ...(input.rating !== undefined ? { rating: input.rating } : {}),
            ...(input.title !== undefined ? { title: input.title.trim() } : {}),
            ...(input.commentText !== undefined ? { commentText: input.commentText.trim() } : {}),
            editCount: { increment: 1 },
            status: 'pending_moderation',
          },
          include: { listing: { select: { title: true } } },
        });

        await this.recalculateListingRating(tx, existing.listingId);
        return this.mapReview(updated);
      },
      userId,
    );
  }

  async replyToReview(
    userId: string,
    organizationId: string,
    reviewId: string,
    ownerResponse: string,
  ): Promise<PgListingReviewData> {
    if (ownerResponse.trim().length < 2) {
      throw badRequest('Owner response cannot be empty');
    }
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('marketplace.manage')) {
          throw forbidden('Missing permission: marketplace.manage');
        }
        const existing = await tx.pgListingReview.findFirst({
          where: { id: reviewId, organizationId },
        });
        if (!existing) throw notFound('Review was not found');

        const updated = await tx.pgListingReview.update({
          where: { id: existing.id },
          data: {
            ownerResponse: ownerResponse.trim(),
            ownerRespondedAt: new Date(),
          },
          include: { listing: { select: { title: true } } },
        });
        return this.mapReview(updated);
      },
    );
  }

  async reportReview(
    reviewId: string,
    reason: string,
    reporterUserId?: string,
  ): Promise<{ reported: boolean }> {
    if (reason.trim().length < 5) {
      throw badRequest('Please enter a clear reason (at least 5 characters)');
    }
    return withSystemAuthContext(this.prisma, this.env.DB_APP_ROLE, async (tx) => {
      const existing = await tx.pgListingReview.findUnique({ where: { id: reviewId } });
      if (!existing) throw notFound('Review was not found');

      await tx.pgReviewReport.create({
        data: {
          organizationId: existing.organizationId,
          reviewId: existing.id,
          reportedByUserId: reporterUserId ?? null,
          reason: reason.trim(),
          status: 'open',
        },
      });

      const nextCount = existing.reportCount + 1;
      await tx.pgListingReview.update({
        where: { id: existing.id },
        data: {
          reportCount: nextCount,
          ...(nextCount >= 3 ? { status: 'flagged' } : {}),
        },
      });

      return { reported: true };
    });
  }

  // =========================================================================
  // Owner Referral System
  // =========================================================================

  async listReferrals(
    userId: string,
    organizationId: string,
  ): Promise<{ referralCode: string; referrals: OwnerReferralData[] }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('referrals.manage')) {
          throw forbidden('Missing permission: referrals.manage');
        }

        const existingRows = await tx.ownerReferral.findMany({
          where: { referrerOrganizationId: organizationId },
          orderBy: { createdAt: 'desc' },
        });

        const org = await tx.organization.findUniqueOrThrow({
          where: { id: organizationId },
          select: { slug: true },
        });
        const orgCode =
          existingRows[0]?.referralCode ??
          `RMH-${
            org.slug
              .replace(/[^a-z0-9]/gi, '')
              .slice(0, 6)
              .toUpperCase() || 'OWNER'
          }`;

        return {
          referralCode: orgCode,
          referrals: existingRows.map((r) => ({
            id: r.id,
            referralCode: r.referralCode,
            referredName: r.referredName,
            referredEmail: r.referredEmail,
            referredPhone: r.referredPhone,
            status: r.status as OwnerReferralData['status'],
            completedAt: r.completedAt?.toISOString() ?? null,
            createdAt: r.createdAt.toISOString(),
          })),
        };
      },
    );
  }

  async createReferral(
    userId: string,
    organizationId: string,
    input: CreateOwnerReferralInput,
  ): Promise<OwnerReferralData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('referrals.manage')) {
          throw forbidden('Missing permission: referrals.manage');
        }

        const org = await tx.organization.findUniqueOrThrow({
          where: { id: organizationId },
          select: { slug: true },
        });
        const code = `RMH-${
          org.slug
            .replace(/[^a-z0-9]/gi, '')
            .slice(0, 6)
            .toUpperCase() || 'OWNER'
        }`;
        const normalizedEmail = input.referredEmail.trim().toLowerCase();

        const clash = await tx.ownerReferral.findFirst({
          where: { referralCode: code, referredEmail: normalizedEmail },
        });
        if (clash) {
          throw conflict('REFERRAL_EXISTS', 'An invitation has already been sent to this email');
        }

        const created = await tx.ownerReferral.create({
          data: {
            referrerOrganizationId: organizationId,
            referrerUserId: userId,
            referralCode: code,
            referredName: input.referredName.trim(),
            referredEmail: normalizedEmail,
            referredPhone: input.referredPhone ?? null,
            status: 'invited',
          },
        });

        return {
          id: created.id,
          referralCode: created.referralCode,
          referredName: created.referredName,
          referredEmail: created.referredEmail,
          referredPhone: created.referredPhone,
          status: created.status as OwnerReferralData['status'],
          completedAt: created.completedAt?.toISOString() ?? null,
          createdAt: created.createdAt.toISOString(),
        };
      },
    );
  }

  // =========================================================================
  // Platform Admin Marketplace Moderation & Growth Analytics
  // =========================================================================

  private async assertAdminPermission(userId: string, organizationId: string): Promise<void> {
    await withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('marketplace.admin')) {
          throw forbidden('Marketplace Admin permission required');
        }
      },
    );
  }

  async listAdminListings(
    userId: string,
    organizationId: string,
    filters: { status?: PgListingStatus; city?: string; page: number; limit: number },
  ) {
    await this.assertAdminPermission(userId, organizationId);

    return withSystemAuthContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      async (tx) => {
        const where: Prisma.PgListingWhereInput = {
          ...(filters.status ? { status: filters.status } : {}),
          ...(filters.city ? { citySlug: slugifySegment(filters.city) } : {}),
        };
        const skip = (filters.page - 1) * filters.limit;
        const [rows, total] = await Promise.all([
          tx.pgListing.findMany({
            where,
            orderBy: { updatedAt: 'desc' },
            skip,
            take: filters.limit,
            include: {
              property: { select: { propertyName: true } },
              photos: { orderBy: [{ isCover: 'desc' }, { sortOrder: 'asc' }], take: 1 },
            },
          }),
          tx.pgListing.count({ where }),
        ]);

        return {
          items: rows.map((r) => this.mapOwnerListing(r)),
          page: filters.page,
          limit: filters.limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / filters.limit)),
        };
      },
      userId,
    );
  }

  async moderateListing(
    userId: string,
    organizationId: string,
    listingId: string,
    input: ModerateListingInput,
    meta: RequestMetadata,
  ): Promise<OwnerPgListingData> {
    await this.assertAdminPermission(userId, organizationId);

    return withSystemAuthContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      async (tx) => {
        const existing = await tx.pgListing.findUnique({ where: { id: listingId } });
        if (!existing) throw notFound('PG listing was not found');

        let nextStatus: PgListingStatus = existing.status as PgListingStatus;
        if (input.action === 'approve' || input.action === 'reinstate') {
          nextStatus = 'published';
        } else if (input.action === 'reject') {
          nextStatus = 'rejected';
        } else if (input.action === 'suspend') {
          nextStatus = 'suspended';
        }

        const updated = await tx.pgListing.update({
          where: { id: existing.id },
          data: {
            status: nextStatus,
            moderationReason: input.reason ?? null,
            moderatedByUserId: userId,
            moderatedAt: new Date(),
            ...(nextStatus === 'published' && !existing.publishedAt
              ? { publishedAt: new Date() }
              : {}),
          },
          include: {
            property: { select: { propertyName: true } },
            photos: { orderBy: [{ isCover: 'desc' }, { sortOrder: 'asc' }] },
          },
        });

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId: existing.organizationId,
          action: `ADMIN_LISTING_${input.action.toUpperCase()}`,
          targetType: 'pg_listing',
          targetId: existing.id,
          ipAddress: meta.ipAddress,
          metadata: {
            previousStatus: existing.status,
            newStatus: nextStatus,
            reason: input.reason,
          },
        });

        return this.mapOwnerListing(updated);
      },
      userId,
    );
  }

  async listAdminReviews(
    userId: string,
    organizationId: string,
    filters: { status?: ListingReviewStatus; page: number; limit: number },
  ) {
    await this.assertAdminPermission(userId, organizationId);

    return withSystemAuthContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      async (tx) => {
        const where: Prisma.PgListingReviewWhereInput = filters.status
          ? { status: filters.status }
          : {};
        const skip = (filters.page - 1) * filters.limit;
        const [rows, total] = await Promise.all([
          tx.pgListingReview.findMany({
            where,
            orderBy: { createdAt: 'desc' },
            skip,
            take: filters.limit,
            include: { listing: { select: { title: true } } },
          }),
          tx.pgListingReview.count({ where }),
        ]);

        return {
          items: rows.map((r) => this.mapReview(r)),
          page: filters.page,
          limit: filters.limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / filters.limit)),
        };
      },
      userId,
    );
  }

  async moderateReview(
    userId: string,
    organizationId: string,
    reviewId: string,
    input: ModerateReviewInput,
    meta: RequestMetadata,
  ): Promise<PgListingReviewData> {
    await this.assertAdminPermission(userId, organizationId);

    return withSystemAuthContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      async (tx) => {
        const existing = await tx.pgListingReview.findUnique({ where: { id: reviewId } });
        if (!existing) throw notFound('Review was not found');

        const nextStatus: ListingReviewStatus =
          input.action === 'approve'
            ? 'published'
            : input.action === 'reject'
              ? 'rejected'
              : 'flagged';

        const updated = await tx.pgListingReview.update({
          where: { id: existing.id },
          data: {
            status: nextStatus,
            moderationNote: input.note ?? null,
            moderatedByUserId: userId,
            moderatedAt: new Date(),
          },
          include: { listing: { select: { title: true } } },
        });

        await this.recalculateListingRating(tx, existing.listingId);

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId: existing.organizationId,
          action: `ADMIN_REVIEW_${input.action.toUpperCase()}`,
          targetType: 'pg_listing_review',
          targetId: existing.id,
          ipAddress: meta.ipAddress,
          metadata: { previousStatus: existing.status, newStatus: nextStatus },
        });

        return this.mapReview(updated);
      },
      userId,
    );
  }

  async listAdminListingReports(
    userId: string,
    organizationId: string,
  ): Promise<PgListingReportItem[]> {
    await this.assertAdminPermission(userId, organizationId);

    return withSystemAuthContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      async (tx) => {
        const rows = await tx.pgListingReport.findMany({
          orderBy: { createdAt: 'desc' },
          take: 100,
          include: { listing: { select: { title: true, fullSlug: true } } },
        });
        return rows.map((r) => ({
          id: r.id,
          listingId: r.listingId,
          listingTitle: r.listing.title,
          listingFullSlug: r.listing.fullSlug,
          reporterName: r.reporterName,
          reporterEmail: r.reporterEmail,
          reason: r.reason,
          status: r.status as PgListingReportItem['status'],
          resolutionNote: r.resolutionNote,
          createdAt: r.createdAt.toISOString(),
        }));
      },
      userId,
    );
  }

  async resolveAdminListingReport(
    userId: string,
    organizationId: string,
    reportId: string,
    status: 'reviewed' | 'dismissed',
    resolutionNote?: string,
  ): Promise<{ resolved: boolean }> {
    await this.assertAdminPermission(userId, organizationId);

    return withSystemAuthContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      async (tx) => {
        const report = await tx.pgListingReport.findUnique({ where: { id: reportId } });
        if (!report) throw notFound('Listing report was not found');
        await tx.pgListingReport.update({
          where: { id: report.id },
          data: {
            status,
            resolutionNote: resolutionNote ?? null,
            resolvedByUserId: userId,
          },
        });
        return { resolved: true };
      },
      userId,
    );
  }

  async createAdminMarketplaceLocation(
    userId: string,
    organizationId: string,
    input: CreateMarketplaceLocationInput,
  ): Promise<MarketplaceLocationData> {
    await this.assertAdminPermission(userId, organizationId);

    return withSystemAuthContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      async (tx) => {
        const stateSlug = slugifySegment(input.stateName);
        const citySlug = slugifySegment(input.cityName);
        const localitySlug = input.localityName ? slugifySegment(input.localityName) : null;

        const created = await tx.marketplaceLocation.create({
          data: {
            stateName: input.stateName.trim(),
            stateSlug,
            cityName: input.cityName.trim(),
            citySlug,
            localityName: input.localityName?.trim() || null,
            localitySlug,
            landmarkName: input.landmarkName?.trim() || null,
            landmarkType: input.landmarkType ?? 'hub',
            seoTitle: input.seoTitle ?? null,
            seoDescription: input.seoDescription ?? null,
            isActive: true,
          },
        });

        return {
          id: created.id,
          stateName: created.stateName,
          stateSlug: created.stateSlug,
          cityName: created.cityName,
          citySlug: created.citySlug,
          localityName: created.localityName,
          localitySlug: created.localitySlug,
          landmarkName: created.landmarkName,
          landmarkType: created.landmarkType as MarketplaceLocationData['landmarkType'],
          seoTitle: created.seoTitle,
          seoDescription: created.seoDescription,
          listingCount: 0,
        };
      },
      userId,
    );
  }

  async getAdminAnalytics(
    userId: string,
    organizationId: string,
  ): Promise<MarketplaceAdminAnalyticsData> {
    await this.assertAdminPermission(userId, organizationId);

    return withSystemAuthContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      async (tx) => {
        const [
          publishedCount,
          pendingCount,
          suspendedCount,
          ownersCount,
          enquiriesCount,
          openReportsCount,
          pendingReviewsCount,
          publishedListings,
        ] = await Promise.all([
          tx.pgListing.count({ where: { status: 'published' } }),
          tx.pgListing.count({ where: { status: 'pending_review' } }),
          tx.pgListing.count({ where: { status: 'suspended' } }),
          tx.organization.count({ where: { status: 'active' } }),
          tx.marketplaceEnquiry.count(),
          tx.pgListingReport.count({ where: { status: 'open' } }),
          tx.pgListingReview.count({ where: { status: 'pending_moderation' } }),
          tx.pgListing.findMany({
            where: { status: 'published' },
            select: {
              city: true,
              state: true,
              citySlug: true,
              stateSlug: true,
              availableBeds: true,
              viewCount: true,
            },
          }),
        ]);

        let totalPublicViews = 0;
        const cityMap = new Map<
          string,
          {
            city: string;
            state: string;
            citySlug: string;
            stateSlug: string;
            publishedCount: number;
            totalAvailableBeds: number;
          }
        >();

        for (const l of publishedListings) {
          totalPublicViews += l.viewCount;
          const key = `${l.stateSlug}:${l.citySlug}`;
          const item = cityMap.get(key) ?? {
            city: l.city,
            state: l.state,
            citySlug: l.citySlug,
            stateSlug: l.stateSlug,
            publishedCount: 0,
            totalAvailableBeds: 0,
          };
          item.publishedCount += 1;
          item.totalAvailableBeds += l.availableBeds;
          cityMap.set(key, item);
        }

        return {
          totalPublishedListings: publishedCount,
          pendingReviewListings: pendingCount,
          suspendedListings: suspendedCount,
          totalRegisteredOwners: ownersCount,
          totalPublicViews,
          totalEnquiries: enquiriesCount,
          openListingReports: openReportsCount,
          pendingModerationReviews: pendingReviewsCount,
          cityDistribution: Array.from(cityMap.values()),
        };
      },
      userId,
    );
  }
}
