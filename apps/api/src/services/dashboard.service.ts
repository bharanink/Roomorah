import type { Prisma, PrismaClient, Property, PropertySettings } from '@prisma/client';
import type {
  AccountingSummaryReportData,
  BillingReportsSummaryData,
  AccommodationGenderType,
  BusinessProfileData,
  ComplaintSummaryData,
  DashboardActivityItem,
  DashboardActivityPayload,
  DashboardAnalyticsData,
  DashboardFinancialSummary,
  DashboardNotificationItem,
  DashboardNotificationsPayload,
  DashboardOverviewPayload,
  DashboardPeriod,
  DashboardPreferenceData,
  DashboardPropertyDistributionData,
  DashboardPropertyOverviewItem,
  DashboardPropertySortField,
  FoodAvailability,
  KpiCardItem,
  NotificationCategory,
  NotificationSeverity,
  OnboardingProgressData,
  PaymentReportsSummaryData,
  PermissionKey,
  PropertyData,
  PropertyStatus,
  QuickActionKey,
  RoomAvailabilitySummary,
  SortDirection,
} from '@roomorah/shared-types';
import type { AppEnv } from '../config/env.js';
import { toPaise } from '../lib/billing-math.js';
import { forbidden, notFound } from '../lib/errors.js';
import { type DbClient, withTenantContext } from '../lib/prisma.js';
import { createRazorpayAdapter } from '../lib/razorpay.js';
import { createLogoStorageAdapter } from '../lib/storage.js';
import { mapBusinessProfile } from './business-profile.service.js';
import { mapOnboardingProgress } from './onboarding.service.js';
import { mapProperty, mapPropertySettings } from './property.service.js';
import { loadActiveMembershipContext } from './rbac.service.js';
import { computeLiveOccupancySummary } from './room-inventory.service.js';
import { computeLiveTenantSummary } from './tenant.service.js';
import { computeLiveAllocationSummary } from './allocation.service.js';
import { BillingService } from './billing.service.js';
import { ComplaintService } from './complaint.service.js';
import { ExpenseService } from './expense.service.js';
import { PaymentService } from './payment.service.js';
import { StaffService } from './staff.service.js';

export interface DashboardDateRangeInput {
  period: DashboardPeriod;
  fromDate?: string;
  toDate?: string;
}

export interface DashboardQueryInput extends DashboardDateRangeInput {
  propertyId?: string;
  search?: string;
}

export interface DashboardPropertiesFilterInput {
  propertyId?: string;
  search?: string;
  status?: PropertyStatus;
  sortBy: DashboardPropertySortField;
  sortOrder: SortDirection;
  page: number;
  limit: number;
}

export interface DashboardActivityFilterInput {
  propertyId?: string;
  action?: string;
  fromDate?: string;
  toDate?: string;
  page: number;
  limit: number;
}

const SENSITIVE_METADATA_KEYS = new Set([
  'token',
  'password',
  'passwordHash',
  'ipAddress',
  'secret',
  'csrfToken',
  'authorization',
]);

function subtractCalendarMonths(date: Date, months: number): Date {
  const result = new Date(date.getTime());
  const originalDay = result.getUTCDate();
  result.setUTCDate(1);
  result.setUTCMonth(result.getUTCMonth() - months);
  const daysInTargetMonth = new Date(
    Date.UTC(result.getUTCFullYear(), result.getUTCMonth() + 1, 0),
  ).getUTCDate();
  result.setUTCDate(Math.min(originalDay, daysInTargetMonth));
  return result;
}

export function resolveDashboardDateRange(input: DashboardDateRangeInput): {
  period: DashboardPeriod;
  from: Date;
  to: Date;
} {
  const now = new Date();
  if (input.period === 'custom' && input.fromDate && input.toDate) {
    const from = new Date(input.fromDate);
    const to = new Date(input.toDate);
    to.setUTCHours(23, 59, 59, 999);
    return { period: 'custom', from, to };
  }

  const to = new Date(now.getTime());
  let from: Date;
  switch (input.period) {
    case '7d':
      from = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      break;
    case '3m':
      from = subtractCalendarMonths(now, 3);
      break;
    case '6m':
      from = subtractCalendarMonths(now, 6);
      break;
    case '12m':
      from = subtractCalendarMonths(now, 12);
      break;
    case '30d':
    default:
      from = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
      break;
  }

  return { period: input.period, from, to };
}

function canViewFinancials(permissions: readonly PermissionKey[]): boolean {
  return (
    permissions.includes('organization_preferences.view') ||
    permissions.includes('reports.financial.view') ||
    permissions.includes('rent.view') ||
    permissions.includes('payments.view') ||
    permissions.includes('accounting.reports.view')
  );
}

function assertOwnerDashboardAccess(roleName: string, permissions: readonly PermissionKey[]): void {
  if (roleName === 'TENANT' || !permissions.includes('owner_dashboard.view')) {
    throw forbidden('Owner dashboard access is restricted for your role');
  }
}

function sanitizeActivityMetadata(
  raw: unknown,
  allowFinancial: boolean,
): Record<string, string | number | boolean | null> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return {};
  }

  const cleaned: Record<string, string | number | boolean | null> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (SENSITIVE_METADATA_KEYS.has(key)) continue;
    if (!allowFinancial && (key === 'lateFeeType' || key === 'billingFrequency')) continue;
    if (
      typeof value === 'string' ||
      typeof value === 'number' ||
      typeof value === 'boolean' ||
      value === null
    ) {
      cleaned[key] = value;
    }
  }
  return cleaned;
}

function buildDistribution(
  properties: readonly Pick<Property, 'status' | 'accommodationType' | 'city' | 'propertyType'>[],
): DashboardPropertyDistributionData {
  const totalProperties = properties.length;
  const pct = (count: number) =>
    totalProperties === 0 ? 0 : Math.round((count / totalProperties) * 1000) / 10;

  const tally = (values: readonly string[]) => {
    const counts = new Map<string, number>();
    for (const v of values) {
      counts.set(v, (counts.get(v) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([key, count]) => ({ key, count, percentage: pct(count) }));
  };

  const cityCounts = new Map<string, number>();
  for (const prop of properties) {
    const city = prop.city.trim() || 'Unspecified';
    cityCounts.set(city, (cityCounts.get(city) ?? 0) + 1);
  }

  return {
    totalProperties,
    byStatus: tally(properties.map((p) => p.status)),
    byAccommodationType: tally(properties.map((p) => p.accommodationType)),
    byCity: Array.from(cityCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([city, count]) => ({ city, count, percentage: pct(count) })),
    byPropertyType: tally(properties.map((p) => p.propertyType)),
  };
}

function computeCollectionPercentage(
  billingSummary: BillingReportsSummaryData | null,
  paymentSummary: PaymentReportsSummaryData | null,
): string | null {
  if (!billingSummary || !paymentSummary) return null;
  const billedPaise = toPaise(billingSummary.totalRentBilled);
  if (billedPaise <= 0) return '0.0';
  const netPaise = toPaise(paymentSummary.totalNetCollected);
  const pct = Math.min(100, Math.max(0, Math.round((netPaise / billedPaise) * 1000) / 10));
  return pct.toFixed(1);
}

function buildKpiItems(
  scopedProperties: readonly Pick<Property, 'status'>[],
  occupancySummary: RoomAvailabilitySummary | null,
  financialPermitted: boolean,
  billingSummary: BillingReportsSummaryData | null = null,
  paymentSummary: PaymentReportsSummaryData | null = null,
): readonly KpiCardItem[] {
  const collectionPct = computeCollectionPercentage(billingSummary, paymentSummary);
  const total = scopedProperties.length;
  const active = scopedProperties.filter((p) => p.status === 'active').length;
  const inactive = scopedProperties.filter((p) => p.status !== 'active').length;

  return [
    { key: 'total_properties', availability: 'available', value: total, unit: 'count' },
    { key: 'active_properties', availability: 'available', value: active, unit: 'count' },
    { key: 'inactive_properties', availability: 'available', value: inactive, unit: 'count' },
    {
      key: 'total_rooms',
      availability: occupancySummary ? 'available' : 'restricted',
      value: occupancySummary ? occupancySummary.totalRooms : null,
      unit: 'count',
    },
    {
      key: 'total_beds',
      availability: occupancySummary ? 'available' : 'restricted',
      value: occupancySummary ? occupancySummary.totalBeds : null,
      unit: 'count',
    },
    {
      key: 'occupied_beds',
      availability: occupancySummary ? 'available' : 'restricted',
      value: occupancySummary ? occupancySummary.occupiedBeds : null,
      unit: 'count',
    },
    {
      key: 'vacant_beds',
      availability: occupancySummary ? 'available' : 'restricted',
      value: occupancySummary ? occupancySummary.availableBeds : null,
      unit: 'count',
    },
    {
      key: 'occupancy_percentage',
      availability: occupancySummary ? 'available' : 'restricted',
      value: occupancySummary ? occupancySummary.occupancyPercentage : null,
      unit: 'percent',
    },
    {
      key: 'monthly_expected_rent',
      availability: financialPermitted ? 'available' : 'restricted',
      value: financialPermitted ? (billingSummary?.currentMonthBilled ?? '0.00') : null,
      unit: 'INR',
    },
    {
      key: 'rent_collected',
      availability: financialPermitted ? 'available' : 'restricted',
      value: financialPermitted ? (paymentSummary?.totalNetCollected ?? '0.00') : null,
      unit: 'INR',
    },
    {
      key: 'pending_rent',
      availability: financialPermitted ? 'available' : 'restricted',
      value: financialPermitted ? (billingSummary?.totalOutstanding ?? '0.00') : null,
      unit: 'INR',
    },
    {
      key: 'collection_percentage',
      availability: financialPermitted ? 'available' : 'restricted',
      value: financialPermitted ? (collectionPct ?? '0.0') : null,
      unit: 'percent',
    },
  ];
}

interface TargetAlertSpec {
  notificationKey: string;
  userId: string | null;
  propertyId: string | null;
  category: NotificationCategory;
  severity: NotificationSeverity;
  title: string;
  message: string;
  actionPath: string;
  metadata: Record<string, string | number | boolean | null>;
}

export class DashboardService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly env: AppEnv,
  ) {}

  private async resolveScopedProperty(
    tx: DbClient,
    organizationId: string,
    userId: string,
    requestedPropertyId?: string,
  ): Promise<{
    selectedPropertyId: string | null;
    selectedProperty: PropertyData | null;
    preference: DashboardPreferenceData | null;
  }> {
    const preferenceRow = await tx.dashboardPreference.findUnique({
      where: { organizationId_userId: { organizationId, userId } },
    });

    const targetPropertyId =
      requestedPropertyId !== undefined
        ? requestedPropertyId
        : (preferenceRow?.selectedPropertyId ?? null);

    let selectedProperty: PropertyData | null = null;
    if (targetPropertyId) {
      const prop = await tx.property.findFirst({
        where: { id: targetPropertyId, organizationId },
      });
      if (!prop) {
        if (requestedPropertyId) {
          throw notFound('Requested property was not found in the active organization');
        }
      } else {
        selectedProperty = mapProperty(prop);
      }
    }

    return {
      selectedPropertyId: selectedProperty?.id ?? null,
      selectedProperty,
      preference: preferenceRow
        ? {
            selectedPropertyId: preferenceRow.selectedPropertyId,
            defaultPeriod: preferenceRow.defaultPeriod as DashboardPeriod,
            updatedAt: preferenceRow.updatedAt.toISOString(),
          }
        : null,
    };
  }

  private async buildFinancialSummary(
    tx: DbClient,
    organizationId: string,
    permissions: readonly PermissionKey[],
    billingSummary?: BillingReportsSummaryData | null,
    paymentSummary?: PaymentReportsSummaryData | null,
    accountingSummary?: AccountingSummaryReportData | null,
  ): Promise<DashboardFinancialSummary> {
    if (!canViewFinancials(permissions)) {
      return {
        permitted: false,
        currency: 'INR',
        billingFrequency: null,
        rentDueDay: null,
        gracePeriodDays: null,
        lateFeeType: null,
        lateFeeValue: null,
        defaultSecurityDeposit: null,
        rentModuleAvailable: false,
        expenseModuleAvailable: false,
        expectedMonthlyRent: null,
        totalCollectedRent: null,
        outstandingRent: null,
        partialPayments: null,
        overdueRent: null,
        collectionPercentage: null,
        monthlyExpenseTotal: null,
        netOperatingBalance: null,
      };
    }

    const prefs = await tx.organizationPreferences.findUnique({
      where: { organizationId },
    });

    const collectionPct = computeCollectionPercentage(
      billingSummary ?? null,
      paymentSummary ?? null,
    );

    return {
      permitted: true,
      currency: 'INR',
      billingFrequency: (prefs?.billingFrequency as 'monthly') ?? null,
      rentDueDay: prefs?.rentDueDay ?? null,
      gracePeriodDays: prefs?.gracePeriodDays ?? null,
      lateFeeType: (prefs?.lateFeeType as DashboardFinancialSummary['lateFeeType']) ?? null,
      lateFeeValue: prefs ? prefs.lateFeeValue.toFixed(2) : null,
      defaultSecurityDeposit: prefs ? prefs.defaultSecurityDeposit.toFixed(2) : null,
      rentModuleAvailable: true,
      expenseModuleAvailable: true,
      expectedMonthlyRent: billingSummary?.currentMonthBilled ?? '0.00',
      totalCollectedRent: paymentSummary?.totalNetCollected ?? billingSummary?.paidAmount ?? '0.00',
      outstandingRent: billingSummary?.totalOutstanding ?? '0.00',
      partialPayments: paymentSummary?.partialPaymentsTotal ?? '0.00',
      overdueRent: billingSummary?.overdueAmount ?? '0.00',
      collectionPercentage: collectionPct ?? '0.0',
      monthlyExpenseTotal: accountingSummary?.thisMonthExpenses ?? '0.00',
      netOperatingBalance: accountingSummary?.netCashOperatingBalance ?? '0.00',
    };
  }

  private async syncAndFetchNotifications(
    tx: DbClient,
    organizationId: string,
    userId: string,
    permissions: readonly PermissionKey[],
    state?: {
      hasBusinessProfile: boolean;
      onboardingCompleted: boolean;
      properties: readonly Pick<Property, 'id' | 'propertyName' | 'propertyCode' | 'status'>[];
      emailVerified: boolean;
    },
  ): Promise<DashboardNotificationsPayload> {
    let resolvedState = state;
    if (!resolvedState) {
      const [bp, onb, props, usr] = await Promise.all([
        tx.businessProfile.findUnique({
          where: { organizationId },
          select: { id: true },
        }),
        tx.onboardingProgress.findUnique({
          where: { organizationId },
          select: { isCompleted: true },
        }),
        tx.property.findMany({
          where: { organizationId },
          select: { id: true, propertyName: true, propertyCode: true, status: true },
        }),
        tx.user.findUnique({
          where: { id: userId },
          select: { emailVerifiedAt: true },
        }),
      ]);
      resolvedState = {
        hasBusinessProfile: Boolean(bp),
        onboardingCompleted: Boolean(onb?.isCompleted),
        properties: props,
        emailVerified: Boolean(usr?.emailVerifiedAt),
      };
    }

    const desired: TargetAlertSpec[] = [];

    if (!resolvedState.onboardingCompleted && permissions.includes('onboarding.view')) {
      desired.push({
        notificationKey: 'ONBOARDING_INCOMPLETE',
        userId: null,
        propertyId: null,
        category: 'onboarding',
        severity: 'warning',
        title: 'Finish organization onboarding',
        message:
          'Complete all onboarding steps so your PG workspace defaults are fully configured.',
        actionPath: '/app/onboarding',
        metadata: {},
      });
    }

    if (!resolvedState.hasBusinessProfile && permissions.includes('business_profile.view')) {
      desired.push({
        notificationKey: 'BUSINESS_PROFILE_INCOMPLETE',
        userId: null,
        propertyId: null,
        category: 'business_profile',
        severity: 'info',
        title: 'Business profile not configured',
        message: 'Add your legal PG business name, contact details, and official logo.',
        actionPath: '/app/business-profile',
        metadata: {},
      });
    }

    if (resolvedState.properties.length === 0 && permissions.includes('properties.view')) {
      desired.push({
        notificationKey: 'NO_PROPERTIES_REGISTERED',
        userId: null,
        propertyId: null,
        category: 'property',
        severity: 'warning',
        title: 'No PG properties registered yet',
        message: 'Register your first PG property to unlock property analytics and operations.',
        actionPath: '/app/properties/new',
        metadata: {},
      });
    }

    if (permissions.includes('properties.view')) {
      for (const prop of resolvedState.properties) {
        if (prop.status !== 'active') {
          desired.push({
            notificationKey: `PROPERTY_INACTIVE:${prop.id}`,
            userId: null,
            propertyId: prop.id,
            category: 'property',
            severity: prop.status === 'under_maintenance' ? 'warning' : 'info',
            title: `${prop.propertyName} (${prop.propertyCode}) is ${prop.status.replace('_', ' ')}`,
            message: 'Review property status or reactivate this PG when ready.',
            actionPath: `/app/properties/${prop.id}`,
            metadata: { propertyCode: prop.propertyCode, status: prop.status },
          });
        }
      }
    }

    if (!resolvedState.emailVerified) {
      desired.push({
        notificationKey: `EMAIL_UNVERIFIED:${userId}`,
        userId,
        propertyId: null,
        category: 'security',
        severity: 'warning',
        title: 'Verify your account email address',
        message:
          'Confirm your email address to protect password recovery and organization security.',
        actionPath: '/verify-email',
        metadata: {},
      });
    }

    const [overdueInvoiceCount, pendingLeaveCount, overdueExpenseCount, openComplaintsCount] =
      await Promise.all([
        permissions.includes('billing.view')
          ? tx.invoice.count({
              where: {
                organizationId,
                status: { in: ['issued', 'partially_paid', 'overdue'] },
                dueDate: { lt: new Date() },
              },
            })
          : Promise.resolve(0),
        permissions.includes('staff.manage') || permissions.includes('staff.view')
          ? tx.staffLeaveRequest.count({
              where: { organizationId, status: 'pending' },
            })
          : Promise.resolve(0),
        permissions.includes('expenses.view')
          ? tx.expense.count({
              where: {
                organizationId,
                isArchived: false,
                status: { in: ['approved', 'partially_paid', 'overdue'] },
                dueDate: { lt: new Date() },
              },
            })
          : Promise.resolve(0),
        permissions.includes('complaints.manage') || permissions.includes('complaints.view')
          ? tx.complaint.count({
              where: {
                organizationId,
                status: { in: ['submitted', 'reopened'] },
              },
            })
          : Promise.resolve(0),
      ]);

    if (overdueInvoiceCount > 0) {
      desired.push({
        notificationKey: 'OVERDUE_RENT_INVOICES',
        userId: null,
        propertyId: null,
        category: 'rent',
        severity: 'warning',
        title: `${overdueInvoiceCount} overdue rent invoice${overdueInvoiceCount === 1 ? '' : 's'}`,
        message: 'Review overdue tenant balances and collect payments or send reminders.',
        actionPath: '/app/billing',
        metadata: { overdueCount: overdueInvoiceCount },
      });
    }

    if (pendingLeaveCount > 0) {
      desired.push({
        notificationKey: 'PENDING_STAFF_LEAVES',
        userId: null,
        propertyId: null,
        category: 'staff',
        severity: 'info',
        title: `${pendingLeaveCount} pending staff leave request${pendingLeaveCount === 1 ? '' : 's'}`,
        message: 'Approve or review pending employee leave requests in Staff Management.',
        actionPath: '/app/staff',
        metadata: { pendingCount: pendingLeaveCount },
      });
    }

    if (overdueExpenseCount > 0) {
      desired.push({
        notificationKey: 'OVERDUE_EXPENSES',
        userId: null,
        propertyId: null,
        category: 'expense',
        severity: 'warning',
        title: `${overdueExpenseCount} overdue vendor/utility bill${overdueExpenseCount === 1 ? '' : 's'}`,
        message: 'Record settlement for past-due approved expenses to keep cash flow accurate.',
        actionPath: '/app/expenses',
        metadata: { overdueCount: overdueExpenseCount },
      });
    }

    if (openComplaintsCount > 0) {
      desired.push({
        notificationKey: 'OPEN_COMPLAINTS',
        userId: null,
        propertyId: null,
        category: 'complaint',
        severity: 'warning',
        title: `${openComplaintsCount} open tenant complaint${openComplaintsCount === 1 ? '' : 's'}`,
        message: 'Review submitted or reopened PG complaints and respond promptly.',
        actionPath: '/app/complaints',
        metadata: { openComplaintsCount },
      });
    }

    const desiredKeys = new Set(desired.map((d) => d.notificationKey));
    const activeRows = await tx.notification.findMany({
      where: {
        organizationId,
        resolvedAt: null,
        OR: [{ userId: null }, { userId }],
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });

    const existingActiveByKey = new Map<string, (typeof activeRows)[number]>();
    const toResolveIds: string[] = [];

    for (const row of activeRows) {
      if (row.notificationKey) {
        existingActiveByKey.set(row.notificationKey, row);
        const isManagedAlert =
          row.notificationKey === 'ONBOARDING_INCOMPLETE' ||
          row.notificationKey === 'BUSINESS_PROFILE_INCOMPLETE' ||
          row.notificationKey === 'NO_PROPERTIES_REGISTERED' ||
          row.notificationKey === 'OVERDUE_RENT_INVOICES' ||
          row.notificationKey === 'PENDING_STAFF_LEAVES' ||
          row.notificationKey === 'OVERDUE_EXPENSES' ||
          row.notificationKey === 'OPEN_COMPLAINTS' ||
          row.notificationKey.startsWith('PROPERTY_INACTIVE:') ||
          row.notificationKey.startsWith('EMAIL_UNVERIFIED:');
        if (isManagedAlert && !desiredKeys.has(row.notificationKey)) {
          toResolveIds.push(row.id);
        }
      }
    }

    if (toResolveIds.length > 0) {
      await tx.notification.updateMany({
        where: { id: { in: toResolveIds }, organizationId },
        data: { resolvedAt: new Date() },
      });
    }

    const toCreate = desired.filter((item) => !existingActiveByKey.has(item.notificationKey));
    if (toCreate.length > 0) {
      for (const spec of toCreate) {
        await tx.$executeRaw`
          INSERT INTO public.notifications (
            organization_id, user_id, property_id, category, severity,
            notification_key, title, message, action_path, metadata
          )
          VALUES (
            ${organizationId}::uuid,
            ${spec.userId}::uuid,
            ${spec.propertyId}::uuid,
            ${spec.category},
            ${spec.severity},
            ${spec.notificationKey},
            ${spec.title},
            ${spec.message},
            ${spec.actionPath},
            ${JSON.stringify(spec.metadata)}::jsonb
          )
          ON CONFLICT (organization_id, notification_key)
          WHERE resolved_at IS NULL AND notification_key IS NOT NULL
          DO NOTHING
        `;
      }
    }

    const finalRows =
      toResolveIds.length === 0 && toCreate.length === 0
        ? activeRows
        : await tx.notification.findMany({
            where: {
              organizationId,
              resolvedAt: null,
              OR: [{ userId: null }, { userId }],
            },
            orderBy: { createdAt: 'desc' },
            take: 30,
          });

    const items: DashboardNotificationItem[] = finalRows.map((row) => ({
      id: row.id,
      category: row.category as NotificationCategory,
      severity: row.severity as NotificationSeverity,
      notificationKey: row.notificationKey,
      title: row.title,
      message: row.message,
      actionPath: row.actionPath,
      propertyId: row.propertyId,
      metadata: (row.metadata as Record<string, string | number | boolean | null>) ?? {},
      isRead: row.isRead,
      readAt: row.readAt ? row.readAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
    }));

    return {
      items,
      unreadCount: items.filter((item) => !item.isRead).length,
    };
  }

  private async queryActivityLogs(
    tx: DbClient,
    organizationId: string,
    permissions: readonly PermissionKey[],
    input: DashboardActivityFilterInput,
  ): Promise<DashboardActivityPayload> {
    const allowFinancial = canViewFinancials(permissions);

    if (input.propertyId) {
      const propExists = await tx.property.findFirst({
        where: { id: input.propertyId, organizationId },
        select: { id: true },
      });
      if (!propExists) {
        throw notFound('Property was not found in the active organization');
      }
    }

    const createdAtFilter: Prisma.DateTimeFilter = {};
    if (input.fromDate) {
      createdAtFilter.gte = new Date(input.fromDate);
    }
    if (input.toDate) {
      const end = new Date(input.toDate);
      end.setUTCHours(23, 59, 59, 999);
      createdAtFilter.lte = end;
    }

    const where: Prisma.AuditLogWhereInput = {
      organizationId,
      ...(input.action ? { action: input.action } : {}),
      ...(input.fromDate || input.toDate ? { createdAt: createdAtFilter } : {}),
      ...(input.propertyId
        ? {
            OR: [
              { targetId: input.propertyId },
              { metadata: { path: ['propertyId'], equals: input.propertyId } },
            ],
          }
        : {}),
    };

    const skip = (input.page - 1) * input.limit;

    const [total, rows] = await Promise.all([
      tx.auditLog.count({ where }),
      tx.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: input.limit,
        include: {
          actor: {
            select: { fullName: true },
          },
        },
      }),
    ]);

    const referencedPropertyIds = Array.from(
      new Set(
        rows
          .filter((r) => r.targetType === 'property' || r.targetType === 'property_settings')
          .map((r) => {
            const meta = r.metadata as Record<string, unknown> | null;
            const metaPropId = meta && typeof meta.propertyId === 'string' ? meta.propertyId : null;
            return metaPropId ?? r.targetId;
          })
          .filter((id): id is string => Boolean(id && /^[0-9a-f-]{36}$/i.test(id))),
      ),
    );

    const propertyNameMap = new Map<string, string>();
    if (referencedPropertyIds.length > 0) {
      const props = await tx.property.findMany({
        where: { organizationId, id: { in: referencedPropertyIds } },
        select: { id: true, propertyName: true },
      });
      for (const p of props) {
        propertyNameMap.set(p.id, p.propertyName);
      }
    }

    const items: DashboardActivityItem[] = rows.map((row) => {
      const meta = row.metadata as Record<string, unknown> | null;
      const metaPropId = meta && typeof meta.propertyId === 'string' ? meta.propertyId : null;
      const resolvedPropId = metaPropId ?? row.targetId;
      const propertyName =
        (resolvedPropId ? propertyNameMap.get(resolvedPropId) : undefined) ??
        (meta && typeof meta.propertyName === 'string' ? meta.propertyName : null);

      return {
        id: row.id,
        action: row.action,
        targetType: row.targetType,
        targetId: row.targetId,
        actorName: row.actor?.fullName ?? 'System',
        propertyName,
        metadata: sanitizeActivityMetadata(row.metadata, allowFinancial),
        createdAt: row.createdAt.toISOString(),
      };
    });

    return {
      items,
      page: input.page,
      limit: input.limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / input.limit)),
    };
  }

  async getOverview(
    userId: string,
    organizationId: string,
    query: DashboardQueryInput,
  ): Promise<DashboardOverviewPayload> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertOwnerDashboardAccess(ctx.roleName, ctx.permissions);

        const scoped = await this.resolveScopedProperty(
          tx,
          organizationId,
          userId,
          query.propertyId,
        );
        const dateRange = resolveDashboardDateRange({
          period: query.period ?? scoped.preference?.defaultPeriod ?? '30d',
          fromDate: query.fromDate,
          toDate: query.toDate,
        });

        const canViewProps = ctx.permissions.includes('properties.view');
        const canViewProfile = ctx.permissions.includes('business_profile.view');
        const canViewOnboarding = ctx.permissions.includes('onboarding.view');

        const [userRow, businessProfileRow, onboardingRow, allOrgProperties, activityPage] =
          await Promise.all([
            tx.user.findUnique({
              where: { id: userId },
              select: { emailVerifiedAt: true },
            }),
            canViewProfile ? tx.businessProfile.findUnique({ where: { organizationId } }) : null,
            canViewOnboarding
              ? tx.onboardingProgress.findUnique({ where: { organizationId } })
              : null,
            canViewProps
              ? tx.property.findMany({
                  where: { organizationId },
                  include: { settings: true },
                  orderBy: { createdAt: 'desc' },
                })
              : [],
            this.queryActivityLogs(tx, organizationId, ctx.permissions, {
              propertyId: scoped.selectedPropertyId ?? undefined,
              fromDate: dateRange.from.toISOString(),
              toDate: dateRange.to.toISOString(),
              page: 1,
              limit: 8,
            }),
          ]);

        const searchLower = query.search?.trim().toLowerCase() ?? '';
        const filteredProps = allOrgProperties.filter((p) => {
          if (scoped.selectedPropertyId && p.id !== scoped.selectedPropertyId) return false;
          if (!searchLower) return true;
          return (
            p.propertyName.toLowerCase().includes(searchLower) ||
            p.propertyCode.toLowerCase().includes(searchLower) ||
            p.city.toLowerCase().includes(searchLower)
          );
        });

        const propertiesOverview: DashboardPropertyOverviewItem[] = filteredProps.map((p) => ({
          ...mapProperty(p),
          settings: p.settings ? mapPropertySettings(p.settings) : null,
        }));

        const scopedForMetrics = scoped.selectedPropertyId
          ? allOrgProperties.filter((p) => p.id === scoped.selectedPropertyId)
          : allOrgProperties;

        const financialPermitted = canViewFinancials(ctx.permissions);
        const canViewOccupancy =
          ctx.permissions.includes('rooms.view') || ctx.permissions.includes('occupancy.view');
        const canViewTenants = ctx.permissions.includes('tenants.view');
        const canViewAllocations =
          ctx.permissions.includes('allocations.view') ||
          ctx.permissions.includes('occupancy.view') ||
          ctx.permissions.includes('rooms.view');
        const canViewStaff =
          ctx.permissions.includes('staff.view') || ctx.permissions.includes('staff.manage');
        const canViewStaffPayroll =
          ctx.permissions.includes('staff.payroll.view') ||
          ctx.permissions.includes('staff.payroll.manage');
        const canViewComplaints =
          ctx.permissions.includes('complaints.view') ||
          ctx.permissions.includes('complaints.manage');

        const billingHelper = new BillingService(this.prisma, this.env);
        const paymentHelper = new PaymentService(
          this.prisma,
          this.env,
          createRazorpayAdapter(this.env),
          createLogoStorageAdapter(this.env),
        );
        const expenseHelper = new ExpenseService(
          this.prisma,
          this.env,
          createLogoStorageAdapter(this.env),
        );
        const staffHelper = new StaffService(
          this.prisma,
          this.env,
          createLogoStorageAdapter(this.env),
        );
        const complaintHelper = new ComplaintService(
          this.prisma,
          this.env,
          createLogoStorageAdapter(this.env),
        );
        const [billingSummary, paymentSummary, accountingSummary] = financialPermitted
          ? await Promise.all([
              billingHelper.getBillingReportsSummaryInTx(tx, organizationId, {
                ...(scoped.selectedPropertyId ? { propertyId: scoped.selectedPropertyId } : {}),
              }),
              paymentHelper.getPaymentSummaryReportInTx(tx, organizationId, {
                ...(scoped.selectedPropertyId ? { propertyId: scoped.selectedPropertyId } : {}),
              }),
              expenseHelper.getAccountingSummaryInTx(tx, organizationId, {
                ...(scoped.selectedPropertyId ? { propertyId: scoped.selectedPropertyId } : {}),
              }),
            ])
          : [null, null, null];

        const [
          financialOverview,
          occupancySummary,
          tenantSummary,
          allocationSummary,
          staffSummary,
          complaintSummary,
        ] = await Promise.all([
          this.buildFinancialSummary(
            tx,
            organizationId,
            ctx.permissions,
            billingSummary,
            paymentSummary,
            accountingSummary,
          ),
          canViewOccupancy
            ? computeLiveOccupancySummary(tx, organizationId, {
                ...(scoped.selectedPropertyId ? { propertyId: scoped.selectedPropertyId } : {}),
              })
            : null,
          canViewTenants
            ? computeLiveTenantSummary(tx, organizationId, scoped.selectedPropertyId ?? undefined)
            : null,
          canViewAllocations
            ? computeLiveAllocationSummary(
                tx,
                organizationId,
                scoped.selectedPropertyId ?? undefined,
              )
            : null,
          canViewStaff
            ? staffHelper.getStaffDashboardSummaryInTx(tx, organizationId, {
                propertyId: scoped.selectedPropertyId ?? undefined,
                includePayrollAmounts: canViewStaffPayroll,
              })
            : null,
          canViewComplaints
            ? complaintHelper.getComplaintSummaryInTx(
                tx,
                organizationId,
                scoped.selectedPropertyId ?? undefined,
              )
            : (null as ComplaintSummaryData | null),
        ]);

        const notifications = await this.syncAndFetchNotifications(
          tx,
          organizationId,
          userId,
          ctx.permissions,
          {
            hasBusinessProfile: Boolean(businessProfileRow),
            onboardingCompleted: Boolean(onboardingRow?.isCompleted),
            properties: allOrgProperties,
            emailVerified: Boolean(userRow?.emailVerifiedAt),
          },
        );

        const quickActions: QuickActionKey[] = [];
        if (ctx.permissions.includes('properties.create')) quickActions.push('add_property');
        if (canViewProps) quickActions.push('view_properties');
        if (ctx.permissions.includes('business_profile.manage')) {
          quickActions.push('edit_business_profile');
        }
        if (ctx.permissions.includes('organization_preferences.manage')) {
          quickActions.push('edit_preferences');
        }
        quickActions.push('view_activity');
        if (ctx.permissions.includes('onboarding.manage') && !onboardingRow?.isCompleted) {
          quickActions.push('complete_onboarding');
        }

        const businessProfile: BusinessProfileData | null = businessProfileRow
          ? mapBusinessProfile(businessProfileRow)
          : null;
        const onboardingProgress: OnboardingProgressData | null = onboardingRow
          ? mapOnboardingProgress(onboardingRow)
          : null;

        return {
          organization: ctx.activeWorkspace.organization,
          businessProfile,
          onboardingProgress,
          selectedPropertyId: scoped.selectedPropertyId,
          selectedProperty: scoped.selectedProperty,
          period: dateRange.period,
          fromDate: dateRange.from.toISOString(),
          toDate: dateRange.to.toISOString(),
          kpis: buildKpiItems(
            scopedForMetrics,
            occupancySummary,
            financialPermitted,
            billingSummary,
            paymentSummary,
          ),
          properties: propertiesOverview,
          allPropertiesSummary: allOrgProperties.map((p) => ({
            id: p.id,
            propertyName: p.propertyName,
            propertyCode: p.propertyCode,
            status: p.status as PropertyStatus,
            city: p.city,
          })),
          financialOverview,
          propertyDistribution: buildDistribution(scopedForMetrics),
          recentActivities: activityPage.items,
          notifications,
          availableQuickActions: quickActions,
          tenantSummary,
          allocationSummary,
          billingSummary,
          paymentSummary,
          accountingSummary,
          staffSummary,
          complaintSummary,
        };
      },
    );
  }

  async getKpis(
    userId: string,
    organizationId: string,
    query: DashboardQueryInput,
  ): Promise<{ kpis: readonly KpiCardItem[]; propertyId: string | null }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertOwnerDashboardAccess(ctx.roleName, ctx.permissions);

        const scoped = await this.resolveScopedProperty(
          tx,
          organizationId,
          userId,
          query.propertyId,
        );
        const props = ctx.permissions.includes('properties.view')
          ? await tx.property.findMany({
              where: {
                organizationId,
                ...(scoped.selectedPropertyId ? { id: scoped.selectedPropertyId } : {}),
              },
              select: { status: true },
            })
          : [];

        const canViewOccupancy =
          ctx.permissions.includes('rooms.view') || ctx.permissions.includes('occupancy.view');
        const occupancySummary = canViewOccupancy
          ? await computeLiveOccupancySummary(tx, organizationId, {
              ...(scoped.selectedPropertyId ? { propertyId: scoped.selectedPropertyId } : {}),
            })
          : null;

        const financialPermitted = canViewFinancials(ctx.permissions);
        const billingHelper = new BillingService(this.prisma, this.env);
        const paymentHelper = new PaymentService(
          this.prisma,
          this.env,
          createRazorpayAdapter(this.env),
          createLogoStorageAdapter(this.env),
        );
        const [billingSummary, paymentSummary] = financialPermitted
          ? await Promise.all([
              billingHelper.getBillingReportsSummaryInTx(tx, organizationId, {
                ...(scoped.selectedPropertyId ? { propertyId: scoped.selectedPropertyId } : {}),
              }),
              paymentHelper.getPaymentSummaryReportInTx(tx, organizationId, {
                ...(scoped.selectedPropertyId ? { propertyId: scoped.selectedPropertyId } : {}),
              }),
            ])
          : [null, null];

        return {
          kpis: buildKpiItems(
            props,
            occupancySummary,
            financialPermitted,
            billingSummary,
            paymentSummary,
          ),
          propertyId: scoped.selectedPropertyId,
        };
      },
    );
  }

  async getProperties(
    userId: string,
    organizationId: string,
    query: DashboardPropertiesFilterInput,
  ): Promise<{
    items: readonly DashboardPropertyOverviewItem[];
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertOwnerDashboardAccess(ctx.roleName, ctx.permissions);
        if (!ctx.permissions.includes('properties.view')) {
          throw forbidden('Missing permission: properties.view');
        }

        if (query.propertyId) {
          const exists = await tx.property.findFirst({
            where: { id: query.propertyId, organizationId },
            select: { id: true },
          });
          if (!exists) {
            throw notFound('Requested property was not found in active organization');
          }
        }

        const search = query.search?.trim();
        const where: Prisma.PropertyWhereInput = {
          organizationId,
          ...(query.propertyId ? { id: query.propertyId } : {}),
          ...(query.status ? { status: query.status } : {}),
          ...(search
            ? {
                OR: [
                  { propertyName: { contains: search, mode: 'insensitive' } },
                  { propertyCode: { contains: search, mode: 'insensitive' } },
                  { city: { contains: search, mode: 'insensitive' } },
                ],
              }
            : {}),
        };

        const orderBy: Prisma.PropertyOrderByWithRelationInput =
          query.sortBy === 'name'
            ? { propertyName: query.sortOrder }
            : { createdAt: query.sortOrder };

        const skip = (query.page - 1) * query.limit;
        const [total, rows] = await Promise.all([
          tx.property.count({ where }),
          tx.property.findMany({
            where,
            include: { settings: true },
            orderBy,
            skip,
            take: query.limit,
          }),
        ]);

        return {
          items: rows.map((row: Property & { settings: PropertySettings | null }) => ({
            ...mapProperty(row),
            settings: row.settings ? mapPropertySettings(row.settings) : null,
          })),
          page: query.page,
          limit: query.limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / query.limit)),
        };
      },
    );
  }

  async getActivity(
    userId: string,
    organizationId: string,
    query: DashboardActivityFilterInput,
  ): Promise<DashboardActivityPayload> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertOwnerDashboardAccess(ctx.roleName, ctx.permissions);
        return this.queryActivityLogs(tx, organizationId, ctx.permissions, query);
      },
    );
  }

  async getNotifications(
    userId: string,
    organizationId: string,
  ): Promise<DashboardNotificationsPayload> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertOwnerDashboardAccess(ctx.roleName, ctx.permissions);
        return this.syncAndFetchNotifications(tx, organizationId, userId, ctx.permissions);
      },
    );
  }

  async markNotificationRead(
    userId: string,
    organizationId: string,
    notificationId: string,
  ): Promise<{ unreadCount: number }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertOwnerDashboardAccess(ctx.roleName, ctx.permissions);

        const target = await tx.notification.findFirst({
          where: {
            id: notificationId,
            organizationId,
            resolvedAt: null,
            OR: [{ userId: null }, { userId }],
          },
        });
        if (!target) {
          throw notFound('Notification was not found');
        }

        if (!target.isRead) {
          await tx.notification.update({
            where: { id: target.id },
            data: { isRead: true, readAt: new Date() },
          });
        }

        const unreadCount = await tx.notification.count({
          where: {
            organizationId,
            resolvedAt: null,
            isRead: false,
            OR: [{ userId: null }, { userId }],
          },
        });
        return { unreadCount };
      },
    );
  }

  async markAllNotificationsRead(
    userId: string,
    organizationId: string,
  ): Promise<{ unreadCount: number }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertOwnerDashboardAccess(ctx.roleName, ctx.permissions);

        await tx.notification.updateMany({
          where: {
            organizationId,
            resolvedAt: null,
            isRead: false,
            OR: [{ userId: null }, { userId }],
          },
          data: { isRead: true, readAt: new Date() },
        });

        return { unreadCount: 0 };
      },
    );
  }

  private async syncAndFetchPersonalMemberNotifications(
    tx: DbClient,
    organizationId: string,
    userId: string,
  ): Promise<DashboardNotificationsPayload> {
    const userRow = await tx.user.findUnique({
      where: { id: userId },
      select: { emailVerifiedAt: true, normalizedEmail: true },
    });

    const desired: TargetAlertSpec[] = [];
    if (!userRow?.emailVerifiedAt) {
      desired.push({
        notificationKey: `EMAIL_UNVERIFIED:${userId}`,
        userId,
        propertyId: null,
        category: 'security',
        severity: 'warning',
        title: 'Verify your account email address',
        message: 'Confirm your email address to keep your Roomorah account secure.',
        actionPath: '/verify-email',
        metadata: {},
      });
    }

    if (userRow?.normalizedEmail) {
      const tenant = await tx.tenant.findFirst({
        where: {
          organizationId,
          normalizedEmail: userRow.normalizedEmail,
          status: { in: ['pending', 'active'] },
        },
        select: { id: true },
      });
      if (tenant) {
        const openOverdueCount = await tx.invoice.count({
          where: {
            organizationId,
            tenantId: tenant.id,
            status: { in: ['issued', 'partially_paid', 'overdue'] },
            dueDate: { lt: new Date() },
          },
        });
        if (openOverdueCount > 0) {
          desired.push({
            notificationKey: `TENANT_DUE_INVOICE:${userId}`,
            userId,
            propertyId: null,
            category: 'rent',
            severity: 'warning',
            title: `${openOverdueCount} rent invoice${openOverdueCount === 1 ? '' : 's'} due`,
            message: 'Contact your PG manager or check payment receipts for pending rent dues.',
            actionPath: '/app/settings',
            metadata: { overdueCount: openOverdueCount },
          });
        }
      }
    }

    const desiredKeys = new Set(desired.map((d) => d.notificationKey));
    const existingRows = await tx.notification.findMany({
      where: {
        organizationId,
        userId,
        resolvedAt: null,
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });

    const existingKeys = new Set(
      existingRows.map((r) => r.notificationKey).filter((k): k is string => Boolean(k)),
    );
    const toResolve = existingRows
      .filter(
        (r) =>
          r.notificationKey &&
          (r.notificationKey.startsWith('EMAIL_UNVERIFIED:') ||
            r.notificationKey.startsWith('TENANT_DUE_INVOICE:')) &&
          !desiredKeys.has(r.notificationKey),
      )
      .map((r) => r.id);

    if (toResolve.length > 0) {
      await tx.notification.updateMany({
        where: { id: { in: toResolve }, organizationId, userId },
        data: { resolvedAt: new Date() },
      });
    }

    for (const spec of desired.filter((item) => !existingKeys.has(item.notificationKey))) {
      await tx.$executeRaw`
        INSERT INTO public.notifications (
          organization_id, user_id, property_id, category, severity,
          notification_key, title, message, action_path, metadata
        )
        VALUES (
          ${organizationId}::uuid,
          ${userId}::uuid,
          ${spec.propertyId}::uuid,
          ${spec.category},
          ${spec.severity},
          ${spec.notificationKey},
          ${spec.title},
          ${spec.message},
          ${spec.actionPath},
          ${JSON.stringify(spec.metadata)}::jsonb
        )
        ON CONFLICT (organization_id, notification_key)
        WHERE resolved_at IS NULL AND notification_key IS NOT NULL
        DO NOTHING
      `;
    }

    const finalRows = await tx.notification.findMany({
      where: {
        organizationId,
        userId,
        resolvedAt: null,
      },
      orderBy: { createdAt: 'desc' },
      take: 30,
    });

    const items: DashboardNotificationItem[] = finalRows.map((row) => ({
      id: row.id,
      category: row.category as NotificationCategory,
      severity: row.severity as NotificationSeverity,
      notificationKey: row.notificationKey,
      title: row.title,
      message: row.message,
      actionPath: row.actionPath,
      propertyId: row.propertyId,
      metadata: (row.metadata as Record<string, string | number | boolean | null>) ?? {},
      isRead: row.isRead,
      readAt: row.readAt ? row.readAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
    }));

    return {
      items,
      unreadCount: items.filter((item) => !item.isRead).length,
    };
  }

  async getMemberNotifications(
    userId: string,
    organizationId: string,
  ): Promise<DashboardNotificationsPayload> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (ctx.roleName === 'TENANT' || !ctx.permissions.includes('owner_dashboard.view')) {
          return this.syncAndFetchPersonalMemberNotifications(tx, organizationId, userId);
        }
        return this.syncAndFetchNotifications(tx, organizationId, userId, ctx.permissions);
      },
    );
  }

  async markMemberNotificationRead(
    userId: string,
    organizationId: string,
    notificationId: string,
  ): Promise<{ unreadCount: number }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        const ownerScope =
          ctx.roleName !== 'TENANT' && ctx.permissions.includes('owner_dashboard.view');

        const target = await tx.notification.findFirst({
          where: {
            id: notificationId,
            organizationId,
            resolvedAt: null,
            ...(ownerScope ? { OR: [{ userId: null }, { userId }] } : { userId }),
          },
        });
        if (!target) {
          throw notFound('Notification was not found');
        }

        if (!target.isRead) {
          await tx.notification.update({
            where: { id: target.id },
            data: { isRead: true, readAt: new Date() },
          });
        }

        const unreadCount = await tx.notification.count({
          where: {
            organizationId,
            resolvedAt: null,
            isRead: false,
            ...(ownerScope ? { OR: [{ userId: null }, { userId }] } : { userId }),
          },
        });
        return { unreadCount };
      },
    );
  }

  async markAllMemberNotificationsRead(
    userId: string,
    organizationId: string,
  ): Promise<{ unreadCount: number }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        const ownerScope =
          ctx.roleName !== 'TENANT' && ctx.permissions.includes('owner_dashboard.view');

        await tx.notification.updateMany({
          where: {
            organizationId,
            resolvedAt: null,
            isRead: false,
            ...(ownerScope ? { OR: [{ userId: null }, { userId }] } : { userId }),
          },
          data: { isRead: true, readAt: new Date() },
        });

        return { unreadCount: 0 };
      },
    );
  }

  async getPropertyDistribution(
    userId: string,
    organizationId: string,
    propertyId?: string,
  ): Promise<DashboardPropertyDistributionData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertOwnerDashboardAccess(ctx.roleName, ctx.permissions);
        if (!ctx.permissions.includes('properties.view')) {
          throw forbidden('Missing permission: properties.view');
        }

        const scoped = await this.resolveScopedProperty(tx, organizationId, userId, propertyId);
        const props = await tx.property.findMany({
          where: {
            organizationId,
            ...(scoped.selectedPropertyId ? { id: scoped.selectedPropertyId } : {}),
          },
          select: {
            status: true,
            accommodationType: true,
            city: true,
            propertyType: true,
          },
        });
        return buildDistribution(props);
      },
    );
  }

  async getFinancialAnalytics(
    userId: string,
    organizationId: string,
    query: DashboardQueryInput,
  ): Promise<DashboardAnalyticsData['financialAnalytics']> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertOwnerDashboardAccess(ctx.roleName, ctx.permissions);
        if (!canViewFinancials(ctx.permissions)) {
          throw forbidden('Missing financial analytics view permission');
        }
        if (query.propertyId) {
          const prop = await tx.property.findFirst({
            where: { id: query.propertyId, organizationId },
            select: { id: true },
          });
          if (!prop) throw notFound('Requested property was not found in active organization');
        }
        const billingHelper = new BillingService(this.prisma, this.env);
        const paymentHelper = new PaymentService(
          this.prisma,
          this.env,
          createRazorpayAdapter(this.env),
          createLogoStorageAdapter(this.env),
        );
        const [billingSummary, paymentSummary] = await Promise.all([
          billingHelper.getBillingReportsSummaryInTx(tx, organizationId, {
            ...(query.propertyId ? { propertyId: query.propertyId } : {}),
          }),
          paymentHelper.getPaymentSummaryReportInTx(tx, organizationId, {
            ...(query.propertyId ? { propertyId: query.propertyId } : {}),
          }),
        ]);
        const collectedByMonth = new Map(
          paymentSummary.monthlyTrend.map((pt) => [pt.monthKey, pt.netCollected]),
        );
        return {
          available: true,
          permitted: true,
          availableAfterPhase: 9,
          expectedVsCollectedTrend: billingSummary.monthlyTrend.map((m) => ({
            periodKey: m.billingPeriodKey,
            expectedAmount: m.totalBilled,
            collectedAmount: collectedByMonth.get(m.billingPeriodKey) ?? '0.00',
            outstandingAmount: m.outstandingAmount,
          })),
        };
      },
    );
  }

  async getOccupancyAnalytics(
    userId: string,
    organizationId: string,
    query: DashboardQueryInput,
  ): Promise<DashboardAnalyticsData['occupancyAnalytics']> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertOwnerDashboardAccess(ctx.roleName, ctx.permissions);
        if (!ctx.permissions.includes('properties.view')) {
          throw forbidden('Missing permission: properties.view');
        }
        if (query.propertyId) {
          const prop = await tx.property.findFirst({
            where: { id: query.propertyId, organizationId },
            select: { id: true },
          });
          if (!prop) throw notFound('Requested property was not found in active organization');
        }
        const canViewOccupancy =
          ctx.permissions.includes('rooms.view') || ctx.permissions.includes('occupancy.view');
        const summary = canViewOccupancy
          ? await computeLiveOccupancySummary(tx, organizationId, {
              ...(query.propertyId ? { propertyId: query.propertyId } : {}),
            })
          : null;

        return {
          available: Boolean(summary),
          availableAfterPhase: 5,
          occupancyTrend: summary ? [summary] : [],
        };
      },
    );
  }

  async getAnalytics(
    userId: string,
    organizationId: string,
    query: DashboardQueryInput,
  ): Promise<DashboardAnalyticsData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertOwnerDashboardAccess(ctx.roleName, ctx.permissions);

        const scoped = await this.resolveScopedProperty(
          tx,
          organizationId,
          userId,
          query.propertyId,
        );
        const dateRange = resolveDashboardDateRange({
          period: query.period ?? scoped.preference?.defaultPeriod ?? '30d',
          fromDate: query.fromDate,
          toDate: query.toDate,
        });

        const props = ctx.permissions.includes('properties.view')
          ? await tx.property.findMany({
              where: {
                organizationId,
                ...(scoped.selectedPropertyId ? { id: scoped.selectedPropertyId } : {}),
              },
              include: { settings: true },
              orderBy: { propertyName: 'asc' },
            })
          : [];

        const financialPermitted = canViewFinancials(ctx.permissions);
        const canViewOccupancy =
          ctx.permissions.includes('rooms.view') || ctx.permissions.includes('occupancy.view');
        const occupancySummary = canViewOccupancy
          ? await computeLiveOccupancySummary(tx, organizationId, {
              ...(scoped.selectedPropertyId ? { propertyId: scoped.selectedPropertyId } : {}),
            })
          : null;

        const billingHelper = new BillingService(this.prisma, this.env);
        const paymentHelper = new PaymentService(
          this.prisma,
          this.env,
          createRazorpayAdapter(this.env),
          createLogoStorageAdapter(this.env),
        );
        const expenseHelper = new ExpenseService(
          this.prisma,
          this.env,
          createLogoStorageAdapter(this.env),
        );
        const [billingSummary, paymentSummary, accountingSummary] = financialPermitted
          ? await Promise.all([
              billingHelper.getBillingReportsSummaryInTx(tx, organizationId, {
                ...(scoped.selectedPropertyId ? { propertyId: scoped.selectedPropertyId } : {}),
              }),
              paymentHelper.getPaymentSummaryReportInTx(tx, organizationId, {
                ...(scoped.selectedPropertyId ? { propertyId: scoped.selectedPropertyId } : {}),
              }),
              expenseHelper.getAccountingSummaryInTx(tx, organizationId, {
                ...(scoped.selectedPropertyId ? { propertyId: scoped.selectedPropertyId } : {}),
                fromDate: dateRange.from.toISOString().slice(0, 10),
                toDate: dateRange.to.toISOString().slice(0, 10),
              }),
            ])
          : [null, null, null];

        const collectedByMonth = new Map(
          (paymentSummary?.monthlyTrend ?? []).map((pt) => [pt.monthKey, pt.netCollected]),
        );

        return {
          period: dateRange.period,
          fromDate: dateRange.from.toISOString(),
          toDate: dateRange.to.toISOString(),
          propertyId: scoped.selectedPropertyId,
          propertyDistribution: buildDistribution(props),
          financialAnalytics: {
            available: Boolean(billingSummary),
            permitted: financialPermitted,
            availableAfterPhase: 9,
            expectedVsCollectedTrend:
              billingSummary?.monthlyTrend.map((m) => ({
                periodKey: m.billingPeriodKey,
                expectedAmount: m.totalBilled,
                collectedAmount: collectedByMonth.get(m.billingPeriodKey) ?? '0.00',
                outstandingAmount: m.outstandingAmount,
              })) ?? [],
          },
          occupancyAnalytics: {
            available: Boolean(occupancySummary),
            availableAfterPhase: 5,
            occupancyTrend: occupancySummary ? [occupancySummary] : [],
          },
          expenseAnalytics: {
            available: Boolean(accountingSummary),
            permitted: financialPermitted,
            availableAfterPhase: 10,
            expenseTrend: accountingSummary?.monthlyTrend ?? [],
          },
          propertyComparison: props.map((p) => ({
            id: p.id,
            propertyName: p.propertyName,
            propertyCode: p.propertyCode,
            status: p.status as PropertyStatus,
            accommodationType: p.accommodationType as AccommodationGenderType,
            city: p.city,
            foodAvailable: (p.settings?.foodAvailable as FoodAvailability | undefined) ?? null,
            wifiAvailable: p.settings?.wifiAvailable ?? false,
            laundryAvailable: p.settings?.laundryAvailable ?? false,
            parkingAvailable: p.settings?.parkingAvailable ?? false,
          })),
        };
      },
    );
  }

  async updatePreferences(
    userId: string,
    organizationId: string,
    input: { selectedPropertyId?: string | null; defaultPeriod?: DashboardPeriod },
  ): Promise<DashboardPreferenceData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        assertOwnerDashboardAccess(ctx.roleName, ctx.permissions);

        if (input.selectedPropertyId) {
          const prop = await tx.property.findFirst({
            where: { id: input.selectedPropertyId, organizationId },
            select: { id: true },
          });
          if (!prop) {
            throw notFound('Selected property does not belong to active organization');
          }
        }

        const existing = await tx.dashboardPreference.findUnique({
          where: { organizationId_userId: { organizationId, userId } },
        });

        const nextSelectedPropertyId =
          input.selectedPropertyId !== undefined
            ? input.selectedPropertyId
            : (existing?.selectedPropertyId ?? null);

        const nextPeriod =
          input.defaultPeriod !== undefined
            ? input.defaultPeriod
            : ((existing?.defaultPeriod as DashboardPeriod | undefined) ?? '30d');

        const saved = await tx.dashboardPreference.upsert({
          where: { organizationId_userId: { organizationId, userId } },
          create: {
            organizationId,
            userId,
            selectedPropertyId: nextSelectedPropertyId,
            defaultPeriod: nextPeriod,
          },
          update: {
            selectedPropertyId: nextSelectedPropertyId,
            defaultPeriod: nextPeriod,
          },
        });

        return {
          selectedPropertyId: saved.selectedPropertyId,
          defaultPeriod: saved.defaultPeriod as DashboardPeriod,
          updatedAt: saved.updatedAt.toISOString(),
        };
      },
    );
  }
}
