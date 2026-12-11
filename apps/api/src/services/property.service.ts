import { Prisma, type PrismaClient, type Property, type PropertySettings } from '@prisma/client';
import type {
  CreatePropertyInput,
  PropertyData,
  PropertySettingsData,
  PropertyStatus,
  UpdatePropertyInput,
  UpsertPropertySettingsInput,
} from '@roomorah/shared-types';
import type { AppEnv } from '../config/env.js';
import { conflict, forbidden, notFound } from '../lib/errors.js';
import { withTenantContext } from '../lib/prisma.js';
import { writeAuditLog } from './audit.service.js';
import type { RequestMetadata } from './auth.service.js';
import { loadActiveMembershipContext } from './rbac.service.js';

export function mapProperty(row: Property): PropertyData {
  return {
    id: row.id,
    organizationId: row.organizationId,
    propertyName: row.propertyName,
    propertyCode: row.propertyCode,
    propertyType: row.propertyType as PropertyData['propertyType'],
    description: row.description,
    contactPerson: row.contactPerson,
    contactPhone: row.contactPhone,
    email: row.email,
    addressLine1: row.addressLine1,
    addressLine2: row.addressLine2,
    city: row.city,
    district: row.district,
    state: row.state,
    postalCode: row.postalCode,
    country: row.country,
    accommodationType: row.accommodationType as PropertyData['accommodationType'],
    status: row.status as PropertyData['status'],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function mapPropertySettings(row: PropertySettings): PropertySettingsData {
  return {
    id: row.id,
    organizationId: row.organizationId,
    propertyId: row.propertyId,
    checkInPolicy: row.checkInPolicy,
    checkOutPolicy: row.checkOutPolicy,
    receptionPhone: row.receptionPhone,
    emergencyContact: row.emergencyContact,
    visitorPolicy: row.visitorPolicy,
    foodAvailable: row.foodAvailable as PropertySettingsData['foodAvailable'],
    wifiAvailable: row.wifiAvailable,
    laundryAvailable: row.laundryAvailable,
    parkingAvailable: row.parkingAvailable,
    houseRules: row.houseRules,
    extraSettings: (row.extraSettings as Record<string, unknown>) ?? {},
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function isUniqueConstraintError(error: unknown): boolean {
  return error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002';
}

export class PropertyService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly env: AppEnv,
  ) {}

  async createProperty(
    userId: string,
    organizationId: string,
    input: CreatePropertyInput,
    meta: RequestMetadata,
  ): Promise<PropertyData> {
    try {
      return await withTenantContext(
        this.prisma,
        this.env.DB_APP_ROLE,
        { userId, organizationId },
        async (tx) => {
          const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
          if (!ctx.permissions.includes('properties.create')) {
            throw forbidden('Missing permission: properties.create');
          }

          const created = await tx.property.create({
            data: {
              organizationId,
              propertyName: input.propertyName.trim(),
              propertyCode: input.propertyCode.trim().toUpperCase(),
              propertyType: input.propertyType,
              description: input.description ?? null,
              contactPerson: input.contactPerson.trim(),
              contactPhone: input.contactPhone.trim(),
              email: input.email ?? null,
              addressLine1: input.addressLine1.trim(),
              addressLine2: input.addressLine2 ?? null,
              city: input.city.trim(),
              district: input.district.trim(),
              state: input.state.trim(),
              postalCode: input.postalCode.trim(),
              country: input.country.trim(),
              accommodationType: input.accommodationType,
              status: 'active',
            },
          });

          // Create initial operational defaults row linked via composite (organizationId, propertyId)
          await tx.propertySettings.create({
            data: {
              organizationId,
              propertyId: created.id,
            },
          });

          await writeAuditLog(tx, {
            actorUserId: userId,
            organizationId,
            action: 'PROPERTY_CREATED',
            targetType: 'property',
            targetId: created.id,
            metadata: {
              propertyName: created.propertyName,
              propertyCode: created.propertyCode,
            },
            ipAddress: meta.ipAddress,
          });

          return mapProperty(created);
        },
      );
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw conflict(
          'PROPERTY_CODE_EXISTS',
          'A property with this code already exists in your organization',
        );
      }
      throw error;
    }
  }

  async listProperties(
    userId: string,
    organizationId: string,
    filters: { search?: string; status?: PropertyStatus },
  ): Promise<readonly PropertyData[]> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('properties.view')) {
          throw forbidden('Missing permission: properties.view');
        }

        const search = filters.search?.trim();
        const rows = await tx.property.findMany({
          where: {
            organizationId,
            ...(filters.status ? { status: filters.status } : {}),
            ...(search
              ? {
                  OR: [
                    { propertyName: { contains: search, mode: 'insensitive' } },
                    { propertyCode: { contains: search, mode: 'insensitive' } },
                    { city: { contains: search, mode: 'insensitive' } },
                  ],
                }
              : {}),
          },
          orderBy: { createdAt: 'asc' },
        });

        return rows.map(mapProperty);
      },
    );
  }

  async getProperty(
    userId: string,
    organizationId: string,
    propertyId: string,
  ): Promise<PropertyData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('properties.view')) {
          throw forbidden('Missing permission: properties.view');
        }

        const property = await tx.property.findFirst({
          where: { id: propertyId, organizationId },
        });
        if (!property) {
          throw notFound('Property not found in this organization');
        }
        return mapProperty(property);
      },
    );
  }

  async updateProperty(
    userId: string,
    organizationId: string,
    propertyId: string,
    input: UpdatePropertyInput,
    meta: RequestMetadata,
  ): Promise<PropertyData> {
    try {
      return await withTenantContext(
        this.prisma,
        this.env.DB_APP_ROLE,
        { userId, organizationId },
        async (tx) => {
          const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
          if (!ctx.permissions.includes('properties.update')) {
            throw forbidden('Missing permission: properties.update');
          }

          const existing = await tx.property.findFirst({
            where: { id: propertyId, organizationId },
          });
          if (!existing) {
            throw notFound('Property not found in this organization');
          }

          const updated = await tx.property.update({
            where: { id: existing.id },
            data: {
              ...(input.propertyName !== undefined
                ? { propertyName: input.propertyName.trim() }
                : {}),
              ...(input.propertyCode !== undefined
                ? { propertyCode: input.propertyCode.trim().toUpperCase() }
                : {}),
              ...(input.propertyType !== undefined ? { propertyType: input.propertyType } : {}),
              ...(input.description !== undefined ? { description: input.description } : {}),
              ...(input.contactPerson !== undefined
                ? { contactPerson: input.contactPerson.trim() }
                : {}),
              ...(input.contactPhone !== undefined
                ? { contactPhone: input.contactPhone.trim() }
                : {}),
              ...(input.email !== undefined ? { email: input.email } : {}),
              ...(input.addressLine1 !== undefined
                ? { addressLine1: input.addressLine1.trim() }
                : {}),
              ...(input.addressLine2 !== undefined ? { addressLine2: input.addressLine2 } : {}),
              ...(input.city !== undefined ? { city: input.city.trim() } : {}),
              ...(input.district !== undefined ? { district: input.district.trim() } : {}),
              ...(input.state !== undefined ? { state: input.state.trim() } : {}),
              ...(input.postalCode !== undefined ? { postalCode: input.postalCode.trim() } : {}),
              ...(input.country !== undefined ? { country: input.country.trim() } : {}),
              ...(input.accommodationType !== undefined
                ? { accommodationType: input.accommodationType }
                : {}),
            },
          });

          await writeAuditLog(tx, {
            actorUserId: userId,
            organizationId,
            action: 'PROPERTY_UPDATED',
            targetType: 'property',
            targetId: updated.id,
            metadata: {
              propertyName: updated.propertyName,
              propertyCode: updated.propertyCode,
            },
            ipAddress: meta.ipAddress,
          });

          return mapProperty(updated);
        },
      );
    } catch (error) {
      if (isUniqueConstraintError(error)) {
        throw conflict(
          'PROPERTY_CODE_EXISTS',
          'A property with this code already exists in your organization',
        );
      }
      throw error;
    }
  }

  async updatePropertyStatus(
    userId: string,
    organizationId: string,
    propertyId: string,
    status: PropertyStatus,
    meta: RequestMetadata,
  ): Promise<PropertyData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('properties.deactivate')) {
          throw forbidden('Missing permission: properties.deactivate');
        }

        const existing = await tx.property.findFirst({
          where: { id: propertyId, organizationId },
        });
        if (!existing) {
          throw notFound('Property not found in this organization');
        }

        const updated = await tx.property.update({
          where: { id: existing.id },
          data: { status },
        });

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId,
          action:
            status === 'inactive'
              ? 'PROPERTY_DEACTIVATED'
              : status === 'active'
                ? 'PROPERTY_ACTIVATED'
                : 'PROPERTY_STATUS_UPDATED',
          targetType: 'property',
          targetId: updated.id,
          metadata: { previousStatus: existing.status, newStatus: updated.status },
          ipAddress: meta.ipAddress,
        });

        return mapProperty(updated);
      },
    );
  }

  async getPropertySettings(
    userId: string,
    organizationId: string,
    propertyId: string,
  ): Promise<PropertySettingsData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('property_settings.view')) {
          throw forbidden('Missing permission: property_settings.view');
        }

        const property = await tx.property.findFirst({
          where: { id: propertyId, organizationId },
          select: { id: true },
        });
        if (!property) {
          throw notFound('Property not found in this organization');
        }

        const existing = await tx.propertySettings.findUnique({
          where: { organizationId_propertyId: { organizationId, propertyId } },
        });
        if (existing) {
          return mapPropertySettings(existing);
        }

        const created = await tx.propertySettings.create({
          data: { organizationId, propertyId },
        });
        return mapPropertySettings(created);
      },
    );
  }

  async upsertPropertySettings(
    userId: string,
    organizationId: string,
    propertyId: string,
    input: UpsertPropertySettingsInput,
    meta: RequestMetadata,
  ): Promise<PropertySettingsData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('property_settings.manage')) {
          throw forbidden('Missing permission: property_settings.manage');
        }

        const property = await tx.property.findFirst({
          where: { id: propertyId, organizationId },
          select: { id: true },
        });
        if (!property) {
          throw notFound('Property not found in this organization');
        }

        const saved = await tx.propertySettings.upsert({
          where: { organizationId_propertyId: { organizationId, propertyId } },
          update: {
            checkInPolicy: input.checkInPolicy.trim(),
            checkOutPolicy: input.checkOutPolicy.trim(),
            receptionPhone: input.receptionPhone ?? null,
            emergencyContact: input.emergencyContact ?? null,
            visitorPolicy: input.visitorPolicy ?? null,
            foodAvailable: input.foodAvailable,
            wifiAvailable: input.wifiAvailable,
            laundryAvailable: input.laundryAvailable,
            parkingAvailable: input.parkingAvailable,
            houseRules: input.houseRules ?? null,
          },
          create: {
            organizationId,
            propertyId,
            checkInPolicy: input.checkInPolicy.trim(),
            checkOutPolicy: input.checkOutPolicy.trim(),
            receptionPhone: input.receptionPhone ?? null,
            emergencyContact: input.emergencyContact ?? null,
            visitorPolicy: input.visitorPolicy ?? null,
            foodAvailable: input.foodAvailable,
            wifiAvailable: input.wifiAvailable,
            laundryAvailable: input.laundryAvailable,
            parkingAvailable: input.parkingAvailable,
            houseRules: input.houseRules ?? null,
          },
        });

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId,
          action: 'PROPERTY_SETTINGS_UPDATED',
          targetType: 'property_settings',
          targetId: saved.id,
          metadata: { propertyId },
          ipAddress: meta.ipAddress,
        });

        return mapPropertySettings(saved);
      },
    );
  }
}
