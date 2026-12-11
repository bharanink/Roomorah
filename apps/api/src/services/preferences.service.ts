import { Prisma, type OrganizationPreferences, type PrismaClient } from '@prisma/client';
import type {
  OrganizationPreferencesData,
  UpsertOrganizationPreferencesInput,
} from '@roomorah/shared-types';
import type { AppEnv } from '../config/env.js';
import { forbidden } from '../lib/errors.js';
import { withTenantContext } from '../lib/prisma.js';
import { writeAuditLog } from './audit.service.js';
import type { RequestMetadata } from './auth.service.js';
import { loadActiveMembershipContext } from './rbac.service.js';

export function mapOrganizationPreferences(
  row: OrganizationPreferences,
): OrganizationPreferencesData {
  return {
    id: row.id,
    organizationId: row.organizationId,
    defaultCurrency: row.defaultCurrency as 'INR',
    billingFrequency: row.billingFrequency as 'monthly',
    rentDueDay: row.rentDueDay,
    gracePeriodDays: row.gracePeriodDays,
    lateFeeType: row.lateFeeType as OrganizationPreferencesData['lateFeeType'],
    lateFeeValue: row.lateFeeValue.toFixed(2),
    defaultSecurityDeposit: row.defaultSecurityDeposit.toFixed(2),
    paymentRemindersEnabled: row.paymentRemindersEnabled,
    receiptDisplayName: row.receiptDisplayName,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export class PreferencesService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly env: AppEnv,
  ) {}

  async getPreferences(
    userId: string,
    organizationId: string,
  ): Promise<OrganizationPreferencesData | null> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('organization_preferences.view')) {
          throw forbidden('Missing permission: organization_preferences.view');
        }

        const prefs = await tx.organizationPreferences.findUnique({
          where: { organizationId },
        });
        return prefs ? mapOrganizationPreferences(prefs) : null;
      },
    );
  }

  async upsertPreferences(
    userId: string,
    organizationId: string,
    input: UpsertOrganizationPreferencesInput,
    meta: RequestMetadata,
  ): Promise<OrganizationPreferencesData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('organization_preferences.manage')) {
          throw forbidden('Missing permission: organization_preferences.manage');
        }

        const lateFeeDecimal = new Prisma.Decimal(input.lateFeeValue);
        const depositDecimal = new Prisma.Decimal(input.defaultSecurityDeposit);

        const saved = await tx.organizationPreferences.upsert({
          where: { organizationId },
          update: {
            defaultCurrency: input.defaultCurrency,
            billingFrequency: input.billingFrequency,
            rentDueDay: input.rentDueDay,
            gracePeriodDays: input.gracePeriodDays,
            lateFeeType: input.lateFeeType,
            lateFeeValue: lateFeeDecimal,
            defaultSecurityDeposit: depositDecimal,
            paymentRemindersEnabled: input.paymentRemindersEnabled,
            receiptDisplayName: input.receiptDisplayName.trim(),
          },
          create: {
            organizationId,
            defaultCurrency: input.defaultCurrency,
            billingFrequency: input.billingFrequency,
            rentDueDay: input.rentDueDay,
            gracePeriodDays: input.gracePeriodDays,
            lateFeeType: input.lateFeeType,
            lateFeeValue: lateFeeDecimal,
            defaultSecurityDeposit: depositDecimal,
            paymentRemindersEnabled: input.paymentRemindersEnabled,
            receiptDisplayName: input.receiptDisplayName.trim(),
          },
        });

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId,
          action: 'ORGANIZATION_PREFERENCES_UPDATED',
          targetType: 'organization_preferences',
          targetId: saved.id,
          metadata: {
            rentDueDay: saved.rentDueDay,
            gracePeriodDays: saved.gracePeriodDays,
            lateFeeType: saved.lateFeeType,
            lateFeeValue: saved.lateFeeValue.toFixed(2),
            defaultSecurityDeposit: saved.defaultSecurityDeposit.toFixed(2),
          },
          ipAddress: meta.ipAddress,
        });

        return mapOrganizationPreferences(saved);
      },
    );
  }
}
