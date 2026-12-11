import type { OnboardingProgress, PrismaClient } from '@prisma/client';
import type {
  OnboardingProgressData,
  OnboardingStatePayload,
  UpdateOnboardingProgressInput,
} from '@roomorah/shared-types';
import type { AppEnv } from '../config/env.js';
import { badRequest, forbidden } from '../lib/errors.js';
import { withTenantContext } from '../lib/prisma.js';
import { writeAuditLog } from './audit.service.js';
import type { RequestMetadata } from './auth.service.js';
import { mapBusinessProfile } from './business-profile.service.js';
import { mapOrganizationPreferences } from './preferences.service.js';
import { mapProperty, mapPropertySettings } from './property.service.js';
import { loadActiveMembershipContext } from './rbac.service.js';

export function mapOnboardingProgress(row: OnboardingProgress): OnboardingProgressData {
  return {
    id: row.id,
    organizationId: row.organizationId,
    currentStep: row.currentStep,
    completedSteps: row.completedSteps,
    isCompleted: row.isCompleted,
    completedAt: row.completedAt ? row.completedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export class OnboardingService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly env: AppEnv,
  ) {}

  async getOnboardingState(
    userId: string,
    organizationId: string,
  ): Promise<OnboardingStatePayload> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('onboarding.view')) {
          throw forbidden('Missing permission: onboarding.view');
        }

        let progress = await tx.onboardingProgress.findUnique({ where: { organizationId } });
        if (!progress) {
          progress = await tx.onboardingProgress.create({
            data: { organizationId, currentStep: 1, completedSteps: [] },
          });
        }

        const [businessProfile, properties, organizationPreferences] = await Promise.all([
          tx.businessProfile.findUnique({ where: { organizationId } }),
          tx.property.findMany({ where: { organizationId }, orderBy: { createdAt: 'asc' } }),
          tx.organizationPreferences.findUnique({ where: { organizationId } }),
        ]);

        const firstProperty = properties[0];
        const firstPropertySettings = firstProperty
          ? await tx.propertySettings.findUnique({
              where: {
                organizationId_propertyId: { organizationId, propertyId: firstProperty.id },
              },
            })
          : null;

        return {
          progress: mapOnboardingProgress(progress),
          businessProfile: businessProfile ? mapBusinessProfile(businessProfile) : null,
          properties: properties.map(mapProperty),
          firstPropertySettings: firstPropertySettings
            ? mapPropertySettings(firstPropertySettings)
            : null,
          organizationPreferences: organizationPreferences
            ? mapOrganizationPreferences(organizationPreferences)
            : null,
        };
      },
    );
  }

  async updateProgress(
    userId: string,
    organizationId: string,
    input: UpdateOnboardingProgressInput,
  ): Promise<OnboardingProgressData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('onboarding.manage')) {
          throw forbidden('Missing permission: onboarding.manage');
        }

        const uniqueSortedSteps = Array.from(new Set(input.completedSteps)).sort((a, b) => a - b);

        const existing = await tx.onboardingProgress.findUnique({ where: { organizationId } });
        const mergedSteps = existing
          ? Array.from(new Set([...existing.completedSteps, ...uniqueSortedSteps])).sort(
              (a, b) => a - b,
            )
          : uniqueSortedSteps;

        const saved = await tx.onboardingProgress.upsert({
          where: { organizationId },
          update: {
            currentStep: input.currentStep,
            completedSteps: mergedSteps,
          },
          create: {
            organizationId,
            currentStep: input.currentStep,
            completedSteps: mergedSteps,
          },
        });

        return mapOnboardingProgress(saved);
      },
    );
  }

  async completeOnboarding(
    userId: string,
    organizationId: string,
    meta: RequestMetadata,
  ): Promise<OnboardingProgressData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('onboarding.manage')) {
          throw forbidden('Missing permission: onboarding.manage');
        }

        const [businessProfile, propertyCount, preferences] = await Promise.all([
          tx.businessProfile.findUnique({ where: { organizationId }, select: { id: true } }),
          tx.property.count({ where: { organizationId } }),
          tx.organizationPreferences.findUnique({
            where: { organizationId },
            select: { id: true },
          }),
        ]);

        if (!businessProfile || propertyCount === 0 || !preferences) {
          throw badRequest(
            'Business profile, at least one PG property, and financial defaults must be configured before completing onboarding',
          );
        }

        const now = new Date();
        const saved = await tx.onboardingProgress.upsert({
          where: { organizationId },
          update: {
            currentStep: 6,
            completedSteps: [1, 2, 3, 4, 5, 6],
            isCompleted: true,
            completedAt: now,
          },
          create: {
            organizationId,
            currentStep: 6,
            completedSteps: [1, 2, 3, 4, 5, 6],
            isCompleted: true,
            completedAt: now,
          },
        });

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId,
          action: 'ONBOARDING_COMPLETED',
          targetType: 'onboarding_progress',
          targetId: saved.id,
          metadata: { propertyCount },
          ipAddress: meta.ipAddress,
        });

        return mapOnboardingProgress(saved);
      },
    );
  }
}
