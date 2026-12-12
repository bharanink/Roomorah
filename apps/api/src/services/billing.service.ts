import { Prisma, type PrismaClient } from '@prisma/client';
import type {
  AdditionalChargeCategoryData,
  AdditionalChargeData,
  AdjustInvoiceInput,
  ApplyLateFeeInput,
  BillingCycleData,
  BillingCycleType,
  BillingDiscountData,
  BillingDiscountType,
  BillingLateFeeType,
  BillingMonthlyTrendPoint,
  BillingPropertyBreakdownItem,
  BillingReportsSummaryData,
  BulkGenerateInvoicesInput,
  ChargeRecurrence,
  ChargeScope,
  ChargeStatus,
  CreateAdditionalChargeInput,
  CreateBillingDiscountInput,
  CreateLateFeePolicyInput,
  CreateUtilityMeterInput,
  CreateUtilityReadingInput,
  GenerateSingleInvoiceInput,
  InvoiceAdjustmentData,
  InvoiceAdjustmentType,
  InvoiceData,
  InvoiceDetailData,
  InvoiceGenerationLogData,
  InvoiceItemData,
  InvoiceStatus,
  LateFeePolicyData,
  LateFeeRecordData,
  PermissionKey,
  ProrationDetails,
  ProrationMethod,
  RentBillingFrequency,
  RentRevisionHistoryItem,
  RentSettingData,
  RentSettingScopeType,
  TenantBillingLedgerPayload,
  TenantBillingLedgerSummary,
  UpdateAdditionalChargeInput,
  UpsertBillingCycleInput,
  UpsertRentSettingInput,
  UtilityAllocationMethod,
  UtilityChargeAllocationData,
  UtilityMeterData,
  UtilityReadingData,
  UtilityType,
} from '@roomorah/shared-types';
import type { AppEnv } from '../config/env.js';
import {
  addDaysIso,
  applyBasisPoints,
  computeBoundedDiscountPaise,
  computeLateFeePaise,
  computeProratedRent,
  computeUtilityMeterCharge,
  divRoundHalfUp,
  fromPaise,
  inclusiveDaysBetween,
  maxIsoDate,
  minIsoDate,
  parseIsoDateParts,
  resolveBillingPeriodBounds,
  splitAmountInPaise,
  todayIstIsoDate,
  toPaise,
} from '../lib/billing-math.js';
import { buildInvoicePdf } from '../lib/billing-pdf.js';
import { badRequest, conflict, forbidden, notFound } from '../lib/errors.js';
import { type DbClient, withSystemAuthContext, withTenantContext } from '../lib/prisma.js';
import { writeAuditLog } from './audit.service.js';
import type { RequestMetadata } from './auth.service.js';
import { loadActiveMembershipContext } from './rbac.service.js';

function assertAnyPermission(
  permissions: readonly PermissionKey[],
  required: readonly PermissionKey[],
): void {
  if (!required.some((perm) => permissions.includes(perm))) {
    throw forbidden('You do not have permission to perform this billing action');
  }
}

function isoDateOnly(d: Date | string | null | undefined): string {
  if (!d) {
    return todayIstIsoDate();
  }
  return d instanceof Date ? d.toISOString().slice(0, 10) : String(d).slice(0, 10);
}

function mapRentSetting(row: {
  id: string;
  organizationId: string;
  scopeType: string;
  propertyId: string | null;
  roomId: string | null;
  bedId: string | null;
  allocationId: string | null;
  currency: string;
  billingFrequency: string;
  monthlyRent: Prisma.Decimal | null;
  weeklyRent: Prisma.Decimal | null;
  customCycleDays: number | null;
  billingStartDay: number;
  invoiceGenerationDay: number;
  paymentDueDay: number;
  gracePeriodDays: number;
  lateFeeType: string;
  lateFeeValue: Prisma.Decimal;
  securityDepositReference: Prisma.Decimal;
  prorationMethod: string;
  taxRatePercent: Prisma.Decimal;
  taxLabel: string | null;
  maxDiscountPercent: Prisma.Decimal;
  maxDiscountAmount: Prisma.Decimal | null;
  autoGenerateEnabled: boolean;
  billFutureReservations: boolean;
  autoIncludeRecurringCharges: boolean;
  allowOverpaymentCredit: boolean;
  effectiveFrom: Date;
  notes: string | null;
  updatedAt: Date;
}): RentSettingData {
  return {
    id: row.id,
    organizationId: row.organizationId,
    scopeType: row.scopeType as RentSettingScopeType,
    propertyId: row.propertyId,
    roomId: row.roomId,
    bedId: row.bedId,
    allocationId: row.allocationId,
    currency: row.currency,
    billingFrequency: row.billingFrequency as RentBillingFrequency,
    monthlyRent: row.monthlyRent ? row.monthlyRent.toFixed(2) : null,
    weeklyRent: row.weeklyRent ? row.weeklyRent.toFixed(2) : null,
    customCycleDays: row.customCycleDays,
    billingStartDay: row.billingStartDay,
    invoiceGenerationDay: row.invoiceGenerationDay,
    paymentDueDay: row.paymentDueDay,
    gracePeriodDays: row.gracePeriodDays,
    lateFeeType: row.lateFeeType as BillingLateFeeType,
    lateFeeValue: row.lateFeeValue.toFixed(2),
    securityDepositReference: row.securityDepositReference.toFixed(2),
    prorationMethod: row.prorationMethod as ProrationMethod,
    taxRatePercent: row.taxRatePercent.toFixed(2),
    taxLabel: row.taxLabel,
    maxDiscountPercent: row.maxDiscountPercent.toFixed(2),
    maxDiscountAmount: row.maxDiscountAmount ? row.maxDiscountAmount.toFixed(2) : null,
    autoGenerateEnabled: row.autoGenerateEnabled,
    billFutureReservations: row.billFutureReservations,
    autoIncludeRecurringCharges: row.autoIncludeRecurringCharges,
    allowOverpaymentCredit: row.allowOverpaymentCredit,
    effectiveFrom: isoDateOnly(row.effectiveFrom),
    notes: row.notes,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapInvoice(row: {
  id: string;
  organizationId: string;
  propertyId: string;
  tenantId: string;
  allocationId: string;
  billingCycleId: string | null;
  invoiceNumber: string;
  billingPeriodKey: string;
  currency: string;
  organizationNameSnapshot: string;
  propertyNameSnapshot: string;
  propertyAddressSnapshot: string;
  tenantCodeSnapshot: string;
  tenantNameSnapshot: string;
  roomNumberSnapshot: string;
  bedLabelSnapshot: string;
  periodStart: Date;
  periodEnd: Date;
  invoiceDate: Date;
  dueDate: Date;
  baseMonthlyRent: Prisma.Decimal;
  proratedRent: Prisma.Decimal;
  additionalChargesTotal: Prisma.Decimal;
  discountTotal: Prisma.Decimal;
  lateFeeTotal: Prisma.Decimal;
  adjustmentsTotal: Prisma.Decimal;
  taxRatePercent: Prisma.Decimal;
  taxLabel: string | null;
  taxAmount: Prisma.Decimal;
  totalAmount: Prisma.Decimal;
  amountPaid: Prisma.Decimal;
  balanceDue: Prisma.Decimal;
  previousOutstandingReference: Prisma.Decimal;
  prorationDetails: Prisma.JsonValue;
  status: string;
  notes: string | null;
  cancellationReason: string | null;
  issuedAt: Date | null;
  cancelledAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): InvoiceData {
  const rawProration = row.prorationDetails as Partial<ProrationDetails> | null;
  const prorationDetails: ProrationDetails = {
    isProrated: Boolean(rawProration?.isProrated),
    method: (rawProration?.method as ProrationMethod) ?? 'actual_days',
    totalDaysInPeriod: Number(rawProration?.totalDaysInPeriod ?? 30),
    eligibleDays: Number(rawProration?.eligibleDays ?? 30),
    segments: Array.isArray(rawProration?.segments) ? rawProration.segments : [],
  };

  return {
    id: row.id,
    organizationId: row.organizationId,
    propertyId: row.propertyId,
    tenantId: row.tenantId,
    allocationId: row.allocationId,
    billingCycleId: row.billingCycleId,
    invoiceNumber: row.invoiceNumber,
    billingPeriodKey: row.billingPeriodKey,
    currency: row.currency,
    organizationNameSnapshot: row.organizationNameSnapshot,
    propertyNameSnapshot: row.propertyNameSnapshot,
    propertyAddressSnapshot: row.propertyAddressSnapshot,
    tenantCodeSnapshot: row.tenantCodeSnapshot,
    tenantNameSnapshot: row.tenantNameSnapshot,
    roomNumberSnapshot: row.roomNumberSnapshot,
    bedLabelSnapshot: row.bedLabelSnapshot,
    periodStart: isoDateOnly(row.periodStart),
    periodEnd: isoDateOnly(row.periodEnd),
    invoiceDate: isoDateOnly(row.invoiceDate),
    dueDate: isoDateOnly(row.dueDate),
    baseMonthlyRent: row.baseMonthlyRent.toFixed(2),
    proratedRent: row.proratedRent.toFixed(2),
    additionalChargesTotal: row.additionalChargesTotal.toFixed(2),
    discountTotal: row.discountTotal.toFixed(2),
    lateFeeTotal: row.lateFeeTotal.toFixed(2),
    adjustmentsTotal: row.adjustmentsTotal.toFixed(2),
    taxRatePercent: row.taxRatePercent.toFixed(2),
    taxLabel: row.taxLabel,
    taxAmount: row.taxAmount.toFixed(2),
    totalAmount: row.totalAmount.toFixed(2),
    amountPaid: row.amountPaid.toFixed(2),
    balanceDue: row.balanceDue.toFixed(2),
    previousOutstandingReference: row.previousOutstandingReference.toFixed(2),
    prorationDetails,
    status: row.status as InvoiceStatus,
    notes: row.notes,
    cancellationReason: row.cancellationReason,
    issuedAt: row.issuedAt ? row.issuedAt.toISOString() : null,
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export class BillingService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly env: AppEnv,
  ) {}

  // ===========================================================================
  // Helpers: Effective Rent Resolution & Ledger Reconciliation
  // ===========================================================================

  private async resolveEffectiveRentSetting(
    tx: DbClient,
    organizationId: string,
    targets: {
      propertyId?: string | null;
      roomId?: string | null;
      bedId?: string | null;
      allocationId?: string | null;
    },
  ): Promise<RentSettingData> {
    const settings = await tx.rentSetting.findMany({
      where: { organizationId },
      orderBy: { updatedAt: 'desc' },
    });

    const findMatch = (
      scope: RentSettingScopeType,
      predicate: (s: (typeof settings)[0]) => boolean,
    ) => settings.find((s) => s.scopeType === scope && predicate(s));

    const matched =
      (targets.allocationId
        ? findMatch('allocation', (s) => s.allocationId === targets.allocationId)
        : undefined) ??
      (targets.bedId ? findMatch('bed', (s) => s.bedId === targets.bedId) : undefined) ??
      (targets.roomId ? findMatch('room', (s) => s.roomId === targets.roomId) : undefined) ??
      (targets.propertyId
        ? findMatch('property', (s) => s.propertyId === targets.propertyId)
        : undefined) ??
      findMatch('organization', () => true);

    if (matched) {
      return mapRentSetting(matched);
    }

    const orgPrefs = await tx.organizationPreferences.findUnique({ where: { organizationId } });
    return {
      id: organizationId,
      organizationId,
      scopeType: 'organization',
      propertyId: targets.propertyId ?? null,
      roomId: targets.roomId ?? null,
      bedId: targets.bedId ?? null,
      allocationId: targets.allocationId ?? null,
      currency: orgPrefs?.defaultCurrency ?? 'INR',
      billingFrequency: 'monthly',
      monthlyRent: null,
      weeklyRent: null,
      customCycleDays: null,
      billingStartDay: 1,
      invoiceGenerationDay: 1,
      paymentDueDay: orgPrefs?.rentDueDay ?? 5,
      gracePeriodDays: orgPrefs?.gracePeriodDays ?? 3,
      lateFeeType: (orgPrefs?.lateFeeType as BillingLateFeeType) ?? 'none',
      lateFeeValue: orgPrefs ? orgPrefs.lateFeeValue.toFixed(2) : '0.00',
      securityDepositReference: orgPrefs ? orgPrefs.defaultSecurityDeposit.toFixed(2) : '0.00',
      prorationMethod: 'actual_days',
      taxRatePercent: '0.00',
      taxLabel: null,
      maxDiscountPercent: '100.00',
      maxDiscountAmount: null,
      autoGenerateEnabled: true,
      billFutureReservations: false,
      autoIncludeRecurringCharges: true,
      effectiveFrom: todayIstIsoDate(),
      notes: null,
      updatedAt: new Date().toISOString(),
    };
  }

  /**
   * Recomputes and stores a consistent `TenantBillingLedger` summary from authoritative invoices.
   */
  async reconcileTenantBillingLedger(
    tx: DbClient,
    organizationId: string,
    tenantId: string,
  ): Promise<TenantBillingLedgerSummary> {
    const invoices = await tx.invoice.findMany({
      where: {
        organizationId,
        tenantId,
        status: { notIn: ['cancelled', 'void'] },
      },
      orderBy: { createdAt: 'desc' },
    });

    let totalBilledPaise = 0;
    let totalCreditsPaise = 0;
    let totalLateFeesPaise = 0;
    let totalPaidPaise = 0;
    let outstandingPaise = 0;
    let paidInvoices = 0;
    let unpaidInvoices = 0;
    let partiallyPaidInvoices = 0;
    let overdueInvoices = 0;
    let lastInvoiceAt: Date | null = null;

    for (const inv of invoices) {
      if (!lastInvoiceAt || inv.createdAt > lastInvoiceAt) {
        lastInvoiceAt = inv.createdAt;
      }
      totalBilledPaise += toPaise(inv.totalAmount);
      totalCreditsPaise += toPaise(inv.discountTotal);
      if (toPaise(inv.adjustmentsTotal) < 0) {
        totalCreditsPaise += Math.abs(toPaise(inv.adjustmentsTotal));
      }
      totalLateFeesPaise += toPaise(inv.lateFeeTotal);
      totalPaidPaise += toPaise(inv.amountPaid);
      outstandingPaise += toPaise(inv.balanceDue);

      if (inv.status === 'paid') {
        paidInvoices += 1;
      } else if (inv.status === 'partially_paid') {
        partiallyPaidInvoices += 1;
      } else if (inv.status === 'overdue') {
        overdueInvoices += 1;
      } else {
        unpaidInvoices += 1;
      }
    }

    const confirmedPayments = await tx.payment.findMany({
      where: {
        organizationId,
        tenantId,
        status: { in: ['successful', 'partially_refunded', 'refunded'] },
      },
      select: {
        amount: true,
        refundedAmount: true,
        creditAppliedAmount: true,
      },
    });

    let grossPaidPaise = 0;
    let totalRefundedPaise = 0;
    let creditBalancePaise = 0;
    for (const p of confirmedPayments) {
      const amtP = toPaise(p.amount);
      const refP = toPaise(p.refundedAmount);
      const credP = toPaise(p.creditAppliedAmount);
      grossPaidPaise += amtP;
      totalRefundedPaise += refP;
      creditBalancePaise += Math.max(0, credP - Math.min(credP, refP));
    }

    const effectiveTotalPaidPaise = confirmedPayments.length > 0 ? grossPaidPaise : totalPaidPaise;
    const netCollectedPaise =
      confirmedPayments.length > 0
        ? Math.max(0, grossPaidPaise - totalRefundedPaise)
        : totalPaidPaise;

    const row = await tx.tenantBillingLedger.upsert({
      where: {
        organizationId_tenantId: {
          organizationId,
          tenantId,
        },
      },
      update: {
        totalInvoices: invoices.length,
        paidInvoices,
        unpaidInvoices,
        partiallyPaidInvoices,
        overdueInvoices,
        totalBilled: new Prisma.Decimal(fromPaise(totalBilledPaise)),
        totalCredits: new Prisma.Decimal(fromPaise(totalCreditsPaise)),
        totalLateFees: new Prisma.Decimal(fromPaise(totalLateFeesPaise)),
        totalPaid: new Prisma.Decimal(fromPaise(effectiveTotalPaidPaise)),
        totalRefunded: new Prisma.Decimal(fromPaise(totalRefundedPaise)),
        creditBalance: new Prisma.Decimal(fromPaise(creditBalancePaise)),
        netCollected: new Prisma.Decimal(fromPaise(netCollectedPaise)),
        outstandingAmount: new Prisma.Decimal(fromPaise(outstandingPaise)),
        lastInvoiceAt,
      },
      create: {
        organizationId,
        tenantId,
        currency: 'INR',
        totalInvoices: invoices.length,
        paidInvoices,
        unpaidInvoices,
        partiallyPaidInvoices,
        overdueInvoices,
        totalBilled: new Prisma.Decimal(fromPaise(totalBilledPaise)),
        totalCredits: new Prisma.Decimal(fromPaise(totalCreditsPaise)),
        totalLateFees: new Prisma.Decimal(fromPaise(totalLateFeesPaise)),
        totalPaid: new Prisma.Decimal(fromPaise(effectiveTotalPaidPaise)),
        totalRefunded: new Prisma.Decimal(fromPaise(totalRefundedPaise)),
        creditBalance: new Prisma.Decimal(fromPaise(creditBalancePaise)),
        netCollected: new Prisma.Decimal(fromPaise(netCollectedPaise)),
        outstandingAmount: new Prisma.Decimal(fromPaise(outstandingPaise)),
        lastInvoiceAt,
      },
    });

    return {
      tenantId: row.tenantId,
      currency: row.currency,
      totalInvoices: row.totalInvoices,
      paidInvoices: row.paidInvoices,
      unpaidInvoices: row.unpaidInvoices,
      partiallyPaidInvoices: row.partiallyPaidInvoices,
      overdueInvoices: row.overdueInvoices,
      totalBilled: row.totalBilled.toFixed(2),
      totalCredits: row.totalCredits.toFixed(2),
      totalLateFees: row.totalLateFees.toFixed(2),
      totalPaid: row.totalPaid.toFixed(2),
      totalRefunded: row.totalRefunded.toFixed(2),
      creditBalance: row.creditBalance.toFixed(2),
      netCollected: row.netCollected.toFixed(2),
      outstandingAmount: row.outstandingAmount.toFixed(2),
      lastInvoiceAt: row.lastInvoiceAt ? row.lastInvoiceAt.toISOString() : null,
    };
  }

  // ===========================================================================
  // 1. Rent Configuration & Revision History
  // ===========================================================================

  async getRentSettings(
    actorUserId: string,
    organizationId: string,
    query: {
      scopeType?: RentSettingScopeType;
      propertyId?: string;
      roomId?: string;
      bedId?: string;
      allocationId?: string;
    },
  ): Promise<{
    settings: readonly RentSettingData[];
    effectiveSetting: RentSettingData;
    revisionHistory: readonly RentRevisionHistoryItem[];
  }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId ?? '', organizationId },
      async (tx) => {
        const membership = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(membership.permissions, ['billing.view', 'billing.settings.manage']);

        const [settings, revisions] = await Promise.all([
          tx.rentSetting.findMany({
            where: {
              organizationId,
              ...(query.scopeType ? { scopeType: query.scopeType } : {}),
              ...(query.propertyId ? { propertyId: query.propertyId } : {}),
              ...(query.roomId ? { roomId: query.roomId } : {}),
              ...(query.bedId ? { bedId: query.bedId } : {}),
              ...(query.allocationId ? { allocationId: query.allocationId } : {}),
            },
            orderBy: { updatedAt: 'desc' },
          }),
          tx.rentRevisionHistory.findMany({
            where: { organizationId },
            include: { changedByUser: { select: { fullName: true } } },
            orderBy: { createdAt: 'desc' },
            take: 50,
          }),
        ]);

        const effectiveSetting = await this.resolveEffectiveRentSetting(tx, organizationId, query);

        return {
          settings: settings.map(mapRentSetting),
          effectiveSetting,
          revisionHistory: revisions.map((rev) => ({
            id: rev.id,
            rentSettingId: rev.rentSettingId,
            scopeType: rev.scopeType as RentSettingScopeType,
            previousMonthlyRent: rev.previousMonthlyRent
              ? rev.previousMonthlyRent.toFixed(2)
              : null,
            newMonthlyRent: rev.newMonthlyRent ? rev.newMonthlyRent.toFixed(2) : null,
            previousWeeklyRent: rev.previousWeeklyRent ? rev.previousWeeklyRent.toFixed(2) : null,
            newWeeklyRent: rev.newWeeklyRent ? rev.newWeeklyRent.toFixed(2) : null,
            effectiveFrom: isoDateOnly(rev.effectiveFrom),
            reason: rev.reason,
            changedByName: rev.changedByUser?.fullName ?? null,
            createdAt: rev.createdAt.toISOString(),
          })),
        };
      },
    );
  }

  async upsertRentSettings(
    actorUserId: string,
    organizationId: string,
    input: UpsertRentSettingInput,
    meta: RequestMetadata,
  ): Promise<{ setting: RentSettingData; revision: RentRevisionHistoryItem | null }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId ?? '', organizationId },
      async (tx) => {
        const membership = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(membership.permissions, ['billing.settings.manage']);

        if (input.scopeType === 'property') {
          if (!input.propertyId) throw badRequest('propertyId is required for property scope');
          const prop = await tx.property.findFirst({
            where: { id: input.propertyId, organizationId },
          });
          if (!prop) throw notFound('Property not found in active organization');
        } else if (input.scopeType === 'room') {
          if (!input.roomId) throw badRequest('roomId is required for room scope');
          const room = await tx.room.findFirst({ where: { id: input.roomId, organizationId } });
          if (!room) throw notFound('Room not found in active organization');
        } else if (input.scopeType === 'bed') {
          if (!input.bedId) throw badRequest('bedId is required for bed scope');
          const bed = await tx.bed.findFirst({ where: { id: input.bedId, organizationId } });
          if (!bed) throw notFound('Bed not found in active organization');
        } else if (input.scopeType === 'allocation') {
          if (!input.allocationId)
            throw badRequest('allocationId is required for allocation scope');
          const alloc = await tx.bedAllocation.findFirst({
            where: { id: input.allocationId, organizationId },
          });
          if (!alloc) throw notFound('Allocation not found in active organization');
        }

        const existing = await tx.rentSetting.findFirst({
          where: {
            organizationId,
            scopeType: input.scopeType,
            ...(input.scopeType === 'property' ? { propertyId: input.propertyId! } : {}),
            ...(input.scopeType === 'room' ? { roomId: input.roomId! } : {}),
            ...(input.scopeType === 'bed' ? { bedId: input.bedId! } : {}),
            ...(input.scopeType === 'allocation' ? { allocationId: input.allocationId! } : {}),
          },
        });

        const effectiveDate = new Date(
          `${(input.effectiveFrom ?? todayIstIsoDate()).slice(0, 10)}T00:00:00.000Z`,
        );

        const dataPayload = {
          billingFrequency: input.billingFrequency ?? existing?.billingFrequency ?? 'monthly',
          monthlyRent:
            input.monthlyRent !== undefined
              ? input.monthlyRent
                ? new Prisma.Decimal(fromPaise(toPaise(input.monthlyRent)))
                : null
              : (existing?.monthlyRent ?? null),
          weeklyRent:
            input.weeklyRent !== undefined
              ? input.weeklyRent
                ? new Prisma.Decimal(fromPaise(toPaise(input.weeklyRent)))
                : null
              : (existing?.weeklyRent ?? null),
          customCycleDays:
            input.customCycleDays !== undefined
              ? input.customCycleDays
              : (existing?.customCycleDays ?? null),
          billingStartDay: input.billingStartDay ?? existing?.billingStartDay ?? 1,
          invoiceGenerationDay: input.invoiceGenerationDay ?? existing?.invoiceGenerationDay ?? 1,
          paymentDueDay: input.paymentDueDay ?? existing?.paymentDueDay ?? 5,
          gracePeriodDays: input.gracePeriodDays ?? existing?.gracePeriodDays ?? 3,
          lateFeeType: input.lateFeeType ?? existing?.lateFeeType ?? 'none',
          lateFeeValue:
            input.lateFeeValue !== undefined
              ? new Prisma.Decimal(fromPaise(toPaise(input.lateFeeValue)))
              : (existing?.lateFeeValue ?? new Prisma.Decimal('0.00')),
          securityDepositReference:
            input.securityDepositReference !== undefined
              ? new Prisma.Decimal(fromPaise(toPaise(input.securityDepositReference)))
              : (existing?.securityDepositReference ?? new Prisma.Decimal('0.00')),
          prorationMethod: input.prorationMethod ?? existing?.prorationMethod ?? 'actual_days',
          taxRatePercent:
            input.taxRatePercent !== undefined
              ? new Prisma.Decimal(fromPaise(toPaise(input.taxRatePercent)))
              : (existing?.taxRatePercent ?? new Prisma.Decimal('0.00')),
          taxLabel: input.taxLabel !== undefined ? input.taxLabel : (existing?.taxLabel ?? null),
          maxDiscountPercent:
            input.maxDiscountPercent !== undefined
              ? new Prisma.Decimal(fromPaise(toPaise(input.maxDiscountPercent)))
              : (existing?.maxDiscountPercent ?? new Prisma.Decimal('100.00')),
          maxDiscountAmount:
            input.maxDiscountAmount !== undefined
              ? input.maxDiscountAmount
                ? new Prisma.Decimal(fromPaise(toPaise(input.maxDiscountAmount)))
                : null
              : (existing?.maxDiscountAmount ?? null),
          autoGenerateEnabled: input.autoGenerateEnabled ?? existing?.autoGenerateEnabled ?? true,
          billFutureReservations:
            input.billFutureReservations ?? existing?.billFutureReservations ?? false,
          autoIncludeRecurringCharges:
            input.autoIncludeRecurringCharges ?? existing?.autoIncludeRecurringCharges ?? true,
          allowOverpaymentCredit:
            input.allowOverpaymentCredit ?? existing?.allowOverpaymentCredit ?? false,
          effectiveFrom: effectiveDate,
          notes: input.notes !== undefined ? input.notes : (existing?.notes ?? null),
          updatedByUserId: actorUserId,
        };

        const saved = existing
          ? await tx.rentSetting.update({
              where: { id: existing.id },
              data: dataPayload,
            })
          : await tx.rentSetting.create({
              data: {
                organizationId,
                scopeType: input.scopeType,
                propertyId: input.scopeType === 'property' ? input.propertyId! : null,
                roomId: input.scopeType === 'room' ? input.roomId! : null,
                bedId: input.scopeType === 'bed' ? input.bedId! : null,
                allocationId: input.scopeType === 'allocation' ? input.allocationId! : null,
                currency: 'INR',
                ...dataPayload,
              },
            });

        const prevMonthly = existing?.monthlyRent ? existing.monthlyRent.toFixed(2) : null;
        const newMonthly = saved.monthlyRent ? saved.monthlyRent.toFixed(2) : null;
        const prevWeekly = existing?.weeklyRent ? existing.weeklyRent.toFixed(2) : null;
        const newWeekly = saved.weeklyRent ? saved.weeklyRent.toFixed(2) : null;

        let revisionItem: RentRevisionHistoryItem | null = null;
        if (
          !existing ||
          prevMonthly !== newMonthly ||
          prevWeekly !== newWeekly ||
          Boolean(input.reason)
        ) {
          const rev = await tx.rentRevisionHistory.create({
            data: {
              organizationId,
              rentSettingId: saved.id,
              scopeType: input.scopeType,
              previousMonthlyRent: existing?.monthlyRent ?? null,
              newMonthlyRent: saved.monthlyRent,
              previousWeeklyRent: existing?.weeklyRent ?? null,
              newWeeklyRent: saved.weeklyRent,
              effectiveFrom: effectiveDate,
              reason: input.reason ?? 'Rent setting configured',
              changedByUserId: actorUserId,
            },
            include: { changedByUser: { select: { fullName: true } } },
          });
          revisionItem = {
            id: rev.id,
            rentSettingId: rev.rentSettingId,
            scopeType: rev.scopeType as RentSettingScopeType,
            previousMonthlyRent: rev.previousMonthlyRent
              ? rev.previousMonthlyRent.toFixed(2)
              : null,
            newMonthlyRent: rev.newMonthlyRent ? rev.newMonthlyRent.toFixed(2) : null,
            previousWeeklyRent: rev.previousWeeklyRent ? rev.previousWeeklyRent.toFixed(2) : null,
            newWeeklyRent: rev.newWeeklyRent ? rev.newWeeklyRent.toFixed(2) : null,
            effectiveFrom: isoDateOnly(rev.effectiveFrom),
            reason: rev.reason,
            changedByName: rev.changedByUser?.fullName ?? null,
            createdAt: rev.createdAt.toISOString(),
          };
        }

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'rent.settings.updated',
          targetType: 'rent_setting',
          targetId: saved.id,
          metadata: {
            scopeType: input.scopeType,
            newMonthlyRent: newMonthly,
            prorationMethod: saved.prorationMethod,
          },
          ipAddress: meta.ipAddress,
        });

        return { setting: mapRentSetting(saved), revision: revisionItem };
      },
    );
  }

  // ===========================================================================
  // 2. Billing Cycles
  // ===========================================================================

  async listBillingCycles(
    actorUserId: string,
    organizationId: string,
    query: { propertyId?: string; billingPeriodKey?: string },
  ): Promise<{ cycles: readonly BillingCycleData[] }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId ?? '', organizationId },
      async (tx) => {
        const membership = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(membership.permissions, ['billing.view', 'billing.settings.manage']);

        const cycles = await tx.billingCycle.findMany({
          where: {
            organizationId,
            ...(query.propertyId ? { propertyId: query.propertyId } : {}),
            ...(query.billingPeriodKey ? { billingPeriodKey: query.billingPeriodKey } : {}),
          },
          include: { property: { select: { propertyName: true } } },
          orderBy: [{ periodStart: 'desc' }, { createdAt: 'desc' }],
        });

        return {
          cycles: cycles.map((c) => ({
            id: c.id,
            organizationId: c.organizationId,
            propertyId: c.propertyId,
            propertyName: c.property?.propertyName ?? null,
            cycleName: c.cycleName,
            cycleType: c.cycleType as BillingCycleType,
            billingPeriodKey: c.billingPeriodKey,
            billingStartDay: c.billingStartDay,
            generationDay: c.generationDay,
            dueDay: c.dueDay,
            periodStart: isoDateOnly(c.periodStart),
            periodEnd: isoDateOnly(c.periodEnd),
            generationDate: isoDateOnly(c.generationDate),
            dueDate: isoDateOnly(c.dueDate),
            status: c.status as 'open' | 'closed',
            createdAt: c.createdAt.toISOString(),
          })),
        };
      },
    );
  }

  async upsertBillingCycle(
    actorUserId: string,
    organizationId: string,
    input: UpsertBillingCycleInput,
    meta: RequestMetadata,
  ): Promise<{ cycle: BillingCycleData }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId ?? '', organizationId },
      async (tx) => {
        const membership = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(membership.permissions, ['billing.settings.manage']);

        if (input.propertyId) {
          const prop = await tx.property.findFirst({
            where: { id: input.propertyId, organizationId },
          });
          if (!prop) throw notFound('Property not found in active organization');
        }

        const existing = await tx.billingCycle.findFirst({
          where: {
            organizationId,
            propertyId: input.propertyId ?? null,
            billingPeriodKey: input.billingPeriodKey,
          },
        });

        const periodStartDate = new Date(`${input.periodStart.slice(0, 10)}T00:00:00.000Z`);
        const periodEndDate = new Date(`${input.periodEnd.slice(0, 10)}T00:00:00.000Z`);
        const generationDate = new Date(`${input.generationDate.slice(0, 10)}T00:00:00.000Z`);
        const dueDate = new Date(`${input.dueDate.slice(0, 10)}T00:00:00.000Z`);

        const saved = existing
          ? await tx.billingCycle.update({
              where: { id: existing.id },
              data: {
                cycleName: input.cycleName,
                cycleType: input.cycleType,
                billingStartDay: input.billingStartDay ?? 1,
                generationDay: input.generationDay ?? 1,
                dueDay: input.dueDay ?? 5,
                periodStart: periodStartDate,
                periodEnd: periodEndDate,
                generationDate,
                dueDate,
              },
              include: { property: { select: { propertyName: true } } },
            })
          : await tx.billingCycle.create({
              data: {
                organizationId,
                propertyId: input.propertyId ?? null,
                cycleName: input.cycleName,
                cycleType: input.cycleType,
                billingPeriodKey: input.billingPeriodKey,
                billingStartDay: input.billingStartDay ?? 1,
                generationDay: input.generationDay ?? 1,
                dueDay: input.dueDay ?? 5,
                periodStart: periodStartDate,
                periodEnd: periodEndDate,
                generationDate,
                dueDate,
              },
              include: { property: { select: { propertyName: true } } },
            });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'billing.cycle.saved',
          targetType: 'billing_cycle',
          targetId: saved.id,
          metadata: {
            billingPeriodKey: saved.billingPeriodKey,
            cycleType: saved.cycleType,
          },
          ipAddress: meta.ipAddress,
        });

        return {
          cycle: {
            id: saved.id,
            organizationId: saved.organizationId,
            propertyId: saved.propertyId,
            propertyName: saved.property?.propertyName ?? null,
            cycleName: saved.cycleName,
            cycleType: saved.cycleType as BillingCycleType,
            billingPeriodKey: saved.billingPeriodKey,
            billingStartDay: saved.billingStartDay,
            generationDay: saved.generationDay,
            dueDay: saved.dueDay,
            periodStart: isoDateOnly(saved.periodStart),
            periodEnd: isoDateOnly(saved.periodEnd),
            generationDate: isoDateOnly(saved.generationDate),
            dueDate: isoDateOnly(saved.dueDate),
            status: saved.status as 'open' | 'closed',
            createdAt: saved.createdAt.toISOString(),
          },
        };
      },
    );
  }

  // ===========================================================================
  // 3. Invoice Generation Engine (Single, Bulk, Retries, Scheduled)
  // ===========================================================================

  private async getInvoiceDetailInTx(
    tx: DbClient,
    organizationId: string,
    invoiceId: string,
  ): Promise<InvoiceDetailData> {
    const invoice = await tx.invoice.findFirst({
      where: { id: invoiceId, organizationId },
      include: {
        items: { orderBy: { createdAt: 'asc' } },
        adjustments: {
          include: {
            approvedByUser: { select: { fullName: true } },
            createdByUser: { select: { fullName: true } },
          },
          orderBy: { createdAt: 'desc' },
        },
        lateFees: {
          include: {
            waivedByUser: { select: { fullName: true } },
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!invoice) {
      throw notFound('Invoice not found');
    }

    return {
      ...mapInvoice(invoice),
      items: invoice.items.map((item) => ({
        id: item.id,
        itemType: item.itemType as InvoiceItemData['itemType'],
        description: item.description,
        quantity: item.quantity.toFixed(2),
        unitPrice: item.unitPrice.toFixed(2),
        amount: item.amount.toFixed(2),
        referenceId: item.referenceId,
        createdAt: item.createdAt.toISOString(),
      })),
      adjustments: invoice.adjustments.map((adj) => ({
        id: adj.id,
        invoiceId: adj.invoiceId,
        tenantId: adj.tenantId,
        adjustmentType: adj.adjustmentType as InvoiceAdjustmentType,
        amount: adj.amount.toFixed(2),
        reason: adj.reason,
        approvedByName: adj.approvedByUser?.fullName ?? null,
        createdByName: adj.createdByUser?.fullName ?? null,
        createdAt: adj.createdAt.toISOString(),
      })),
      lateFees: invoice.lateFees.map((lf) => ({
        id: lf.id,
        organizationId: lf.organizationId,
        invoiceId: lf.invoiceId,
        tenantId: lf.tenantId,
        policyId: lf.policyId,
        feeType: lf.feeType,
        appliedForDate: isoDateOnly(lf.appliedForDate),
        amount: lf.amount.toFixed(2),
        status: lf.status as LateFeeRecordData['status'],
        waivedReason: lf.waivedReason,
        waivedByName: lf.waivedByUser?.fullName ?? null,
        waivedAt: lf.waivedAt ? lf.waivedAt.toISOString() : null,
        createdAt: lf.createdAt.toISOString(),
      })),
    };
  }

  private async generateInvoiceForAllocationInTx(
    tx: DbClient,
    organizationId: string,
    actorUserId: string | null,
    input: {
      allocationId: string;
      billingPeriodKey: string;
      periodStart: string;
      periodEnd: string;
      invoiceDate?: string;
      dueDate?: string;
      issueImmediately?: boolean;
      includeFutureReservations?: boolean;
      idempotencyKey?: string;
      notes?: string | null;
      billingCycleId?: string | null;
    },
    meta: RequestMetadata,
    mode: 'single' | 'batch',
  ): Promise<{ invoice: InvoiceDetailData | null; created: boolean; skippedReason?: string }> {
    const cleanStart = input.periodStart.slice(0, 10);
    const cleanEnd = input.periodEnd.slice(0, 10);

    // 1. Check idempotency key first
    if (input.idempotencyKey) {
      const idempHit = await tx.invoice.findFirst({
        where: {
          organizationId,
          idempotencyKey: input.idempotencyKey,
          status: { notIn: ['cancelled', 'void'] },
        },
      });
      if (idempHit) {
        const detail = await this.getInvoiceDetailInTx(tx, organizationId, idempHit.id);
        return { invoice: detail, created: false, skippedReason: 'idempotency_hit' };
      }
    }

    // 2. Check existing active invoice for (allocationId, billingPeriodKey)
    const duplicate = await tx.invoice.findFirst({
      where: {
        organizationId,
        allocationId: input.allocationId,
        billingPeriodKey: input.billingPeriodKey,
        status: { notIn: ['cancelled', 'void'] },
      },
    });
    if (duplicate) {
      if (mode === 'single') {
        throw conflict(
          'BILLING_CONFLICT',
          `Invoice ${duplicate.invoiceNumber} already exists for this allocation and period (${input.billingPeriodKey})`,
        );
      }
      return { invoice: null, created: false, skippedReason: 'duplicate_period' };
    }

    // 3. Load allocation with snapshots
    const allocation = await tx.bedAllocation.findFirst({
      where: { id: input.allocationId, organizationId },
      include: {
        organization: {
          include: { businessProfile: true },
        },
        tenant: true,
        bed: {
          include: {
            room: {
              include: {
                floor: {
                  include: {
                    building: {
                      include: {
                        property: true,
                      },
                    },
                  },
                },
              },
            },
          },
        },
        transfersFrom: {
          orderBy: { effectiveDate: 'asc' },
          take: 1,
        },
      },
    });
    if (!allocation) {
      throw notFound('Allocation not found in active organization');
    }
    const allocRoom = allocation.bed.room;
    const allocProperty = allocRoom.floor.building.property;

    const effectiveSetting = await this.resolveEffectiveRentSetting(tx, organizationId, {
      propertyId: allocation.propertyId,
      roomId: allocation.roomId,
      bedId: allocation.bedId,
      allocationId: allocation.id,
    });

    const allowFuture =
      input.includeFutureReservations ?? effectiveSetting.billFutureReservations ?? false;

    const eligibleStatuses = allowFuture
      ? ['reserved', 'confirmed', 'checked_in', 'checked_out', 'transferred']
      : ['checked_in', 'checked_out', 'transferred'];

    if (!eligibleStatuses.includes(allocation.status)) {
      if (mode === 'single') {
        throw badRequest(
          `Allocation ${allocation.allocationCode} with status '${allocation.status}' is not eligible for billing under current rules`,
        );
      }
      return { invoice: null, created: false, skippedReason: 'ineligible_status' };
    }

    if (allocation.status === 'cancelled') {
      return { invoice: null, created: false, skippedReason: 'cancelled' };
    }

    // 4. Compute exact stay window clamped inside [periodStart, periodEnd]
    const allocStart = isoDateOnly(allocation.startDate);
    let allocEnd = cleanEnd;

    if (allocation.status === 'transferred' && allocation.transfersFrom[0]) {
      // Transfer out: new allocation bills from effectiveDate onward, old bills through day before effectiveDate
      const transferEffective = isoDateOnly(allocation.transfersFrom[0].effectiveDate);
      allocEnd = minIsoDate(allocEnd, addDaysIso(transferEffective, -1));
    } else if (allocation.actualCheckoutAt) {
      allocEnd = minIsoDate(allocEnd, isoDateOnly(allocation.actualCheckoutAt));
    } else if (allocation.expectedEndDate && allocation.status === 'checked_out') {
      allocEnd = minIsoDate(allocEnd, isoDateOnly(allocation.expectedEndDate));
    }

    const clampedStart = maxIsoDate(cleanStart, allocStart);
    const clampedEnd = minIsoDate(cleanEnd, allocEnd);

    if (inclusiveDaysBetween(clampedStart, clampedEnd) <= 0) {
      if (mode === 'single') {
        throw badRequest('Allocation stay dates do not overlap the requested billing period');
      }
      return { invoice: null, created: false, skippedReason: 'no_period_overlap' };
    }

    // Agreed rent recorded during Phase 7 takes precedence unless explicit allocation-level override exists
    const monthlyRentPaise =
      effectiveSetting.scopeType === 'allocation' && effectiveSetting.monthlyRent
        ? toPaise(effectiveSetting.monthlyRent)
        : toPaise(allocation.agreedMonthlyRent);

    const { proratedRentPaise, details: prorationDetails } = computeProratedRent({
      periodStart: cleanStart,
      periodEnd: cleanEnd,
      method: effectiveSetting.prorationMethod,
      segments: [
        {
          label: `Room ${allocRoom.roomNumber} / Bed ${allocation.bed.bedLabel}`,
          startDate: clampedStart,
          endDate: clampedEnd,
          monthlyRentPaise,
        },
      ],
    });

    // 5. Gather pending additional/utility charges matching this tenant/allocation & period
    const pendingCharges = await tx.additionalCharge.findMany({
      where: {
        organizationId,
        billingPeriodKey: input.billingPeriodKey,
        status: 'pending',
        includeInMonthlyInvoice: true,
        OR: [
          { allocationId: allocation.id },
          { allocationId: null, tenantId: allocation.tenantId },
          {
            allocationId: null,
            tenantId: null,
            bedId: allocation.bedId,
          },
        ],
      },
      orderBy: { createdAt: 'asc' },
    });

    // Also include active recurring charges from earlier periods if not already created for this billingPeriodKey
    const recurringCarryCharges: typeof pendingCharges = [];
    if (effectiveSetting.autoIncludeRecurringCharges) {
      const recurringTemplates = await tx.additionalCharge.findMany({
        where: {
          organizationId,
          recurrence: 'recurring',
          includeInMonthlyInvoice: true,
          billingPeriodKey: { not: input.billingPeriodKey },
          status: { not: 'cancelled' },
          OR: [
            { allocationId: allocation.id },
            { allocationId: null, tenantId: allocation.tenantId },
          ],
        },
      });
      const existingDescriptions = new Set(
        pendingCharges.map((c) => `${c.categoryKey}::${c.description}`),
      );
      for (const tpl of recurringTemplates) {
        const key = `${tpl.categoryKey}::${tpl.description}`;
        if (existingDescriptions.has(key)) continue;
        // Check if this recurring charge already exists for billingPeriodKey
        const already = await tx.additionalCharge.findFirst({
          where: {
            organizationId,
            billingPeriodKey: input.billingPeriodKey,
            categoryKey: tpl.categoryKey,
            description: tpl.description,
            OR: [{ allocationId: allocation.id }, { tenantId: allocation.tenantId }],
          },
        });
        if (!already) {
          const cloned = await tx.additionalCharge.create({
            data: {
              organizationId,
              propertyId: tpl.propertyId ?? allocation.propertyId,
              categoryId: tpl.categoryId,
              categoryKey: tpl.categoryKey,
              description: tpl.description,
              chargeScope: tpl.chargeScope,
              recurrence: 'recurring',
              amount: tpl.amount,
              billingPeriodKey: input.billingPeriodKey,
              tenantId: allocation.tenantId,
              allocationId: allocation.id,
              bedId: allocation.bedId,
              includeInMonthlyInvoice: true,
              status: 'pending',
              createdByUserId: actorUserId,
            },
          });
          recurringCarryCharges.push(cloned);
          existingDescriptions.add(key);
        }
      }
    }

    const chargesToBill = [...pendingCharges, ...recurringCarryCharges];
    const additionalChargesPaise = chargesToBill.reduce((sum, ch) => sum + toPaise(ch.amount), 0);

    // 6. Gather active pre-configured discounts for tenant/allocation
    const activeDiscounts = await tx.billingDiscount.findMany({
      where: {
        organizationId,
        tenantId: allocation.tenantId,
        status: 'active',
        invoiceId: null,
        OR: [{ allocationId: allocation.id }, { allocationId: null }],
      },
      orderBy: { createdAt: 'asc' },
    });

    const subtotalBeforeDiscountPaise = proratedRentPaise + additionalChargesPaise;
    let totalDiscountPaise = 0;
    const appliedDiscounts: Array<{ id: string; reason: string; amountPaise: number }> = [];

    for (const disc of activeDiscounts) {
      if (disc.validFrom && isoDateOnly(disc.validFrom) > cleanEnd) continue;
      if (disc.validTo && isoDateOnly(disc.validTo) < cleanStart) continue;
      const remainingBase = Math.max(0, subtotalBeforeDiscountPaise - totalDiscountPaise);
      if (remainingBase <= 0) break;

      const calc = computeBoundedDiscountPaise({
        discountType: disc.discountType as BillingDiscountType,
        value: disc.value,
        baseAmountPaise: remainingBase,
        maxDiscountPercent: effectiveSetting.maxDiscountPercent,
        maxDiscountAmount: effectiveSetting.maxDiscountAmount,
      });

      if (calc.discountPaise > 0) {
        totalDiscountPaise += calc.discountPaise;
        appliedDiscounts.push({
          id: disc.id,
          reason: disc.reason,
          amountPaise: calc.discountPaise,
        });
      }
    }

    // 7. Compute Tax
    const taxableBasePaise = Math.max(0, subtotalBeforeDiscountPaise - totalDiscountPaise);
    const taxRateBps = toPaise(effectiveSetting.taxRatePercent);
    const taxAmountPaise = applyBasisPoints(taxableBasePaise, taxRateBps);
    const totalAmountPaise = taxableBasePaise + taxAmountPaise;

    // 8. Compute previous outstanding reference (informational only; does NOT alter totalAmount)
    const priorUnpaid = await tx.invoice.findMany({
      where: {
        organizationId,
        tenantId: allocation.tenantId,
        status: { in: ['issued', 'partially_paid', 'overdue'] },
      },
      select: { balanceDue: true },
    });
    const prevOutstandingPaise = priorUnpaid.reduce((acc, inv) => acc + toPaise(inv.balanceDue), 0);

    // 9. Generate unique sequential invoiceNumber within organization
    const periodPrefix = `INV-${input.billingPeriodKey.replace(/[^A-Za-z0-9]/g, '')}-`;
    const existingCount = await tx.invoice.count({
      where: { organizationId, invoiceNumber: { startsWith: periodPrefix } },
    });
    let seq = existingCount + 1;
    let invoiceNumber = `${periodPrefix}${String(seq).padStart(4, '0')}`;
    while (
      await tx.invoice.findFirst({
        where: { organizationId, invoiceNumber },
        select: { id: true },
      })
    ) {
      seq += 1;
      invoiceNumber = `${periodPrefix}${String(seq).padStart(4, '0')}`;
    }

    const dueDateIso = (
      input.dueDate ?? addDaysIso(cleanStart, Math.max(effectiveSetting.paymentDueDay - 1, 4))
    ).slice(0, 10);
    const defaultInvoiceDateIso =
      dueDateIso < todayIstIsoDate() ? minIsoDate(cleanStart, dueDateIso) : todayIstIsoDate();
    const invoiceDateIso = (input.invoiceDate ?? defaultInvoiceDateIso).slice(0, 10);
    if (dueDateIso < invoiceDateIso) {
      throw badRequest('Invoice due date cannot be earlier than invoice date');
    }

    const businessDisplayName =
      allocation.organization.businessProfile?.displayName || allocation.organization.name;
    const propertyAddress = [allocProperty.addressLine1, allocProperty.city, allocProperty.state]
      .filter(Boolean)
      .join(', ');

    const now = new Date();
    const issueNow = Boolean(input.issueImmediately);
    const initialStatus: InvoiceStatus = issueNow ? 'issued' : 'draft';

    const createdInvoice = await tx.invoice.create({
      data: {
        organizationId,
        propertyId: allocation.propertyId,
        tenantId: allocation.tenantId,
        allocationId: allocation.id,
        billingCycleId: input.billingCycleId ?? null,
        invoiceNumber,
        idempotencyKey: input.idempotencyKey ?? null,
        billingPeriodKey: input.billingPeriodKey,
        currency: effectiveSetting.currency,
        organizationNameSnapshot: businessDisplayName,
        propertyNameSnapshot: allocProperty.propertyName,
        propertyAddressSnapshot: propertyAddress || allocProperty.city,
        tenantCodeSnapshot: allocation.tenant.tenantCode,
        tenantNameSnapshot: allocation.tenant.fullName,
        roomNumberSnapshot: allocRoom.roomNumber,
        bedLabelSnapshot: allocation.bed.bedLabel,
        periodStart: new Date(`${cleanStart}T00:00:00.000Z`),
        periodEnd: new Date(`${cleanEnd}T00:00:00.000Z`),
        invoiceDate: new Date(`${invoiceDateIso}T00:00:00.000Z`),
        dueDate: new Date(`${dueDateIso}T00:00:00.000Z`),
        baseMonthlyRent: new Prisma.Decimal(fromPaise(monthlyRentPaise)),
        proratedRent: new Prisma.Decimal(fromPaise(proratedRentPaise)),
        additionalChargesTotal: new Prisma.Decimal(fromPaise(additionalChargesPaise)),
        discountTotal: new Prisma.Decimal(fromPaise(totalDiscountPaise)),
        lateFeeTotal: new Prisma.Decimal('0.00'),
        adjustmentsTotal: new Prisma.Decimal('0.00'),
        taxRatePercent: new Prisma.Decimal(effectiveSetting.taxRatePercent),
        taxLabel: effectiveSetting.taxLabel,
        taxAmount: new Prisma.Decimal(fromPaise(taxAmountPaise)),
        totalAmount: new Prisma.Decimal(fromPaise(totalAmountPaise)),
        amountPaid: new Prisma.Decimal('0.00'),
        balanceDue: new Prisma.Decimal(fromPaise(totalAmountPaise)),
        previousOutstandingReference: new Prisma.Decimal(fromPaise(prevOutstandingPaise)),
        prorationDetails: prorationDetails as unknown as Prisma.InputJsonValue,
        status: initialStatus,
        notes: input.notes ?? null,
        issuedAt: issueNow ? now : null,
        createdByUserId: actorUserId,
        issuedByUserId: issueNow ? actorUserId : null,
      },
    });

    // 10. Create itemized invoice_items
    const itemRows: Prisma.InvoiceItemCreateManyInput[] = [
      {
        organizationId,
        invoiceId: createdInvoice.id,
        itemType: prorationDetails.isProrated ? 'prorated_rent' : 'rent',
        description: prorationDetails.isProrated
          ? `Prorated Rent (${prorationDetails.eligibleDays}/${prorationDetails.totalDaysInPeriod} days) — Room ${allocRoom.roomNumber} Bed ${allocation.bed.bedLabel}`
          : `Monthly Rent (${input.billingPeriodKey}) — Room ${allocRoom.roomNumber} Bed ${allocation.bed.bedLabel}`,
        quantity: new Prisma.Decimal('1.00'),
        unitPrice: new Prisma.Decimal(fromPaise(proratedRentPaise)),
        amount: new Prisma.Decimal(fromPaise(proratedRentPaise)),
        referenceId: allocation.id,
        metadata: prorationDetails as unknown as Prisma.InputJsonValue,
      },
    ];

    for (const charge of chargesToBill) {
      itemRows.push({
        organizationId,
        invoiceId: createdInvoice.id,
        itemType: charge.chargeScope === 'meter_based' ? 'utility_charge' : 'additional_charge',
        description: `${charge.categoryKey.toUpperCase()}: ${charge.description}`,
        quantity: new Prisma.Decimal('1.00'),
        unitPrice: charge.amount,
        amount: charge.amount,
        referenceId: charge.id,
        metadata: { categoryKey: charge.categoryKey, recurrence: charge.recurrence },
      });
    }

    for (const d of appliedDiscounts) {
      itemRows.push({
        organizationId,
        invoiceId: createdInvoice.id,
        itemType: 'discount',
        description: `Discount: ${d.reason}`,
        quantity: new Prisma.Decimal('1.00'),
        unitPrice: new Prisma.Decimal(fromPaise(-d.amountPaise)),
        amount: new Prisma.Decimal(fromPaise(-d.amountPaise)),
        referenceId: d.id,
        metadata: {},
      });
    }

    if (taxAmountPaise > 0) {
      itemRows.push({
        organizationId,
        invoiceId: createdInvoice.id,
        itemType: 'tax',
        description: `${effectiveSetting.taxLabel ?? 'Tax'} (${effectiveSetting.taxRatePercent}%)`,
        quantity: new Prisma.Decimal('1.00'),
        unitPrice: new Prisma.Decimal(fromPaise(taxAmountPaise)),
        amount: new Prisma.Decimal(fromPaise(taxAmountPaise)),
        referenceId: null,
        metadata: {},
      });
    }

    await tx.invoiceItem.createMany({ data: itemRows });

    if (chargesToBill.length > 0) {
      await tx.additionalCharge.updateMany({
        where: {
          id: { in: chargesToBill.map((c) => c.id) },
          organizationId,
        },
        data: {
          status: 'billed',
          billedInvoiceId: createdInvoice.id,
        },
      });
    }

    for (const d of appliedDiscounts) {
      await tx.billingDiscount.update({
        where: { id: d.id },
        data: {
          status: 'applied',
          invoiceId: createdInvoice.id,
          computedAmount: new Prisma.Decimal(fromPaise(d.amountPaise)),
        },
      });
    }

    await this.reconcileTenantBillingLedger(tx, organizationId, allocation.tenantId);

    await writeAuditLog(tx, {
      actorUserId,
      organizationId,
      action: issueNow ? 'invoice.generated_and_issued' : 'invoice.generated',
      targetType: 'invoice',
      targetId: createdInvoice.id,
      metadata: {
        invoiceNumber: createdInvoice.invoiceNumber,
        billingPeriodKey: createdInvoice.billingPeriodKey,
        totalAmount: createdInvoice.totalAmount.toFixed(2),
        isProrated: prorationDetails.isProrated,
      },
      ipAddress: meta.ipAddress,
    });

    const detail = await this.getInvoiceDetailInTx(tx, organizationId, createdInvoice.id);
    return { invoice: detail, created: true };
  }

  async generateSingleInvoice(
    actorUserId: string,
    organizationId: string,
    input: GenerateSingleInvoiceInput,
    meta: RequestMetadata,
  ): Promise<{ invoice: InvoiceDetailData; created: boolean }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId ?? '', organizationId },
      async (tx) => {
        const membership = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(membership.permissions, ['billing.generate']);

        const result = await this.generateInvoiceForAllocationInTx(
          tx,
          organizationId,
          actorUserId,
          input,
          meta,
          'single',
        );
        if (!result.invoice) {
          throw conflict('BILLING_CONFLICT', 'Invoice could not be generated for this allocation');
        }
        return { invoice: result.invoice, created: result.created };
      },
    );
  }

  async bulkGenerateInvoices(
    actorUserId: string | null,
    organizationId: string,
    input: BulkGenerateInvoicesInput,
    meta: RequestMetadata,
    jobType: InvoiceGenerationLogData['jobType'] = 'bulk',
    retryOfLogId?: string | null,
  ): Promise<{
    job: InvoiceGenerationLogData;
    invoicesCreated: number;
    invoicesSkipped: number;
    failedCount: number;
    invoices: readonly InvoiceData[];
  }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId ?? '', organizationId },
      async (tx) => {
        if (actorUserId) {
          const membership = await loadActiveMembershipContext(tx, actorUserId, organizationId);
          assertAnyPermission(membership.permissions, ['billing.generate']);
        }

        if (input.idempotencyKey) {
          const prevLog = await tx.invoiceGenerationLog.findFirst({
            where: {
              organizationId,
              idempotencyKey: input.idempotencyKey,
              status: 'completed',
            },
            include: { triggeredByUser: { select: { fullName: true } } },
          });
          if (prevLog) {
            return {
              job: {
                id: prevLog.id,
                organizationId: prevLog.organizationId,
                propertyId: prevLog.propertyId,
                jobType: prevLog.jobType as InvoiceGenerationLogData['jobType'],
                billingPeriodKey: prevLog.billingPeriodKey,
                status: prevLog.status as InvoiceGenerationLogData['status'],
                invoicesCreated: prevLog.invoicesCreated,
                invoicesSkipped: prevLog.invoicesSkipped,
                failedCount: prevLog.failedCount,
                errorSummary: prevLog.errorSummary,
                triggeredByName: prevLog.triggeredByUser?.fullName ?? null,
                startedAt: prevLog.startedAt.toISOString(),
                completedAt: prevLog.completedAt ? prevLog.completedAt.toISOString() : null,
              },
              invoicesCreated: prevLog.invoicesCreated,
              invoicesSkipped: prevLog.invoicesSkipped,
              failedCount: prevLog.failedCount,
              invoices: [],
            };
          }
        }

        const orgPrefs = await this.resolveEffectiveRentSetting(tx, organizationId, {
          propertyId: input.propertyId ?? null,
        });
        const includeFuture = input.includeFutureReservations ?? orgPrefs.billFutureReservations;

        const eligibleStatuses = includeFuture
          ? ['reserved', 'confirmed', 'checked_in', 'checked_out', 'transferred']
          : ['checked_in', 'checked_out', 'transferred'];

        const allocations = await tx.bedAllocation.findMany({
          where: {
            organizationId,
            ...(input.propertyId ? { propertyId: input.propertyId } : {}),
            status: { in: eligibleStatuses },
            startDate: { lte: new Date(`${input.periodEnd.slice(0, 10)}T00:00:00.000Z`) },
          },
          select: { id: true },
          orderBy: { createdAt: 'asc' },
        });

        const jobLog = await tx.invoiceGenerationLog.create({
          data: {
            organizationId,
            propertyId: input.propertyId ?? null,
            jobType,
            billingPeriodKey: input.billingPeriodKey,
            idempotencyKey: input.idempotencyKey ?? null,
            status: 'running',
            details: {
              periodStart: input.periodStart,
              periodEnd: input.periodEnd,
              issueImmediately: Boolean(input.issueImmediately),
              includeFutureReservations: includeFuture,
            },
            retryOfLogId: retryOfLogId ?? null,
            triggeredByUserId: actorUserId,
          },
        });

        let invoicesCreated = 0;
        let invoicesSkipped = 0;
        let failedCount = 0;
        const errors: string[] = [];
        const createdInvoices: InvoiceData[] = [];

        for (const alloc of allocations) {
          try {
            const res = await this.generateInvoiceForAllocationInTx(
              tx,
              organizationId,
              actorUserId,
              {
                allocationId: alloc.id,
                billingPeriodKey: input.billingPeriodKey,
                periodStart: input.periodStart,
                periodEnd: input.periodEnd,
                invoiceDate: input.invoiceDate,
                dueDate: input.dueDate,
                issueImmediately: input.issueImmediately,
                includeFutureReservations: includeFuture,
              },
              meta,
              'batch',
            );
            if (res.created && res.invoice) {
              invoicesCreated += 1;
              createdInvoices.push(res.invoice);
            } else {
              invoicesSkipped += 1;
            }
          } catch (err) {
            failedCount += 1;
            errors.push(err instanceof Error ? err.message : String(err));
          }
        }

        const finalStatus: InvoiceGenerationLogData['status'] =
          failedCount === 0 ? 'completed' : invoicesCreated > 0 ? 'partial_failed' : 'failed';

        const completed = await tx.invoiceGenerationLog.update({
          where: { id: jobLog.id },
          data: {
            status: finalStatus,
            invoicesCreated,
            invoicesSkipped,
            failedCount,
            errorSummary: errors.length > 0 ? errors.slice(0, 5).join('; ') : null,
            completedAt: new Date(),
          },
          include: { triggeredByUser: { select: { fullName: true } } },
        });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'billing.bulk_generate',
          targetType: 'invoice_generation_log',
          targetId: completed.id,
          metadata: {
            billingPeriodKey: input.billingPeriodKey,
            invoicesCreated,
            invoicesSkipped,
            failedCount,
            status: finalStatus,
          },
          ipAddress: meta.ipAddress,
        });

        return {
          job: {
            id: completed.id,
            organizationId: completed.organizationId,
            propertyId: completed.propertyId,
            jobType: completed.jobType as InvoiceGenerationLogData['jobType'],
            billingPeriodKey: completed.billingPeriodKey,
            status: completed.status as InvoiceGenerationLogData['status'],
            invoicesCreated: completed.invoicesCreated,
            invoicesSkipped: completed.invoicesSkipped,
            failedCount: completed.failedCount,
            errorSummary: completed.errorSummary,
            triggeredByName: completed.triggeredByUser?.fullName ?? null,
            startedAt: completed.startedAt.toISOString(),
            completedAt: completed.completedAt ? completed.completedAt.toISOString() : null,
          },
          invoicesCreated,
          invoicesSkipped,
          failedCount,
          invoices: createdInvoices,
        };
      },
    );
  }

  async listGenerationJobs(
    actorUserId: string,
    organizationId: string,
  ): Promise<{ jobs: readonly InvoiceGenerationLogData[] }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId ?? '', organizationId },
      async (tx) => {
        const membership = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(membership.permissions, ['billing.view', 'billing.generate']);

        const logs = await tx.invoiceGenerationLog.findMany({
          where: { organizationId },
          include: { triggeredByUser: { select: { fullName: true } } },
          orderBy: { createdAt: 'desc' },
          take: 40,
        });

        return {
          jobs: logs.map((l) => ({
            id: l.id,
            organizationId: l.organizationId,
            propertyId: l.propertyId,
            jobType: l.jobType as InvoiceGenerationLogData['jobType'],
            billingPeriodKey: l.billingPeriodKey,
            status: l.status as InvoiceGenerationLogData['status'],
            invoicesCreated: l.invoicesCreated,
            invoicesSkipped: l.invoicesSkipped,
            failedCount: l.failedCount,
            errorSummary: l.errorSummary,
            triggeredByName: l.triggeredByUser?.fullName ?? null,
            startedAt: l.startedAt.toISOString(),
            completedAt: l.completedAt ? l.completedAt.toISOString() : null,
          })),
        };
      },
    );
  }

  async retryGenerationJob(
    actorUserId: string,
    organizationId: string,
    jobId: string,
    meta: RequestMetadata,
  ): Promise<{ job: InvoiceGenerationLogData; invoicesCreated: number }> {
    const existing = await withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId ?? '', organizationId },
      async (tx) => {
        const membership = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(membership.permissions, ['billing.generate']);

        const log = await tx.invoiceGenerationLog.findFirst({
          where: { id: jobId, organizationId },
        });
        if (!log) throw notFound('Invoice generation job not found');
        return log;
      },
    );

    const details = (existing.details ?? {}) as Partial<{
      periodStart: string;
      periodEnd: string;
      issueImmediately: boolean;
      includeFutureReservations: boolean;
    }>;

    const parsedParts = /^\d{4}-\d{2}$/.test(existing.billingPeriodKey)
      ? parseIsoDateParts(`${existing.billingPeriodKey}-01`)
      : parseIsoDateParts(todayIstIsoDate());

    const fallbackBounds = resolveBillingPeriodBounds({
      year: parsedParts.year,
      month: parsedParts.month,
      cycleType: 'calendar_month',
    });

    const result = await this.bulkGenerateInvoices(
      actorUserId,
      organizationId,
      {
        propertyId: existing.propertyId,
        billingPeriodKey: existing.billingPeriodKey,
        periodStart: details.periodStart ?? fallbackBounds.periodStart,
        periodEnd: details.periodEnd ?? fallbackBounds.periodEnd,
        issueImmediately: Boolean(details.issueImmediately),
        includeFutureReservations: Boolean(details.includeFutureReservations),
      },
      meta,
      'bulk',
      existing.id,
    );

    return {
      job: result.job,
      invoicesCreated: result.invoicesCreated,
    };
  }

  /**
   * Called safely by the background scheduler for organizations with `autoGenerateEnabled = true`.
   */
  async runScheduledBillingTick(): Promise<{
    organizationsProcessed: number;
    invoicesCreated: number;
    lateFeesApplied: number;
  }> {
    const todayIst = todayIstIsoDate();
    const { year, month, day } = parseIsoDateParts(todayIst);
    const bounds = resolveBillingPeriodBounds({
      year,
      month,
      cycleType: 'calendar_month',
    });

    const orgs = await withSystemAuthContext(this.prisma, this.env.DB_APP_ROLE, async (tx) =>
      tx.organization.findMany({
        where: { status: 'active' },
        select: { id: true },
      }),
    );

    let organizationsProcessed = 0;
    let invoicesCreated = 0;
    let lateFeesApplied = 0;

    for (const org of orgs) {
      const setting = await withTenantContext(
        this.prisma,
        this.env.DB_APP_ROLE,
        { userId: '', organizationId: org.id },
        (tx) => this.resolveEffectiveRentSetting(tx, org.id, {}),
      );

      if (setting.autoGenerateEnabled && day >= setting.invoiceGenerationDay) {
        const res = await this.bulkGenerateInvoices(
          null,
          org.id,
          {
            billingPeriodKey: bounds.billingPeriodKey,
            periodStart: bounds.periodStart,
            periodEnd: bounds.periodEnd,
            invoiceDate: bounds.generationDate,
            dueDate: bounds.dueDate,
            issueImmediately: true,
            includeFutureReservations: setting.billFutureReservations,
            idempotencyKey: `scheduled-${org.id}-${bounds.billingPeriodKey}`,
          },
          { ipAddress: '127.0.0.1', userAgent: 'roomorah-billing-scheduler' },
          'scheduled_monthly',
        );
        invoicesCreated += res.invoicesCreated;
      }

      const lateRes = await this.applyLateFees(
        null,
        org.id,
        { appliedForDate: todayIst },
        { ipAddress: '127.0.0.1', userAgent: 'roomorah-billing-scheduler' },
      );
      lateFeesApplied += lateRes.appliedCount;
      organizationsProcessed += 1;
    }

    return { organizationsProcessed, invoicesCreated, lateFeesApplied };
  }

  // ===========================================================================
  // 4. Invoices Query, PDF Export, Issue, Cancel, Adjustments
  // ===========================================================================

  async listInvoices(
    actorUserId: string,
    organizationId: string,
    query: {
      propertyId?: string;
      tenantId?: string;
      allocationId?: string;
      billingPeriodKey?: string;
      status?: InvoiceStatus;
      search?: string;
      sortBy: 'invoiceDate' | 'dueDate' | 'totalAmount' | 'createdAt';
      sortOrder: 'asc' | 'desc';
      page: number;
      limit: number;
    },
  ): Promise<{
    items: readonly InvoiceData[];
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId ?? '', organizationId },
      async (tx) => {
        const membership = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(membership.permissions, ['billing.view']);

        const trimmed = query.search?.trim();
        const where: Prisma.InvoiceWhereInput = {
          organizationId,
          ...(query.propertyId ? { propertyId: query.propertyId } : {}),
          ...(query.tenantId ? { tenantId: query.tenantId } : {}),
          ...(query.allocationId ? { allocationId: query.allocationId } : {}),
          ...(query.billingPeriodKey ? { billingPeriodKey: query.billingPeriodKey } : {}),
          ...(query.status ? { status: query.status } : {}),
          ...(trimmed
            ? {
                OR: [
                  { invoiceNumber: { contains: trimmed, mode: 'insensitive' } },
                  { tenantNameSnapshot: { contains: trimmed, mode: 'insensitive' } },
                  { tenantCodeSnapshot: { contains: trimmed, mode: 'insensitive' } },
                  { roomNumberSnapshot: { contains: trimmed, mode: 'insensitive' } },
                ],
              }
            : {}),
        };

        const orderByMap: Record<typeof query.sortBy, Prisma.InvoiceOrderByWithRelationInput> = {
          invoiceDate: { invoiceDate: query.sortOrder },
          dueDate: { dueDate: query.sortOrder },
          totalAmount: { totalAmount: query.sortOrder },
          createdAt: { createdAt: query.sortOrder },
        };

        const [total, rows] = await Promise.all([
          tx.invoice.count({ where }),
          tx.invoice.findMany({
            where,
            orderBy: [orderByMap[query.sortBy], { createdAt: 'desc' }],
            skip: (query.page - 1) * query.limit,
            take: query.limit,
          }),
        ]);

        return {
          items: rows.map(mapInvoice),
          page: query.page,
          limit: query.limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / query.limit)),
        };
      },
    );
  }

  async getInvoiceDetail(
    actorUserId: string,
    organizationId: string,
    invoiceId: string,
  ): Promise<InvoiceDetailData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId ?? '', organizationId },
      async (tx) => {
        const membership = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(membership.permissions, ['billing.view']);
        return this.getInvoiceDetailInTx(tx, organizationId, invoiceId);
      },
    );
  }

  async getInvoicePdfBuffer(
    actorUserId: string,
    organizationId: string,
    invoiceId: string,
  ): Promise<{ filename: string; buffer: Buffer }> {
    const invoice = await this.getInvoiceDetail(actorUserId, organizationId, invoiceId);
    const buffer = buildInvoicePdf(invoice);
    return {
      filename: `${invoice.invoiceNumber}.pdf`,
      buffer,
    };
  }

  async issueInvoice(
    actorUserId: string,
    organizationId: string,
    invoiceId: string,
    meta: RequestMetadata,
  ): Promise<InvoiceDetailData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId ?? '', organizationId },
      async (tx) => {
        const membership = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(membership.permissions, ['billing.invoice.issue']);

        const invoice = await tx.invoice.findFirst({ where: { id: invoiceId, organizationId } });
        if (!invoice) throw notFound('Invoice not found');
        if (invoice.status !== 'draft') {
          throw conflict(
            'BILLING_CONFLICT',
            `Only draft invoices can be issued (current status: '${invoice.status}')`,
          );
        }

        const todayIso = todayIstIsoDate();
        const targetStatus: InvoiceStatus =
          isoDateOnly(invoice.dueDate) < todayIso && toPaise(invoice.balanceDue) > 0
            ? 'overdue'
            : 'issued';

        await tx.invoice.update({
          where: { id: invoice.id },
          data: {
            status: targetStatus,
            issuedAt: new Date(),
            issuedByUserId: actorUserId,
          },
        });

        await this.reconcileTenantBillingLedger(tx, organizationId, invoice.tenantId);

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'invoice.issued',
          targetType: 'invoice',
          targetId: invoice.id,
          metadata: { invoiceNumber: invoice.invoiceNumber, status: targetStatus },
          ipAddress: meta.ipAddress,
        });

        return this.getInvoiceDetailInTx(tx, organizationId, invoice.id);
      },
    );
  }

  async cancelInvoice(
    actorUserId: string,
    organizationId: string,
    invoiceId: string,
    input: { reason: string; voidInvoice: boolean },
    meta: RequestMetadata,
  ): Promise<InvoiceDetailData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId ?? '', organizationId },
      async (tx) => {
        const membership = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(membership.permissions, ['billing.invoice.cancel']);

        const invoice = await tx.invoice.findFirst({ where: { id: invoiceId, organizationId } });
        if (!invoice) throw notFound('Invoice not found');
        if (invoice.status === 'cancelled' || invoice.status === 'void') {
          throw conflict('BILLING_CONFLICT', 'Invoice is already cancelled or voided');
        }
        if (invoice.status === 'paid' || toPaise(invoice.amountPaid) > 0) {
          throw conflict('BILLING_CONFLICT', 'Cannot cancel an invoice that has recorded payments');
        }

        const nextStatus: InvoiceStatus = input.voidInvoice ? 'void' : 'cancelled';

        await tx.invoice.update({
          where: { id: invoice.id },
          data: {
            status: nextStatus,
            cancellationReason: input.reason,
            cancelledAt: new Date(),
            balanceDue: new Prisma.Decimal('0.00'),
          },
        });

        // Release linked pending charges only when a draft invoice is cancelled cleanly
        if (invoice.status === 'draft') {
          await tx.additionalCharge.updateMany({
            where: { organizationId, billedInvoiceId: invoice.id },
            data: { status: 'pending', billedInvoiceId: null },
          });
        }

        await this.reconcileTenantBillingLedger(tx, organizationId, invoice.tenantId);

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: nextStatus === 'void' ? 'invoice.voided' : 'invoice.cancelled',
          targetType: 'invoice',
          targetId: invoice.id,
          metadata: { invoiceNumber: invoice.invoiceNumber, reason: input.reason },
          ipAddress: meta.ipAddress,
        });

        return this.getInvoiceDetailInTx(tx, organizationId, invoice.id);
      },
    );
  }

  async adjustInvoice(
    actorUserId: string,
    organizationId: string,
    invoiceId: string,
    input: AdjustInvoiceInput,
    meta: RequestMetadata,
  ): Promise<{ adjustment: InvoiceAdjustmentData; invoice: InvoiceDetailData }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId ?? '', organizationId },
      async (tx) => {
        const membership = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(membership.permissions, ['billing.adjust']);

        const invoice = await tx.invoice.findFirst({ where: { id: invoiceId, organizationId } });
        if (!invoice) throw notFound('Invoice not found');
        if (invoice.status === 'cancelled' || invoice.status === 'void') {
          throw conflict('BILLING_CONFLICT', 'Cannot adjust a cancelled or void invoice');
        }

        const amtPaise = toPaise(input.amount);
        if (amtPaise <= 0) {
          throw badRequest('Adjustment amount must be greater than zero');
        }

        const isReduction =
          input.adjustmentType === 'credit_note' ||
          input.adjustmentType === 'discount' ||
          input.adjustmentType === 'waiver';

        const currentBalancePaise = toPaise(invoice.balanceDue);
        if (isReduction && amtPaise > currentBalancePaise) {
          throw badRequest(
            `Credit / discount adjustment (INR ${fromPaise(amtPaise)}) cannot exceed remaining balance due (INR ${fromPaise(currentBalancePaise)})`,
          );
        }

        const signedDeltaPaise = isReduction ? -amtPaise : amtPaise;
        const newAdjustmentsTotalPaise = toPaise(invoice.adjustmentsTotal) + signedDeltaPaise;
        const newTotalAmountPaise = Math.max(0, toPaise(invoice.totalAmount) + signedDeltaPaise);
        const newBalanceDuePaise = Math.max(0, currentBalancePaise + signedDeltaPaise);

        const adjustment = await tx.invoiceAdjustment.create({
          data: {
            organizationId,
            invoiceId: invoice.id,
            tenantId: invoice.tenantId,
            adjustmentType: input.adjustmentType,
            amount: new Prisma.Decimal(fromPaise(amtPaise)),
            reason: input.reason,
            approvedByUserId: actorUserId,
            createdByUserId: actorUserId,
          },
          include: {
            approvedByUser: { select: { fullName: true } },
            createdByUser: { select: { fullName: true } },
          },
        });

        await tx.invoiceItem.create({
          data: {
            organizationId,
            invoiceId: invoice.id,
            itemType: 'adjustment',
            description: `${input.adjustmentType.replace(/_/g, ' ').toUpperCase()}: ${input.reason}`,
            quantity: new Prisma.Decimal('1.00'),
            unitPrice: new Prisma.Decimal(fromPaise(signedDeltaPaise)),
            amount: new Prisma.Decimal(fromPaise(signedDeltaPaise)),
            referenceId: adjustment.id,
            metadata: { adjustmentType: input.adjustmentType },
          },
        });

        const nextStatus: InvoiceStatus =
          invoice.status !== 'draft' && newBalanceDuePaise === 0
            ? 'paid'
            : (invoice.status as InvoiceStatus);

        await tx.invoice.update({
          where: { id: invoice.id },
          data: {
            adjustmentsTotal: new Prisma.Decimal(fromPaise(newAdjustmentsTotalPaise)),
            totalAmount: new Prisma.Decimal(fromPaise(newTotalAmountPaise)),
            balanceDue: new Prisma.Decimal(fromPaise(newBalanceDuePaise)),
            status: nextStatus,
          },
        });

        await this.reconcileTenantBillingLedger(tx, organizationId, invoice.tenantId);

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'invoice.adjusted',
          targetType: 'invoice_adjustment',
          targetId: adjustment.id,
          metadata: {
            invoiceNumber: invoice.invoiceNumber,
            adjustmentType: input.adjustmentType,
            amount: fromPaise(amtPaise),
            reason: input.reason,
          },
          ipAddress: meta.ipAddress,
        });

        const detail = await this.getInvoiceDetailInTx(tx, organizationId, invoice.id);
        return {
          adjustment: {
            id: adjustment.id,
            invoiceId: adjustment.invoiceId,
            tenantId: adjustment.tenantId,
            adjustmentType: adjustment.adjustmentType as InvoiceAdjustmentType,
            amount: adjustment.amount.toFixed(2),
            reason: adjustment.reason,
            approvedByName: adjustment.approvedByUser?.fullName ?? null,
            createdByName: adjustment.createdByUser?.fullName ?? null,
            createdAt: adjustment.createdAt.toISOString(),
          },
          invoice: detail,
        };
      },
    );
  }

  // ===========================================================================
  // 5. Additional Charges
  // ===========================================================================

  async listAdditionalCharges(
    actorUserId: string,
    organizationId: string,
    query: {
      propertyId?: string;
      tenantId?: string;
      billingPeriodKey?: string;
      categoryKey?: string;
      status?: ChargeStatus;
    },
  ): Promise<{
    categories: readonly AdditionalChargeCategoryData[];
    charges: readonly AdditionalChargeData[];
  }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId ?? '', organizationId },
      async (tx) => {
        const membership = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(membership.permissions, ['billing.view', 'billing.charges.manage']);

        const [categories, charges] = await Promise.all([
          tx.additionalChargeCategory.findMany({
            where: {
              isActive: true,
              OR: [{ organizationId: null }, { organizationId }],
            },
            orderBy: [{ isSystem: 'desc' }, { displayName: 'asc' }],
          }),
          tx.additionalCharge.findMany({
            where: {
              organizationId,
              ...(query.propertyId ? { propertyId: query.propertyId } : {}),
              ...(query.tenantId ? { tenantId: query.tenantId } : {}),
              ...(query.billingPeriodKey ? { billingPeriodKey: query.billingPeriodKey } : {}),
              ...(query.categoryKey ? { categoryKey: query.categoryKey } : {}),
              ...(query.status ? { status: query.status } : {}),
            },
            include: {
              property: { select: { propertyName: true } },
              tenant: { select: { fullName: true } },
              createdByUser: { select: { fullName: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: 200,
          }),
        ]);

        return {
          categories: categories.map((c) => ({
            id: c.id,
            organizationId: c.organizationId,
            categoryKey: c.categoryKey,
            displayName: c.displayName,
            isSystem: c.isSystem,
            defaultIncludeInMonthly: c.defaultIncludeInMonthly,
            isActive: c.isActive,
          })),
          charges: charges.map((ch) => ({
            id: ch.id,
            organizationId: ch.organizationId,
            propertyId: ch.propertyId,
            propertyName: ch.property?.propertyName ?? null,
            categoryKey: ch.categoryKey,
            description: ch.description,
            chargeScope: ch.chargeScope as ChargeScope,
            recurrence: ch.recurrence as ChargeRecurrence,
            amount: ch.amount.toFixed(2),
            billingPeriodKey: ch.billingPeriodKey,
            tenantId: ch.tenantId,
            tenantName: ch.tenant?.fullName ?? null,
            allocationId: ch.allocationId,
            bedId: ch.bedId,
            includeInMonthlyInvoice: ch.includeInMonthlyInvoice,
            billedInvoiceId: ch.billedInvoiceId,
            status: ch.status as ChargeStatus,
            createdByName: ch.createdByUser?.fullName ?? null,
            createdAt: ch.createdAt.toISOString(),
            updatedAt: ch.updatedAt.toISOString(),
          })),
        };
      },
    );
  }

  async createAdditionalCharge(
    actorUserId: string,
    organizationId: string,
    input: CreateAdditionalChargeInput,
    meta: RequestMetadata,
  ): Promise<{ charge: AdditionalChargeData }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId ?? '', organizationId },
      async (tx) => {
        const membership = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(membership.permissions, ['billing.charges.manage']);

        if (input.propertyId) {
          const prop = await tx.property.findFirst({
            where: { id: input.propertyId, organizationId },
          });
          if (!prop) throw notFound('Property not found in active organization');
        }

        if (input.tenantId) {
          const tenant = await tx.tenant.findFirst({
            where: { id: input.tenantId, organizationId },
          });
          if (!tenant) throw notFound('Tenant not found in active organization');
        }

        let category = await tx.additionalChargeCategory.findFirst({
          where: {
            categoryKey: input.categoryKey,
            OR: [{ organizationId }, { organizationId: null }],
          },
        });
        if (!category) {
          category = await tx.additionalChargeCategory.create({
            data: {
              organizationId,
              categoryKey: input.categoryKey,
              displayName: input.categoryKey.replace(/_/g, ' '),
              isSystem: false,
              defaultIncludeInMonthly: input.includeInMonthlyInvoice ?? true,
            },
          });
        }

        const amountStr = fromPaise(toPaise(input.amount));

        const created = await tx.additionalCharge.create({
          data: {
            organizationId,
            propertyId: input.propertyId ?? null,
            categoryId: category.id,
            categoryKey: input.categoryKey,
            description: input.description,
            chargeScope: input.chargeScope ?? 'per_tenant',
            recurrence: input.recurrence ?? 'one_time',
            amount: new Prisma.Decimal(amountStr),
            billingPeriodKey: input.billingPeriodKey,
            tenantId: input.tenantId ?? null,
            allocationId: input.allocationId ?? null,
            bedId: input.bedId ?? null,
            includeInMonthlyInvoice: input.includeInMonthlyInvoice ?? true,
            status: 'pending',
            createdByUserId: actorUserId,
          },
          include: {
            property: { select: { propertyName: true } },
            tenant: { select: { fullName: true } },
            createdByUser: { select: { fullName: true } },
          },
        });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'billing.charge.created',
          targetType: 'additional_charge',
          targetId: created.id,
          metadata: {
            categoryKey: created.categoryKey,
            amount: created.amount.toFixed(2),
            billingPeriodKey: created.billingPeriodKey,
          },
          ipAddress: meta.ipAddress,
        });

        return {
          charge: {
            id: created.id,
            organizationId: created.organizationId,
            propertyId: created.propertyId,
            propertyName: created.property?.propertyName ?? null,
            categoryKey: created.categoryKey,
            description: created.description,
            chargeScope: created.chargeScope as ChargeScope,
            recurrence: created.recurrence as ChargeRecurrence,
            amount: created.amount.toFixed(2),
            billingPeriodKey: created.billingPeriodKey,
            tenantId: created.tenantId,
            tenantName: created.tenant?.fullName ?? null,
            allocationId: created.allocationId,
            bedId: created.bedId,
            includeInMonthlyInvoice: created.includeInMonthlyInvoice,
            billedInvoiceId: created.billedInvoiceId,
            status: created.status as ChargeStatus,
            createdByName: created.createdByUser?.fullName ?? null,
            createdAt: created.createdAt.toISOString(),
            updatedAt: created.updatedAt.toISOString(),
          },
        };
      },
    );
  }

  async updateAdditionalCharge(
    actorUserId: string,
    organizationId: string,
    chargeId: string,
    input: UpdateAdditionalChargeInput,
    meta: RequestMetadata,
  ): Promise<{ charge: AdditionalChargeData }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId ?? '', organizationId },
      async (tx) => {
        const membership = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(membership.permissions, ['billing.charges.manage']);

        const existing = await tx.additionalCharge.findFirst({
          where: { id: chargeId, organizationId },
        });
        if (!existing) throw notFound('Additional charge not found');
        if (existing.status === 'billed') {
          throw conflict(
            'BILLING_CONFLICT',
            'Cannot modify a charge that has already been billed onto an invoice',
          );
        }

        const updated = await tx.additionalCharge.update({
          where: { id: existing.id },
          data: {
            description: input.description ?? existing.description,
            amount:
              input.amount !== undefined
                ? new Prisma.Decimal(fromPaise(toPaise(input.amount)))
                : existing.amount,
            includeInMonthlyInvoice:
              input.includeInMonthlyInvoice ?? existing.includeInMonthlyInvoice,
            status: input.status ?? existing.status,
          },
          include: {
            property: { select: { propertyName: true } },
            tenant: { select: { fullName: true } },
            createdByUser: { select: { fullName: true } },
          },
        });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'billing.charge.updated',
          targetType: 'additional_charge',
          targetId: updated.id,
          metadata: { status: updated.status, amount: updated.amount.toFixed(2) },
          ipAddress: meta.ipAddress,
        });

        return {
          charge: {
            id: updated.id,
            organizationId: updated.organizationId,
            propertyId: updated.propertyId,
            propertyName: updated.property?.propertyName ?? null,
            categoryKey: updated.categoryKey,
            description: updated.description,
            chargeScope: updated.chargeScope as ChargeScope,
            recurrence: updated.recurrence as ChargeRecurrence,
            amount: updated.amount.toFixed(2),
            billingPeriodKey: updated.billingPeriodKey,
            tenantId: updated.tenantId,
            tenantName: updated.tenant?.fullName ?? null,
            allocationId: updated.allocationId,
            bedId: updated.bedId,
            includeInMonthlyInvoice: updated.includeInMonthlyInvoice,
            billedInvoiceId: updated.billedInvoiceId,
            status: updated.status as ChargeStatus,
            createdByName: updated.createdByUser?.fullName ?? null,
            createdAt: updated.createdAt.toISOString(),
            updatedAt: updated.updatedAt.toISOString(),
          },
        };
      },
    );
  }

  async deleteAdditionalCharge(
    actorUserId: string,
    organizationId: string,
    chargeId: string,
    meta: RequestMetadata,
  ): Promise<{ deleted: boolean }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId ?? '', organizationId },
      async (tx) => {
        const membership = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(membership.permissions, ['billing.charges.manage']);

        const existing = await tx.additionalCharge.findFirst({
          where: { id: chargeId, organizationId },
        });
        if (!existing) throw notFound('Additional charge not found');
        if (existing.status === 'billed') {
          throw conflict(
            'BILLING_CONFLICT',
            'Cannot remove a charge already linked to a generated invoice',
          );
        }

        await tx.additionalCharge.delete({ where: { id: existing.id } });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'billing.charge.deleted',
          targetType: 'additional_charge',
          targetId: chargeId,
          metadata: { categoryKey: existing.categoryKey, amount: existing.amount.toFixed(2) },
          ipAddress: meta.ipAddress,
        });

        return { deleted: true };
      },
    );
  }

  // ===========================================================================
  // 6. Utilities & Meter Readings
  // ===========================================================================

  async listUtilityMeters(
    actorUserId: string,
    organizationId: string,
    query: { propertyId?: string; roomId?: string },
  ): Promise<{ meters: readonly UtilityMeterData[] }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId ?? '', organizationId },
      async (tx) => {
        const membership = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(membership.permissions, ['billing.view', 'billing.charges.manage']);

        const meters = await tx.utilityMeter.findMany({
          where: {
            organizationId,
            ...(query.propertyId ? { propertyId: query.propertyId } : {}),
            ...(query.roomId ? { roomId: query.roomId } : {}),
          },
          include: {
            property: { select: { propertyName: true } },
            room: { select: { roomNumber: true } },
            readings: {
              orderBy: [{ readingDate: 'desc' }, { createdAt: 'desc' }],
              take: 1,
            },
          },
          orderBy: { createdAt: 'desc' },
        });

        return {
          meters: meters.map((m) => ({
            id: m.id,
            organizationId: m.organizationId,
            propertyId: m.propertyId,
            propertyName: m.property.propertyName,
            roomId: m.roomId,
            roomNumber: m.room?.roomNumber ?? null,
            meterNumber: m.meterNumber,
            utilityType: m.utilityType as UtilityType,
            meterName: m.meterName,
            allocationMethod: m.allocationMethod as UtilityAllocationMethod,
            unitRate: m.unitRate.toFixed(2),
            status: m.status as 'active' | 'inactive',
            latestReading: m.readings[0] ? m.readings[0].currentReading.toFixed(2) : null,
            createdAt: m.createdAt.toISOString(),
          })),
        };
      },
    );
  }

  async createUtilityMeter(
    actorUserId: string,
    organizationId: string,
    input: CreateUtilityMeterInput,
    meta: RequestMetadata,
  ): Promise<{ meter: UtilityMeterData }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId ?? '', organizationId },
      async (tx) => {
        const membership = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(membership.permissions, ['billing.charges.manage']);

        const prop = await tx.property.findFirst({
          where: { id: input.propertyId, organizationId },
        });
        if (!prop) throw notFound('Property not found in active organization');

        if (input.roomId) {
          const room = await tx.room.findFirst({
            where: { id: input.roomId, propertyId: input.propertyId, organizationId },
          });
          if (!room) throw notFound('Room not found in specified property');
        }

        const dup = await tx.utilityMeter.findFirst({
          where: {
            organizationId,
            propertyId: input.propertyId,
            meterNumber: input.meterNumber,
          },
        });
        if (dup) {
          throw conflict(
            'BILLING_CONFLICT',
            `Meter number '${input.meterNumber}' already exists for this property`,
          );
        }

        const meter = await tx.utilityMeter.create({
          data: {
            organizationId,
            propertyId: input.propertyId,
            roomId: input.roomId ?? null,
            meterNumber: input.meterNumber,
            utilityType: input.utilityType ?? 'electricity',
            meterName: input.meterName,
            allocationMethod: input.allocationMethod ?? 'per_bed',
            unitRate: new Prisma.Decimal(fromPaise(toPaise(input.unitRate))),
          },
          include: {
            property: { select: { propertyName: true } },
            room: { select: { roomNumber: true } },
          },
        });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'utilities.meter.created',
          targetType: 'utility_meter',
          targetId: meter.id,
          metadata: { meterNumber: meter.meterNumber, utilityType: meter.utilityType },
          ipAddress: meta.ipAddress,
        });

        return {
          meter: {
            id: meter.id,
            organizationId: meter.organizationId,
            propertyId: meter.propertyId,
            propertyName: meter.property.propertyName,
            roomId: meter.roomId,
            roomNumber: meter.room?.roomNumber ?? null,
            meterNumber: meter.meterNumber,
            utilityType: meter.utilityType as UtilityType,
            meterName: meter.meterName,
            allocationMethod: meter.allocationMethod as UtilityAllocationMethod,
            unitRate: meter.unitRate.toFixed(2),
            status: meter.status as 'active' | 'inactive',
            latestReading: null,
            createdAt: meter.createdAt.toISOString(),
          },
        };
      },
    );
  }

  async listUtilityReadings(
    actorUserId: string,
    organizationId: string,
    query: { meterId?: string; propertyId?: string; billingPeriodKey?: string },
  ): Promise<{ meters: readonly UtilityMeterData[]; readings: readonly UtilityReadingData[] }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId ?? '', organizationId },
      async (tx) => {
        const membership = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(membership.permissions, ['billing.view', 'billing.charges.manage']);

        const [meters, readings] = await Promise.all([
          tx.utilityMeter.findMany({
            where: {
              organizationId,
              ...(query.propertyId ? { propertyId: query.propertyId } : {}),
            },
            include: {
              property: { select: { propertyName: true } },
              room: { select: { roomNumber: true } },
              readings: { orderBy: [{ readingDate: 'desc' }, { createdAt: 'desc' }], take: 1 },
            },
            orderBy: { createdAt: 'desc' },
          }),
          tx.utilityReading.findMany({
            where: {
              organizationId,
              ...(query.meterId ? { meterId: query.meterId } : {}),
              ...(query.propertyId ? { propertyId: query.propertyId } : {}),
              ...(query.billingPeriodKey ? { billingPeriodKey: query.billingPeriodKey } : {}),
            },
            include: {
              meter: true,
              property: { select: { propertyName: true } },
              room: { select: { roomNumber: true } },
              recordedBy: { select: { fullName: true } },
              allocations: {
                include: {
                  tenant: { select: { fullName: true, tenantCode: true } },
                },
              },
            },
            orderBy: [{ readingDate: 'desc' }, { createdAt: 'desc' }],
            take: 100,
          }),
        ]);

        return {
          meters: meters.map((m) => ({
            id: m.id,
            organizationId: m.organizationId,
            propertyId: m.propertyId,
            propertyName: m.property.propertyName,
            roomId: m.roomId,
            roomNumber: m.room?.roomNumber ?? null,
            meterNumber: m.meterNumber,
            utilityType: m.utilityType as UtilityType,
            meterName: m.meterName,
            allocationMethod: m.allocationMethod as UtilityAllocationMethod,
            unitRate: m.unitRate.toFixed(2),
            status: m.status as 'active' | 'inactive',
            latestReading: m.readings[0] ? m.readings[0].currentReading.toFixed(2) : null,
            createdAt: m.createdAt.toISOString(),
          })),
          readings: readings.map((r) => ({
            id: r.id,
            organizationId: r.organizationId,
            meterId: r.meterId,
            meterNumber: r.meter.meterNumber,
            meterName: r.meter.meterName,
            utilityType: r.meter.utilityType as UtilityType,
            propertyId: r.propertyId,
            propertyName: r.property.propertyName,
            roomId: r.roomId,
            roomNumber: r.room?.roomNumber ?? null,
            billingPeriodKey: r.billingPeriodKey,
            readingDate: isoDateOnly(r.readingDate),
            previousReading: r.previousReading.toFixed(2),
            currentReading: r.currentReading.toFixed(2),
            unitsConsumed: r.unitsConsumed.toFixed(2),
            pricePerUnit: r.pricePerUnit.toFixed(2),
            totalCharge: r.totalCharge.toFixed(2),
            allocationMethod: r.allocationMethod as UtilityAllocationMethod,
            isCorrection: r.isCorrection,
            correctionReason: r.correctionReason,
            recordedByName: r.recordedBy?.fullName ?? null,
            allocations: r.allocations.map((a): UtilityChargeAllocationData => ({
              id: a.id,
              readingId: a.readingId,
              tenantId: a.tenantId,
              tenantName: a.tenant.fullName,
              tenantCode: a.tenant.tenantCode,
              allocationId: a.allocationId,
              bedId: a.bedId,
              additionalChargeId: a.additionalChargeId,
              shareAmount: a.shareAmount.toFixed(2),
            })),
            createdAt: r.createdAt.toISOString(),
          })),
        };
      },
    );
  }

  async createUtilityReading(
    actorUserId: string,
    organizationId: string,
    input: CreateUtilityReadingInput,
    meta: RequestMetadata,
  ): Promise<{ reading: UtilityReadingData }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId ?? '', organizationId },
      async (tx) => {
        const membership = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(membership.permissions, ['billing.charges.manage']);

        const meter = await tx.utilityMeter.findFirst({
          where: { id: input.meterId, organizationId },
          include: {
            property: { select: { propertyName: true } },
            room: { select: { roomNumber: true } },
            readings: {
              orderBy: [{ readingDate: 'desc' }, { createdAt: 'desc' }],
              take: 1,
            },
          },
        });
        if (!meter) throw notFound('Utility meter not found in active organization');

        const latestPrevStr = meter.readings[0]
          ? meter.readings[0].currentReading.toFixed(2)
          : '0.00';
        const prevStr = fromPaise(toPaise(input.previousReading ?? latestPrevStr));
        const currStr = fromPaise(toPaise(input.currentReading));
        const prevUnits = toPaise(prevStr);
        const currUnits = toPaise(currStr);

        if (currUnits < prevUnits && !input.isCorrection) {
          throw badRequest(
            `Current reading (${currStr}) cannot be lower than previous reading (${prevStr}) unless recorded as an authorized correction`,
          );
        }
        if (
          input.isCorrection &&
          (!input.correctionReason || input.correctionReason.trim().length < 3)
        ) {
          throw badRequest('An authorized correction reason is required when marking isCorrection');
        }

        const pricePerUnitStr = fromPaise(toPaise(input.pricePerUnit ?? meter.unitRate));
        const calc = computeUtilityMeterCharge({
          previousReading: prevStr,
          currentReading: currStr,
          pricePerUnit: pricePerUnitStr,
        });

        const method: UtilityAllocationMethod =
          input.allocationMethod ?? (meter.allocationMethod as UtilityAllocationMethod);

        const reading = await tx.utilityReading.create({
          data: {
            organizationId,
            meterId: meter.id,
            propertyId: meter.propertyId,
            roomId: meter.roomId,
            billingPeriodKey: input.billingPeriodKey,
            readingDate: new Date(`${input.readingDate.slice(0, 10)}T00:00:00.000Z`),
            previousReading: new Prisma.Decimal(prevStr),
            currentReading: new Prisma.Decimal(currStr),
            unitsConsumed: new Prisma.Decimal(calc.unitsConsumed),
            pricePerUnit: new Prisma.Decimal(pricePerUnitStr),
            totalCharge: new Prisma.Decimal(calc.totalCharge),
            allocationMethod: method,
            isCorrection: Boolean(input.isCorrection),
            correctionReason: input.correctionReason ?? null,
            recordedByUserId: actorUserId,
          },
          include: { recordedBy: { select: { fullName: true } } },
        });

        // Distribute totalCharge across eligible tenants when positive charge > 0
        const createdAllocations: UtilityChargeAllocationData[] = [];
        if (calc.totalChargePaise > 0) {
          const activeAllocs = await tx.bedAllocation.findMany({
            where: {
              organizationId,
              propertyId: meter.propertyId,
              ...(meter.roomId ? { roomId: meter.roomId } : {}),
              status: 'checked_in',
            },
            include: {
              tenant: { select: { id: true, fullName: true, tenantCode: true } },
            },
            orderBy: { createdAt: 'asc' },
          });

          const categoryKey =
            meter.utilityType === 'electricity'
              ? 'electricity'
              : meter.utilityType === 'water'
                ? 'water'
                : 'other';

          const utilCategory = await tx.additionalChargeCategory.findFirst({
            where: { categoryKey, OR: [{ organizationId }, { organizationId: null }] },
          });

          if (method === 'custom' && input.customShares && input.customShares.length > 0) {
            const shareSum = input.customShares.reduce((s, sh) => s + toPaise(sh.shareAmount), 0);
            if (shareSum !== calc.totalChargePaise) {
              throw badRequest(
                `Custom utility share sum (INR ${fromPaise(shareSum)}) must equal total utility charge (INR ${calc.totalCharge})`,
              );
            }

            for (const custom of input.customShares) {
              const sharePaise = toPaise(custom.shareAmount);
              if (sharePaise <= 0) continue;
              const allocMatch = activeAllocs.find((a) => a.tenantId === custom.tenantId);
              const tenantRow =
                allocMatch?.tenant ??
                (await tx.tenant.findFirst({
                  where: { id: custom.tenantId, organizationId },
                  select: { id: true, fullName: true, tenantCode: true },
                }));
              if (!tenantRow) throw notFound('Custom utility share references an unknown tenant');

              const addCharge = await tx.additionalCharge.create({
                data: {
                  organizationId,
                  propertyId: meter.propertyId,
                  categoryId: utilCategory?.id ?? null,
                  categoryKey,
                  description: `${meter.meterName} (${calc.unitsConsumed} units @ INR ${pricePerUnitStr})`,
                  chargeScope: 'meter_based',
                  recurrence: 'one_time',
                  amount: new Prisma.Decimal(fromPaise(sharePaise)),
                  billingPeriodKey: input.billingPeriodKey,
                  tenantId: tenantRow.id,
                  allocationId: allocMatch?.id ?? null,
                  bedId: allocMatch?.bedId ?? null,
                  includeInMonthlyInvoice: true,
                  status: 'pending',
                  createdByUserId: actorUserId,
                },
              });

              const utilAlloc = await tx.utilityChargeAllocation.create({
                data: {
                  organizationId,
                  readingId: reading.id,
                  tenantId: tenantRow.id,
                  allocationId: allocMatch?.id ?? null,
                  bedId: allocMatch?.bedId ?? null,
                  additionalChargeId: addCharge.id,
                  shareAmount: new Prisma.Decimal(fromPaise(sharePaise)),
                },
              });

              createdAllocations.push({
                id: utilAlloc.id,
                readingId: reading.id,
                tenantId: tenantRow.id,
                tenantName: tenantRow.fullName,
                tenantCode: tenantRow.tenantCode,
                allocationId: utilAlloc.allocationId,
                bedId: utilAlloc.bedId,
                additionalChargeId: addCharge.id,
                shareAmount: utilAlloc.shareAmount.toFixed(2),
              });
            }
          } else if (activeAllocs.length > 0) {
            let recipients: Array<{
              tenantId: string;
              fullName: string;
              tenantCode: string;
              allocationId: string;
              bedId: string;
              weight: number;
            }> = [];

            if (method === 'equal') {
              // Equal split per unique checked-in tenant
              const uniqueTenants = new Map<string, (typeof activeAllocs)[0]>();
              for (const a of activeAllocs) {
                if (!uniqueTenants.has(a.tenantId)) {
                  uniqueTenants.set(a.tenantId, a);
                }
              }
              recipients = Array.from(uniqueTenants.values()).map((a) => ({
                tenantId: a.tenantId,
                fullName: a.tenant.fullName,
                tenantCode: a.tenant.tenantCode,
                allocationId: a.id,
                bedId: a.bedId,
                weight: 1,
              }));
            } else {
              // per_bed split across each active bed allocation
              recipients = activeAllocs.map((a) => ({
                tenantId: a.tenantId,
                fullName: a.tenant.fullName,
                tenantCode: a.tenant.tenantCode,
                allocationId: a.id,
                bedId: a.bedId,
                weight: 1,
              }));
            }

            const shares = splitAmountInPaise(
              calc.totalChargePaise,
              recipients.map((r) => r.weight),
            );

            for (let i = 0; i < recipients.length; i += 1) {
              const rec = recipients[i]!;
              const sharePaise = shares[i] ?? 0;
              if (sharePaise <= 0) continue;

              const addCharge = await tx.additionalCharge.create({
                data: {
                  organizationId,
                  propertyId: meter.propertyId,
                  categoryId: utilCategory?.id ?? null,
                  categoryKey,
                  description: `${meter.meterName} (${calc.unitsConsumed} units @ INR ${pricePerUnitStr})`,
                  chargeScope: 'meter_based',
                  recurrence: 'one_time',
                  amount: new Prisma.Decimal(fromPaise(sharePaise)),
                  billingPeriodKey: input.billingPeriodKey,
                  tenantId: rec.tenantId,
                  allocationId: rec.allocationId,
                  bedId: rec.bedId,
                  includeInMonthlyInvoice: true,
                  status: 'pending',
                  createdByUserId: actorUserId,
                },
              });

              const utilAlloc = await tx.utilityChargeAllocation.create({
                data: {
                  organizationId,
                  readingId: reading.id,
                  tenantId: rec.tenantId,
                  allocationId: rec.allocationId,
                  bedId: rec.bedId,
                  additionalChargeId: addCharge.id,
                  shareAmount: new Prisma.Decimal(fromPaise(sharePaise)),
                },
              });

              createdAllocations.push({
                id: utilAlloc.id,
                readingId: reading.id,
                tenantId: rec.tenantId,
                tenantName: rec.fullName,
                tenantCode: rec.tenantCode,
                allocationId: rec.allocationId,
                bedId: rec.bedId,
                additionalChargeId: addCharge.id,
                shareAmount: utilAlloc.shareAmount.toFixed(2),
              });
            }
          }
        }

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'utilities.reading.recorded',
          targetType: 'utility_reading',
          targetId: reading.id,
          metadata: {
            meterNumber: meter.meterNumber,
            unitsConsumed: calc.unitsConsumed,
            totalCharge: calc.totalCharge,
            isCorrection: Boolean(input.isCorrection),
          },
          ipAddress: meta.ipAddress,
        });

        return {
          reading: {
            id: reading.id,
            organizationId: reading.organizationId,
            meterId: meter.id,
            meterNumber: meter.meterNumber,
            meterName: meter.meterName,
            utilityType: meter.utilityType as UtilityType,
            propertyId: meter.propertyId,
            propertyName: meter.property.propertyName,
            roomId: meter.roomId,
            roomNumber: meter.room?.roomNumber ?? null,
            billingPeriodKey: reading.billingPeriodKey,
            readingDate: isoDateOnly(reading.readingDate),
            previousReading: reading.previousReading.toFixed(2),
            currentReading: reading.currentReading.toFixed(2),
            unitsConsumed: reading.unitsConsumed.toFixed(2),
            pricePerUnit: reading.pricePerUnit.toFixed(2),
            totalCharge: reading.totalCharge.toFixed(2),
            allocationMethod: method,
            isCorrection: reading.isCorrection,
            correctionReason: reading.correctionReason,
            recordedByName: reading.recordedBy?.fullName ?? null,
            allocations: createdAllocations,
            createdAt: reading.createdAt.toISOString(),
          },
        };
      },
    );
  }

  async listUtilityCharges(
    actorUserId: string,
    organizationId: string,
    query: { propertyId?: string; billingPeriodKey?: string },
  ): Promise<{ charges: readonly AdditionalChargeData[] }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId ?? '', organizationId },
      async (tx) => {
        const membership = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(membership.permissions, ['billing.view', 'billing.charges.manage']);

        const charges = await tx.additionalCharge.findMany({
          where: {
            organizationId,
            chargeScope: 'meter_based',
            ...(query.propertyId ? { propertyId: query.propertyId } : {}),
            ...(query.billingPeriodKey ? { billingPeriodKey: query.billingPeriodKey } : {}),
          },
          include: {
            property: { select: { propertyName: true } },
            tenant: { select: { fullName: true } },
            createdByUser: { select: { fullName: true } },
          },
          orderBy: { createdAt: 'desc' },
        });

        return {
          charges: charges.map((ch) => ({
            id: ch.id,
            organizationId: ch.organizationId,
            propertyId: ch.propertyId,
            propertyName: ch.property?.propertyName ?? null,
            categoryKey: ch.categoryKey,
            description: ch.description,
            chargeScope: ch.chargeScope as ChargeScope,
            recurrence: ch.recurrence as ChargeRecurrence,
            amount: ch.amount.toFixed(2),
            billingPeriodKey: ch.billingPeriodKey,
            tenantId: ch.tenantId,
            tenantName: ch.tenant?.fullName ?? null,
            allocationId: ch.allocationId,
            bedId: ch.bedId,
            includeInMonthlyInvoice: ch.includeInMonthlyInvoice,
            billedInvoiceId: ch.billedInvoiceId,
            status: ch.status as ChargeStatus,
            createdByName: ch.createdByUser?.fullName ?? null,
            createdAt: ch.createdAt.toISOString(),
            updatedAt: ch.updatedAt.toISOString(),
          })),
        };
      },
    );
  }

  // ===========================================================================
  // 7. Discounts & Policy Limit Validation
  // ===========================================================================

  async listBillingDiscounts(
    actorUserId: string,
    organizationId: string,
    query: { tenantId?: string; invoiceId?: string },
  ): Promise<{ discounts: readonly BillingDiscountData[] }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId ?? '', organizationId },
      async (tx) => {
        const membership = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(membership.permissions, ['billing.view', 'billing.discounts.manage']);

        const discounts = await tx.billingDiscount.findMany({
          where: {
            organizationId,
            ...(query.tenantId ? { tenantId: query.tenantId } : {}),
            ...(query.invoiceId ? { invoiceId: query.invoiceId } : {}),
          },
          include: {
            tenant: { select: { fullName: true, tenantCode: true } },
            approvedByUser: { select: { fullName: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 100,
        });

        return {
          discounts: discounts.map((d) => ({
            id: d.id,
            organizationId: d.organizationId,
            tenantId: d.tenantId,
            tenantName: d.tenant.fullName,
            tenantCode: d.tenant.tenantCode,
            allocationId: d.allocationId,
            invoiceId: d.invoiceId,
            discountType: d.discountType as BillingDiscountType,
            value: d.value.toFixed(2),
            computedAmount: d.computedAmount.toFixed(2),
            reason: d.reason,
            validFrom: d.validFrom ? isoDateOnly(d.validFrom) : null,
            validTo: d.validTo ? isoDateOnly(d.validTo) : null,
            approvedByName: d.approvedByUser?.fullName ?? null,
            status: d.status as BillingDiscountData['status'],
            createdAt: d.createdAt.toISOString(),
          })),
        };
      },
    );
  }

  async createBillingDiscount(
    actorUserId: string,
    organizationId: string,
    input: CreateBillingDiscountInput,
    meta: RequestMetadata,
  ): Promise<{ discount: BillingDiscountData }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId ?? '', organizationId },
      async (tx) => {
        const membership = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(membership.permissions, ['billing.discounts.manage']);

        const tenant = await tx.tenant.findFirst({
          where: { id: input.tenantId, organizationId },
        });
        if (!tenant) throw notFound('Tenant not found in active organization');

        let referenceBasePaise = 0;
        let propertyId: string | null = tenant.propertyId;
        let allocationId = input.allocationId ?? null;

        if (input.invoiceId) {
          const invoice = await tx.invoice.findFirst({
            where: { id: input.invoiceId, organizationId },
          });
          if (!invoice) throw notFound('Target invoice not found');
          if (invoice.status === 'cancelled' || invoice.status === 'void') {
            throw conflict(
              'BILLING_CONFLICT',
              'Cannot apply a discount to a cancelled or void invoice',
            );
          }
          referenceBasePaise = toPaise(invoice.balanceDue);
          propertyId = invoice.propertyId;
          allocationId = invoice.allocationId;
        } else if (allocationId) {
          const alloc = await tx.bedAllocation.findFirst({
            where: { id: allocationId, organizationId },
          });
          if (!alloc) throw notFound('Allocation not found');
          referenceBasePaise = toPaise(alloc.agreedMonthlyRent);
          propertyId = alloc.propertyId;
        } else {
          const activeAlloc = await tx.bedAllocation.findFirst({
            where: { organizationId, tenantId: tenant.id, status: 'checked_in' },
          });
          if (activeAlloc) {
            referenceBasePaise = toPaise(activeAlloc.agreedMonthlyRent);
            propertyId = activeAlloc.propertyId;
            allocationId = activeAlloc.id;
          }
        }

        const effectiveSetting = await this.resolveEffectiveRentSetting(tx, organizationId, {
          propertyId,
          allocationId,
        });

        // Validate against org maximum discount policy
        if (input.discountType === 'percentage') {
          if (toPaise(input.value) > toPaise(effectiveSetting.maxDiscountPercent)) {
            throw badRequest(
              `Discount percentage (${input.value}%) exceeds organization maximum (${effectiveSetting.maxDiscountPercent}%)`,
            );
          }
        }
        if (effectiveSetting.maxDiscountAmount) {
          const capAmt = toPaise(effectiveSetting.maxDiscountAmount);
          if (input.discountType !== 'percentage' && toPaise(input.value) > capAmt) {
            throw badRequest(
              `Fixed discount (INR ${input.value}) exceeds organization maximum (INR ${effectiveSetting.maxDiscountAmount})`,
            );
          }
        }

        const computedAmountPaise =
          referenceBasePaise > 0
            ? computeBoundedDiscountPaise({
                discountType: input.discountType,
                value: input.value,
                baseAmountPaise: referenceBasePaise,
                maxDiscountPercent: effectiveSetting.maxDiscountPercent,
                maxDiscountAmount: effectiveSetting.maxDiscountAmount,
              }).discountPaise
            : input.discountType === 'percentage'
              ? 0
              : toPaise(input.value);

        if (
          effectiveSetting.maxDiscountAmount &&
          computedAmountPaise > toPaise(effectiveSetting.maxDiscountAmount)
        ) {
          throw badRequest(
            `Discount exceeds organization maximum discount cap of INR ${effectiveSetting.maxDiscountAmount}`,
          );
        }

        const created = await tx.billingDiscount.create({
          data: {
            organizationId,
            tenantId: tenant.id,
            allocationId,
            invoiceId: input.invoiceId ?? null,
            discountType: input.discountType,
            value: new Prisma.Decimal(fromPaise(toPaise(input.value))),
            computedAmount: new Prisma.Decimal(fromPaise(computedAmountPaise)),
            reason: input.reason,
            validFrom: input.validFrom
              ? new Date(`${input.validFrom.slice(0, 10)}T00:00:00.000Z`)
              : null,
            validTo: input.validTo ? new Date(`${input.validTo.slice(0, 10)}T00:00:00.000Z`) : null,
            approvedByUserId: actorUserId,
            createdByUserId: actorUserId,
            status: input.invoiceId ? 'applied' : 'active',
          },
          include: {
            tenant: { select: { fullName: true, tenantCode: true } },
            approvedByUser: { select: { fullName: true } },
          },
        });

        if (input.invoiceId && computedAmountPaise > 0) {
          const inv = await tx.invoice.findFirst({
            where: { id: input.invoiceId, organizationId },
          });
          if (inv) {
            const appliedPaise = Math.min(computedAmountPaise, toPaise(inv.balanceDue));
            const newBalance = Math.max(0, toPaise(inv.balanceDue) - appliedPaise);
            const newTotal = Math.max(0, toPaise(inv.totalAmount) - appliedPaise);
            if (inv.status === 'draft') {
              await tx.invoiceItem.create({
                data: {
                  organizationId,
                  invoiceId: inv.id,
                  itemType: 'discount',
                  description: `Discount: ${input.reason}`,
                  quantity: new Prisma.Decimal('1.00'),
                  unitPrice: new Prisma.Decimal(fromPaise(-appliedPaise)),
                  amount: new Prisma.Decimal(fromPaise(-appliedPaise)),
                  referenceId: created.id,
                  metadata: {},
                },
              });
              await tx.invoice.update({
                where: { id: inv.id },
                data: {
                  discountTotal: new Prisma.Decimal(
                    fromPaise(toPaise(inv.discountTotal) + appliedPaise),
                  ),
                  totalAmount: new Prisma.Decimal(fromPaise(newTotal)),
                  balanceDue: new Prisma.Decimal(fromPaise(newBalance)),
                },
              });
            } else {
              // Issued/overdue invoices remain immutable at line level and get an adjustment entry
              const adj = await tx.invoiceAdjustment.create({
                data: {
                  organizationId,
                  invoiceId: inv.id,
                  tenantId: tenant.id,
                  adjustmentType: 'discount',
                  amount: new Prisma.Decimal(fromPaise(appliedPaise)),
                  reason: input.reason,
                  approvedByUserId: actorUserId,
                  createdByUserId: actorUserId,
                },
              });
              await tx.invoiceItem.create({
                data: {
                  organizationId,
                  invoiceId: inv.id,
                  itemType: 'adjustment',
                  description: `DISCOUNT: ${input.reason}`,
                  quantity: new Prisma.Decimal('1.00'),
                  unitPrice: new Prisma.Decimal(fromPaise(-appliedPaise)),
                  amount: new Prisma.Decimal(fromPaise(-appliedPaise)),
                  referenceId: adj.id,
                  metadata: {},
                },
              });
              await tx.invoice.update({
                where: { id: inv.id },
                data: {
                  adjustmentsTotal: new Prisma.Decimal(
                    fromPaise(toPaise(inv.adjustmentsTotal) - appliedPaise),
                  ),
                  totalAmount: new Prisma.Decimal(fromPaise(newTotal)),
                  balanceDue: new Prisma.Decimal(fromPaise(newBalance)),
                  status: newBalance === 0 ? 'paid' : inv.status,
                },
              });
            }
            await this.reconcileTenantBillingLedger(tx, organizationId, tenant.id);
          }
        }

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'billing.discount.created',
          targetType: 'billing_discount',
          targetId: created.id,
          metadata: {
            tenantId: tenant.id,
            discountType: created.discountType,
            value: created.value.toFixed(2),
            reason: created.reason,
          },
          ipAddress: meta.ipAddress,
        });

        return {
          discount: {
            id: created.id,
            organizationId: created.organizationId,
            tenantId: created.tenantId,
            tenantName: created.tenant.fullName,
            tenantCode: created.tenant.tenantCode,
            allocationId: created.allocationId,
            invoiceId: created.invoiceId,
            discountType: created.discountType as BillingDiscountType,
            value: created.value.toFixed(2),
            computedAmount: created.computedAmount.toFixed(2),
            reason: created.reason,
            validFrom: created.validFrom ? isoDateOnly(created.validFrom) : null,
            validTo: created.validTo ? isoDateOnly(created.validTo) : null,
            approvedByName: created.approvedByUser?.fullName ?? null,
            status: created.status as BillingDiscountData['status'],
            createdAt: created.createdAt.toISOString(),
          },
        };
      },
    );
  }

  // ===========================================================================
  // 8. Late Fee Policies, Evaluation & Waivers
  // ===========================================================================

  async listLateFees(
    actorUserId: string,
    organizationId: string,
    query: { propertyId?: string; invoiceId?: string; tenantId?: string },
  ): Promise<{
    policies: readonly LateFeePolicyData[];
    records: readonly LateFeeRecordData[];
  }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId ?? '', organizationId },
      async (tx) => {
        const membership = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(membership.permissions, ['billing.view', 'billing.latefees.manage']);

        const [policies, records] = await Promise.all([
          tx.lateFeePolicy.findMany({
            where: {
              organizationId,
              ...(query.propertyId ? { propertyId: query.propertyId } : {}),
            },
            include: { property: { select: { propertyName: true } } },
            orderBy: { createdAt: 'desc' },
          }),
          tx.lateFeeRecord.findMany({
            where: {
              organizationId,
              ...(query.invoiceId ? { invoiceId: query.invoiceId } : {}),
              ...(query.tenantId ? { tenantId: query.tenantId } : {}),
            },
            include: {
              invoice: { select: { invoiceNumber: true } },
              tenant: { select: { fullName: true } },
              waivedByUser: { select: { fullName: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: 100,
          }),
        ]);

        return {
          policies: policies.map((p) => ({
            id: p.id,
            organizationId: p.organizationId,
            propertyId: p.propertyId,
            propertyName: p.property?.propertyName ?? null,
            policyName: p.policyName,
            feeType: p.feeType as Exclude<BillingLateFeeType, 'none'>,
            feeValue: p.feeValue.toFixed(2),
            gracePeriodDays: p.gracePeriodDays,
            maxCapAmount: p.maxCapAmount ? p.maxCapAmount.toFixed(2) : null,
            isActive: p.isActive,
            createdAt: p.createdAt.toISOString(),
          })),
          records: records.map((r) => ({
            id: r.id,
            organizationId: r.organizationId,
            invoiceId: r.invoiceId,
            invoiceNumber: r.invoice.invoiceNumber,
            tenantId: r.tenantId,
            tenantName: r.tenant.fullName,
            policyId: r.policyId,
            feeType: r.feeType,
            appliedForDate: isoDateOnly(r.appliedForDate),
            amount: r.amount.toFixed(2),
            status: r.status as LateFeeRecordData['status'],
            waivedReason: r.waivedReason,
            waivedByName: r.waivedByUser?.fullName ?? null,
            waivedAt: r.waivedAt ? r.waivedAt.toISOString() : null,
            createdAt: r.createdAt.toISOString(),
          })),
        };
      },
    );
  }

  async upsertLateFeePolicy(
    actorUserId: string,
    organizationId: string,
    input: CreateLateFeePolicyInput,
    meta: RequestMetadata,
  ): Promise<{ policy: LateFeePolicyData }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId ?? '', organizationId },
      async (tx) => {
        const membership = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(membership.permissions, ['billing.latefees.manage']);

        if (input.propertyId) {
          const prop = await tx.property.findFirst({
            where: { id: input.propertyId, organizationId },
          });
          if (!prop) throw notFound('Property not found');
        }

        const policy = await tx.lateFeePolicy.create({
          data: {
            organizationId,
            propertyId: input.propertyId ?? null,
            policyName: input.policyName,
            feeType: input.feeType,
            feeValue: new Prisma.Decimal(fromPaise(toPaise(input.feeValue))),
            gracePeriodDays: input.gracePeriodDays ?? 3,
            maxCapAmount: input.maxCapAmount
              ? new Prisma.Decimal(fromPaise(toPaise(input.maxCapAmount)))
              : null,
            isActive: true,
          },
          include: { property: { select: { propertyName: true } } },
        });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'billing.late_fee_policy.created',
          targetType: 'late_fee_policy',
          targetId: policy.id,
          metadata: { policyName: policy.policyName, feeType: policy.feeType },
          ipAddress: meta.ipAddress,
        });

        return {
          policy: {
            id: policy.id,
            organizationId: policy.organizationId,
            propertyId: policy.propertyId,
            propertyName: policy.property?.propertyName ?? null,
            policyName: policy.policyName,
            feeType: policy.feeType as Exclude<BillingLateFeeType, 'none'>,
            feeValue: policy.feeValue.toFixed(2),
            gracePeriodDays: policy.gracePeriodDays,
            maxCapAmount: policy.maxCapAmount ? policy.maxCapAmount.toFixed(2) : null,
            isActive: policy.isActive,
            createdAt: policy.createdAt.toISOString(),
          },
        };
      },
    );
  }

  async applyLateFees(
    actorUserId: string | null,
    organizationId: string,
    input: ApplyLateFeeInput,
    meta: RequestMetadata,
  ): Promise<{ appliedCount: number; records: readonly LateFeeRecordData[] }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId ?? '', organizationId },
      async (tx) => {
        if (actorUserId) {
          const membership = await loadActiveMembershipContext(tx, actorUserId, organizationId);
          assertAnyPermission(membership.permissions, ['billing.latefees.manage']);
        }

        const evalDateIso = (input.appliedForDate ?? todayIstIsoDate()).slice(0, 10);
        const evalDate = new Date(`${evalDateIso}T00:00:00.000Z`);

        const invoices = await tx.invoice.findMany({
          where: {
            organizationId,
            ...(input.invoiceId ? { id: input.invoiceId } : {}),
            status: { in: ['issued', 'partially_paid', 'overdue'] },
            dueDate: { lt: evalDate },
          },
        });

        const policies = await tx.lateFeePolicy.findMany({
          where: { organizationId, isActive: true },
          orderBy: { createdAt: 'desc' },
        });

        const explicitPolicy = input.policyId
          ? policies.find((p) => p.id === input.policyId)
          : undefined;

        const createdRecords: LateFeeRecordData[] = [];
        const touchedTenants = new Set<string>();

        for (const inv of invoices) {
          const balancePaise = toPaise(inv.balanceDue);
          if (balancePaise <= 0) continue;

          if (inv.status === 'issued') {
            await tx.invoice.update({
              where: { id: inv.id },
              data: { status: 'overdue' },
            });
            touchedTenants.add(inv.tenantId);
          }

          const matchedPolicy =
            explicitPolicy ??
            policies.find((p) => p.propertyId === inv.propertyId) ??
            policies.find((p) => p.propertyId === null);

          const rentSetting = matchedPolicy
            ? null
            : await this.resolveEffectiveRentSetting(tx, organizationId, {
                propertyId: inv.propertyId,
                allocationId: inv.allocationId,
              });

          const feeType = (matchedPolicy?.feeType ??
            rentSetting?.lateFeeType ??
            'none') as BillingLateFeeType;
          if (feeType === 'none') continue;

          const graceDays = matchedPolicy?.gracePeriodDays ?? rentSetting?.gracePeriodDays ?? 3;
          const graceCutoffIso = addDaysIso(isoDateOnly(inv.dueDate), graceDays);
          if (evalDateIso <= graceCutoffIso) {
            continue;
          }

          const overdueDaysBeyondGrace = Math.max(
            1,
            inclusiveDaysBetween(addDaysIso(graceCutoffIso, 1), evalDateIso),
          );

          // Duplicate prevention:
          // - For one_time/fixed/percentage, ensure no prior non-waived record of same feeType exists
          // - For daily, ensure no record exists for same appliedForDate
          const duplicateCheck = await tx.lateFeeRecord.findFirst({
            where: {
              organizationId,
              invoiceId: inv.id,
              feeType,
              status: 'applied',
              ...(feeType === 'daily' ? { appliedForDate: evalDate } : {}),
            },
          });
          if (duplicateCheck) continue;

          const feePaise = computeLateFeePaise({
            feeType,
            feeValue: matchedPolicy?.feeValue ?? rentSetting?.lateFeeValue ?? '0.00',
            invoiceBalancePaise: balancePaise,
            overdueDaysBeyondGrace: feeType === 'daily' ? 1 : overdueDaysBeyondGrace,
            maxCapAmount: matchedPolicy?.maxCapAmount ?? null,
          });
          if (feePaise <= 0) continue;

          const adj = await tx.invoiceAdjustment.create({
            data: {
              organizationId,
              invoiceId: inv.id,
              tenantId: inv.tenantId,
              adjustmentType: 'late_fee',
              amount: new Prisma.Decimal(fromPaise(feePaise)),
              reason: `Late fee (${feeType}) applied after ${graceDays}-day grace period`,
              approvedByUserId: actorUserId,
              createdByUserId: actorUserId,
            },
          });

          await tx.invoiceItem.create({
            data: {
              organizationId,
              invoiceId: inv.id,
              itemType: 'late_fee',
              description: `Late Fee (${feeType} — ${evalDateIso})`,
              quantity: new Prisma.Decimal('1.00'),
              unitPrice: new Prisma.Decimal(fromPaise(feePaise)),
              amount: new Prisma.Decimal(fromPaise(feePaise)),
              referenceId: adj.id,
              metadata: { appliedForDate: evalDateIso },
            },
          });

          const rec = await tx.lateFeeRecord.create({
            data: {
              organizationId,
              invoiceId: inv.id,
              tenantId: inv.tenantId,
              policyId: matchedPolicy?.id ?? null,
              feeType,
              appliedForDate: evalDate,
              amount: new Prisma.Decimal(fromPaise(feePaise)),
              status: 'applied',
              adjustmentId: adj.id,
              createdByUserId: actorUserId,
            },
            include: {
              invoice: { select: { invoiceNumber: true } },
              tenant: { select: { fullName: true } },
            },
          });

          await tx.invoice.update({
            where: { id: inv.id },
            data: {
              lateFeeTotal: new Prisma.Decimal(fromPaise(toPaise(inv.lateFeeTotal) + feePaise)),
              adjustmentsTotal: new Prisma.Decimal(
                fromPaise(toPaise(inv.adjustmentsTotal) + feePaise),
              ),
              totalAmount: new Prisma.Decimal(fromPaise(toPaise(inv.totalAmount) + feePaise)),
              balanceDue: new Prisma.Decimal(fromPaise(balancePaise + feePaise)),
              status: 'overdue',
            },
          });

          touchedTenants.add(inv.tenantId);
          createdRecords.push({
            id: rec.id,
            organizationId: rec.organizationId,
            invoiceId: rec.invoiceId,
            invoiceNumber: rec.invoice.invoiceNumber,
            tenantId: rec.tenantId,
            tenantName: rec.tenant.fullName,
            policyId: rec.policyId,
            feeType: rec.feeType,
            appliedForDate: isoDateOnly(rec.appliedForDate),
            amount: rec.amount.toFixed(2),
            status: rec.status as LateFeeRecordData['status'],
            waivedReason: rec.waivedReason,
            waivedByName: null,
            waivedAt: null,
            createdAt: rec.createdAt.toISOString(),
          });
        }

        for (const tenantId of touchedTenants) {
          await this.reconcileTenantBillingLedger(tx, organizationId, tenantId);
        }

        if (createdRecords.length > 0) {
          await writeAuditLog(tx, {
            actorUserId,
            organizationId,
            action: 'billing.late_fees.applied',
            targetType: 'late_fee_record',
            targetId: createdRecords[0]!.id,
            metadata: { appliedCount: createdRecords.length, appliedForDate: evalDateIso },
            ipAddress: meta.ipAddress,
          });
        }

        return { appliedCount: createdRecords.length, records: createdRecords };
      },
    );
  }

  async waiveLateFee(
    actorUserId: string,
    organizationId: string,
    lateFeeId: string,
    reason: string,
    meta: RequestMetadata,
  ): Promise<{ record: LateFeeRecordData }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId ?? '', organizationId },
      async (tx) => {
        const membership = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(membership.permissions, ['billing.latefees.manage']);

        const rec = await tx.lateFeeRecord.findFirst({
          where: { id: lateFeeId, organizationId },
          include: {
            invoice: true,
            tenant: { select: { fullName: true } },
          },
        });
        if (!rec) throw notFound('Late fee record not found');
        if (rec.status === 'waived') {
          throw conflict('BILLING_CONFLICT', 'Late fee has already been waived');
        }

        const waivePaise = toPaise(rec.amount);
        const inv = rec.invoice;

        const waiverAdj = await tx.invoiceAdjustment.create({
          data: {
            organizationId,
            invoiceId: inv.id,
            tenantId: rec.tenantId,
            adjustmentType: 'waiver',
            amount: rec.amount,
            reason: `Late fee waiver: ${reason}`,
            approvedByUserId: actorUserId,
            createdByUserId: actorUserId,
          },
        });

        await tx.invoiceItem.create({
          data: {
            organizationId,
            invoiceId: inv.id,
            itemType: 'adjustment',
            description: `WAIVER: ${reason}`,
            quantity: new Prisma.Decimal('1.00'),
            unitPrice: new Prisma.Decimal(fromPaise(-waivePaise)),
            amount: new Prisma.Decimal(fromPaise(-waivePaise)),
            referenceId: waiverAdj.id,
            metadata: {},
          },
        });

        const nextBalance = Math.max(0, toPaise(inv.balanceDue) - waivePaise);
        await tx.invoice.update({
          where: { id: inv.id },
          data: {
            lateFeeTotal: new Prisma.Decimal(
              fromPaise(Math.max(0, toPaise(inv.lateFeeTotal) - waivePaise)),
            ),
            adjustmentsTotal: new Prisma.Decimal(
              fromPaise(toPaise(inv.adjustmentsTotal) - waivePaise),
            ),
            totalAmount: new Prisma.Decimal(
              fromPaise(Math.max(0, toPaise(inv.totalAmount) - waivePaise)),
            ),
            balanceDue: new Prisma.Decimal(fromPaise(nextBalance)),
          },
        });

        const updated = await tx.lateFeeRecord.update({
          where: { id: rec.id },
          data: {
            status: 'waived',
            waivedReason: reason,
            waivedByUserId: actorUserId,
            waivedAt: new Date(),
          },
          include: {
            invoice: { select: { invoiceNumber: true } },
            tenant: { select: { fullName: true } },
            waivedByUser: { select: { fullName: true } },
          },
        });

        await this.reconcileTenantBillingLedger(tx, organizationId, rec.tenantId);

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'billing.late_fee.waived',
          targetType: 'late_fee_record',
          targetId: updated.id,
          metadata: {
            invoiceNumber: updated.invoice.invoiceNumber,
            amount: updated.amount.toFixed(2),
            reason,
          },
          ipAddress: meta.ipAddress,
        });

        return {
          record: {
            id: updated.id,
            organizationId: updated.organizationId,
            invoiceId: updated.invoiceId,
            invoiceNumber: updated.invoice.invoiceNumber,
            tenantId: updated.tenantId,
            tenantName: updated.tenant.fullName,
            policyId: updated.policyId,
            feeType: updated.feeType,
            appliedForDate: isoDateOnly(updated.appliedForDate),
            amount: updated.amount.toFixed(2),
            status: updated.status as LateFeeRecordData['status'],
            waivedReason: updated.waivedReason,
            waivedByName: updated.waivedByUser?.fullName ?? null,
            waivedAt: updated.waivedAt ? updated.waivedAt.toISOString() : null,
            createdAt: updated.createdAt.toISOString(),
          },
        };
      },
    );
  }

  // ===========================================================================
  // 9. Tenant Billing Ledger & Financial Reports
  // ===========================================================================

  async getTenantLedgerInTx(
    tx: DbClient,
    organizationId: string,
    tenantId: string,
  ): Promise<TenantBillingLedgerPayload> {
    const summary = await this.reconcileTenantBillingLedger(tx, organizationId, tenantId);

    const [invoices, adjustments, lateFees] = await Promise.all([
      tx.invoice.findMany({
        where: { organizationId, tenantId },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      tx.invoiceAdjustment.findMany({
        where: { organizationId, tenantId },
        include: {
          approvedByUser: { select: { fullName: true } },
          createdByUser: { select: { fullName: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      tx.lateFeeRecord.findMany({
        where: { organizationId, tenantId },
        include: {
          invoice: { select: { invoiceNumber: true } },
          waivedByUser: { select: { fullName: true } },
        },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
    ]);

    return {
      summary,
      invoices: invoices.map(mapInvoice),
      adjustments: adjustments.map((a) => ({
        id: a.id,
        invoiceId: a.invoiceId,
        tenantId: a.tenantId,
        adjustmentType: a.adjustmentType as InvoiceAdjustmentType,
        amount: a.amount.toFixed(2),
        reason: a.reason,
        approvedByName: a.approvedByUser?.fullName ?? null,
        createdByName: a.createdByUser?.fullName ?? null,
        createdAt: a.createdAt.toISOString(),
      })),
      lateFees: lateFees.map((r) => ({
        id: r.id,
        organizationId: r.organizationId,
        invoiceId: r.invoiceId,
        invoiceNumber: r.invoice.invoiceNumber,
        tenantId: r.tenantId,
        policyId: r.policyId,
        feeType: r.feeType,
        appliedForDate: isoDateOnly(r.appliedForDate),
        amount: r.amount.toFixed(2),
        status: r.status as LateFeeRecordData['status'],
        waivedReason: r.waivedReason,
        waivedByName: r.waivedByUser?.fullName ?? null,
        waivedAt: r.waivedAt ? r.waivedAt.toISOString() : null,
        createdAt: r.createdAt.toISOString(),
      })),
    };
  }

  async getTenantBillingLedger(
    actorUserId: string,
    organizationId: string,
    tenantId: string,
  ): Promise<TenantBillingLedgerPayload> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId ?? '', organizationId },
      async (tx) => {
        const membership = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(membership.permissions, ['billing.view', 'tenants.view']);

        const tenant = await tx.tenant.findFirst({ where: { id: tenantId, organizationId } });
        if (!tenant) throw notFound('Tenant not found in active organization');

        return this.getTenantLedgerInTx(tx, organizationId, tenantId);
      },
    );
  }

  async getBillingReportsSummaryInTx(
    tx: DbClient,
    organizationId: string,
    query: {
      propertyId?: string;
      billingPeriodKey?: string;
      fromDate?: string;
      toDate?: string;
    },
  ): Promise<BillingReportsSummaryData> {
    const todayIso = todayIstIsoDate();
    const currentPeriodKey = query.billingPeriodKey ?? todayIso.slice(0, 7);
    const inSevenDaysIso = addDaysIso(todayIso, 7);

    const [invoices, charges] = await Promise.all([
      tx.invoice.findMany({
        where: {
          organizationId,
          ...(query.propertyId ? { propertyId: query.propertyId } : {}),
          ...(query.fromDate
            ? { invoiceDate: { gte: new Date(`${query.fromDate.slice(0, 10)}T00:00:00.000Z`) } }
            : {}),
          ...(query.toDate
            ? { invoiceDate: { lte: new Date(`${query.toDate.slice(0, 10)}T00:00:00.000Z`) } }
            : {}),
        },
        orderBy: { billingPeriodKey: 'asc' },
      }),
      tx.additionalCharge.findMany({
        where: {
          organizationId,
          status: { not: 'cancelled' },
          ...(query.propertyId ? { propertyId: query.propertyId } : {}),
        },
      }),
    ]);

    let draftCount = 0;
    let issuedCount = 0;
    let overdueCount = 0;
    let upcomingDueCount = 0;
    let totalRentBilledPaise = 0;
    let currentMonthBilledPaise = 0;
    let totalOutstandingPaise = 0;
    let overdueAmountPaise = 0;
    let paidAmountPaise = 0;
    let lateFeesPaise = 0;
    let additionalChargesPaise = 0;

    const propertyMap = new Map<
      string,
      {
        propertyId: string;
        propertyName: string;
        totalBilledPaise: number;
        outstandingPaise: number;
        overduePaise: number;
        invoiceCount: number;
      }
    >();

    const trendMap = new Map<
      string,
      {
        billingPeriodKey: string;
        totalBilledPaise: number;
        outstandingPaise: number;
        overduePaise: number;
        additionalChargesPaise: number;
        lateFeesPaise: number;
        invoiceCount: number;
      }
    >();

    for (const inv of invoices) {
      if (inv.status === 'cancelled' || inv.status === 'void') continue;

      const totalP = toPaise(inv.totalAmount);
      const balanceP = toPaise(inv.balanceDue);
      const paidP = toPaise(inv.amountPaid);
      const lateP = toPaise(inv.lateFeeTotal);
      const addP = toPaise(inv.additionalChargesTotal);
      const dueIso = isoDateOnly(inv.dueDate);
      const isOverdue = inv.status === 'overdue' || (inv.status !== 'paid' && dueIso < todayIso);

      if (inv.status === 'draft') draftCount += 1;
      if (inv.status === 'issued' || inv.status === 'partially_paid') issuedCount += 1;
      if (isOverdue) {
        overdueCount += 1;
        overdueAmountPaise += balanceP;
      } else if (balanceP > 0 && dueIso >= todayIso && dueIso <= inSevenDaysIso) {
        upcomingDueCount += 1;
      }

      totalRentBilledPaise += totalP;
      if (inv.billingPeriodKey === currentPeriodKey) {
        currentMonthBilledPaise += totalP;
      }
      totalOutstandingPaise += balanceP;
      paidAmountPaise += paidP;
      lateFeesPaise += lateP;
      additionalChargesPaise += addP;

      const propAcc = propertyMap.get(inv.propertyId) ?? {
        propertyId: inv.propertyId,
        propertyName: inv.propertyNameSnapshot,
        totalBilledPaise: 0,
        outstandingPaise: 0,
        overduePaise: 0,
        invoiceCount: 0,
      };
      propAcc.totalBilledPaise += totalP;
      propAcc.outstandingPaise += balanceP;
      if (isOverdue) propAcc.overduePaise += balanceP;
      propAcc.invoiceCount += 1;
      propertyMap.set(inv.propertyId, propAcc);

      const trendAcc = trendMap.get(inv.billingPeriodKey) ?? {
        billingPeriodKey: inv.billingPeriodKey,
        totalBilledPaise: 0,
        outstandingPaise: 0,
        overduePaise: 0,
        additionalChargesPaise: 0,
        lateFeesPaise: 0,
        invoiceCount: 0,
      };
      trendAcc.totalBilledPaise += totalP;
      trendAcc.outstandingPaise += balanceP;
      if (isOverdue) trendAcc.overduePaise += balanceP;
      trendAcc.additionalChargesPaise += addP;
      trendAcc.lateFeesPaise += lateP;
      trendAcc.invoiceCount += 1;
      trendMap.set(inv.billingPeriodKey, trendAcc);
    }

    const chargeCatMap = new Map<string, number>();
    for (const ch of charges) {
      const cur = chargeCatMap.get(ch.categoryKey) ?? 0;
      chargeCatMap.set(ch.categoryKey, cur + toPaise(ch.amount));
    }

    const byProperty: BillingPropertyBreakdownItem[] = Array.from(propertyMap.values()).map(
      (p) => ({
        propertyId: p.propertyId,
        propertyName: p.propertyName,
        totalBilled: fromPaise(p.totalBilledPaise),
        outstandingAmount: fromPaise(p.outstandingPaise),
        overdueAmount: fromPaise(p.overduePaise),
        invoiceCount: p.invoiceCount,
      }),
    );

    const monthlyTrend: BillingMonthlyTrendPoint[] = Array.from(trendMap.values())
      .sort((a, b) => a.billingPeriodKey.localeCompare(b.billingPeriodKey))
      .map((t) => ({
        billingPeriodKey: t.billingPeriodKey,
        totalBilled: fromPaise(t.totalBilledPaise),
        outstandingAmount: fromPaise(t.outstandingPaise),
        overdueAmount: fromPaise(t.overduePaise),
        additionalChargesTotal: fromPaise(t.additionalChargesPaise),
        lateFeesTotal: fromPaise(t.lateFeesPaise),
        invoiceCount: t.invoiceCount,
      }));

    return {
      currency: 'INR',
      currentPeriodKey,
      totalInvoices: invoices.filter((i) => i.status !== 'cancelled' && i.status !== 'void').length,
      draftInvoicesCount: draftCount,
      issuedInvoicesCount: issuedCount,
      overdueInvoicesCount: overdueCount,
      totalRentBilled: fromPaise(totalRentBilledPaise),
      currentMonthBilled: fromPaise(currentMonthBilledPaise),
      totalOutstanding: fromPaise(totalOutstandingPaise),
      overdueAmount: fromPaise(overdueAmountPaise),
      paidAmount: fromPaise(paidAmountPaise),
      lateFeesTotal: fromPaise(lateFeesPaise),
      additionalChargesTotal: fromPaise(additionalChargesPaise),
      upcomingDueCount,
      byProperty,
      chargeBreakdown: Array.from(chargeCatMap.entries()).map(([categoryKey, totalPaise]) => ({
        categoryKey,
        totalAmount: fromPaise(totalPaise),
      })),
      monthlyTrend,
    };
  }

  async getBillingReportsSummary(
    actorUserId: string,
    organizationId: string,
    query: {
      propertyId?: string;
      billingPeriodKey?: string;
      fromDate?: string;
      toDate?: string;
    },
  ): Promise<BillingReportsSummaryData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId ?? '', organizationId },
      async (tx) => {
        const membership = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(membership.permissions, ['billing.view', 'reports.view']);
        return this.getBillingReportsSummaryInTx(tx, organizationId, query);
      },
    );
  }

  async getBillingReportsMonthly(
    actorUserId: string,
    organizationId: string,
    query: { propertyId?: string; fromDate?: string; toDate?: string },
  ): Promise<{ monthlyTrend: readonly BillingMonthlyTrendPoint[] }> {
    const summary = await this.getBillingReportsSummary(actorUserId, organizationId, query);
    return { monthlyTrend: summary.monthlyTrend };
  }
}

export { divRoundHalfUp };
