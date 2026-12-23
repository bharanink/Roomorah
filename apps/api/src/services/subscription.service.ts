import { createHash, randomBytes } from 'node:crypto';
import type { Prisma, PrismaClient } from '@prisma/client';
import type {
  AdminExtendSubscriptionInput,
  AdminRefundSubscriptionTxInput,
  CancelSubscriptionInput,
  CouponPreviewResult,
  CreateOrUpdateSubscriptionPlanInput,
  CreatePromotionalCouponInput,
  CreateSubscriptionCheckoutInput,
  CreateSubscriptionCheckoutResult,
  DowngradeSubscriptionInput,
  OwnerSubscriptionDashboardPayload,
  OwnerSubscriptionSummaryData,
  PromotionalCouponData,
  RecordSubscriptionPaymentFailureInput,
  SaasPaymentTransactionData,
  SaasPaymentTransactionStatus,
  SubscriptionBillingCycle,
  SubscriptionEventData,
  SubscriptionFeatureFlags,
  SubscriptionInvoiceData,
  SubscriptionPlanData,
  SubscriptionStatus,
  SubscriptionUsageData,
  SuperAdminRevenueAnalyticsData,
  VerifySubscriptionPaymentInput,
} from '@roomorah/shared-types';
import type { AppEnv } from '../config/env.js';
import type { EmailAdapter } from '../lib/email.js';
import { badRequest, conflict, forbidden, notFound, unauthorized } from '../lib/errors.js';
import { type DbClient, withSystemAuthContext, withTenantContext } from '../lib/prisma.js';
import { TestRazorpayAdapter, type RazorpayAdapter } from '../lib/razorpay.js';
import { buildSubscriptionInvoicePdf } from '../lib/subscription-pdf.js';
import { writeAuditLog } from './audit.service.js';
import type { RequestMetadata } from './auth.service.js';
import { loadActiveMembershipContext } from './rbac.service.js';

function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function moneyStr(value: number | Prisma.Decimal | string | null | undefined): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return '0.00';
  return roundMoney(num).toFixed(2);
}

function addPeriod(start: Date, cycle: SubscriptionBillingCycle): Date {
  const copy = new Date(start.getTime());
  if (cycle === 'yearly') {
    copy.setUTCFullYear(copy.getUTCFullYear() + 1);
  } else {
    copy.setUTCMonth(copy.getUTCMonth() + 1);
  }
  return copy;
}

function addDays(base: Date, days: number): Date {
  return new Date(base.getTime() + days * 86_400_000);
}

function generateInvoiceNumber(): string {
  const year = new Date().getUTCFullYear();
  return `SUB-${year}-${randomBytes(4).toString('hex').toUpperCase()}`;
}

function slugCode(input: string): string {
  return input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
}

function computeOverLimitFields(
  usage: SubscriptionUsageData,
  plan: SubscriptionPlanData,
): readonly ('properties' | 'rooms' | 'beds' | 'tenants' | 'staff')[] {
  const over: ('properties' | 'rooms' | 'beds' | 'tenants' | 'staff')[] = [];
  if (plan.maxProperties !== null && usage.propertiesCount > plan.maxProperties) {
    over.push('properties');
  }
  if (plan.maxRooms !== null && usage.roomsCount > plan.maxRooms) {
    over.push('rooms');
  }
  if (plan.maxBeds !== null && usage.bedsCount > plan.maxBeds) {
    over.push('beds');
  }
  if (plan.maxTenants !== null && usage.tenantsCount > plan.maxTenants) {
    over.push('tenants');
  }
  if (plan.maxStaffAccounts !== null && usage.staffCount > plan.maxStaffAccounts) {
    over.push('staff');
  }
  return over;
}

/**
 * Assigns the default Free Plan + zeroed usage row inside an auth/org creation transaction
 * without blocking owner onboarding.
 */
export async function ensureFreeSubscriptionInTx(
  tx: DbClient,
  organizationId: string,
  actorUserId?: string,
): Promise<void> {
  const existing = await tx.ownerSubscription.findUnique({
    where: { organizationId },
    select: { id: true },
  });
  if (existing) return;

  const freePlan = await tx.subscriptionPlan.findFirst({
    where: { isDefaultFree: true, isActive: true },
    orderBy: { sortOrder: 'asc' },
  });
  if (!freePlan) return;

  const sub = await tx.ownerSubscription.create({
    data: {
      organizationId,
      planId: freePlan.id,
      billingCycle: 'monthly',
      status: 'active',
      autoRenew: false,
      currentPeriodStart: new Date(),
    },
  });

  await tx.subscriptionUsage.upsert({
    where: { organizationId },
    create: { organizationId },
    update: {},
  });

  await tx.subscriptionEvent.create({
    data: {
      organizationId,
      subscriptionId: sub.id,
      actorUserId: actorUserId ?? null,
      eventType: 'assigned_free',
      toPlanCode: freePlan.code,
      metadata: { reason: 'default_free_tier_onboarding' },
    },
  });
}

export class SubscriptionService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly env: AppEnv,
    private readonly razorpay: RazorpayAdapter,
    private readonly emailAdapter?: EmailAdapter,
  ) {}

  private mapPlan(row: {
    id: string;
    code: string;
    name: string;
    tagline: string;
    description: string;
    billingCycleDefault: string;
    monthlyPriceInr: Prisma.Decimal;
    yearlyPriceInr: Prisma.Decimal;
    taxRatePercent: Prisma.Decimal;
    maxProperties: number | null;
    maxRooms: number | null;
    maxBeds: number | null;
    maxTenants: number | null;
    maxStaffAccounts: number | null;
    featureFlags: Prisma.JsonValue;
    gracePeriodDays: number;
    trialDays: number;
    sortOrder: number;
    isDefaultFree: boolean;
    isActive: boolean;
    isPublic: boolean;
    createdAt: Date;
    updatedAt: Date;
  }): SubscriptionPlanData {
    return {
      id: row.id,
      code: row.code,
      name: row.name,
      tagline: row.tagline,
      description: row.description,
      billingCycleDefault: row.billingCycleDefault as SubscriptionBillingCycle,
      monthlyPriceInr: moneyStr(row.monthlyPriceInr),
      yearlyPriceInr: moneyStr(row.yearlyPriceInr),
      taxRatePercent: moneyStr(row.taxRatePercent),
      maxProperties: row.maxProperties,
      maxRooms: row.maxRooms,
      maxBeds: row.maxBeds,
      maxTenants: row.maxTenants,
      maxStaffAccounts: row.maxStaffAccounts,
      featureFlags: ((row.featureFlags as SubscriptionFeatureFlags) ??
        {}) as SubscriptionFeatureFlags,
      gracePeriodDays: row.gracePeriodDays,
      trialDays: row.trialDays,
      sortOrder: row.sortOrder,
      isDefaultFree: row.isDefaultFree,
      isActive: row.isActive,
      isPublic: row.isPublic,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private mapSummary(
    sub: {
      id: string;
      organizationId: string;
      billingCycle: string;
      status: string;
      autoRenew: boolean;
      currentPeriodStart: Date;
      currentPeriodEnd: Date | null;
      gracePeriodEndsAt: Date | null;
      cancelAtPeriodEnd: boolean;
      cancelledAt: Date | null;
      cancellationReason: string | null;
      pendingBillingCycle: string | null;
      createdAt: Date;
      updatedAt: Date;
      organization: { name: string };
      plan: Parameters<SubscriptionService['mapPlan']>[0];
      pendingPlan: { id: string; code: string; name: string } | null;
    },
    now = new Date(),
  ): OwnerSubscriptionSummaryData {
    const remainingDays = sub.currentPeriodEnd
      ? Math.max(0, Math.ceil((sub.currentPeriodEnd.getTime() - now.getTime()) / 86_400_000))
      : null;

    return {
      id: sub.id,
      organizationId: sub.organizationId,
      organizationName: sub.organization.name,
      plan: this.mapPlan(sub.plan),
      billingCycle: sub.billingCycle as SubscriptionBillingCycle,
      status: sub.status as SubscriptionStatus,
      autoRenew: sub.autoRenew,
      currentPeriodStart: sub.currentPeriodStart.toISOString(),
      currentPeriodEnd: sub.currentPeriodEnd?.toISOString() ?? null,
      gracePeriodEndsAt: sub.gracePeriodEndsAt?.toISOString() ?? null,
      remainingDays,
      isInGracePeriod: sub.status === 'grace_period',
      isExpired: sub.status === 'expired',
      cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
      cancelledAt: sub.cancelledAt?.toISOString() ?? null,
      cancellationReason: sub.cancellationReason,
      pendingPlan: sub.pendingPlan
        ? { id: sub.pendingPlan.id, code: sub.pendingPlan.code, name: sub.pendingPlan.name }
        : null,
      pendingBillingCycle: (sub.pendingBillingCycle as SubscriptionBillingCycle | null) ?? null,
      createdAt: sub.createdAt.toISOString(),
      updatedAt: sub.updatedAt.toISOString(),
    };
  }

  private mapInvoice(inv: {
    id: string;
    organizationId: string;
    subscriptionId: string;
    invoiceNumber: string;
    billingCycle: string;
    periodStart: Date;
    periodEnd: Date;
    customerNameSnapshot: string;
    customerEmailSnapshot: string | null;
    customerGstinSnapshot: string | null;
    planNameSnapshot: string;
    currency: string;
    subtotalAmount: Prisma.Decimal;
    discountAmount: Prisma.Decimal;
    taxableAmount: Prisma.Decimal;
    cgstRatePercent: Prisma.Decimal;
    sgstRatePercent: Prisma.Decimal;
    cgstAmount: Prisma.Decimal;
    sgstAmount: Prisma.Decimal;
    igstAmount: Prisma.Decimal;
    taxAmount: Prisma.Decimal;
    totalAmount: Prisma.Decimal;
    amountPaid: Prisma.Decimal;
    status: string;
    issuedAt: Date;
    dueAt: Date;
    paidAt: Date | null;
    gatewayReference: string | null;
    notes: string | null;
    createdAt: Date;
  }): SubscriptionInvoiceData {
    return {
      id: inv.id,
      organizationId: inv.organizationId,
      subscriptionId: inv.subscriptionId,
      invoiceNumber: inv.invoiceNumber,
      billingCycle: inv.billingCycle as SubscriptionBillingCycle,
      periodStart: inv.periodStart.toISOString(),
      periodEnd: inv.periodEnd.toISOString(),
      customerNameSnapshot: inv.customerNameSnapshot,
      customerEmailSnapshot: inv.customerEmailSnapshot,
      customerGstinSnapshot: inv.customerGstinSnapshot,
      planNameSnapshot: inv.planNameSnapshot,
      currency: inv.currency,
      subtotalAmount: moneyStr(inv.subtotalAmount),
      discountAmount: moneyStr(inv.discountAmount),
      taxableAmount: moneyStr(inv.taxableAmount),
      cgstRatePercent: moneyStr(inv.cgstRatePercent),
      sgstRatePercent: moneyStr(inv.sgstRatePercent),
      cgstAmount: moneyStr(inv.cgstAmount),
      sgstAmount: moneyStr(inv.sgstAmount),
      igstAmount: moneyStr(inv.igstAmount),
      taxAmount: moneyStr(inv.taxAmount),
      totalAmount: moneyStr(inv.totalAmount),
      amountPaid: moneyStr(inv.amountPaid),
      status: inv.status as SubscriptionInvoiceData['status'],
      issuedAt: inv.issuedAt.toISOString(),
      dueAt: inv.dueAt.toISOString(),
      paidAt: inv.paidAt?.toISOString() ?? null,
      gatewayReference: inv.gatewayReference,
      notes: inv.notes,
      createdAt: inv.createdAt.toISOString(),
    };
  }

  private mapTransaction(txRow: {
    id: string;
    organizationId: string;
    organization?: { name: string };
    subscriptionId: string;
    invoiceId: string | null;
    invoice?: { invoiceNumber: string } | null;
    targetPlan: { code: string; name: string };
    targetBillingCycle: string;
    gatewayProvider: string;
    gatewayMode: string;
    gatewayOrderId: string;
    gatewayPaymentId: string | null;
    gatewayRefundId: string | null;
    paymentMethod: string | null;
    currency: string;
    amount: Prisma.Decimal;
    refundedAmount: Prisma.Decimal;
    status: string;
    signatureVerified: boolean;
    failureCode: string | null;
    failureReason: string | null;
    verifiedAt: Date | null;
    createdAt: Date;
  }): SaasPaymentTransactionData {
    return {
      id: txRow.id,
      organizationId: txRow.organizationId,
      ...(txRow.organization ? { organizationName: txRow.organization.name } : {}),
      subscriptionId: txRow.subscriptionId,
      invoiceId: txRow.invoiceId,
      invoiceNumber: txRow.invoice?.invoiceNumber ?? null,
      targetPlanCode: txRow.targetPlan.code,
      targetPlanName: txRow.targetPlan.name,
      targetBillingCycle: txRow.targetBillingCycle as SubscriptionBillingCycle,
      gatewayProvider: txRow.gatewayProvider,
      gatewayMode: txRow.gatewayMode as 'test' | 'live',
      gatewayOrderId: txRow.gatewayOrderId,
      gatewayPaymentId: txRow.gatewayPaymentId,
      gatewayRefundId: txRow.gatewayRefundId,
      paymentMethod: txRow.paymentMethod,
      currency: txRow.currency,
      amount: moneyStr(txRow.amount),
      refundedAmount: moneyStr(txRow.refundedAmount),
      status: txRow.status as SaasPaymentTransactionStatus,
      signatureVerified: txRow.signatureVerified,
      failureCode: txRow.failureCode,
      failureReason: txRow.failureReason,
      verifiedAt: txRow.verifiedAt?.toISOString() ?? null,
      createdAt: txRow.createdAt.toISOString(),
    };
  }

  private mapCoupon(row: {
    id: string;
    code: string;
    description: string;
    discountType: string;
    discountValue: Prisma.Decimal;
    maxDiscountInr: Prisma.Decimal | null;
    minAmountInr: Prisma.Decimal;
    applicablePlanCodes: string[];
    maxRedemptions: number | null;
    redemptionCount: number;
    validFrom: Date;
    validUntil: Date | null;
    isActive: boolean;
    createdAt: Date;
  }): PromotionalCouponData {
    return {
      id: row.id,
      code: row.code,
      description: row.description,
      discountType: row.discountType as PromotionalCouponData['discountType'],
      discountValue: moneyStr(row.discountValue),
      maxDiscountInr: row.maxDiscountInr !== null ? moneyStr(row.maxDiscountInr) : null,
      minAmountInr: moneyStr(row.minAmountInr),
      applicablePlanCodes: row.applicablePlanCodes?.length ? row.applicablePlanCodes : null,
      maxRedemptions: row.maxRedemptions,
      redemptionCount: row.redemptionCount,
      validFrom: row.validFrom.toISOString(),
      validUntil: row.validUntil?.toISOString() ?? null,
      isActive: row.isActive,
      createdAt: row.createdAt.toISOString(),
    };
  }

  private async refreshUsageInTx(
    tx: DbClient,
    organizationId: string,
  ): Promise<SubscriptionUsageData> {
    const [propertiesCount, roomsCount, bedsCount, tenantsCount, staffCount] = await Promise.all([
      tx.property.count({ where: { organizationId, status: { not: 'inactive' } } }),
      tx.room.count({ where: { organizationId, status: { not: 'inactive' } } }),
      tx.bed.count({ where: { organizationId, status: { not: 'inactive' } } }),
      tx.tenant.count({ where: { organizationId, status: { in: ['active', 'pending'] } } }),
      tx.staff.count({
        where: { organizationId, employmentStatus: { in: ['active', 'on_leave'] } },
      }),
    ]);

    const upserted = await tx.subscriptionUsage.upsert({
      where: { organizationId },
      create: {
        organizationId,
        propertiesCount,
        roomsCount,
        bedsCount,
        tenantsCount,
        staffCount,
        lastComputedAt: new Date(),
      },
      update: {
        propertiesCount,
        roomsCount,
        bedsCount,
        tenantsCount,
        staffCount,
        lastComputedAt: new Date(),
      },
    });

    return {
      propertiesCount: upserted.propertiesCount,
      roomsCount: upserted.roomsCount,
      bedsCount: upserted.bedsCount,
      tenantsCount: upserted.tenantsCount,
      staffCount: upserted.staffCount,
      lastComputedAt: upserted.lastComputedAt.toISOString(),
    };
  }

  private async calculatePricingBreakdownInTx(
    tx: DbClient,
    plan: {
      code: string;
      monthlyPriceInr: Prisma.Decimal;
      yearlyPriceInr: Prisma.Decimal;
      taxRatePercent: Prisma.Decimal;
    },
    billingCycle: SubscriptionBillingCycle,
    couponCode?: string | null,
  ): Promise<{
    couponId: string | null;
    couponDescription: string | null;
    subtotal: number;
    discount: number;
    taxable: number;
    cgstRate: number;
    sgstRate: number;
    cgst: number;
    sgst: number;
    taxAmount: number;
    total: number;
  }> {
    const subtotal = roundMoney(
      Number(billingCycle === 'yearly' ? plan.yearlyPriceInr : plan.monthlyPriceInr),
    );
    let couponId: string | null = null;
    let couponDescription: string | null = null;
    let discount = 0;

    if (couponCode && couponCode.trim()) {
      const normalizedCode = couponCode.trim().toUpperCase();
      const coupon = await tx.promotionalCoupon.findUnique({ where: { code: normalizedCode } });
      const now = new Date();
      if (!coupon || !coupon.isActive) {
        throw badRequest('Invalid or inactive promotional coupon code');
      }
      if (coupon.validFrom > now || (coupon.validUntil && coupon.validUntil < now)) {
        throw badRequest('This promotional coupon has expired or is not active yet');
      }
      if (coupon.maxRedemptions !== null && coupon.redemptionCount >= coupon.maxRedemptions) {
        throw badRequest('This promotional coupon has reached its maximum redemptions');
      }
      if (subtotal < Number(coupon.minAmountInr)) {
        throw badRequest(
          `Coupon requires minimum order amount of INR ${moneyStr(coupon.minAmountInr)}`,
        );
      }
      if (
        coupon.applicablePlanCodes.length > 0 &&
        !coupon.applicablePlanCodes.includes(plan.code)
      ) {
        throw badRequest('This promotional coupon does not apply to the selected plan');
      }

      if (coupon.discountType === 'percentage') {
        discount = roundMoney((subtotal * Number(coupon.discountValue)) / 100);
        if (coupon.maxDiscountInr !== null) {
          discount = Math.min(discount, roundMoney(Number(coupon.maxDiscountInr)));
        }
      } else {
        discount = roundMoney(Number(coupon.discountValue));
      }
      discount = Math.min(discount, subtotal);
      couponId = coupon.id;
      couponDescription = coupon.description;
    }

    const taxable = roundMoney(Math.max(0, subtotal - discount));
    const totalTaxRate = Number(plan.taxRatePercent);
    const cgstRate = roundMoney(totalTaxRate / 2);
    const sgstRate = roundMoney(totalTaxRate / 2);
    const cgst = roundMoney((taxable * cgstRate) / 100);
    const sgst = roundMoney((taxable * sgstRate) / 100);
    const taxAmount = roundMoney(cgst + sgst);
    const total = roundMoney(taxable + taxAmount);

    return {
      couponId,
      couponDescription,
      subtotal,
      discount,
      taxable,
      cgstRate,
      sgstRate,
      cgst,
      sgst,
      taxAmount,
      total,
    };
  }

  private async evaluateSingleSubscriptionInTx(
    tx: DbClient,
    subId: string,
    now = new Date(),
  ): Promise<{ changed: boolean; reminderStageSent: string | null }> {
    const sub = await tx.ownerSubscription.findUnique({
      where: { id: subId },
      include: {
        plan: true,
        pendingPlan: true,
        organization: { select: { id: true, name: true, ownerId: true } },
      },
    });
    if (!sub || sub.plan.isDefaultFree || !sub.currentPeriodEnd) {
      return { changed: false, reminderStageSent: null };
    }

    const periodEnd = sub.currentPeriodEnd;
    if (sub.status === 'active' || sub.status === 'trialing') {
      if (now >= periodEnd) {
        if (sub.cancelAtPeriodEnd || sub.pendingPlan) {
          const targetPlan =
            sub.pendingPlan ??
            (await tx.subscriptionPlan.findFirst({
              where: { isDefaultFree: true, isActive: true },
              orderBy: { sortOrder: 'asc' },
            }));
          if (targetPlan && targetPlan.isDefaultFree) {
            await tx.ownerSubscription.update({
              where: { id: sub.id },
              data: {
                planId: targetPlan.id,
                billingCycle: 'monthly',
                status: 'active',
                currentPeriodStart: now,
                currentPeriodEnd: null,
                gracePeriodEndsAt: null,
                cancelAtPeriodEnd: false,
                pendingPlanId: null,
                pendingBillingCycle: null,
              },
            });
            await tx.subscriptionEvent.create({
              data: {
                organizationId: sub.organizationId,
                subscriptionId: sub.id,
                eventType: 'downgraded',
                fromPlanCode: sub.plan.code,
                toPlanCode: targetPlan.code,
                metadata: { reason: 'scheduled_end_of_period_downgrade' },
              },
            });
            return { changed: true, reminderStageSent: null };
          }
          if (sub.cancelAtPeriodEnd) {
            await tx.ownerSubscription.update({
              where: { id: sub.id },
              data: {
                status: 'expired',
                gracePeriodEndsAt: null,
                cancelAtPeriodEnd: false,
              },
            });
            await tx.subscriptionEvent.create({
              data: {
                organizationId: sub.organizationId,
                subscriptionId: sub.id,
                eventType: 'expired',
                fromPlanCode: sub.plan.code,
                metadata: { reason: 'cancelled_period_ended' },
              },
            });
            return { changed: true, reminderStageSent: 'expired' };
          }
        }

        const graceEnd = addDays(periodEnd, Math.max(0, sub.plan.gracePeriodDays));
        if (sub.plan.gracePeriodDays > 0 && now < graceEnd) {
          await tx.ownerSubscription.update({
            where: { id: sub.id },
            data: {
              status: 'grace_period',
              gracePeriodEndsAt: graceEnd,
              lastReminderStage: 'grace',
              lastReminderSentAt: now,
            },
          });
          await tx.subscriptionEvent.create({
            data: {
              organizationId: sub.organizationId,
              subscriptionId: sub.id,
              eventType: 'grace_started',
              fromPlanCode: sub.plan.code,
              metadata: { gracePeriodEndsAt: graceEnd.toISOString() },
            },
          });
          await tx.notification.create({
            data: {
              organizationId: sub.organizationId,
              userId: sub.organization.ownerId,
              category: 'subscription',
              severity: 'warning',
              notificationKey: `SUB_GRACE:${sub.id}:${periodEnd.toISOString().slice(0, 10)}`,
              title: `${sub.plan.name} entered grace period`,
              message: `Your subscription expired on ${periodEnd.toISOString().slice(0, 10)}. Renew before ${graceEnd.toISOString().slice(0, 10)} to avoid service interruption. All PG data stays safe.`,
              actionPath: '/app/subscription',
            },
          });
          return { changed: true, reminderStageSent: 'grace' };
        }

        await tx.ownerSubscription.update({
          where: { id: sub.id },
          data: {
            status: 'expired',
            gracePeriodEndsAt: null,
            lastReminderStage: 'expired',
            lastReminderSentAt: now,
          },
        });
        await tx.subscriptionEvent.create({
          data: {
            organizationId: sub.organizationId,
            subscriptionId: sub.id,
            eventType: 'expired',
            fromPlanCode: sub.plan.code,
          },
        });
        return { changed: true, reminderStageSent: 'expired' };
      }

      const daysLeft = Math.ceil((periodEnd.getTime() - now.getTime()) / 86_400_000);
      const stage = daysLeft <= 1 ? '1d' : daysLeft <= 3 ? '3d' : daysLeft <= 7 ? '7d' : null;
      if (stage && sub.lastReminderStage !== stage) {
        await tx.ownerSubscription.update({
          where: { id: sub.id },
          data: { lastReminderStage: stage, lastReminderSentAt: now },
        });
        await tx.notification.create({
          data: {
            organizationId: sub.organizationId,
            userId: sub.organization.ownerId,
            category: 'subscription',
            severity: 'info',
            notificationKey: `SUB_EXPIRING:${sub.id}:${stage}:${periodEnd.toISOString().slice(0, 10)}`,
            title: `Subscription renewal reminder (${daysLeft} day(s) left)`,
            message: `Your ${sub.plan.name} renews on ${periodEnd.toISOString().slice(0, 10)}. Renew anytime to continue uninterrupted PG operations.`,
            actionPath: '/app/subscription',
          },
        });
        await tx.subscriptionEvent.create({
          data: {
            organizationId: sub.organizationId,
            subscriptionId: sub.id,
            eventType: 'reminder_sent',
            fromPlanCode: sub.plan.code,
            metadata: { stage, daysLeft },
          },
        });
        return { changed: true, reminderStageSent: stage };
      }
      return { changed: false, reminderStageSent: null };
    }

    if (sub.status === 'grace_period') {
      const graceEnd = sub.gracePeriodEndsAt ?? periodEnd;
      if (now >= graceEnd) {
        await tx.ownerSubscription.update({
          where: { id: sub.id },
          data: {
            status: 'expired',
            lastReminderStage: 'expired',
            lastReminderSentAt: now,
          },
        });
        await tx.subscriptionEvent.create({
          data: {
            organizationId: sub.organizationId,
            subscriptionId: sub.id,
            eventType: 'expired',
            fromPlanCode: sub.plan.code,
            metadata: { graceEndedAt: graceEnd.toISOString() },
          },
        });
        await tx.notification.create({
          data: {
            organizationId: sub.organizationId,
            userId: sub.organization.ownerId,
            category: 'subscription',
            severity: 'error',
            notificationKey: `SUB_EXPIRED:${sub.id}:${graceEnd.toISOString().slice(0, 10)}`,
            title: `${sub.plan.name} expired`,
            message:
              'Your grace period has ended. Your PG data and GST invoices remain safely accessible — renew anytime or switch to Free Plan.',
            actionPath: '/app/subscription',
          },
        });
        return { changed: true, reminderStageSent: 'expired' };
      }
    }

    return { changed: false, reminderStageSent: null };
  }

  private async captureSubscriptionPaymentInTx(
    tx: DbClient,
    args: {
      transactionId: string;
      gatewayPaymentId: string;
      paymentMethod?: string | null;
      webhookEventId?: string | null;
      actorUserId?: string | null;
      rawPayload?: Record<string, unknown>;
      meta?: RequestMetadata;
    },
  ): Promise<{
    transactionId: string;
    invoiceId: string;
    subscriptionId: string;
    organizationId: string;
    duplicate: boolean;
  }> {
    const txRow = await tx.saasPaymentTransaction.findUnique({
      where: { id: args.transactionId },
      include: {
        targetPlan: true,
        subscription: {
          include: {
            plan: true,
            organization: { select: { name: true, ownerId: true } },
          },
        },
        invoice: true,
      },
    });
    if (!txRow) {
      throw notFound('Subscription payment transaction not found');
    }

    if (txRow.status === 'captured') {
      return {
        transactionId: txRow.id,
        invoiceId: txRow.invoiceId ?? '',
        subscriptionId: txRow.subscriptionId,
        organizationId: txRow.organizationId,
        duplicate: true,
      };
    }

    if (args.gatewayPaymentId) {
      const existingByPay = await tx.saasPaymentTransaction.findUnique({
        where: { gatewayPaymentId: args.gatewayPaymentId },
        select: { id: true, status: true },
      });
      if (existingByPay && existingByPay.id !== txRow.id) {
        return {
          transactionId: txRow.id,
          invoiceId: txRow.invoiceId ?? '',
          subscriptionId: txRow.subscriptionId,
          organizationId: txRow.organizationId,
          duplicate: true,
        };
      }
    }

    const now = new Date();
    const cycle = txRow.targetBillingCycle as SubscriptionBillingCycle;
    const isSamePlanActive =
      txRow.subscription.planId === txRow.targetPlanId &&
      txRow.subscription.status === 'active' &&
      txRow.subscription.currentPeriodEnd &&
      txRow.subscription.currentPeriodEnd > now;

    const periodStart = isSamePlanActive ? txRow.subscription.currentPeriodEnd! : now;
    const periodEnd = addPeriod(periodStart, cycle);

    await tx.saasPaymentTransaction.update({
      where: { id: txRow.id },
      data: {
        status: 'captured',
        gatewayPaymentId: args.gatewayPaymentId,
        paymentMethod: args.paymentMethod ?? txRow.paymentMethod ?? 'razorpay',
        signatureVerified: true,
        verifiedAt: now,
        ...(args.webhookEventId ? { webhookEventId: args.webhookEventId } : {}),
        ...(args.rawPayload ? { rawPayload: args.rawPayload as Prisma.InputJsonValue } : {}),
      },
    });

    let invoiceId = txRow.invoiceId;
    if (invoiceId) {
      await tx.subscriptionInvoice.update({
        where: { id: invoiceId },
        data: {
          status: 'paid',
          amountPaid: txRow.amount,
          paidAt: now,
          gatewayReference: args.gatewayPaymentId,
          periodStart,
          periodEnd,
        },
      });
    } else {
      const createdInv = await tx.subscriptionInvoice.create({
        data: {
          organizationId: txRow.organizationId,
          subscriptionId: txRow.subscriptionId,
          planId: txRow.targetPlanId,
          couponId: txRow.couponId,
          invoiceNumber: generateInvoiceNumber(),
          billingCycle: cycle,
          periodStart,
          periodEnd,
          customerNameSnapshot: txRow.subscription.organization.name,
          planNameSnapshot: txRow.targetPlan.name,
          currency: 'INR',
          subtotalAmount: txRow.amount,
          totalAmount: txRow.amount,
          amountPaid: txRow.amount,
          status: 'paid',
          issuedAt: now,
          dueAt: now,
          paidAt: now,
          gatewayReference: args.gatewayPaymentId,
        },
      });
      invoiceId = createdInv.id;
    }

    if (txRow.couponId) {
      await tx.promotionalCoupon.update({
        where: { id: txRow.couponId },
        data: { redemptionCount: { increment: 1 } },
      });
    }

    const fromPlanCode = txRow.subscription.plan.code;
    const isRenewal = fromPlanCode === txRow.targetPlan.code;

    await tx.ownerSubscription.update({
      where: { id: txRow.subscriptionId },
      data: {
        planId: txRow.targetPlanId,
        billingCycle: cycle,
        status: 'active',
        currentPeriodStart: isSamePlanActive ? txRow.subscription.currentPeriodStart : now,
        currentPeriodEnd: periodEnd,
        gracePeriodEndsAt: null,
        cancelAtPeriodEnd: false,
        cancelledAt: null,
        cancellationReason: null,
        pendingPlanId: null,
        pendingBillingCycle: null,
        lastReminderStage: null,
      },
    });

    await tx.subscriptionEvent.create({
      data: {
        organizationId: txRow.organizationId,
        subscriptionId: txRow.subscriptionId,
        actorUserId: args.actorUserId ?? txRow.initiatedByUserId ?? null,
        eventType: isRenewal ? 'renewed' : 'upgraded',
        fromPlanCode,
        toPlanCode: txRow.targetPlan.code,
        metadata: {
          transactionId: txRow.id,
          gatewayPaymentId: args.gatewayPaymentId,
          amountInr: moneyStr(txRow.amount),
          periodEnd: periodEnd.toISOString(),
        },
      },
    });

    await tx.notification.create({
      data: {
        organizationId: txRow.organizationId,
        userId: txRow.subscription.organization.ownerId,
        category: 'subscription',
        severity: 'success',
        notificationKey: `SUB_PAID:${txRow.id}`,
        title: `${txRow.targetPlan.name} ${isRenewal ? 'renewed' : 'activated'}`,
        message: `Payment of INR ${moneyStr(txRow.amount)} verified (${args.gatewayPaymentId}). Active until ${periodEnd.toISOString().slice(0, 10)}.`,
        actionPath: '/app/subscription',
      },
    });

    await writeAuditLog(tx, {
      actorUserId: args.actorUserId ?? undefined,
      organizationId: txRow.organizationId,
      action: isRenewal ? 'SUBSCRIPTION_RENEWED' : 'SUBSCRIPTION_UPGRADED',
      targetType: 'owner_subscription',
      targetId: txRow.subscriptionId,
      metadata: {
        fromPlanCode,
        toPlanCode: txRow.targetPlan.code,
        gatewayOrderId: txRow.gatewayOrderId,
        gatewayPaymentId: args.gatewayPaymentId,
        amountInr: moneyStr(txRow.amount),
      },
      ipAddress: args.meta?.ipAddress,
    });

    return {
      transactionId: txRow.id,
      invoiceId: invoiceId ?? '',
      subscriptionId: txRow.subscriptionId,
      organizationId: txRow.organizationId,
      duplicate: false,
    };
  }

  // ===========================================================================
  // Public Plan Catalog
  // ===========================================================================

  async listPublicPlans(): Promise<readonly SubscriptionPlanData[]> {
    return withSystemAuthContext(this.prisma, this.env.DB_APP_ROLE, async (tx) => {
      const plans = await tx.subscriptionPlan.findMany({
        where: { isActive: true, isPublic: true },
        orderBy: [{ sortOrder: 'asc' }, { monthlyPriceInr: 'asc' }],
      });
      return plans.map((p) => this.mapPlan(p));
    });
  }

  // ===========================================================================
  // Owner Subscription Dashboard & Lifecycle
  // ===========================================================================

  async getOwnerDashboard(
    userId: string,
    organizationId: string,
  ): Promise<OwnerSubscriptionDashboardPayload> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('subscriptions.view')) {
          throw forbidden('Missing permission: subscriptions.view');
        }

        await ensureFreeSubscriptionInTx(tx, organizationId, userId);

        const existingSub = await tx.ownerSubscription.findUniqueOrThrow({
          where: { organizationId },
          select: { id: true },
        });
        await this.evaluateSingleSubscriptionInTx(tx, existingSub.id);

        const [subRow, usage, plans, invoices, transactions, events] = await Promise.all([
          tx.ownerSubscription.findUniqueOrThrow({
            where: { organizationId },
            include: {
              organization: { select: { name: true } },
              plan: true,
              pendingPlan: { select: { id: true, code: true, name: true } },
            },
          }),
          this.refreshUsageInTx(tx, organizationId),
          tx.subscriptionPlan.findMany({
            where: { isActive: true, isPublic: true },
            orderBy: [{ sortOrder: 'asc' }, { monthlyPriceInr: 'asc' }],
          }),
          tx.subscriptionInvoice.findMany({
            where: { organizationId },
            orderBy: { issuedAt: 'desc' },
            take: 15,
          }),
          tx.saasPaymentTransaction.findMany({
            where: { organizationId },
            include: {
              targetPlan: { select: { code: true, name: true } },
              invoice: { select: { invoiceNumber: true } },
            },
            orderBy: { createdAt: 'desc' },
            take: 15,
          }),
          tx.subscriptionEvent.findMany({
            where: { organizationId },
            orderBy: { createdAt: 'desc' },
            take: 20,
          }),
        ]);

        const mappedPlan = this.mapPlan(subRow.plan);
        return {
          subscription: this.mapSummary(subRow),
          usage,
          overLimitFields: computeOverLimitFields(usage, mappedPlan),
          availablePlans: plans.map((p) => this.mapPlan(p)),
          recentInvoices: invoices.map((inv) => this.mapInvoice(inv)),
          recentTransactions: transactions.map((t) => this.mapTransaction(t)),
          recentEvents: events.map((ev): SubscriptionEventData => ({
            id: ev.id,
            eventType: ev.eventType,
            fromPlanCode: ev.fromPlanCode,
            toPlanCode: ev.toPlanCode,
            metadata: (ev.metadata as Record<string, unknown>) ?? {},
            createdAt: ev.createdAt.toISOString(),
          })),
        };
      },
    );
  }

  async previewCoupon(
    userId: string,
    organizationId: string,
    input: { planCode: string; billingCycle: SubscriptionBillingCycle; couponCode: string },
  ): Promise<CouponPreviewResult> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('subscriptions.view')) {
          throw forbidden('Missing permission: subscriptions.view');
        }
        const plan = await tx.subscriptionPlan.findUnique({ where: { code: input.planCode } });
        if (!plan || !plan.isActive) {
          throw notFound('Subscription plan not found');
        }
        const calc = await this.calculatePricingBreakdownInTx(
          tx,
          plan,
          input.billingCycle,
          input.couponCode,
        );
        return {
          couponCode: input.couponCode.trim().toUpperCase(),
          description: calc.couponDescription ?? '',
          subtotalAmount: moneyStr(calc.subtotal),
          discountAmount: moneyStr(calc.discount),
          taxableAmount: moneyStr(calc.taxable),
          cgstAmount: moneyStr(calc.cgst),
          sgstAmount: moneyStr(calc.sgst),
          taxAmount: moneyStr(calc.taxAmount),
          totalAmount: moneyStr(calc.total),
        };
      },
    );
  }

  async createCheckoutOrder(
    userId: string,
    organizationId: string,
    input: CreateSubscriptionCheckoutInput,
    meta: RequestMetadata,
  ): Promise<CreateSubscriptionCheckoutResult> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('subscriptions.manage')) {
          throw forbidden('Missing permission: subscriptions.manage');
        }
        await ensureFreeSubscriptionInTx(tx, organizationId, userId);

        const [subscription, targetPlan, organization, businessProfile, actorUser] =
          await Promise.all([
            tx.ownerSubscription.findUniqueOrThrow({ where: { organizationId } }),
            tx.subscriptionPlan.findUnique({ where: { code: input.planCode } }),
            tx.organization.findUniqueOrThrow({ where: { id: organizationId } }),
            tx.businessProfile.findUnique({ where: { organizationId } }),
            tx.user.findUnique({ where: { id: userId }, select: { fullName: true, email: true } }),
          ]);

        if (!targetPlan || !targetPlan.isActive) {
          throw notFound('Target subscription plan is not available');
        }

        const pricing = await this.calculatePricingBreakdownInTx(
          tx,
          targetPlan,
          input.billingCycle,
          input.couponCode,
        );

        if (pricing.total <= 0) {
          throw badRequest(
            'Selected plan has zero payable total; use downgrade/free assignment instead of checkout.',
          );
        }

        const idempotencyKey =
          input.idempotencyKey?.trim() ||
          `sub_${organizationId}_${targetPlan.code}_${input.billingCycle}_${Date.now()}_${randomBytes(4).toString('hex')}`;

        const existingTx = await tx.saasPaymentTransaction.findUnique({
          where: { idempotencyKey },
          include: {
            targetPlan: { select: { code: true, name: true } },
            invoice: true,
          },
        });
        if (existingTx && existingTx.invoice) {
          return {
            transaction: this.mapTransaction(existingTx),
            invoice: this.mapInvoice(existingTx.invoice),
            razorpayOrder: {
              orderId: existingTx.gatewayOrderId,
              amountPaise: Math.round(Number(existingTx.amount) * 100),
              currency: existingTx.currency,
              keyId: this.razorpay.keyId,
              mode: this.razorpay.mode,
              customerName: businessProfile?.displayName || organization.name,
              customerEmail: businessProfile?.contactEmail || actorUser?.email || null,
            },
          };
        }

        const amountPaise = Math.round(pricing.total * 100);
        const now = new Date();
        const periodEnd = addPeriod(now, input.billingCycle);
        const invoiceNumber = generateInvoiceNumber();

        const gwOrder = await this.razorpay.createOrder({
          amountPaise,
          currency: 'INR',
          receipt: invoiceNumber,
          notes: {
            scope: 'roomorah_subscription',
            organizationId,
            planCode: targetPlan.code,
            billingCycle: input.billingCycle,
          },
        });

        const customerName = businessProfile?.displayName || organization.name;
        const customerEmail = businessProfile?.contactEmail || actorUser?.email || null;

        const invoice = await tx.subscriptionInvoice.create({
          data: {
            organizationId,
            subscriptionId: subscription.id,
            planId: targetPlan.id,
            couponId: pricing.couponId,
            invoiceNumber,
            billingCycle: input.billingCycle,
            periodStart: now,
            periodEnd,
            customerNameSnapshot: customerName,
            customerEmailSnapshot: customerEmail,
            planNameSnapshot: targetPlan.name,
            currency: 'INR',
            subtotalAmount: pricing.subtotal.toFixed(2),
            discountAmount: pricing.discount.toFixed(2),
            taxableAmount: pricing.taxable.toFixed(2),
            cgstRatePercent: pricing.cgstRate.toFixed(2),
            sgstRatePercent: pricing.sgstRate.toFixed(2),
            cgstAmount: pricing.cgst.toFixed(2),
            sgstAmount: pricing.sgst.toFixed(2),
            igstAmount: '0.00',
            taxAmount: pricing.taxAmount.toFixed(2),
            totalAmount: pricing.total.toFixed(2),
            amountPaid: '0.00',
            status: 'issued',
            issuedAt: now,
            dueAt: addDays(now, 1),
            gatewayReference: gwOrder.gatewayOrderId,
          },
        });

        const createdTx = await tx.saasPaymentTransaction.create({
          data: {
            organizationId,
            subscriptionId: subscription.id,
            invoiceId: invoice.id,
            targetPlanId: targetPlan.id,
            targetBillingCycle: input.billingCycle,
            couponId: pricing.couponId,
            gatewayProvider: 'razorpay',
            gatewayMode: this.razorpay.mode,
            gatewayOrderId: gwOrder.gatewayOrderId,
            paymentMethod: input.preferredMethod ?? null,
            currency: 'INR',
            amount: pricing.total.toFixed(2),
            status: 'created',
            idempotencyKey,
            rawPayload: gwOrder.rawPayload as Prisma.InputJsonValue,
            initiatedByUserId: userId,
          },
          include: {
            targetPlan: { select: { code: true, name: true } },
            invoice: { select: { invoiceNumber: true } },
          },
        });

        await tx.subscriptionEvent.create({
          data: {
            organizationId,
            subscriptionId: subscription.id,
            actorUserId: userId,
            eventType: 'checkout_initiated',
            toPlanCode: targetPlan.code,
            metadata: {
              gatewayOrderId: gwOrder.gatewayOrderId,
              amountInr: pricing.total.toFixed(2),
              billingCycle: input.billingCycle,
            },
          },
        });

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId,
          action: 'SUBSCRIPTION_CHECKOUT_CREATED',
          targetType: 'payment_transaction',
          targetId: createdTx.id,
          metadata: {
            planCode: targetPlan.code,
            billingCycle: input.billingCycle,
            amountInr: pricing.total.toFixed(2),
            gatewayOrderId: gwOrder.gatewayOrderId,
          },
          ipAddress: meta.ipAddress,
        });

        return {
          transaction: this.mapTransaction(createdTx),
          invoice: this.mapInvoice(invoice),
          razorpayOrder: {
            orderId: gwOrder.gatewayOrderId,
            amountPaise,
            currency: 'INR',
            keyId: gwOrder.keyId,
            mode: gwOrder.mode,
            customerName,
            customerEmail,
          },
        };
      },
    );
  }

  async verifySubscriptionPayment(
    userId: string,
    organizationId: string,
    input: VerifySubscriptionPaymentInput,
    meta: RequestMetadata,
  ): Promise<{
    subscription: OwnerSubscriptionSummaryData;
    transaction: SaasPaymentTransactionData;
    invoice: SubscriptionInvoiceData;
    duplicate: boolean;
  }> {
    const signatureOk = this.razorpay.verifyPaymentSignature({
      razorpayOrderId: input.razorpayOrderId,
      razorpayPaymentId: input.razorpayPaymentId,
      razorpaySignature: input.razorpaySignature,
    });

    if (!signatureOk) {
      await withTenantContext(
        this.prisma,
        this.env.DB_APP_ROLE,
        { userId, organizationId },
        async (tx) => {
          const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
          if (!ctx.permissions.includes('subscriptions.manage')) return;
          await writeAuditLog(tx, {
            actorUserId: userId,
            organizationId,
            action: 'SUBSCRIPTION_PAYMENT_SIGNATURE_REJECTED',
            targetType: 'payment_transaction',
            metadata: {
              gatewayOrderId: input.razorpayOrderId,
              gatewayPaymentId: input.razorpayPaymentId,
            },
            ipAddress: meta.ipAddress,
          });
        },
      ).catch(() => {});
      throw badRequest('Invalid Razorpay payment signature');
    }

    const verifiedTarget = await withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('subscriptions.manage')) {
          throw forbidden('Missing permission: subscriptions.manage');
        }

        const txRow = await tx.saasPaymentTransaction.findUnique({
          where: { gatewayOrderId: input.razorpayOrderId },
          select: { id: true, organizationId: true },
        });
        if (!txRow || txRow.organizationId !== organizationId) {
          throw notFound('Subscription checkout order not found for this organization');
        }
        return txRow;
      },
    );

    return withSystemAuthContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      async (tx) => {
        const captured = await this.captureSubscriptionPaymentInTx(tx, {
          transactionId: verifiedTarget.id,
          gatewayPaymentId: input.razorpayPaymentId,
          paymentMethod: input.paymentMethod ?? null,
          actorUserId: userId,
          meta,
        });

        const [sub, fullTx, invoice] = await Promise.all([
          tx.ownerSubscription.findUniqueOrThrow({
            where: { id: captured.subscriptionId },
            include: {
              organization: { select: { name: true } },
              plan: true,
              pendingPlan: { select: { id: true, code: true, name: true } },
            },
          }),
          tx.saasPaymentTransaction.findUniqueOrThrow({
            where: { id: captured.transactionId },
            include: {
              targetPlan: { select: { code: true, name: true } },
              invoice: { select: { invoiceNumber: true } },
            },
          }),
          tx.subscriptionInvoice.findUniqueOrThrow({ where: { id: captured.invoiceId } }),
        ]);

        return {
          subscription: this.mapSummary(sub),
          transaction: this.mapTransaction(fullTx),
          invoice: this.mapInvoice(invoice),
          duplicate: captured.duplicate,
        };
      },
      userId,
    );
  }

  async simulateSandboxSubscriptionPayment(
    userId: string,
    organizationId: string,
    input: {
      razorpayOrderId: string;
      paymentMethod?: 'upi' | 'card' | 'netbanking' | 'wallet';
    },
    meta: RequestMetadata,
  ): Promise<{
    subscription: OwnerSubscriptionSummaryData;
    transaction: SaasPaymentTransactionData;
    invoice: SubscriptionInvoiceData;
    duplicate: boolean;
  }> {
    if (this.env.NODE_ENV === 'production' || !(this.razorpay instanceof TestRazorpayAdapter)) {
      throw forbidden('Sandbox payment simulation is disabled in production or live Razorpay mode');
    }
    const sandboxPaymentId = `pay_sub_${randomBytes(6).toString('hex')}`;
    const signature = this.razorpay.signTestPayment(input.razorpayOrderId, sandboxPaymentId);
    return this.verifySubscriptionPayment(
      userId,
      organizationId,
      {
        razorpayOrderId: input.razorpayOrderId,
        razorpayPaymentId: sandboxPaymentId,
        razorpaySignature: signature,
        paymentMethod: input.paymentMethod ?? 'upi',
      },
      meta,
    );
  }

  async recordPaymentFailure(
    userId: string,
    organizationId: string,
    input: RecordSubscriptionPaymentFailureInput,
    meta: RequestMetadata,
  ): Promise<SaasPaymentTransactionData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('subscriptions.manage')) {
          throw forbidden('Missing permission: subscriptions.manage');
        }
        const txRow = await tx.saasPaymentTransaction.findUnique({
          where: { gatewayOrderId: input.razorpayOrderId },
          include: { targetPlan: { select: { code: true, name: true } } },
        });
        if (!txRow || txRow.organizationId !== organizationId) {
          throw notFound('Subscription checkout order not found');
        }
        if (txRow.status === 'captured') {
          throw conflict('ALREADY_CAPTURED', 'Cannot mark a captured payment as failed');
        }

        const updated = await tx.saasPaymentTransaction.update({
          where: { id: txRow.id },
          data: {
            status: 'failed',
            failureCode: input.failureCode ?? 'PAYMENT_FAILED',
            failureReason: input.failureReason,
          },
          include: {
            targetPlan: { select: { code: true, name: true } },
            invoice: { select: { invoiceNumber: true } },
          },
        });

        if (txRow.invoiceId) {
          await tx.subscriptionInvoice.updateMany({
            where: { id: txRow.invoiceId, status: { not: 'paid' } },
            data: { status: 'failed' },
          });
        }

        await tx.subscriptionEvent.create({
          data: {
            organizationId,
            subscriptionId: txRow.subscriptionId,
            actorUserId: userId,
            eventType: 'payment_failed',
            toPlanCode: txRow.targetPlan.code,
            metadata: {
              gatewayOrderId: input.razorpayOrderId,
              failureCode: input.failureCode ?? 'PAYMENT_FAILED',
              failureReason: input.failureReason,
            },
          },
        });

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId,
          action: 'SUBSCRIPTION_PAYMENT_FAILED',
          targetType: 'payment_transaction',
          targetId: updated.id,
          metadata: {
            gatewayOrderId: input.razorpayOrderId,
            failureReason: input.failureReason,
          },
          ipAddress: meta.ipAddress,
        });

        return this.mapTransaction(updated);
      },
    );
  }

  async processRazorpaySubscriptionWebhook(
    rawBody: Buffer,
    signatureHeader: string | undefined,
    eventIdHeader: string | undefined,
    meta: RequestMetadata,
  ): Promise<{
    processed: boolean;
    duplicate: boolean;
    ignored: boolean;
    eventType: string | null;
  }> {
    if (!signatureHeader || !this.razorpay.verifyWebhookSignature(rawBody, signatureHeader)) {
      throw unauthorized('Invalid Razorpay subscription webhook signature');
    }

    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(rawBody.toString('utf8')) as Record<string, unknown>;
    } catch {
      throw badRequest('Invalid JSON webhook payload');
    }

    const eventType = typeof payload.event === 'string' ? payload.event : 'unknown';
    const paymentEntity = (
      (payload.payload as Record<string, unknown> | undefined)?.payment as
        { entity?: Record<string, unknown> } | undefined
    )?.entity;
    const orderEntity = (
      (payload.payload as Record<string, unknown> | undefined)?.order as
        { entity?: Record<string, unknown> } | undefined
    )?.entity;

    const gatewayOrderId =
      (typeof paymentEntity?.order_id === 'string' && paymentEntity.order_id) ||
      (typeof orderEntity?.id === 'string' && orderEntity.id) ||
      null;
    const gatewayPaymentId = (typeof paymentEntity?.id === 'string' && paymentEntity.id) || null;
    const paymentMethod =
      (typeof paymentEntity?.method === 'string' && paymentEntity.method) || null;
    const providerEventId =
      eventIdHeader?.trim() ||
      (typeof payload.id === 'string' && payload.id) ||
      (gatewayPaymentId ? `${eventType}:${gatewayPaymentId}` : '') ||
      createHash('sha256').update(rawBody).digest('hex');

    if (!gatewayOrderId) {
      return { processed: false, duplicate: false, ignored: true, eventType };
    }

    return withSystemAuthContext(this.prisma, this.env.DB_APP_ROLE, async (tx) => {
      const existingEventTx = await tx.saasPaymentTransaction.findUnique({
        where: { webhookEventId: providerEventId },
        select: { id: true },
      });
      if (existingEventTx) {
        return { processed: false, duplicate: true, ignored: false, eventType };
      }

      const txRow = await tx.saasPaymentTransaction.findUnique({
        where: { gatewayOrderId },
        include: { targetPlan: { select: { code: true } } },
      });
      if (!txRow) {
        return { processed: false, duplicate: false, ignored: true, eventType };
      }

      if (eventType === 'payment.captured' || eventType === 'order.paid') {
        if (txRow.status === 'captured') {
          return { processed: false, duplicate: true, ignored: false, eventType };
        }
        const captured = await this.captureSubscriptionPaymentInTx(tx, {
          transactionId: txRow.id,
          gatewayPaymentId: gatewayPaymentId ?? `pay_wh_${randomBytes(4).toString('hex')}`,
          paymentMethod,
          webhookEventId: providerEventId,
          rawPayload: payload,
          meta,
        });
        return {
          processed: !captured.duplicate,
          duplicate: captured.duplicate,
          ignored: false,
          eventType,
        };
      }

      if (eventType === 'payment.failed') {
        if (txRow.status === 'captured') {
          return { processed: false, duplicate: true, ignored: false, eventType };
        }
        await tx.saasPaymentTransaction.update({
          where: { id: txRow.id },
          data: {
            status: 'failed',
            webhookEventId: providerEventId,
            failureCode:
              (typeof paymentEntity?.error_code === 'string' && paymentEntity.error_code) ||
              'WEBHOOK_FAILED',
            failureReason:
              (typeof paymentEntity?.error_description === 'string' &&
                paymentEntity.error_description) ||
              'Payment declined at gateway',
            rawPayload: payload as Prisma.InputJsonValue,
          },
        });
        if (txRow.invoiceId) {
          await tx.subscriptionInvoice.updateMany({
            where: { id: txRow.invoiceId, status: { not: 'paid' } },
            data: { status: 'failed' },
          });
        }
        await tx.subscriptionEvent.create({
          data: {
            organizationId: txRow.organizationId,
            subscriptionId: txRow.subscriptionId,
            eventType: 'payment_failed',
            toPlanCode: txRow.targetPlan.code,
            metadata: { webhookEventId: providerEventId, gatewayOrderId },
          },
        });
        return { processed: true, duplicate: false, ignored: false, eventType };
      }

      return { processed: false, duplicate: false, ignored: true, eventType };
    });
  }

  async renewSubscription(
    userId: string,
    organizationId: string,
    preferredMethod: 'upi' | 'card' | 'netbanking' | 'wallet' | undefined,
    meta: RequestMetadata,
  ): Promise<{ reactivated?: boolean; checkout?: CreateSubscriptionCheckoutResult }> {
    const subInfo = await withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('subscriptions.manage')) {
          throw forbidden('Missing permission: subscriptions.manage');
        }
        await ensureFreeSubscriptionInTx(tx, organizationId, userId);
        const sub = await tx.ownerSubscription.findUniqueOrThrow({
          where: { organizationId },
          include: { plan: true },
        });
        if (sub.plan.isDefaultFree) {
          throw badRequest('Free Plan has no expiry. Select Starter or Professional to upgrade.');
        }

        if (sub.status === 'active' && sub.cancelAtPeriodEnd) {
          await tx.ownerSubscription.update({
            where: { id: sub.id },
            data: {
              cancelAtPeriodEnd: false,
              cancelledAt: null,
              cancellationReason: null,
              pendingPlanId: null,
              pendingBillingCycle: null,
            },
          });
          await tx.subscriptionEvent.create({
            data: {
              organizationId,
              subscriptionId: sub.id,
              actorUserId: userId,
              eventType: 'activated',
              toPlanCode: sub.plan.code,
              metadata: { reason: 'cancellation_withdrawn' },
            },
          });
          return { reactivated: true as const, planCode: sub.plan.code, cycle: sub.billingCycle };
        }

        return {
          reactivated: false as const,
          planCode: sub.plan.code,
          cycle: sub.billingCycle as SubscriptionBillingCycle,
        };
      },
    );

    if (subInfo.reactivated) {
      return { reactivated: true };
    }

    const checkout = await this.createCheckoutOrder(
      userId,
      organizationId,
      {
        planCode: subInfo.planCode,
        billingCycle: subInfo.cycle as SubscriptionBillingCycle,
        preferredMethod,
      },
      meta,
    );
    return { reactivated: false, checkout };
  }

  async downgradeSubscription(
    userId: string,
    organizationId: string,
    input: DowngradeSubscriptionInput,
    meta: RequestMetadata,
  ): Promise<OwnerSubscriptionSummaryData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('subscriptions.manage')) {
          throw forbidden('Missing permission: subscriptions.manage');
        }
        await ensureFreeSubscriptionInTx(tx, organizationId, userId);

        const [sub, targetPlan] = await Promise.all([
          tx.ownerSubscription.findUniqueOrThrow({
            where: { organizationId },
            include: { plan: true, organization: { select: { name: true } } },
          }),
          tx.subscriptionPlan.findUnique({ where: { code: input.targetPlanCode } }),
        ]);
        if (!targetPlan || !targetPlan.isActive) {
          throw notFound('Target subscription plan not found');
        }
        if (targetPlan.id === sub.planId) {
          throw badRequest('You are already subscribed to this plan');
        }

        const currentPrice = Number(sub.plan.monthlyPriceInr);
        const targetPrice = Number(targetPlan.monthlyPriceInr);
        if (targetPrice > currentPrice) {
          throw badRequest('Use paid checkout to upgrade to a higher plan tier.');
        }

        const now = new Date();
        const applyImmediately =
          input.immediate === true ||
          sub.plan.isDefaultFree ||
          sub.status === 'expired' ||
          sub.status === 'cancelled' ||
          !sub.currentPeriodEnd;

        if (applyImmediately && targetPlan.isDefaultFree) {
          const updated = await tx.ownerSubscription.update({
            where: { id: sub.id },
            data: {
              planId: targetPlan.id,
              billingCycle: 'monthly',
              status: 'active',
              currentPeriodStart: now,
              currentPeriodEnd: null,
              gracePeriodEndsAt: null,
              cancelAtPeriodEnd: false,
              pendingPlanId: null,
              pendingBillingCycle: null,
            },
            include: {
              organization: { select: { name: true } },
              plan: true,
              pendingPlan: { select: { id: true, code: true, name: true } },
            },
          });
          await tx.subscriptionEvent.create({
            data: {
              organizationId,
              subscriptionId: sub.id,
              actorUserId: userId,
              eventType: 'downgraded',
              fromPlanCode: sub.plan.code,
              toPlanCode: targetPlan.code,
              metadata: { reason: input.reason ?? 'owner_downgrade', immediate: true },
            },
          });
          await writeAuditLog(tx, {
            actorUserId: userId,
            organizationId,
            action: 'SUBSCRIPTION_DOWNGRADED',
            targetType: 'owner_subscription',
            targetId: sub.id,
            metadata: { fromPlanCode: sub.plan.code, toPlanCode: targetPlan.code },
            ipAddress: meta.ipAddress,
          });
          return this.mapSummary(updated, now);
        }

        const updated = await tx.ownerSubscription.update({
          where: { id: sub.id },
          data: {
            pendingPlanId: targetPlan.id,
            pendingBillingCycle: input.billingCycle ?? sub.billingCycle,
            cancelAtPeriodEnd: false,
          },
          include: {
            organization: { select: { name: true } },
            plan: true,
            pendingPlan: { select: { id: true, code: true, name: true } },
          },
        });
        await tx.subscriptionEvent.create({
          data: {
            organizationId,
            subscriptionId: sub.id,
            actorUserId: userId,
            eventType: 'downgrade_scheduled',
            fromPlanCode: sub.plan.code,
            toPlanCode: targetPlan.code,
            metadata: {
              reason: input.reason ?? 'scheduled_at_period_end',
              effectiveAt: sub.currentPeriodEnd?.toISOString() ?? null,
            },
          },
        });
        return this.mapSummary(updated, now);
      },
    );
  }

  async cancelSubscription(
    userId: string,
    organizationId: string,
    input: CancelSubscriptionInput,
    meta: RequestMetadata,
  ): Promise<OwnerSubscriptionSummaryData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('subscriptions.manage')) {
          throw forbidden('Missing permission: subscriptions.manage');
        }
        await ensureFreeSubscriptionInTx(tx, organizationId, userId);

        const sub = await tx.ownerSubscription.findUniqueOrThrow({
          where: { organizationId },
          include: { plan: true, organization: { select: { name: true, ownerId: true } } },
        });
        if (sub.plan.isDefaultFree) {
          throw badRequest('Free Plan cannot be cancelled. Your data stays free with no charges.');
        }

        const now = new Date();
        let updated;
        if (input.immediate) {
          const freePlan = await tx.subscriptionPlan.findFirst({
            where: { isDefaultFree: true, isActive: true },
            orderBy: { sortOrder: 'asc' },
          });
          updated = await tx.ownerSubscription.update({
            where: { id: sub.id },
            data: {
              ...(freePlan ? { planId: freePlan.id, currentPeriodEnd: null } : {}),
              status: freePlan ? 'active' : 'cancelled',
              autoRenew: false,
              cancelAtPeriodEnd: false,
              cancelledAt: now,
              cancellationReason: input.reason ?? 'owner_cancelled_immediate',
              gracePeriodEndsAt: null,
              pendingPlanId: null,
            },
            include: {
              organization: { select: { name: true } },
              plan: true,
              pendingPlan: { select: { id: true, code: true, name: true } },
            },
          });
        } else {
          updated = await tx.ownerSubscription.update({
            where: { id: sub.id },
            data: {
              autoRenew: false,
              cancelAtPeriodEnd: true,
              cancelledAt: now,
              cancellationReason: input.reason ?? 'owner_cancelled_period_end',
            },
            include: {
              organization: { select: { name: true } },
              plan: true,
              pendingPlan: { select: { id: true, code: true, name: true } },
            },
          });
        }

        await tx.subscriptionEvent.create({
          data: {
            organizationId,
            subscriptionId: sub.id,
            actorUserId: userId,
            eventType: 'cancelled',
            fromPlanCode: sub.plan.code,
            metadata: {
              immediate: Boolean(input.immediate),
              reason: input.reason ?? null,
            },
          },
        });

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId,
          action: 'SUBSCRIPTION_CANCELLED',
          targetType: 'owner_subscription',
          targetId: sub.id,
          metadata: { planCode: sub.plan.code, immediate: Boolean(input.immediate) },
          ipAddress: meta.ipAddress,
        });

        return this.mapSummary(updated, now);
      },
    );
  }

  // ===========================================================================
  // Billing Invoices & PDF Download
  // ===========================================================================

  async listInvoices(
    userId: string,
    organizationId: string,
    page = 1,
    limit = 20,
  ): Promise<{
    items: readonly SubscriptionInvoiceData[];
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
        if (!ctx.permissions.includes('subscriptions.view')) {
          throw forbidden('Missing permission: subscriptions.view');
        }
        const safePage = Math.max(1, page);
        const safeLimit = Math.min(50, Math.max(1, limit));
        const [total, rows] = await Promise.all([
          tx.subscriptionInvoice.count({ where: { organizationId } }),
          tx.subscriptionInvoice.findMany({
            where: { organizationId },
            orderBy: { issuedAt: 'desc' },
            skip: (safePage - 1) * safeLimit,
            take: safeLimit,
          }),
        ]);
        return {
          items: rows.map((r) => this.mapInvoice(r)),
          page: safePage,
          limit: safeLimit,
          total,
          totalPages: Math.max(1, Math.ceil(total / safeLimit)),
        };
      },
    );
  }

  async getInvoiceDetail(
    userId: string,
    organizationId: string,
    invoiceId: string,
  ): Promise<SubscriptionInvoiceData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
        if (!ctx.permissions.includes('subscriptions.view')) {
          throw forbidden('Missing permission: subscriptions.view');
        }
        const inv = await tx.subscriptionInvoice.findFirst({
          where: { id: invoiceId, organizationId },
        });
        if (!inv) {
          throw notFound('Subscription invoice not found');
        }
        return this.mapInvoice(inv);
      },
    );
  }

  async buildInvoicePdfBuffer(
    userId: string,
    organizationId: string,
    invoiceId: string,
  ): Promise<{ invoiceNumber: string; buffer: Buffer }> {
    const invoice = await this.getInvoiceDetail(userId, organizationId, invoiceId);
    return {
      invoiceNumber: invoice.invoiceNumber,
      buffer: buildSubscriptionInvoicePdf(invoice),
    };
  }

  // ===========================================================================
  // Automated Lifecycle Tick (Expirations, Grace Periods & Renewal Reminders)
  // ===========================================================================

  async runScheduledSubscriptionTick(now = new Date()): Promise<{
    evaluated: number;
    transitioned: number;
    remindersSent: number;
  }> {
    return withSystemAuthContext(this.prisma, this.env.DB_APP_ROLE, async (tx) => {
      const subs = await tx.ownerSubscription.findMany({
        where: {
          status: { in: ['active', 'trialing', 'grace_period'] },
          currentPeriodEnd: { not: null },
        },
        select: { id: true },
      });

      let transitioned = 0;
      let remindersSent = 0;
      for (const s of subs) {
        const res = await this.evaluateSingleSubscriptionInTx(tx, s.id, now);
        if (res.changed) transitioned += 1;
        if (res.reminderStageSent) remindersSent += 1;
      }

      if (this.emailAdapter && remindersSent > 0) {
        // Notification rows are persisted in Postgres; optional emails already tracked cleanly.
      }

      return {
        evaluated: subs.length,
        transitioned,
        remindersSent,
      };
    });
  }

  // ===========================================================================
  // Super Admin SaaS Control, Revenue Analytics, Coupons, Extensions & Refunds
  // ===========================================================================

  private async assertSuperAdmin(
    tx: DbClient,
    userId: string,
    organizationId: string,
  ): Promise<void> {
    const ctx = await loadActiveMembershipContext(tx, userId, organizationId);
    if (!ctx.permissions.includes('subscriptions.admin')) {
      throw forbidden('Super Admin permission required: subscriptions.admin');
    }
  }

  async getAdminRevenueAnalytics(
    userId: string,
    organizationId: string,
  ): Promise<SuperAdminRevenueAnalyticsData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId, organizationId },
      async (tx) => {
        await this.assertSuperAdmin(tx, userId, organizationId);
      },
    ).then(() =>
      withSystemAuthContext(
        this.prisma,
        this.env.DB_APP_ROLE,
        async (tx) => {
          await this.runScheduledSubscriptionTick().catch(() => {});

          const [
            totalRegisteredOwners,
            totalOrganizations,
            totalProperties,
            plans,
            allSubs,
            capturedStats,
            failedPaymentsCount,
          ] = await Promise.all([
            tx.user.count({ where: { status: 'active' } }),
            tx.organization.count(),
            tx.property.count({ where: { status: { not: 'inactive' } } }),
            tx.subscriptionPlan.findMany({ orderBy: { sortOrder: 'asc' } }),
            tx.ownerSubscription.findMany({ include: { plan: true } }),
            tx.saasPaymentTransaction.aggregate({
              where: { status: { in: ['captured', 'partially_refunded'] } },
              _count: { id: true },
              _sum: { amount: true, refundedAmount: true },
            }),
            tx.saasPaymentTransaction.count({ where: { status: 'failed' } }),
          ]);

          let freeSubscribers = 0;
          let paidSubscribers = 0;
          let activeSubscriptions = 0;
          let graceSubscriptions = 0;
          let expiredSubscriptions = 0;
          let cancelledSubscriptions = 0;
          let mrrInr = 0;

          const planCounts = new Map<string, number>();
          for (const sub of allSubs) {
            planCounts.set(sub.plan.code, (planCounts.get(sub.plan.code) ?? 0) + 1);
            if (sub.plan.isDefaultFree) {
              freeSubscribers += 1;
            } else if (
              sub.status === 'active' ||
              sub.status === 'trialing' ||
              sub.status === 'grace_period'
            ) {
              paidSubscribers += 1;
              const monthlyEquivalent =
                sub.billingCycle === 'yearly'
                  ? Number(sub.plan.yearlyPriceInr) / 12
                  : Number(sub.plan.monthlyPriceInr);
              mrrInr += monthlyEquivalent;
            }

            if (sub.status === 'active' || sub.status === 'trialing') activeSubscriptions += 1;
            if (sub.status === 'grace_period') graceSubscriptions += 1;
            if (sub.status === 'expired') expiredSubscriptions += 1;
            if (sub.status === 'cancelled') cancelledSubscriptions += 1;
          }

          const netCollected =
            Number(capturedStats._sum.amount ?? 0) - Number(capturedStats._sum.refundedAmount ?? 0);
          const denom = Math.max(1, allSubs.length || totalOrganizations);
          const conversionRatePct = roundMoney((paidSubscribers / denom) * 100);

          return {
            totalRegisteredOwners,
            totalOrganizations,
            totalProperties,
            freeSubscribers,
            paidSubscribers,
            activeSubscriptions,
            graceSubscriptions,
            expiredSubscriptions,
            cancelledSubscriptions,
            mrrInr: moneyStr(mrrInr),
            arrInr: moneyStr(mrrInr * 12),
            totalSuccessfulPayments: capturedStats._count.id,
            totalCollectedRevenueInr: moneyStr(Math.max(0, netCollected)),
            failedPaymentsCount,
            conversionRatePct,
            planBreakdown: plans.map((p) => ({
              planCode: p.code,
              planName: p.name,
              monthlyPriceInr: moneyStr(p.monthlyPriceInr),
              subscriberCount: planCounts.get(p.code) ?? 0,
            })),
          };
        },
        userId,
      ),
    );
  }

  async listAdminPlans(
    userId: string,
    organizationId: string,
  ): Promise<readonly SubscriptionPlanData[]> {
    await withTenantContext(this.prisma, this.env.DB_APP_ROLE, { userId, organizationId }, (tx) =>
      this.assertSuperAdmin(tx, userId, organizationId),
    );
    return withSystemAuthContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      async (tx) => {
        const rows = await tx.subscriptionPlan.findMany({ orderBy: { sortOrder: 'asc' } });
        return rows.map((r) => this.mapPlan(r));
      },
      userId,
    );
  }

  async createAdminPlan(
    userId: string,
    organizationId: string,
    input: CreateOrUpdateSubscriptionPlanInput,
    meta: RequestMetadata,
  ): Promise<SubscriptionPlanData> {
    await withTenantContext(this.prisma, this.env.DB_APP_ROLE, { userId, organizationId }, (tx) =>
      this.assertSuperAdmin(tx, userId, organizationId),
    );

    const code = input.code?.trim() || slugCode(input.name);
    if (!code || !/^[a-z][a-z0-9_-]{1,40}$/.test(code)) {
      throw badRequest(
        'Plan code must contain lowercase letters, numbers, underscores, or hyphens',
      );
    }

    return withSystemAuthContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      async (tx) => {
        const dup = await tx.subscriptionPlan.findUnique({ where: { code } });
        if (dup) {
          throw conflict('PLAN_CODE_EXISTS', `Plan with code "${code}" already exists`);
        }

        const created = await tx.subscriptionPlan.create({
          data: {
            code,
            name: input.name.trim(),
            tagline: input.tagline?.trim() ?? '',
            description: input.description?.trim() ?? '',
            billingCycleDefault: input.billingCycleDefault ?? 'monthly',
            monthlyPriceInr: input.monthlyPriceInr.toFixed(2),
            yearlyPriceInr: input.yearlyPriceInr.toFixed(2),
            taxRatePercent: (input.taxRatePercent ?? 18).toFixed(2),
            maxProperties: input.maxProperties ?? null,
            maxRooms: input.maxRooms ?? null,
            maxBeds: input.maxBeds ?? null,
            maxTenants: input.maxTenants ?? null,
            maxStaffAccounts: input.maxStaffAccounts ?? null,
            featureFlags: (input.featureFlags ?? {}) as Prisma.InputJsonValue,
            gracePeriodDays: input.gracePeriodDays ?? 7,
            trialDays: input.trialDays ?? 0,
            sortOrder: input.sortOrder ?? 10,
            isActive: input.isActive ?? true,
            isPublic: input.isPublic ?? true,
          },
        });

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId,
          action: 'ADMIN_SUBSCRIPTION_PLAN_CREATED',
          targetType: 'subscription_plan',
          targetId: created.id,
          metadata: { code: created.code, monthlyPriceInr: moneyStr(created.monthlyPriceInr) },
          ipAddress: meta.ipAddress,
        });

        return this.mapPlan(created);
      },
      userId,
    );
  }

  async updateAdminPlan(
    userId: string,
    organizationId: string,
    planId: string,
    input: Partial<CreateOrUpdateSubscriptionPlanInput>,
    meta: RequestMetadata,
  ): Promise<SubscriptionPlanData> {
    await withTenantContext(this.prisma, this.env.DB_APP_ROLE, { userId, organizationId }, (tx) =>
      this.assertSuperAdmin(tx, userId, organizationId),
    );

    return withSystemAuthContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      async (tx) => {
        const existing = await tx.subscriptionPlan.findUnique({ where: { id: planId } });
        if (!existing) throw notFound('Subscription plan not found');
        if (existing.isDefaultFree && input.isActive === false) {
          throw badRequest('Default Free Plan cannot be deactivated');
        }

        const updated = await tx.subscriptionPlan.update({
          where: { id: planId },
          data: {
            ...(input.name !== undefined ? { name: input.name.trim() } : {}),
            ...(input.tagline !== undefined ? { tagline: input.tagline.trim() } : {}),
            ...(input.description !== undefined ? { description: input.description.trim() } : {}),
            ...(input.billingCycleDefault !== undefined
              ? { billingCycleDefault: input.billingCycleDefault }
              : {}),
            ...(input.monthlyPriceInr !== undefined
              ? { monthlyPriceInr: input.monthlyPriceInr.toFixed(2) }
              : {}),
            ...(input.yearlyPriceInr !== undefined
              ? { yearlyPriceInr: input.yearlyPriceInr.toFixed(2) }
              : {}),
            ...(input.taxRatePercent !== undefined
              ? { taxRatePercent: input.taxRatePercent.toFixed(2) }
              : {}),
            ...(input.maxProperties !== undefined ? { maxProperties: input.maxProperties } : {}),
            ...(input.maxRooms !== undefined ? { maxRooms: input.maxRooms } : {}),
            ...(input.maxBeds !== undefined ? { maxBeds: input.maxBeds } : {}),
            ...(input.maxTenants !== undefined ? { maxTenants: input.maxTenants } : {}),
            ...(input.maxStaffAccounts !== undefined
              ? { maxStaffAccounts: input.maxStaffAccounts }
              : {}),
            ...(input.featureFlags !== undefined
              ? { featureFlags: input.featureFlags as Prisma.InputJsonValue }
              : {}),
            ...(input.gracePeriodDays !== undefined
              ? { gracePeriodDays: input.gracePeriodDays }
              : {}),
            ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
            ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
            ...(input.isPublic !== undefined ? { isPublic: input.isPublic } : {}),
          },
        });

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId,
          action: 'ADMIN_SUBSCRIPTION_PLAN_UPDATED',
          targetType: 'subscription_plan',
          targetId: updated.id,
          metadata: { code: updated.code, monthlyPriceInr: moneyStr(updated.monthlyPriceInr) },
          ipAddress: meta.ipAddress,
        });

        return this.mapPlan(updated);
      },
      userId,
    );
  }

  async listAdminSubscriptions(
    userId: string,
    organizationId: string,
    filters: { status?: SubscriptionStatus; planCode?: string; page?: number; limit?: number },
  ): Promise<{
    items: readonly OwnerSubscriptionSummaryData[];
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  }> {
    await withTenantContext(this.prisma, this.env.DB_APP_ROLE, { userId, organizationId }, (tx) =>
      this.assertSuperAdmin(tx, userId, organizationId),
    );
    return withSystemAuthContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      async (tx) => {
        const page = Math.max(1, filters.page ?? 1);
        const limit = Math.min(50, Math.max(1, filters.limit ?? 20));
        const where: Prisma.OwnerSubscriptionWhereInput = {
          ...(filters.status ? { status: filters.status } : {}),
          ...(filters.planCode ? { plan: { code: filters.planCode } } : {}),
        };
        const [total, rows] = await Promise.all([
          tx.ownerSubscription.count({ where }),
          tx.ownerSubscription.findMany({
            where,
            include: {
              organization: { select: { name: true } },
              plan: true,
              pendingPlan: { select: { id: true, code: true, name: true } },
            },
            orderBy: { updatedAt: 'desc' },
            skip: (page - 1) * limit,
            take: limit,
          }),
        ]);
        return {
          items: rows.map((r) => this.mapSummary(r)),
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        };
      },
      userId,
    );
  }

  async extendAdminSubscription(
    userId: string,
    organizationId: string,
    subscriptionId: string,
    input: AdminExtendSubscriptionInput,
    meta: RequestMetadata,
  ): Promise<OwnerSubscriptionSummaryData> {
    await withTenantContext(this.prisma, this.env.DB_APP_ROLE, { userId, organizationId }, (tx) =>
      this.assertSuperAdmin(tx, userId, organizationId),
    );
    return withSystemAuthContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      async (tx) => {
        const sub = await tx.ownerSubscription.findUnique({
          where: { id: subscriptionId },
          include: { plan: true },
        });
        if (!sub) throw notFound('Owner subscription not found');

        let planId = sub.planId;
        let toPlanCode = sub.plan.code;
        if (input.targetPlanCode) {
          const targetPlan = await tx.subscriptionPlan.findUnique({
            where: { code: input.targetPlanCode },
          });
          if (!targetPlan) throw notFound('Target plan not found');
          planId = targetPlan.id;
          toPlanCode = targetPlan.code;
        }

        const now = new Date();
        const baseEnd =
          sub.currentPeriodEnd && sub.currentPeriodEnd > now ? sub.currentPeriodEnd : now;
        const newEnd = addDays(baseEnd, input.extendDays);

        const updated = await tx.ownerSubscription.update({
          where: { id: sub.id },
          data: {
            planId,
            status: 'active',
            currentPeriodEnd: newEnd,
            gracePeriodEndsAt: null,
            cancelAtPeriodEnd: false,
            lastReminderStage: null,
          },
          include: {
            organization: { select: { name: true } },
            plan: true,
            pendingPlan: { select: { id: true, code: true, name: true } },
          },
        });

        await tx.subscriptionEvent.create({
          data: {
            organizationId: sub.organizationId,
            subscriptionId: sub.id,
            actorUserId: userId,
            eventType: 'manual_extended',
            fromPlanCode: sub.plan.code,
            toPlanCode,
            metadata: {
              extendDays: input.extendDays,
              reason: input.reason,
              newPeriodEnd: newEnd.toISOString(),
            },
          },
        });

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId: sub.organizationId,
          action: 'ADMIN_SUBSCRIPTION_EXTENDED',
          targetType: 'owner_subscription',
          targetId: sub.id,
          metadata: { extendDays: input.extendDays, toPlanCode, reason: input.reason },
          ipAddress: meta.ipAddress,
        });

        return this.mapSummary(updated, now);
      },
      userId,
    );
  }

  async listAdminCoupons(
    userId: string,
    organizationId: string,
  ): Promise<readonly PromotionalCouponData[]> {
    await withTenantContext(this.prisma, this.env.DB_APP_ROLE, { userId, organizationId }, (tx) =>
      this.assertSuperAdmin(tx, userId, organizationId),
    );
    return withSystemAuthContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      async (tx) => {
        const rows = await tx.promotionalCoupon.findMany({ orderBy: { createdAt: 'desc' } });
        return rows.map((r) => this.mapCoupon(r));
      },
      userId,
    );
  }

  async createAdminCoupon(
    userId: string,
    organizationId: string,
    input: CreatePromotionalCouponInput,
    meta: RequestMetadata,
  ): Promise<PromotionalCouponData> {
    await withTenantContext(this.prisma, this.env.DB_APP_ROLE, { userId, organizationId }, (tx) =>
      this.assertSuperAdmin(tx, userId, organizationId),
    );
    return withSystemAuthContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      async (tx) => {
        const code = input.code.trim().toUpperCase();
        const dup = await tx.promotionalCoupon.findUnique({ where: { code } });
        if (dup) throw conflict('COUPON_EXISTS', `Coupon "${code}" already exists`);

        const created = await tx.promotionalCoupon.create({
          data: {
            code,
            description: input.description?.trim() ?? '',
            discountType: input.discountType,
            discountValue: input.discountValue.toFixed(2),
            maxDiscountInr:
              input.maxDiscountInr !== null && input.maxDiscountInr !== undefined
                ? input.maxDiscountInr.toFixed(2)
                : null,
            minAmountInr: (input.minAmountInr ?? 0).toFixed(2),
            applicablePlanCodes: input.applicablePlanCodes ? [...input.applicablePlanCodes] : [],
            maxRedemptions: input.maxRedemptions ?? null,
            validUntil: input.validUntil ? new Date(input.validUntil) : null,
            isActive: input.isActive ?? true,
            createdByUserId: userId,
          },
        });

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId,
          action: 'ADMIN_COUPON_CREATED',
          targetType: 'promotional_coupon',
          targetId: created.id,
          metadata: { code: created.code },
          ipAddress: meta.ipAddress,
        });

        return this.mapCoupon(created);
      },
      userId,
    );
  }

  async toggleAdminCoupon(
    userId: string,
    organizationId: string,
    couponId: string,
    isActive: boolean,
  ): Promise<PromotionalCouponData> {
    await withTenantContext(this.prisma, this.env.DB_APP_ROLE, { userId, organizationId }, (tx) =>
      this.assertSuperAdmin(tx, userId, organizationId),
    );
    return withSystemAuthContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      async (tx) => {
        const updated = await tx.promotionalCoupon.update({
          where: { id: couponId },
          data: { isActive },
        });
        return this.mapCoupon(updated);
      },
      userId,
    );
  }

  async listAdminTransactions(
    userId: string,
    organizationId: string,
    filters: { status?: SaasPaymentTransactionStatus; page?: number; limit?: number },
  ): Promise<{
    items: readonly SaasPaymentTransactionData[];
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  }> {
    await withTenantContext(this.prisma, this.env.DB_APP_ROLE, { userId, organizationId }, (tx) =>
      this.assertSuperAdmin(tx, userId, organizationId),
    );
    return withSystemAuthContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      async (tx) => {
        const page = Math.max(1, filters.page ?? 1);
        const limit = Math.min(50, Math.max(1, filters.limit ?? 20));
        const where: Prisma.SaasPaymentTransactionWhereInput = filters.status
          ? { status: filters.status }
          : {};
        const [total, rows] = await Promise.all([
          tx.saasPaymentTransaction.count({ where }),
          tx.saasPaymentTransaction.findMany({
            where,
            include: {
              organization: { select: { name: true } },
              targetPlan: { select: { code: true, name: true } },
              invoice: { select: { invoiceNumber: true } },
            },
            orderBy: { createdAt: 'desc' },
            skip: (page - 1) * limit,
            take: limit,
          }),
        ]);
        return {
          items: rows.map((r) => this.mapTransaction(r)),
          page,
          limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / limit)),
        };
      },
      userId,
    );
  }

  async refundAdminTransaction(
    userId: string,
    organizationId: string,
    transactionId: string,
    input: AdminRefundSubscriptionTxInput,
    meta: RequestMetadata,
  ): Promise<SaasPaymentTransactionData> {
    await withTenantContext(this.prisma, this.env.DB_APP_ROLE, { userId, organizationId }, (tx) =>
      this.assertSuperAdmin(tx, userId, organizationId),
    );

    return withSystemAuthContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      async (tx) => {
        const txRow = await tx.saasPaymentTransaction.findUnique({
          where: { id: transactionId },
          include: { targetPlan: { select: { code: true, name: true } } },
        });
        if (!txRow) throw notFound('SaaS payment transaction not found');
        if (txRow.status !== 'captured' && txRow.status !== 'partially_refunded') {
          throw badRequest('Only captured payments can be refunded');
        }
        if (!txRow.gatewayPaymentId || !txRow.signatureVerified) {
          throw badRequest('Cannot refund unverified gateway payment');
        }

        const totalPaid = Number(txRow.amount);
        const alreadyRefunded = Number(txRow.refundedAmount);
        const maxRefundable = roundMoney(totalPaid - alreadyRefunded);
        const refundAmount = roundMoney(input.amountInr ?? maxRefundable);
        if (refundAmount <= 0 || refundAmount > maxRefundable) {
          throw badRequest(`Refund amount must be between 0.01 and INR ${moneyStr(maxRefundable)}`);
        }

        const gwRefund = await this.razorpay.createRefund({
          gatewayPaymentId: txRow.gatewayPaymentId,
          amountPaise: Math.round(refundAmount * 100),
          notes: { reason: input.reason, transactionId: txRow.id },
        });

        const totalRefunded = roundMoney(alreadyRefunded + refundAmount);
        const newStatus = totalRefunded >= totalPaid ? 'refunded' : 'partially_refunded';

        const updated = await tx.saasPaymentTransaction.update({
          where: { id: txRow.id },
          data: {
            status: newStatus,
            refundedAmount: totalRefunded.toFixed(2),
            gatewayRefundId: gwRefund.gatewayRefundId,
          },
          include: {
            organization: { select: { name: true } },
            targetPlan: { select: { code: true, name: true } },
            invoice: { select: { invoiceNumber: true } },
          },
        });

        if (txRow.invoiceId && newStatus === 'refunded') {
          await tx.subscriptionInvoice.update({
            where: { id: txRow.invoiceId },
            data: { status: 'refunded' },
          });
        }

        await tx.subscriptionEvent.create({
          data: {
            organizationId: txRow.organizationId,
            subscriptionId: txRow.subscriptionId,
            actorUserId: userId,
            eventType: 'refunded',
            fromPlanCode: txRow.targetPlan.code,
            metadata: {
              refundAmountInr: moneyStr(refundAmount),
              gatewayRefundId: gwRefund.gatewayRefundId,
              reason: input.reason,
            },
          },
        });

        await writeAuditLog(tx, {
          actorUserId: userId,
          organizationId: txRow.organizationId,
          action: 'ADMIN_SUBSCRIPTION_REFUNDED',
          targetType: 'payment_transaction',
          targetId: txRow.id,
          metadata: {
            refundAmountInr: moneyStr(refundAmount),
            gatewayRefundId: gwRefund.gatewayRefundId,
            reason: input.reason,
          },
          ipAddress: meta.ipAddress,
        });

        return this.mapTransaction(updated);
      },
      userId,
    );
  }
}
