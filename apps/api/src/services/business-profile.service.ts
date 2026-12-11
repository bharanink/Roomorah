import type { BusinessProfile, PrismaClient } from '@prisma/client';
import type { BusinessProfileData, UpsertBusinessProfileInput } from '@roomorah/shared-types';
import type { AppEnv } from '../config/env.js';
import { conflict, forbidden, notFound } from '../lib/errors.js';
import { withTenantContext } from '../lib/prisma.js';
import {
  assertOrganizationLogoPath,
  buildOrganizationLogoPath,
  type LogoStorageAdapter,
  validateLogoFile,
} from '../lib/storage.js';
import { writeAuditLog } from './audit.service.js';
import type { RequestMetadata } from './auth.service.js';
import { loadActiveMembershipContext } from './rbac.service.js';

export function mapBusinessProfile(row: BusinessProfile): BusinessProfileData {
  return {
    id: row.id,
    organizationId: row.organizationId,
    businessName: row.businessName,
    displayName: row.displayName,
    businessType: row.businessType as BusinessProfileData['businessType'],
    logoPath: row.logoPath,
    logoMimeType: row.logoMimeType,
    logoSizeBytes: row.logoSizeBytes,
    hasLogo: Boolean(row.logoPath),
    primaryContactName: row.primaryContactName,
    contactEmail: row.contactEmail,
    contactPhone: row.contactPhone,
    alternatePhone: row.alternatePhone,
    website: row.website,
    addressLine1: row.addressLine1,
    addressLine2: row.addressLine2,
    city: row.city,
    district: row.district,
    state: row.state,
    postalCode: row.postalCode,
    country: row.country,
    description: row.description,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export class BusinessProfileService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly env: AppEnv,
    private readonly storage: LogoStorageAdapter,
  ) {}

  async getBusinessProfile(
    userId: string,
    organizationId: string,
  ): Promise<BusinessProfileData | null> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('business_profile.view')) {
          throw forbidden('Missing permission: business_profile.view');
        }

        const profile = await tx.businessProfile.findUnique({
          where: { organizationId },
        });
        return profile ? mapBusinessProfile(profile) : null;
      },
    );
  }

  async createBusinessProfile(
    userId: string,
    organizationId: string,
    input: UpsertBusinessProfileInput,
    meta: RequestMetadata,
  ): Promise<BusinessProfileData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('business_profile.manage')) {
          throw forbidden('Missing permission: business_profile.manage');
        }

        const existing = await tx.businessProfile.findUnique({
          where: { organizationId },
          select: { id: true },
        });
        if (existing) {
          throw conflict(
            'BUSINESS_PROFILE_EXISTS',
            'Business profile already exists for this organization',
          );
        }

        const created = await tx.businessProfile.create({
          data: {
            organizationId,
            businessName: input.businessName.trim(),
            displayName: input.displayName.trim(),
            businessType: input.businessType,
            primaryContactName: input.primaryContactName.trim(),
            contactEmail: input.contactEmail.trim(),
            contactPhone: input.contactPhone.trim(),
            alternatePhone: input.alternatePhone ?? null,
            website: input.website ?? null,
            addressLine1: input.addressLine1.trim(),
            addressLine2: input.addressLine2 ?? null,
            city: input.city.trim(),
            district: input.district.trim(),
            state: input.state.trim(),
            postalCode: input.postalCode.trim(),
            country: input.country.trim(),
            description: input.description ?? null,
          },
        });

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId,
          action: 'BUSINESS_PROFILE_CREATED',
          targetType: 'business_profile',
          targetId: created.id,
          metadata: { businessName: created.businessName, businessType: created.businessType },
          ipAddress: meta.ipAddress,
        });

        return mapBusinessProfile(created);
      },
    );
  }

  async updateBusinessProfile(
    userId: string,
    organizationId: string,
    input: Partial<UpsertBusinessProfileInput>,
    meta: RequestMetadata,
  ): Promise<BusinessProfileData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('business_profile.manage')) {
          throw forbidden('Missing permission: business_profile.manage');
        }

        const existing = await tx.businessProfile.findUnique({
          where: { organizationId },
        });
        if (!existing) {
          throw notFound('Business profile has not been created yet');
        }

        const updated = await tx.businessProfile.update({
          where: { organizationId },
          data: {
            ...(input.businessName !== undefined
              ? { businessName: input.businessName.trim() }
              : {}),
            ...(input.displayName !== undefined ? { displayName: input.displayName.trim() } : {}),
            ...(input.businessType !== undefined ? { businessType: input.businessType } : {}),
            ...(input.primaryContactName !== undefined
              ? { primaryContactName: input.primaryContactName.trim() }
              : {}),
            ...(input.contactEmail !== undefined
              ? { contactEmail: input.contactEmail.trim() }
              : {}),
            ...(input.contactPhone !== undefined
              ? { contactPhone: input.contactPhone.trim() }
              : {}),
            ...(input.alternatePhone !== undefined ? { alternatePhone: input.alternatePhone } : {}),
            ...(input.website !== undefined ? { website: input.website } : {}),
            ...(input.addressLine1 !== undefined
              ? { addressLine1: input.addressLine1.trim() }
              : {}),
            ...(input.addressLine2 !== undefined ? { addressLine2: input.addressLine2 } : {}),
            ...(input.city !== undefined ? { city: input.city.trim() } : {}),
            ...(input.district !== undefined ? { district: input.district.trim() } : {}),
            ...(input.state !== undefined ? { state: input.state.trim() } : {}),
            ...(input.postalCode !== undefined ? { postalCode: input.postalCode.trim() } : {}),
            ...(input.country !== undefined ? { country: input.country.trim() } : {}),
            ...(input.description !== undefined ? { description: input.description } : {}),
          },
        });

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId,
          action: 'BUSINESS_PROFILE_UPDATED',
          targetType: 'business_profile',
          targetId: updated.id,
          metadata: { businessName: updated.businessName, businessType: updated.businessType },
          ipAddress: meta.ipAddress,
        });

        return mapBusinessProfile(updated);
      },
    );
  }

  async uploadLogo(
    userId: string,
    organizationId: string,
    fileBuffer: Buffer,
    declaredMimeType: string | undefined,
    meta: RequestMetadata,
  ): Promise<BusinessProfileData> {
    const validated = validateLogoFile(fileBuffer, declaredMimeType);
    const nextObjectPath = buildOrganizationLogoPath(organizationId, validated.mimeType);

    // Pre-check permissions & existing profile before storing object
    const previous = await withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('business_profile.manage')) {
          throw forbidden('Missing permission: business_profile.manage');
        }

        const profile = await tx.businessProfile.findUnique({ where: { organizationId } });
        if (!profile) {
          throw notFound('Create a business profile before uploading a logo');
        }
        return profile;
      },
    );

    await this.storage.putObject(nextObjectPath, fileBuffer, validated.mimeType);

    const updated = await withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const row = await tx.businessProfile.update({
          where: { organizationId },
          data: {
            logoPath: nextObjectPath,
            logoMimeType: validated.mimeType,
            logoSizeBytes: validated.sizeBytes,
          },
        });

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId,
          action: previous.logoPath ? 'BUSINESS_LOGO_REPLACED' : 'BUSINESS_LOGO_UPLOADED',
          targetType: 'business_profile',
          targetId: row.id,
          metadata: { mimeType: validated.mimeType, sizeBytes: validated.sizeBytes },
          ipAddress: meta.ipAddress,
        });

        return mapBusinessProfile(row);
      },
    );

    if (previous.logoPath && previous.logoPath !== nextObjectPath) {
      await this.storage.deleteObject(previous.logoPath);
    }

    return updated;
  }

  async getLogoBytes(
    userId: string,
    organizationId: string,
  ): Promise<{ data: Buffer; mimeType: string }> {
    const profile = await withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('business_profile.view')) {
          throw forbidden('Missing permission: business_profile.view');
        }

        return tx.businessProfile.findUnique({ where: { organizationId } });
      },
    );

    if (!profile?.logoPath) {
      throw notFound('Business logo not found');
    }

    assertOrganizationLogoPath(organizationId, profile.logoPath);
    const stored = await this.storage.getObject(profile.logoPath);
    if (!stored) {
      throw notFound('Business logo file is unavailable');
    }
    return {
      data: stored.data,
      mimeType: profile.logoMimeType ?? stored.mimeType,
    };
  }

  async deleteLogo(
    userId: string,
    organizationId: string,
    meta: RequestMetadata,
  ): Promise<BusinessProfileData> {
    const { previousPath, updated } = await withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('business_profile.manage')) {
          throw forbidden('Missing permission: business_profile.manage');
        }

        const existing = await tx.businessProfile.findUnique({ where: { organizationId } });
        if (!existing) {
          throw notFound('Business profile not found');
        }

        const oldPath = existing.logoPath;
        const row = await tx.businessProfile.update({
          where: { organizationId },
          data: {
            logoPath: null,
            logoMimeType: null,
            logoSizeBytes: null,
          },
        });

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId,
          action: 'BUSINESS_LOGO_REMOVED',
          targetType: 'business_profile',
          targetId: row.id,
          ipAddress: meta.ipAddress,
        });

        return { previousPath: oldPath, updated: mapBusinessProfile(row) };
      },
    );

    if (previousPath) {
      assertOrganizationLogoPath(organizationId, previousPath);
      await this.storage.deleteObject(previousPath);
    }

    return updated;
  }
}
