import { createHash, randomBytes } from 'node:crypto';
import { Prisma, type Payment, type PaymentReceipt, type PrismaClient } from '@prisma/client';
import type {
  CreatePaymentInput,
  CreateRazorpayOrderInput,
  CreateReconciliationInput,
  CreateRefundInput,
  PaymentAllocationData,
  PaymentData,
  PaymentDetailData,
  PaymentMethod,
  PaymentReceiptData,
  PaymentReconciliationData,
  PaymentRefundData,
  PaymentReminderData,
  PaymentReminderLogData,
  PaymentReportsSummaryData,
  PaymentReversalData,
  PaymentStatus,
  PermissionKey,
  RazorpayOrderData,
  ReconciliationSource,
  ReconciliationStatus,
  RefundChannel,
  RefundStatus,
  RefundType,
  ReminderChannel,
  ReminderDeliveryStatus,
  ReminderTriggerType,
  ReversePaymentInput,
  TenantBillingLedgerSummary,
  TenantPaymentLedgerPayload,
  UpsertPaymentReminderInput,
  VerifyRazorpayPaymentInput,
} from '@roomorah/shared-types';
import type { AppEnv } from '../config/env.js';
import { addDaysIso, fromPaise, toPaise, todayIstIsoDate } from '../lib/billing-math.js';
import type { EmailAdapter } from '../lib/email.js';
import { badRequest, conflict, forbidden, notFound, unauthorized } from '../lib/errors.js';
import { withSystemAuthContext, withTenantContext, type DbClient } from '../lib/prisma.js';
import { TestRazorpayAdapter, type RazorpayAdapter } from '../lib/razorpay.js';
import { buildPaymentReceiptPdf } from '../lib/receipt-pdf.js';
import {
  assertPaymentProofPath,
  buildPaymentProofPath,
  type LogoStorageAdapter,
  validateTenantDocumentFile,
} from '../lib/storage.js';
import type { WhatsappAdapter } from '../lib/whatsapp.js';
import { writeAuditLog } from './audit.service.js';
import { BillingService } from './billing.service.js';
import { loadActiveMembershipContext } from './rbac.service.js';

interface RequestMetadata {
  ipAddress?: string;
}

const CONFIRMED_PAYMENT_STATUSES: readonly PaymentStatus[] = [
  'successful',
  'partially_refunded',
  'refunded',
];

const PAYMENT_METHODS: readonly PaymentMethod[] = [
  'cash',
  'upi',
  'bank_transfer',
  'neft',
  'rtgs',
  'imps',
  'cheque',
  'payment_gateway',
  'other',
];

function assertAnyPermission(
  permissions: readonly PermissionKey[],
  allowed: readonly PermissionKey[],
): void {
  if (!allowed.some((perm) => permissions.includes(perm))) {
    throw forbidden(`Missing required permission (${allowed.join(' or ')})`);
  }
}

function isoDateOnly(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function istDateOnly(date: Date): string {
  const istOffsetMs = 330 * 60 * 1000;
  return new Date(date.getTime() + istOffsetMs).toISOString().slice(0, 10);
}

function istMonthKey(date: Date): string {
  return istDateOnly(date).slice(0, 7);
}

function parsePaymentTimestamp(raw?: string): Date {
  if (!raw) return new Date();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return new Date(`${raw}T12:00:00.000Z`);
  }
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    throw badRequest('Invalid paymentDate timestamp');
  }
  return parsed;
}

function isConfirmedStatus(status: string): boolean {
  return (CONFIRMED_PAYMENT_STATUSES as readonly string[]).includes(status);
}

function mapReceiptRow(row: PaymentReceipt): PaymentReceiptData {
  return {
    id: row.id,
    organizationId: row.organizationId,
    paymentId: row.paymentId,
    invoiceId: row.invoiceId,
    tenantId: row.tenantId,
    receiptNumber: row.receiptNumber,
    organizationNameSnapshot: row.organizationNameSnapshot,
    propertyDetailsSnapshot: row.propertyDetailsSnapshot,
    tenantNameSnapshot: row.tenantNameSnapshot,
    tenantCodeSnapshot: row.tenantCodeSnapshot,
    invoiceNumberSnapshot: row.invoiceNumberSnapshot,
    paymentMethod: row.paymentMethod as PaymentMethod,
    transactionReference: row.transactionReference,
    paymentDate: row.paymentDate.toISOString(),
    amountReceived: row.amountReceived.toFixed(2),
    previousOutstanding: row.previousOutstanding.toFixed(2),
    remainingBalance: row.remainingBalance.toFixed(2),
    receivedByName: row.receivedByName,
    paymentStatusSnapshot: row.paymentStatusSnapshot as PaymentStatus,
    isCorrection: row.isCorrection,
    supersededByReceiptId: row.supersededByReceiptId,
    createdAt: row.createdAt.toISOString(),
  };
}

export class PaymentService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly env: AppEnv,
    private readonly razorpay: RazorpayAdapter,
    private readonly storage: LogoStorageAdapter,
    private readonly emailAdapter?: EmailAdapter,
    private readonly whatsappAdapter?: WhatsappAdapter,
  ) {}

  private async nextSequenceCode(
    tx: DbClient,
    table: 'payments' | 'payment_receipts' | 'payment_refunds' | 'payment_reversals',
    column: 'payment_code' | 'receipt_number' | 'refund_number' | 'reversal_reference',
    prefix: 'PAY' | 'RCPT' | 'RFND' | 'REV',
    organizationId: string,
  ): Promise<string> {
    const ym = todayIstIsoDate().slice(0, 7).replace('-', '');
    const token = `${prefix}-${ym}-`;
    const rows = await tx.$queryRawUnsafe<{ last_val: string | null }[]>(
      `SELECT MAX(${column}) AS last_val FROM public.${table} WHERE organization_id = $1::uuid AND ${column} LIKE $2`,
      organizationId,
      `${token}%`,
    );
    const last = rows[0]?.last_val;
    let nextSeq = 1;
    if (last && last.startsWith(token)) {
      const parsed = Number.parseInt(last.slice(token.length), 10);
      if (Number.isFinite(parsed) && parsed >= 1) {
        nextSeq = parsed + 1;
      }
    }
    return `${token}${String(nextSeq).padStart(4, '0')}`;
  }

  private async resolveOverpaymentCreditAllowed(
    tx: DbClient,
    organizationId: string,
    inv: { propertyId: string; allocationId: string },
  ): Promise<boolean> {
    const alloc = await tx.bedAllocation.findFirst({
      where: { organizationId, id: inv.allocationId },
      select: { roomId: true, bedId: true },
    });
    const settings = await tx.rentSetting.findMany({
      where: {
        organizationId,
        OR: [
          { scopeType: 'allocation', allocationId: inv.allocationId },
          ...(alloc ? [{ scopeType: 'bed', bedId: alloc.bedId }] : []),
          ...(alloc ? [{ scopeType: 'room', roomId: alloc.roomId }] : []),
          { scopeType: 'property', propertyId: inv.propertyId },
          { scopeType: 'organization' },
        ],
      },
    });
    const priority: Record<string, number> = {
      allocation: 5,
      bed: 4,
      room: 3,
      property: 2,
      organization: 1,
    };
    const sorted = [...settings].sort(
      (a, b) => (priority[b.scopeType] ?? 0) - (priority[a.scopeType] ?? 0),
    );
    return sorted[0]?.allowOverpaymentCredit ?? false;
  }

  private mapPaymentRow(row: {
    id: string;
    organizationId: string;
    propertyId: string;
    tenantId: string;
    invoiceId: string;
    paymentCode: string;
    paymentMethod: string;
    customMethodLabel: string | null;
    currency: string;
    amount: Prisma.Decimal;
    refundedAmount: Prisma.Decimal;
    creditAppliedAmount: Prisma.Decimal;
    transactionReference: string | null;
    gatewayProvider: string | null;
    gatewayOrderId: string | null;
    gatewayPaymentId: string | null;
    paymentDate: Date;
    status: string;
    isOffline: boolean;
    proofPath: string | null;
    proofMimeType: string | null;
    notes: string | null;
    createdAt: Date;
    updatedAt: Date;
    property: { propertyName: string };
    tenant: { tenantCode: string; fullName: string };
    invoice: { invoiceNumber: string; totalAmount: Prisma.Decimal; balanceDue: Prisma.Decimal };
    collectedByUser: { fullName: string } | null;
    receipts?: readonly PaymentReceipt[];
  }): PaymentData {
    const activeReceipt =
      row.receipts?.find((r) => !r.isCorrection && !r.supersededByReceiptId) ??
      row.receipts?.[0] ??
      null;
    return {
      id: row.id,
      organizationId: row.organizationId,
      propertyId: row.propertyId,
      propertyName: row.property.propertyName,
      tenantId: row.tenantId,
      tenantCode: row.tenant.tenantCode,
      tenantName: row.tenant.fullName,
      invoiceId: row.invoiceId,
      invoiceNumber: row.invoice.invoiceNumber,
      invoiceTotalAmount: row.invoice.totalAmount.toFixed(2),
      invoiceBalanceDue: row.invoice.balanceDue.toFixed(2),
      paymentCode: row.paymentCode,
      paymentMethod: row.paymentMethod as PaymentMethod,
      customMethodLabel: row.customMethodLabel,
      currency: row.currency,
      amount: row.amount.toFixed(2),
      refundedAmount: row.refundedAmount.toFixed(2),
      creditAppliedAmount: row.creditAppliedAmount.toFixed(2),
      transactionReference: row.transactionReference,
      gatewayProvider: row.gatewayProvider,
      gatewayOrderId: row.gatewayOrderId,
      gatewayPaymentId: row.gatewayPaymentId,
      paymentDate: row.paymentDate.toISOString(),
      status: row.status as PaymentStatus,
      isOffline: row.isOffline,
      hasProof: Boolean(row.proofPath),
      proofMimeType: row.proofMimeType,
      notes: row.notes,
      collectedByName: row.collectedByUser?.fullName ?? null,
      receiptId: activeReceipt?.id ?? null,
      receiptNumber: activeReceipt?.receiptNumber ?? null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private async fetchPaymentDetailInTx(
    tx: DbClient,
    organizationId: string,
    paymentId: string,
  ): Promise<PaymentDetailData> {
    const row = await tx.payment.findFirst({
      where: { organizationId, id: paymentId },
      include: {
        property: { select: { propertyName: true } },
        tenant: { select: { tenantCode: true, fullName: true } },
        invoice: { select: { invoiceNumber: true, totalAmount: true, balanceDue: true } },
        collectedByUser: { select: { fullName: true } },
        allocations: { orderBy: { createdAt: 'asc' } },
        receipts: { orderBy: { createdAt: 'desc' } },
        refunds: {
          orderBy: { createdAt: 'desc' },
          include: {
            approvedByUser: { select: { fullName: true } },
          },
        },
        reversals: {
          orderBy: { createdAt: 'desc' },
          include: { reversedByUser: { select: { fullName: true } } },
        },
        reconciliations: {
          orderBy: { reconciledAt: 'desc' },
          include: { reconciledByUser: { select: { fullName: true } } },
        },
      },
    });
    if (!row) {
      throw notFound('Payment was not found in active organization');
    }

    const base = this.mapPaymentRow(row);
    const activeReceipt =
      row.receipts.find((r) => !r.supersededByReceiptId && r.isCorrection) ??
      row.receipts.find((r) => !r.supersededByReceiptId) ??
      row.receipts[0] ??
      null;

    const allocations: PaymentAllocationData[] = row.allocations.map((a) => ({
      id: a.id,
      paymentId: a.paymentId,
      invoiceId: a.invoiceId,
      invoiceItemId: a.invoiceItemId,
      allocatedAmount: a.allocatedAmount.toFixed(2),
      createdAt: a.createdAt.toISOString(),
    }));

    const refunds: PaymentRefundData[] = row.refunds.map((rf) => ({
      id: rf.id,
      organizationId: rf.organizationId,
      paymentId: rf.paymentId,
      paymentCode: row.paymentCode,
      invoiceId: rf.invoiceId,
      invoiceNumber: row.invoice.invoiceNumber,
      tenantId: rf.tenantId,
      tenantName: row.tenant.fullName,
      refundNumber: rf.refundNumber,
      refundType: rf.refundType as RefundType,
      refundChannel: rf.refundChannel as RefundChannel,
      amount: rf.amount.toFixed(2),
      reason: rf.reason,
      refundReference: rf.refundReference,
      gatewayRefundId: rf.gatewayRefundId,
      refundDate: rf.refundDate.toISOString(),
      status: rf.status as RefundStatus,
      approvedByName: rf.approvedByUser.fullName,
      createdAt: rf.createdAt.toISOString(),
    }));

    const rev = row.reversals[0] ?? null;
    const reversal: PaymentReversalData | null = rev
      ? {
          id: rev.id,
          organizationId: rev.organizationId,
          paymentId: rev.paymentId,
          invoiceId: rev.invoiceId,
          tenantId: rev.tenantId,
          reversalReference: rev.reversalReference,
          reason: rev.reason,
          reversedByName: rev.reversedByUser.fullName,
          reversedAt: rev.reversedAt.toISOString(),
        }
      : null;

    const reconciliations: PaymentReconciliationData[] = row.reconciliations.map((rec) => ({
      id: rec.id,
      organizationId: rec.organizationId,
      paymentId: rec.paymentId,
      paymentCode: row.paymentCode,
      tenantName: row.tenant.fullName,
      invoiceNumber: row.invoice.invoiceNumber,
      matchSource: rec.matchSource as ReconciliationSource,
      externalReference: rec.externalReference,
      matchedAmount: rec.matchedAmount.toFixed(2),
      discrepancyAmount: rec.discrepancyAmount.toFixed(2),
      reconciliationStatus: rec.reconciliationStatus as ReconciliationStatus,
      notes: rec.notes,
      reconciledByName: rec.reconciledByUser?.fullName ?? null,
      reconciledAt: rec.reconciledAt.toISOString(),
    }));

    return {
      ...base,
      allocations,
      receipt: activeReceipt ? mapReceiptRow(activeReceipt) : null,
      refunds,
      reversal,
      reconciliations,
    };
  }

  private async allocateInvoiceItemsInTx(
    tx: DbClient,
    organizationId: string,
    paymentId: string,
    invoiceId: string,
    appliedToInvoicePaise: number,
    explicitAllocations?: readonly { invoiceItemId: string; amount: string }[],
  ): Promise<void> {
    if (appliedToInvoicePaise <= 0) return;

    if (explicitAllocations && explicitAllocations.length > 0) {
      const items = await tx.invoiceItem.findMany({
        where: { organizationId, invoiceId },
        select: { id: true },
      });
      const itemIds = new Set(items.map((i) => i.id));
      let sumPaise = 0;
      const rows: { invoiceItemId: string; allocatedAmount: Prisma.Decimal }[] = [];
      for (const alloc of explicitAllocations) {
        if (!itemIds.has(alloc.invoiceItemId)) {
          throw badRequest('Allocation invoice item does not belong to target invoice');
        }
        const p = toPaise(alloc.amount);
        sumPaise += p;
        rows.push({
          invoiceItemId: alloc.invoiceItemId,
          allocatedAmount: new Prisma.Decimal(fromPaise(p)),
        });
      }
      if (sumPaise !== appliedToInvoicePaise) {
        throw badRequest('Invoice item allocations must sum exactly to invoice payment applied');
      }
      await tx.paymentAllocation.createMany({
        data: rows.map((r) => ({
          organizationId,
          paymentId,
          invoiceId,
          invoiceItemId: r.invoiceItemId,
          allocatedAmount: r.allocatedAmount,
        })),
      });
      return;
    }

    const items = await tx.invoiceItem.findMany({
      where: { organizationId, invoiceId },
      orderBy: { createdAt: 'asc' },
    });
    const positiveItems = items.filter((item) => toPaise(item.amount) > 0);
    if (positiveItems.length === 0) {
      await tx.paymentAllocation.create({
        data: {
          organizationId,
          paymentId,
          invoiceId,
          invoiceItemId: null,
          allocatedAmount: new Prisma.Decimal(fromPaise(appliedToInvoicePaise)),
        },
      });
      return;
    }

    const existingAllocs = await tx.paymentAllocation.findMany({
      where: {
        organizationId,
        invoiceId,
        payment: { status: { in: ['successful', 'partially_refunded', 'refunded'] } },
      },
      select: { invoiceItemId: true, allocatedAmount: true },
    });
    const paidPerItem = new Map<string, number>();
    for (const ex of existingAllocs) {
      if (!ex.invoiceItemId) continue;
      paidPerItem.set(
        ex.invoiceItemId,
        (paidPerItem.get(ex.invoiceItemId) ?? 0) + toPaise(ex.allocatedAmount),
      );
    }

    let remaining = appliedToInvoicePaise;
    const toCreate: {
      organizationId: string;
      paymentId: string;
      invoiceId: string;
      invoiceItemId: string | null;
      allocatedAmount: Prisma.Decimal;
    }[] = [];

    for (const item of positiveItems) {
      if (remaining <= 0) break;
      const itemTotal = toPaise(item.amount);
      const alreadyPaid = paidPerItem.get(item.id) ?? 0;
      const itemRemaining = Math.max(0, itemTotal - alreadyPaid);
      if (itemRemaining <= 0) continue;
      const alloc = Math.min(remaining, itemRemaining);
      remaining -= alloc;
      toCreate.push({
        organizationId,
        paymentId,
        invoiceId,
        invoiceItemId: item.id,
        allocatedAmount: new Prisma.Decimal(fromPaise(alloc)),
      });
    }

    if (remaining > 0) {
      toCreate.push({
        organizationId,
        paymentId,
        invoiceId,
        invoiceItemId: positiveItems[0]!.id,
        allocatedAmount: new Prisma.Decimal(fromPaise(remaining)),
      });
    }

    if (toCreate.length > 0) {
      await tx.paymentAllocation.createMany({ data: toCreate });
    }
  }

  private async issueReceiptInTx(
    tx: DbClient,
    params: {
      organizationId: string;
      payment: Payment;
      invoice: {
        id: string;
        invoiceNumber: string;
        organizationNameSnapshot: string;
        propertyNameSnapshot: string;
        propertyAddressSnapshot: string;
        tenantId: string;
        tenantNameSnapshot: string;
        tenantCodeSnapshot: string;
      };
      previousOutstandingPaise: number;
      remainingBalancePaise: number;
      receivedByName: string | null;
      paymentStatusSnapshot: PaymentStatus;
      isCorrection?: boolean;
      supersedesReceiptId?: string | null;
    },
  ): Promise<PaymentReceipt> {
    const existing = !params.isCorrection
      ? await tx.paymentReceipt.findFirst({
          where: {
            organizationId: params.organizationId,
            paymentId: params.payment.id,
            isCorrection: false,
          },
        })
      : null;
    if (existing) return existing;

    const receiptNumber = await this.nextSequenceCode(
      tx,
      'payment_receipts',
      'receipt_number',
      'RCPT',
      params.organizationId,
    );

    const created = await tx.paymentReceipt.create({
      data: {
        organizationId: params.organizationId,
        paymentId: params.payment.id,
        invoiceId: params.invoice.id,
        tenantId: params.invoice.tenantId,
        receiptNumber,
        organizationNameSnapshot: params.invoice.organizationNameSnapshot,
        propertyDetailsSnapshot: `${params.invoice.propertyNameSnapshot} - ${params.invoice.propertyAddressSnapshot}`,
        tenantNameSnapshot: params.invoice.tenantNameSnapshot,
        tenantCodeSnapshot: params.invoice.tenantCodeSnapshot,
        invoiceNumberSnapshot: params.invoice.invoiceNumber,
        paymentMethod: params.payment.paymentMethod,
        transactionReference: params.payment.transactionReference,
        paymentDate: params.payment.paymentDate,
        amountReceived: params.payment.amount,
        previousOutstanding: new Prisma.Decimal(fromPaise(params.previousOutstandingPaise)),
        remainingBalance: new Prisma.Decimal(fromPaise(params.remainingBalancePaise)),
        receivedByName: params.receivedByName,
        paymentStatusSnapshot: params.paymentStatusSnapshot,
        isCorrection: params.isCorrection ?? false,
      },
    });

    if (params.supersedesReceiptId) {
      await tx.paymentReceipt.update({
        where: { id: params.supersedesReceiptId },
        data: { supersededByReceiptId: created.id },
      });
    }

    return created;
  }

  private async applyInvoicePaymentInTx(
    tx: DbClient,
    params: {
      organizationId: string;
      invoiceId: string;
      amountPaise: number;
      allowOverpayment: boolean;
    },
  ): Promise<{
    invoice: NonNullable<Awaited<ReturnType<DbClient['invoice']['findFirst']>>>;
    previousOutstandingPaise: number;
    appliedToInvoicePaise: number;
    creditAppliedPaise: number;
    remainingBalancePaise: number;
  }> {
    await tx.$queryRawUnsafe(
      `SELECT id FROM public.invoices WHERE organization_id = $1::uuid AND id = $2::uuid FOR UPDATE`,
      params.organizationId,
      params.invoiceId,
    );

    const invoice = await tx.invoice.findFirst({
      where: { organizationId: params.organizationId, id: params.invoiceId },
    });
    if (!invoice) {
      throw notFound('Invoice was not found in active organization');
    }
    if (invoice.status === 'draft' || invoice.status === 'cancelled' || invoice.status === 'void') {
      throw conflict(
        'PAYMENT_CONFLICT',
        `Cannot collect payment for an invoice in "${invoice.status}" status`,
      );
    }

    const totalPaise = toPaise(invoice.totalAmount);
    const prevPaidPaise = toPaise(invoice.amountPaid);
    const prevOutstandingPaise = toPaise(invoice.balanceDue);

    if (prevOutstandingPaise <= 0 && !params.allowOverpayment) {
      throw conflict('PAYMENT_CONFLICT', 'This invoice is already fully paid');
    }

    const policyAllowsCredit = await this.resolveOverpaymentCreditAllowed(
      tx,
      params.organizationId,
      invoice,
    );

    if (
      params.amountPaise > prevOutstandingPaise &&
      !(params.allowOverpayment && policyAllowsCredit)
    ) {
      throw conflict(
        'PAYMENT_CONFLICT',
        `Payment amount INR ${fromPaise(params.amountPaise)} exceeds remaining invoice balance INR ${fromPaise(prevOutstandingPaise)}`,
      );
    }

    const appliedToInvoicePaise = Math.min(params.amountPaise, prevOutstandingPaise);
    const creditAppliedPaise = params.amountPaise - appliedToInvoicePaise;
    const newPaidPaise = prevPaidPaise + appliedToInvoicePaise;
    const newBalanceDuePaise = Math.max(0, totalPaise - newPaidPaise);
    const nextStatus =
      newBalanceDuePaise === 0 ? 'paid' : newPaidPaise > 0 ? 'partially_paid' : invoice.status;

    const updatedInvoice = await tx.invoice.update({
      where: { id: invoice.id },
      data: {
        amountPaid: new Prisma.Decimal(fromPaise(newPaidPaise)),
        balanceDue: new Prisma.Decimal(fromPaise(newBalanceDuePaise)),
        status: nextStatus,
      },
    });

    return {
      invoice: updatedInvoice,
      previousOutstandingPaise: prevOutstandingPaise,
      appliedToInvoicePaise,
      creditAppliedPaise,
      remainingBalancePaise: newBalanceDuePaise,
    };
  }

  private async reconcileLedgerInTx(
    tx: DbClient,
    organizationId: string,
    tenantId: string,
  ): Promise<TenantBillingLedgerSummary> {
    const billing = new BillingService(this.prisma, this.env);
    return billing.reconcileTenantBillingLedger(tx, organizationId, tenantId);
  }

  private async confirmGatewayPaymentInTx(
    tx: DbClient,
    params: {
      organizationId: string;
      gatewayOrderId: string;
      gatewayPaymentId: string;
      gatewaySignature: string | null;
      actorUserId: string | null;
      collectedByName: string | null;
      meta: RequestMetadata;
    },
  ): Promise<{ paymentId: string; alreadyConfirmed: boolean }> {
    await tx.$queryRawUnsafe(
      `SELECT id FROM public.payment_gateway_orders WHERE organization_id = $1::uuid AND gateway_order_id = $2 FOR UPDATE`,
      params.organizationId,
      params.gatewayOrderId,
    );

    const gwOrder = await tx.paymentGatewayOrder.findFirst({
      where: { organizationId: params.organizationId, gatewayOrderId: params.gatewayOrderId },
    });
    if (!gwOrder) {
      throw notFound('Gateway order was not found in active organization');
    }

    let payment = gwOrder.paymentId
      ? await tx.payment.findFirst({
          where: { organizationId: params.organizationId, id: gwOrder.paymentId },
        })
      : null;

    if (payment && isConfirmedStatus(payment.status)) {
      if (gwOrder.status !== 'paid') {
        await tx.paymentGatewayOrder.update({
          where: { id: gwOrder.id },
          data: { status: 'paid' },
        });
      }
      return { paymentId: payment.id, alreadyConfirmed: true };
    }

    const amountPaise = toPaise(gwOrder.amount);
    const applied = await this.applyInvoicePaymentInTx(tx, {
      organizationId: params.organizationId,
      invoiceId: gwOrder.invoiceId,
      amountPaise,
      allowOverpayment: false,
    });

    if (!payment) {
      const paymentCode = await this.nextSequenceCode(
        tx,
        'payments',
        'payment_code',
        'PAY',
        params.organizationId,
      );
      payment = await tx.payment.create({
        data: {
          organizationId: params.organizationId,
          propertyId: gwOrder.propertyId,
          tenantId: gwOrder.tenantId,
          invoiceId: gwOrder.invoiceId,
          paymentCode,
          paymentMethod: 'payment_gateway',
          currency: gwOrder.currency,
          amount: gwOrder.amount,
          creditAppliedAmount: new Prisma.Decimal(fromPaise(applied.creditAppliedPaise)),
          transactionReference: params.gatewayPaymentId,
          gatewayProvider: 'razorpay',
          gatewayOrderId: params.gatewayOrderId,
          gatewayPaymentId: params.gatewayPaymentId,
          gatewaySignature: params.gatewaySignature,
          paymentDate: new Date(),
          status: 'successful',
          isOffline: false,
          collectedByUserId: params.actorUserId,
          createdByUserId: params.actorUserId,
        },
      });
    } else {
      payment = await tx.payment.update({
        where: { id: payment.id },
        data: {
          creditAppliedAmount: new Prisma.Decimal(fromPaise(applied.creditAppliedPaise)),
          transactionReference: params.gatewayPaymentId,
          gatewayPaymentId: params.gatewayPaymentId,
          gatewaySignature: params.gatewaySignature ?? payment.gatewaySignature,
          paymentDate: new Date(),
          status: 'successful',
        },
      });
    }

    await tx.paymentGatewayOrder.update({
      where: { id: gwOrder.id },
      data: { paymentId: payment.id, status: 'paid' },
    });

    await this.allocateInvoiceItemsInTx(
      tx,
      params.organizationId,
      payment.id,
      gwOrder.invoiceId,
      applied.appliedToInvoicePaise,
    );

    await this.issueReceiptInTx(tx, {
      organizationId: params.organizationId,
      payment,
      invoice: applied.invoice,
      previousOutstandingPaise: applied.previousOutstandingPaise,
      remainingBalancePaise: applied.remainingBalancePaise,
      receivedByName: params.collectedByName,
      paymentStatusSnapshot: 'successful',
    });

    await this.reconcileLedgerInTx(tx, params.organizationId, gwOrder.tenantId);

    await writeAuditLog(tx, {
      actorUserId: params.actorUserId,
      organizationId: params.organizationId,
      action: 'RAZORPAY_PAYMENT_CONFIRMED',
      targetType: 'payment',
      targetId: payment.id,
      metadata: {
        paymentCode: payment.paymentCode,
        invoiceId: gwOrder.invoiceId,
        amount: payment.amount.toFixed(2),
        gatewayOrderId: params.gatewayOrderId,
        gatewayPaymentId: params.gatewayPaymentId,
      },
      ipAddress: params.meta.ipAddress,
    });

    return { paymentId: payment.id, alreadyConfirmed: false };
  }

  // ===========================================================================
  // 1. Direct & Offline Payments
  // ===========================================================================

  async createPayment(
    actorUserId: string,
    organizationId: string,
    input: CreatePaymentInput,
    meta: RequestMetadata,
  ): Promise<PaymentDetailData> {
    if (input.paymentMethod === 'payment_gateway') {
      throw badRequest(
        'Use Razorpay order and verification endpoints for payment_gateway payments',
      );
    }

    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, [
          'payments.collect',
          'payments.record_offline',
          'payments.manage',
        ]);

        if (input.idempotencyKey) {
          const existingIdemp = await tx.payment.findFirst({
            where: { organizationId, idempotencyKey: input.idempotencyKey },
            select: { id: true },
          });
          if (existingIdemp) {
            return this.fetchPaymentDetailInTx(tx, organizationId, existingIdemp.id);
          }
        }

        const txRef = input.transactionReference?.trim() || null;
        if (txRef) {
          const dupRef = await tx.payment.findFirst({
            where: {
              organizationId,
              paymentMethod: input.paymentMethod,
              transactionReference: txRef,
              status: { notIn: ['failed', 'reversed'] },
            },
            select: { id: true, paymentCode: true },
          });
          if (dupRef) {
            throw conflict(
              'PAYMENT_CONFLICT',
              `Duplicate transaction reference "${txRef}" already recorded under ${dupRef.paymentCode}`,
            );
          }
        }

        const amountPaise = toPaise(input.amount);
        if (amountPaise <= 0) {
          throw badRequest('Payment amount must be greater than zero');
        }

        const applied = await this.applyInvoicePaymentInTx(tx, {
          organizationId,
          invoiceId: input.invoiceId,
          amountPaise,
          allowOverpayment: Boolean(input.allowOverpayment),
        });

        const actorUser = await tx.user.findUnique({
          where: { id: actorUserId },
          select: { fullName: true },
        });
        const paymentCode = await this.nextSequenceCode(
          tx,
          'payments',
          'payment_code',
          'PAY',
          organizationId,
        );
        const paymentDate = parsePaymentTimestamp(input.paymentDate);

        const payment = await tx.payment.create({
          data: {
            organizationId,
            propertyId: applied.invoice.propertyId,
            tenantId: applied.invoice.tenantId,
            invoiceId: applied.invoice.id,
            paymentCode,
            idempotencyKey: input.idempotencyKey ?? null,
            paymentMethod: input.paymentMethod,
            customMethodLabel: input.customMethodLabel ?? null,
            currency: applied.invoice.currency,
            amount: new Prisma.Decimal(fromPaise(amountPaise)),
            creditAppliedAmount: new Prisma.Decimal(fromPaise(applied.creditAppliedPaise)),
            transactionReference: txRef,
            paymentDate,
            status: 'successful',
            isOffline: input.isOffline ?? true,
            notes: input.notes ?? null,
            collectedByUserId: actorUserId,
            createdByUserId: actorUserId,
          },
        });

        await this.allocateInvoiceItemsInTx(
          tx,
          organizationId,
          payment.id,
          applied.invoice.id,
          applied.appliedToInvoicePaise,
          input.invoiceItemAllocations,
        );

        await this.issueReceiptInTx(tx, {
          organizationId,
          payment,
          invoice: applied.invoice,
          previousOutstandingPaise: applied.previousOutstandingPaise,
          remainingBalancePaise: applied.remainingBalancePaise,
          receivedByName: actorUser?.fullName ?? null,
          paymentStatusSnapshot: 'successful',
        });

        await this.reconcileLedgerInTx(tx, organizationId, applied.invoice.tenantId);

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'PAYMENT_RECORDED',
          targetType: 'payment',
          targetId: payment.id,
          metadata: {
            paymentCode: payment.paymentCode,
            invoiceNumber: applied.invoice.invoiceNumber,
            paymentMethod: payment.paymentMethod,
            amount: payment.amount.toFixed(2),
            isOffline: payment.isOffline,
          },
          ipAddress: meta.ipAddress,
        });

        return this.fetchPaymentDetailInTx(tx, organizationId, payment.id);
      },
    );
  }

  async listPayments(
    actorUserId: string,
    organizationId: string,
    query: {
      propertyId?: string;
      tenantId?: string;
      invoiceId?: string;
      paymentMethod?: PaymentMethod;
      status?: PaymentStatus;
      fromDate?: string;
      toDate?: string;
      search?: string;
      sortBy: 'paymentDate' | 'amount' | 'createdAt';
      sortOrder: 'asc' | 'desc';
      page: number;
      limit: number;
    },
  ): Promise<{ items: PaymentData[]; total: number; page: number; limit: number }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['payments.view', 'payments.manage']);

        const where: Prisma.PaymentWhereInput = {
          organizationId,
          ...(query.propertyId ? { propertyId: query.propertyId } : {}),
          ...(query.tenantId ? { tenantId: query.tenantId } : {}),
          ...(query.invoiceId ? { invoiceId: query.invoiceId } : {}),
          ...(query.paymentMethod ? { paymentMethod: query.paymentMethod } : {}),
          ...(query.status ? { status: query.status } : {}),
          ...(query.fromDate || query.toDate
            ? {
                paymentDate: {
                  ...(query.fromDate ? { gte: new Date(`${query.fromDate}T00:00:00.000Z`) } : {}),
                  ...(query.toDate ? { lte: new Date(`${query.toDate}T23:59:59.999Z`) } : {}),
                },
              }
            : {}),
          ...(query.search
            ? {
                OR: [
                  { paymentCode: { contains: query.search, mode: 'insensitive' } },
                  { transactionReference: { contains: query.search, mode: 'insensitive' } },
                  { gatewayPaymentId: { contains: query.search, mode: 'insensitive' } },
                  { gatewayOrderId: { contains: query.search, mode: 'insensitive' } },
                  { tenant: { fullName: { contains: query.search, mode: 'insensitive' } } },
                  { tenant: { tenantCode: { contains: query.search, mode: 'insensitive' } } },
                  { invoice: { invoiceNumber: { contains: query.search, mode: 'insensitive' } } },
                ],
              }
            : {}),
        };

        const skip = (query.page - 1) * query.limit;
        const orderBy: Prisma.PaymentOrderByWithRelationInput =
          query.sortBy === 'amount'
            ? { amount: query.sortOrder }
            : query.sortBy === 'createdAt'
              ? { createdAt: query.sortOrder }
              : { paymentDate: query.sortOrder };

        const [total, rows] = await Promise.all([
          tx.payment.count({ where }),
          tx.payment.findMany({
            where,
            skip,
            take: query.limit,
            orderBy,
            include: {
              property: { select: { propertyName: true } },
              tenant: { select: { tenantCode: true, fullName: true } },
              invoice: { select: { invoiceNumber: true, totalAmount: true, balanceDue: true } },
              collectedByUser: { select: { fullName: true } },
              receipts: { orderBy: { createdAt: 'desc' } },
            },
          }),
        ]);

        return {
          items: rows.map((row) => this.mapPaymentRow(row)),
          total,
          page: query.page,
          limit: query.limit,
        };
      },
    );
  }

  async getPaymentDetails(
    actorUserId: string,
    organizationId: string,
    paymentId: string,
  ): Promise<PaymentDetailData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['payments.view', 'payments.manage']);
        return this.fetchPaymentDetailInTx(tx, organizationId, paymentId);
      },
    );
  }

  async uploadPaymentProof(
    actorUserId: string,
    organizationId: string,
    paymentId: string,
    buffer: Buffer,
    declaredMimeType: string | undefined,
    meta: RequestMetadata,
  ): Promise<PaymentDetailData> {
    const validated = validateTenantDocumentFile(buffer, declaredMimeType);
    const objectPath = buildPaymentProofPath(organizationId, paymentId, validated.mimeType);

    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, [
          'payments.collect',
          'payments.record_offline',
          'payments.manage',
        ]);

        const payment = await tx.payment.findFirst({
          where: { organizationId, id: paymentId },
        });
        if (!payment) {
          throw notFound('Payment was not found in active organization');
        }

        await this.storage.putObject(objectPath, buffer, validated.mimeType);
        await tx.payment.update({
          where: { id: payment.id },
          data: {
            proofPath: objectPath,
            proofMimeType: validated.mimeType,
          },
        });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'PAYMENT_PROOF_UPLOADED',
          targetType: 'payment',
          targetId: payment.id,
          metadata: { paymentCode: payment.paymentCode, mimeType: validated.mimeType },
          ipAddress: meta.ipAddress,
        });

        return this.fetchPaymentDetailInTx(tx, organizationId, payment.id);
      },
    );
  }

  async getPaymentProofBytes(
    actorUserId: string,
    organizationId: string,
    paymentId: string,
  ): Promise<{ data: Buffer; mimeType: string; filename: string }> {
    const payment = await withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['payments.view', 'payments.manage']);

        const row = await tx.payment.findFirst({
          where: { organizationId, id: paymentId },
          select: { paymentCode: true, proofPath: true, proofMimeType: true },
        });
        if (!row) {
          throw notFound('Payment was not found in active organization');
        }
        if (!row.proofPath) {
          throw notFound('No payment proof uploaded for this transaction');
        }
        assertPaymentProofPath(organizationId, row.proofPath);
        return row;
      },
    );

    const file = await this.storage.getObject(payment.proofPath!);
    if (!file) {
      throw notFound('Stored payment proof file was not found');
    }
    const ext = file.mimeType.includes('pdf')
      ? 'pdf'
      : file.mimeType.includes('png')
        ? 'png'
        : file.mimeType.includes('webp')
          ? 'webp'
          : 'jpg';
    return {
      data: file.data,
      mimeType: payment.proofMimeType || file.mimeType,
      filename: `${payment.paymentCode}-proof.${ext}`,
    };
  }

  // ===========================================================================
  // 2. Payment Reversal
  // ===========================================================================

  async reversePayment(
    actorUserId: string,
    organizationId: string,
    paymentId: string,
    input: ReversePaymentInput,
    meta: RequestMetadata,
  ): Promise<PaymentDetailData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['payments.reverse', 'payments.manage']);

        await tx.$queryRawUnsafe(
          `SELECT id FROM public.payments WHERE organization_id = $1::uuid AND id = $2::uuid FOR UPDATE`,
          organizationId,
          paymentId,
        );

        const payment = await tx.payment.findFirst({
          where: { organizationId, id: paymentId },
        });
        if (!payment) {
          throw notFound('Payment was not found in active organization');
        }
        if (payment.status !== 'successful') {
          throw conflict(
            'PAYMENT_CONFLICT',
            `Cannot reverse payment in "${payment.status}" status`,
          );
        }
        if (toPaise(payment.refundedAmount) > 0) {
          throw conflict(
            'PAYMENT_CONFLICT',
            'Payments that already have refunds cannot be reversed',
          );
        }

        await tx.$queryRawUnsafe(
          `SELECT id FROM public.invoices WHERE organization_id = $1::uuid AND id = $2::uuid FOR UPDATE`,
          organizationId,
          payment.invoiceId,
        );

        const invoice = await tx.invoice.findFirst({
          where: { organizationId, id: payment.invoiceId },
        });
        if (!invoice) {
          throw notFound('Linked invoice was not found');
        }

        const totalPaise = toPaise(invoice.totalAmount);
        const currentPaidPaise = toPaise(invoice.amountPaid);
        const appliedToInvoicePaise = Math.max(
          0,
          toPaise(payment.amount) - toPaise(payment.creditAppliedAmount),
        );
        const newPaidPaise = Math.max(0, currentPaidPaise - appliedToInvoicePaise);
        const newBalanceDuePaise = Math.max(0, totalPaise - newPaidPaise);
        const today = todayIstIsoDate();
        const dueDay = isoDateOnly(invoice.dueDate);
        const newInvStatus =
          newBalanceDuePaise === 0
            ? 'paid'
            : newPaidPaise > 0
              ? 'partially_paid'
              : dueDay < today
                ? 'overdue'
                : 'issued';

        const updatedInvoice = await tx.invoice.update({
          where: { id: invoice.id },
          data: {
            amountPaid: new Prisma.Decimal(fromPaise(newPaidPaise)),
            balanceDue: new Prisma.Decimal(fromPaise(newBalanceDuePaise)),
            status: newInvStatus,
          },
        });

        const updatedPayment = await tx.payment.update({
          where: { id: payment.id },
          data: { status: 'reversed' },
        });

        const reversalReference = await this.nextSequenceCode(
          tx,
          'payment_reversals',
          'reversal_reference',
          'REV',
          organizationId,
        );
        await tx.paymentReversal.create({
          data: {
            organizationId,
            paymentId: payment.id,
            invoiceId: invoice.id,
            tenantId: payment.tenantId,
            reversalReference,
            reason: input.reason.trim(),
            reversedByUserId: actorUserId,
          },
        });

        const originalReceipt = await tx.paymentReceipt.findFirst({
          where: {
            organizationId,
            paymentId: payment.id,
            supersededByReceiptId: null,
          },
          orderBy: { createdAt: 'desc' },
        });
        const actorUser = await tx.user.findUnique({
          where: { id: actorUserId },
          select: { fullName: true },
        });
        await this.issueReceiptInTx(tx, {
          organizationId,
          payment: updatedPayment,
          invoice: updatedInvoice,
          previousOutstandingPaise: toPaise(invoice.balanceDue),
          remainingBalancePaise: newBalanceDuePaise,
          receivedByName: actorUser?.fullName ?? null,
          paymentStatusSnapshot: 'reversed',
          isCorrection: true,
          supersedesReceiptId: originalReceipt?.id ?? null,
        });

        await this.reconcileLedgerInTx(tx, organizationId, payment.tenantId);

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'PAYMENT_REVERSED',
          targetType: 'payment',
          targetId: payment.id,
          metadata: {
            paymentCode: payment.paymentCode,
            reversalReference,
            reason: input.reason.trim(),
            amount: payment.amount.toFixed(2),
          },
          ipAddress: meta.ipAddress,
        });

        return this.fetchPaymentDetailInTx(tx, organizationId, payment.id);
      },
    );
  }

  // ===========================================================================
  // 3. Razorpay Online Gateway & Raw-Body Webhook Processing
  // ===========================================================================

  async createRazorpayOrder(
    actorUserId: string,
    organizationId: string,
    input: CreateRazorpayOrderInput,
    meta: RequestMetadata,
  ): Promise<{ order: RazorpayOrderData; paymentId: string }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['payments.collect', 'payments.manage']);

        const invoice = await tx.invoice.findFirst({
          where: { organizationId, id: input.invoiceId },
        });
        if (!invoice) {
          throw notFound('Invoice was not found in active organization');
        }
        if (
          invoice.status === 'draft' ||
          invoice.status === 'cancelled' ||
          invoice.status === 'void'
        ) {
          throw conflict(
            'PAYMENT_CONFLICT',
            `Cannot create online payment order for an invoice in "${invoice.status}" status`,
          );
        }

        const balanceDuePaise = toPaise(invoice.balanceDue);
        const amountPaise = input.amount ? toPaise(input.amount) : balanceDuePaise;
        if (amountPaise <= 0) {
          throw conflict(
            'PAYMENT_CONFLICT',
            'Order amount must be positive and invoice has no balance due',
          );
        }
        if (amountPaise > balanceDuePaise) {
          throw conflict(
            'PAYMENT_CONFLICT',
            `Order amount INR ${fromPaise(amountPaise)} exceeds invoice balance due INR ${fromPaise(balanceDuePaise)}`,
          );
        }

        const paymentCode = await this.nextSequenceCode(
          tx,
          'payments',
          'payment_code',
          'PAY',
          organizationId,
        );
        const receiptRef = `${invoice.invoiceNumber}-${paymentCode}`;
        const gwRes = await this.razorpay.createOrder({
          amountPaise,
          currency: invoice.currency,
          receipt: receiptRef,
          notes: {
            organizationId,
            invoiceId: invoice.id,
            invoiceNumber: invoice.invoiceNumber,
            tenantId: invoice.tenantId,
            ...(input.notes ? { userNotes: input.notes } : {}),
          },
        });

        const payment = await tx.payment.create({
          data: {
            organizationId,
            propertyId: invoice.propertyId,
            tenantId: invoice.tenantId,
            invoiceId: invoice.id,
            paymentCode,
            paymentMethod: 'payment_gateway',
            currency: invoice.currency,
            amount: new Prisma.Decimal(fromPaise(amountPaise)),
            gatewayProvider: 'razorpay',
            gatewayOrderId: gwRes.gatewayOrderId,
            paymentDate: new Date(),
            status: 'initiated',
            isOffline: false,
            notes: input.notes ?? null,
            collectedByUserId: actorUserId,
            createdByUserId: actorUserId,
          },
        });

        const orderRow = await tx.paymentGatewayOrder.create({
          data: {
            organizationId,
            propertyId: invoice.propertyId,
            tenantId: invoice.tenantId,
            invoiceId: invoice.id,
            paymentId: payment.id,
            provider: 'razorpay',
            mode: gwRes.mode,
            gatewayOrderId: gwRes.gatewayOrderId,
            keyId: gwRes.keyId,
            receiptRef,
            currency: gwRes.currency,
            amount: new Prisma.Decimal(fromPaise(amountPaise)),
            status: 'created',
            gatewayPayload: gwRes.rawPayload as Prisma.InputJsonValue,
            createdByUserId: actorUserId,
          },
        });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'RAZORPAY_ORDER_CREATED',
          targetType: 'payment_gateway_order',
          targetId: orderRow.id,
          metadata: {
            gatewayOrderId: orderRow.gatewayOrderId,
            invoiceNumber: invoice.invoiceNumber,
            amount: orderRow.amount.toFixed(2),
            mode: orderRow.mode,
          },
          ipAddress: meta.ipAddress,
        });

        return {
          paymentId: payment.id,
          order: {
            id: orderRow.id,
            organizationId: orderRow.organizationId,
            propertyId: orderRow.propertyId,
            tenantId: orderRow.tenantId,
            invoiceId: orderRow.invoiceId,
            paymentId: orderRow.paymentId,
            provider: 'razorpay',
            mode: orderRow.mode as 'test' | 'live',
            gatewayOrderId: orderRow.gatewayOrderId,
            keyId: orderRow.keyId,
            receiptRef: orderRow.receiptRef,
            currency: orderRow.currency,
            amount: orderRow.amount.toFixed(2),
            status: orderRow.status as RazorpayOrderData['status'],
            createdAt: orderRow.createdAt.toISOString(),
          },
        };
      },
    );
  }

  async verifyRazorpayPayment(
    actorUserId: string,
    organizationId: string,
    input: VerifyRazorpayPaymentInput,
    meta: RequestMetadata,
  ): Promise<PaymentDetailData> {
    const signatureOk = this.razorpay.verifyPaymentSignature({
      razorpayOrderId: input.razorpayOrderId,
      razorpayPaymentId: input.razorpayPaymentId,
      razorpaySignature: input.razorpaySignature,
    });

    if (!signatureOk) {
      await withTenantContext(
        this.prisma,
        this.env.DB_APP_ROLE,
        { userId: actorUserId, organizationId },
        async (tx) => {
          const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
          assertAnyPermission(ctx.permissions, ['payments.collect', 'payments.manage']);
          await writeAuditLog(tx, {
            actorUserId,
            organizationId,
            action: 'RAZORPAY_SIGNATURE_REJECTED',
            targetType: 'payment_gateway_order',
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

    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['payments.collect', 'payments.manage']);

        const actorUser = await tx.user.findUnique({
          where: { id: actorUserId },
          select: { fullName: true },
        });
        const confirmed = await this.confirmGatewayPaymentInTx(tx, {
          organizationId,
          gatewayOrderId: input.razorpayOrderId,
          gatewayPaymentId: input.razorpayPaymentId,
          gatewaySignature: input.razorpaySignature,
          actorUserId,
          collectedByName: actorUser?.fullName ?? 'Razorpay Checkout',
          meta,
        });
        return this.fetchPaymentDetailInTx(tx, organizationId, confirmed.paymentId);
      },
    );
  }

  async simulateSandboxPayment(
    actorUserId: string,
    organizationId: string,
    razorpayOrderId: string,
    meta: RequestMetadata,
  ): Promise<PaymentDetailData> {
    if (this.env.NODE_ENV === 'production' || !(this.razorpay instanceof TestRazorpayAdapter)) {
      throw forbidden('Sandbox payment simulation is disabled in production or live Razorpay mode');
    }
    const sandboxPaymentId = `pay_sandbox_${randomBytes(6).toString('hex')}`;
    const signature = this.razorpay.signTestPayment(razorpayOrderId, sandboxPaymentId);
    return this.verifyRazorpayPayment(
      actorUserId,
      organizationId,
      {
        razorpayOrderId,
        razorpayPaymentId: sandboxPaymentId,
        razorpaySignature: signature,
      },
      meta,
    );
  }

  async processRazorpayWebhook(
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
      throw unauthorized('Invalid Razorpay webhook signature');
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
    const providerEventId =
      eventIdHeader?.trim() ||
      (typeof payload.id === 'string' && payload.id) ||
      (gatewayPaymentId ? `${eventType}:${gatewayPaymentId}` : '') ||
      createHash('sha256').update(rawBody).digest('hex');

    if (!gatewayOrderId) {
      return { processed: false, duplicate: false, ignored: true, eventType };
    }

    return withSystemAuthContext(this.prisma, this.env.DB_APP_ROLE, async (tx) => {
      const existingEvent = await tx.paymentGatewayEvent.findUnique({
        where: {
          provider_providerEventId: {
            provider: 'razorpay',
            providerEventId,
          },
        },
        select: { id: true },
      });
      if (existingEvent) {
        return { processed: true, duplicate: true, ignored: false, eventType };
      }

      const gwOrder = await tx.paymentGatewayOrder.findUnique({
        where: { gatewayOrderId },
      });
      if (!gwOrder) {
        return { processed: false, duplicate: false, ignored: true, eventType };
      }

      const eventRow = await tx.paymentGatewayEvent.create({
        data: {
          organizationId: gwOrder.organizationId,
          gatewayOrderRowId: gwOrder.id,
          provider: 'razorpay',
          providerEventId,
          eventType,
          gatewayOrderId,
          gatewayPaymentId,
          signatureVerified: true,
          processingStatus: 'received',
          rawPayload: payload as Prisma.InputJsonValue,
        },
      });

      if (eventType === 'payment.captured' || eventType === 'order.paid') {
        if (!gatewayPaymentId) {
          await tx.paymentGatewayEvent.update({
            where: { id: eventRow.id },
            data: {
              processingStatus: 'ignored',
              errorMessage: 'Missing gateway payment id in capture event',
            },
          });
          return { processed: false, duplicate: false, ignored: true, eventType };
        }
        await this.confirmGatewayPaymentInTx(tx, {
          organizationId: gwOrder.organizationId,
          gatewayOrderId,
          gatewayPaymentId,
          gatewaySignature: null,
          actorUserId: gwOrder.createdByUserId,
          collectedByName: 'Razorpay Webhook',
          meta,
        });
      } else if (eventType === 'payment.failed') {
        const linkedPayment = gwOrder.paymentId
          ? await tx.payment.findFirst({
              where: { organizationId: gwOrder.organizationId, id: gwOrder.paymentId },
            })
          : null;
        // Out-of-order guard: never downgrade an already-confirmed payment to failed
        if (linkedPayment && !isConfirmedStatus(linkedPayment.status)) {
          await tx.payment.update({
            where: { id: linkedPayment.id },
            data: {
              status: 'failed',
              gatewayPaymentId: gatewayPaymentId ?? linkedPayment.gatewayPaymentId,
            },
          });
          await tx.paymentGatewayOrder.update({
            where: { id: gwOrder.id },
            data: { status: 'failed' },
          });
          await writeAuditLog(tx, {
            actorUserId: gwOrder.createdByUserId,
            organizationId: gwOrder.organizationId,
            action: 'RAZORPAY_PAYMENT_FAILED',
            targetType: 'payment',
            targetId: linkedPayment.id,
            metadata: { gatewayOrderId, gatewayPaymentId },
            ipAddress: meta.ipAddress,
          });
        }
      }

      await tx.paymentGatewayEvent.update({
        where: { id: eventRow.id },
        data: { processingStatus: 'processed', processedAt: new Date() },
      });

      return { processed: true, duplicate: false, ignored: false, eventType };
    });
  }

  // ===========================================================================
  // 4. Receipts (Metadata + %PDF-1.4 Binary)
  // ===========================================================================

  async getPaymentReceipt(
    actorUserId: string,
    organizationId: string,
    paymentId: string,
  ): Promise<PaymentReceiptData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, [
          'payments.receipts.view',
          'payments.view',
          'payments.manage',
        ]);

        const receipt = await tx.paymentReceipt.findFirst({
          where: { organizationId, paymentId, supersededByReceiptId: null },
          orderBy: { createdAt: 'desc' },
        });
        if (!receipt) {
          throw notFound('Receipt was not found for this payment');
        }
        return mapReceiptRow(receipt);
      },
    );
  }

  async listReceipts(
    actorUserId: string,
    organizationId: string,
    query: { tenantId?: string; invoiceId?: string; page: number; limit: number },
  ): Promise<{ items: PaymentReceiptData[]; total: number; page: number; limit: number }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, [
          'payments.receipts.view',
          'payments.view',
          'payments.manage',
        ]);

        const where: Prisma.PaymentReceiptWhereInput = {
          organizationId,
          ...(query.tenantId ? { tenantId: query.tenantId } : {}),
          ...(query.invoiceId ? { invoiceId: query.invoiceId } : {}),
        };
        const skip = (query.page - 1) * query.limit;
        const [total, rows] = await Promise.all([
          tx.paymentReceipt.count({ where }),
          tx.paymentReceipt.findMany({
            where,
            skip,
            take: query.limit,
            orderBy: { createdAt: 'desc' },
          }),
        ]);
        return {
          items: rows.map(mapReceiptRow),
          total,
          page: query.page,
          limit: query.limit,
        };
      },
    );
  }

  async getReceiptById(
    actorUserId: string,
    organizationId: string,
    receiptId: string,
  ): Promise<PaymentReceiptData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, [
          'payments.receipts.view',
          'payments.view',
          'payments.manage',
        ]);
        const row = await tx.paymentReceipt.findFirst({
          where: { organizationId, id: receiptId },
        });
        if (!row) throw notFound('Receipt was not found in active organization');
        return mapReceiptRow(row);
      },
    );
  }

  async getReceiptPdf(
    actorUserId: string,
    organizationId: string,
    receiptOrPaymentId: string,
    byPaymentId: boolean,
  ): Promise<{ buffer: Buffer; filename: string }> {
    const receipt = byPaymentId
      ? await this.getPaymentReceipt(actorUserId, organizationId, receiptOrPaymentId)
      : await this.getReceiptById(actorUserId, organizationId, receiptOrPaymentId);
    return {
      buffer: buildPaymentReceiptPdf(receipt),
      filename: `${receipt.receiptNumber}.pdf`,
    };
  }

  // ===========================================================================
  // 5. Refunds (Full & Partial, Gateway & Offline)
  // ===========================================================================

  async createRefund(
    actorUserId: string,
    organizationId: string,
    paymentId: string,
    input: CreateRefundInput,
    meta: RequestMetadata,
  ): Promise<PaymentRefundData> {
    const refundPaise = toPaise(input.amount);
    if (refundPaise <= 0) {
      throw badRequest('Refund amount must be greater than zero');
    }

    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['payments.refund', 'payments.manage']);

        await tx.$queryRawUnsafe(
          `SELECT id FROM public.payments WHERE organization_id = $1::uuid AND id = $2::uuid FOR UPDATE`,
          organizationId,
          paymentId,
        );

        const payment = await tx.payment.findFirst({
          where: { organizationId, id: paymentId },
          include: {
            tenant: { select: { fullName: true } },
            invoice: {
              select: { invoiceNumber: true, dueDate: true, totalAmount: true, amountPaid: true },
            },
          },
        });
        if (!payment) {
          throw notFound('Payment was not found in active organization');
        }
        if (payment.status !== 'successful' && payment.status !== 'partially_refunded') {
          throw conflict(
            'PAYMENT_CONFLICT',
            `Refunds are only allowed on confirmed payments (current status: ${payment.status})`,
          );
        }

        const totalPaymentPaise = toPaise(payment.amount);
        const alreadyRefundedPaise = toPaise(payment.refundedAmount);
        const refundablePaise = Math.max(0, totalPaymentPaise - alreadyRefundedPaise);

        if (refundPaise > refundablePaise) {
          throw conflict(
            'PAYMENT_CONFLICT',
            `Refund amount INR ${fromPaise(refundPaise)} exceeds remaining refundable balance INR ${fromPaise(refundablePaise)}`,
          );
        }
        if (input.refundType === 'full' && refundPaise !== refundablePaise) {
          throw badRequest('Full refund amount must equal remaining refundable payment balance');
        }

        let gatewayRefundId: string | null = null;
        let refundStatus: RefundStatus = 'completed';
        if (input.refundChannel === 'gateway_razorpay') {
          if (!payment.gatewayPaymentId) {
            throw badRequest(
              'Gateway refund requires a confirmed Razorpay gatewayPaymentId on the payment',
            );
          }
          const gwRefund = await this.razorpay.createRefund({
            gatewayPaymentId: payment.gatewayPaymentId,
            amountPaise: refundPaise,
            notes: {
              organizationId,
              paymentCode: payment.paymentCode,
              reason: input.reason,
            },
          });
          gatewayRefundId = gwRefund.gatewayRefundId;
          refundStatus = gwRefund.status;
        }

        const newRefundedPaise = alreadyRefundedPaise + refundPaise;
        const nextPaymentStatus: PaymentStatus =
          newRefundedPaise >= totalPaymentPaise ? 'refunded' : 'partially_refunded';

        await tx.payment.update({
          where: { id: payment.id },
          data: {
            refundedAmount: new Prisma.Decimal(fromPaise(newRefundedPaise)),
            status: nextPaymentStatus,
          },
        });

        // Credit excess absorbs refund first; any remaining refund portion restores invoice balance due
        const creditPaise = toPaise(payment.creditAppliedAmount);
        const creditUsedBefore = Math.min(creditPaise, alreadyRefundedPaise);
        const creditRemaining = Math.max(0, creditPaise - creditUsedBefore);
        const invoicePaidReductionPaise = Math.max(0, refundPaise - creditRemaining);

        if (invoicePaidReductionPaise > 0) {
          await tx.$queryRawUnsafe(
            `SELECT id FROM public.invoices WHERE organization_id = $1::uuid AND id = $2::uuid FOR UPDATE`,
            organizationId,
            payment.invoiceId,
          );
          const invTotal = toPaise(payment.invoice.totalAmount);
          const invPaid = toPaise(payment.invoice.amountPaid);
          const updatedInvPaid = Math.max(0, invPaid - invoicePaidReductionPaise);
          const updatedBalance = Math.max(0, invTotal - updatedInvPaid);
          const today = todayIstIsoDate();
          const dueDay = isoDateOnly(payment.invoice.dueDate);
          const nextInvStatus =
            updatedBalance === 0
              ? 'paid'
              : updatedInvPaid > 0
                ? 'partially_paid'
                : dueDay < today
                  ? 'overdue'
                  : 'issued';
          await tx.invoice.update({
            where: { id: payment.invoiceId },
            data: {
              amountPaid: new Prisma.Decimal(fromPaise(updatedInvPaid)),
              balanceDue: new Prisma.Decimal(fromPaise(updatedBalance)),
              status: nextInvStatus,
            },
          });
        }

        const refundNumber = await this.nextSequenceCode(
          tx,
          'payment_refunds',
          'refund_number',
          'RFND',
          organizationId,
        );
        const refundRow = await tx.paymentRefund.create({
          data: {
            organizationId,
            paymentId: payment.id,
            invoiceId: payment.invoiceId,
            tenantId: payment.tenantId,
            refundNumber,
            refundType: input.refundType,
            refundChannel: input.refundChannel,
            amount: new Prisma.Decimal(fromPaise(refundPaise)),
            reason: input.reason.trim(),
            refundReference: input.refundReference ?? null,
            gatewayRefundId,
            status: refundStatus,
            approvedByUserId: actorUserId,
          },
          include: { approvedByUser: { select: { fullName: true } } },
        });

        await this.reconcileLedgerInTx(tx, organizationId, payment.tenantId);

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'PAYMENT_REFUNDED',
          targetType: 'payment_refund',
          targetId: refundRow.id,
          metadata: {
            refundNumber: refundRow.refundNumber,
            paymentCode: payment.paymentCode,
            refundType: input.refundType,
            refundChannel: input.refundChannel,
            amount: refundRow.amount.toFixed(2),
          },
          ipAddress: meta.ipAddress,
        });

        return {
          id: refundRow.id,
          organizationId: refundRow.organizationId,
          paymentId: refundRow.paymentId,
          paymentCode: payment.paymentCode,
          invoiceId: refundRow.invoiceId,
          invoiceNumber: payment.invoice.invoiceNumber,
          tenantId: refundRow.tenantId,
          tenantName: payment.tenant.fullName,
          refundNumber: refundRow.refundNumber,
          refundType: refundRow.refundType as RefundType,
          refundChannel: refundRow.refundChannel as RefundChannel,
          amount: refundRow.amount.toFixed(2),
          reason: refundRow.reason,
          refundReference: refundRow.refundReference,
          gatewayRefundId: refundRow.gatewayRefundId,
          refundDate: refundRow.refundDate.toISOString(),
          status: refundRow.status as RefundStatus,
          approvedByName: refundRow.approvedByUser.fullName,
          createdAt: refundRow.createdAt.toISOString(),
        };
      },
    );
  }

  async listRefunds(
    actorUserId: string,
    organizationId: string,
    query: { tenantId?: string; paymentId?: string; page: number; limit: number },
  ): Promise<{ items: PaymentRefundData[]; total: number; page: number; limit: number }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, [
          'payments.view',
          'payments.refund',
          'payments.manage',
        ]);

        const where: Prisma.PaymentRefundWhereInput = {
          organizationId,
          ...(query.tenantId ? { tenantId: query.tenantId } : {}),
          ...(query.paymentId ? { paymentId: query.paymentId } : {}),
        };
        const skip = (query.page - 1) * query.limit;
        const [total, rows] = await Promise.all([
          tx.paymentRefund.count({ where }),
          tx.paymentRefund.findMany({
            where,
            skip,
            take: query.limit,
            orderBy: { createdAt: 'desc' },
            include: {
              payment: { select: { paymentCode: true } },
              invoice: { select: { invoiceNumber: true } },
              tenant: { select: { fullName: true } },
              approvedByUser: { select: { fullName: true } },
            },
          }),
        ]);

        return {
          items: rows.map((rf) => ({
            id: rf.id,
            organizationId: rf.organizationId,
            paymentId: rf.paymentId,
            paymentCode: rf.payment.paymentCode,
            invoiceId: rf.invoiceId,
            invoiceNumber: rf.invoice.invoiceNumber,
            tenantId: rf.tenantId,
            tenantName: rf.tenant.fullName,
            refundNumber: rf.refundNumber,
            refundType: rf.refundType as RefundType,
            refundChannel: rf.refundChannel as RefundChannel,
            amount: rf.amount.toFixed(2),
            reason: rf.reason,
            refundReference: rf.refundReference,
            gatewayRefundId: rf.gatewayRefundId,
            refundDate: rf.refundDate.toISOString(),
            status: rf.status as RefundStatus,
            approvedByName: rf.approvedByUser.fullName,
            createdAt: rf.createdAt.toISOString(),
          })),
          total,
          page: query.page,
          limit: query.limit,
        };
      },
    );
  }

  async getRefundById(
    actorUserId: string,
    organizationId: string,
    refundId: string,
  ): Promise<PaymentRefundData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, [
          'payments.view',
          'payments.refund',
          'payments.manage',
        ]);

        const rf = await tx.paymentRefund.findFirst({
          where: { organizationId, id: refundId },
          include: {
            payment: { select: { paymentCode: true } },
            invoice: { select: { invoiceNumber: true } },
            tenant: { select: { fullName: true } },
            approvedByUser: { select: { fullName: true } },
          },
        });
        if (!rf) throw notFound('Refund record was not found in active organization');
        return {
          id: rf.id,
          organizationId: rf.organizationId,
          paymentId: rf.paymentId,
          paymentCode: rf.payment.paymentCode,
          invoiceId: rf.invoiceId,
          invoiceNumber: rf.invoice.invoiceNumber,
          tenantId: rf.tenantId,
          tenantName: rf.tenant.fullName,
          refundNumber: rf.refundNumber,
          refundType: rf.refundType as RefundType,
          refundChannel: rf.refundChannel as RefundChannel,
          amount: rf.amount.toFixed(2),
          reason: rf.reason,
          refundReference: rf.refundReference,
          gatewayRefundId: rf.gatewayRefundId,
          refundDate: rf.refundDate.toISOString(),
          status: rf.status as RefundStatus,
          approvedByName: rf.approvedByUser.fullName,
          createdAt: rf.createdAt.toISOString(),
        };
      },
    );
  }

  // ===========================================================================
  // 6. Payment Reconciliation
  // ===========================================================================

  async listReconciliations(
    actorUserId: string,
    organizationId: string,
  ): Promise<{ records: PaymentReconciliationData[] }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, [
          'payments.reconcile',
          'payments.view',
          'payments.manage',
        ]);

        const rows = await tx.paymentReconciliationRecord.findMany({
          where: { organizationId },
          orderBy: { reconciledAt: 'desc' },
          include: {
            payment: {
              select: {
                paymentCode: true,
                tenant: { select: { fullName: true } },
                invoice: { select: { invoiceNumber: true } },
              },
            },
            reconciledByUser: { select: { fullName: true } },
          },
        });
        return {
          records: rows.map((rec) => ({
            id: rec.id,
            organizationId: rec.organizationId,
            paymentId: rec.paymentId,
            paymentCode: rec.payment?.paymentCode ?? null,
            tenantName: rec.payment?.tenant.fullName ?? null,
            invoiceNumber: rec.payment?.invoice.invoiceNumber ?? null,
            matchSource: rec.matchSource as ReconciliationSource,
            externalReference: rec.externalReference,
            matchedAmount: rec.matchedAmount.toFixed(2),
            discrepancyAmount: rec.discrepancyAmount.toFixed(2),
            reconciliationStatus: rec.reconciliationStatus as ReconciliationStatus,
            notes: rec.notes,
            reconciledByName: rec.reconciledByUser?.fullName ?? null,
            reconciledAt: rec.reconciledAt.toISOString(),
          })),
        };
      },
    );
  }

  async listUnmatchedPayments(
    actorUserId: string,
    organizationId: string,
  ): Promise<{ payments: PaymentData[]; records: PaymentReconciliationData[] }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, [
          'payments.reconcile',
          'payments.view',
          'payments.manage',
        ]);

        const [payments, unmatchedRecords] = await Promise.all([
          tx.payment.findMany({
            where: {
              organizationId,
              reconciliations: {
                none: {
                  reconciliationStatus: { in: ['matched', 'manual_resolved'] },
                },
              },
            },
            orderBy: { paymentDate: 'desc' },
            include: {
              property: { select: { propertyName: true } },
              tenant: { select: { tenantCode: true, fullName: true } },
              invoice: { select: { invoiceNumber: true, totalAmount: true, balanceDue: true } },
              collectedByUser: { select: { fullName: true } },
              receipts: { orderBy: { createdAt: 'desc' } },
            },
          }),
          tx.paymentReconciliationRecord.findMany({
            where: {
              organizationId,
              OR: [
                { paymentId: null },
                { reconciliationStatus: { in: ['unmatched', 'discrepancy', 'duplicate'] } },
              ],
            },
            orderBy: { reconciledAt: 'desc' },
            include: {
              payment: {
                select: {
                  paymentCode: true,
                  tenant: { select: { fullName: true } },
                  invoice: { select: { invoiceNumber: true } },
                },
              },
              reconciledByUser: { select: { fullName: true } },
            },
          }),
        ]);

        return {
          payments: payments.map((p) => this.mapPaymentRow(p)),
          records: unmatchedRecords.map((rec) => ({
            id: rec.id,
            organizationId: rec.organizationId,
            paymentId: rec.paymentId,
            paymentCode: rec.payment?.paymentCode ?? null,
            tenantName: rec.payment?.tenant.fullName ?? null,
            invoiceNumber: rec.payment?.invoice.invoiceNumber ?? null,
            matchSource: rec.matchSource as ReconciliationSource,
            externalReference: rec.externalReference,
            matchedAmount: rec.matchedAmount.toFixed(2),
            discrepancyAmount: rec.discrepancyAmount.toFixed(2),
            reconciliationStatus: rec.reconciliationStatus as ReconciliationStatus,
            notes: rec.notes,
            reconciledByName: rec.reconciledByUser?.fullName ?? null,
            reconciledAt: rec.reconciledAt.toISOString(),
          })),
        };
      },
    );
  }

  async createReconciliation(
    actorUserId: string,
    organizationId: string,
    input: CreateReconciliationInput,
    meta: RequestMetadata,
  ): Promise<PaymentReconciliationData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['payments.reconcile', 'payments.manage']);

        const matchedPaise = toPaise(input.matchedAmount);
        let paymentRow: {
          id: string;
          paymentCode: string;
          amount: Prisma.Decimal;
          tenant: { fullName: string };
          invoice: { invoiceNumber: string };
        } | null = null;

        if (input.paymentId) {
          paymentRow = await tx.payment.findFirst({
            where: { organizationId, id: input.paymentId },
            select: {
              id: true,
              paymentCode: true,
              amount: true,
              tenant: { select: { fullName: true } },
              invoice: { select: { invoiceNumber: true } },
            },
          });
          if (!paymentRow) {
            throw notFound('Target payment was not found in active organization');
          }
        }

        const discrepancyPaise = paymentRow
          ? Math.abs(toPaise(paymentRow.amount) - matchedPaise)
          : matchedPaise;

        const record = await tx.paymentReconciliationRecord.create({
          data: {
            organizationId,
            paymentId: input.paymentId ?? null,
            matchSource: input.matchSource,
            externalReference: input.externalReference.trim(),
            matchedAmount: new Prisma.Decimal(fromPaise(matchedPaise)),
            discrepancyAmount: new Prisma.Decimal(fromPaise(discrepancyPaise)),
            reconciliationStatus: input.reconciliationStatus,
            notes: input.notes ?? null,
            reconciledByUserId: actorUserId,
          },
          include: { reconciledByUser: { select: { fullName: true } } },
        });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'PAYMENT_RECONCILED',
          targetType: 'payment_reconciliation',
          targetId: record.id,
          metadata: {
            paymentId: record.paymentId,
            matchSource: record.matchSource,
            externalReference: record.externalReference,
            status: record.reconciliationStatus,
            discrepancyAmount: record.discrepancyAmount.toFixed(2),
          },
          ipAddress: meta.ipAddress,
        });

        return {
          id: record.id,
          organizationId: record.organizationId,
          paymentId: record.paymentId,
          paymentCode: paymentRow?.paymentCode ?? null,
          tenantName: paymentRow?.tenant.fullName ?? null,
          invoiceNumber: paymentRow?.invoice.invoiceNumber ?? null,
          matchSource: record.matchSource as ReconciliationSource,
          externalReference: record.externalReference,
          matchedAmount: record.matchedAmount.toFixed(2),
          discrepancyAmount: record.discrepancyAmount.toFixed(2),
          reconciliationStatus: record.reconciliationStatus as ReconciliationStatus,
          notes: record.notes,
          reconciledByName: record.reconciledByUser?.fullName ?? null,
          reconciledAt: record.reconciledAt.toISOString(),
        };
      },
    );
  }

  // ===========================================================================
  // 7. Tenant Payment Ledger
  // ===========================================================================

  async getTenantPaymentLedger(
    actorUserId: string,
    organizationId: string,
    tenantId: string,
  ): Promise<TenantPaymentLedgerPayload> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, [
          'payments.view',
          'billing.view',
          'tenants.view',
          'payments.manage',
        ]);

        const tenant = await tx.tenant.findFirst({
          where: { organizationId, id: tenantId },
          select: { id: true },
        });
        if (!tenant) {
          throw notFound('Tenant was not found in active organization');
        }

        const billing = new BillingService(this.prisma, this.env);
        const [summary, billingLedger, paymentRows, refundRows, receiptRows] = await Promise.all([
          this.reconcileLedgerInTx(tx, organizationId, tenantId),
          billing.getTenantLedgerInTx(tx, organizationId, tenantId),
          tx.payment.findMany({
            where: { organizationId, tenantId },
            orderBy: { paymentDate: 'desc' },
            include: {
              property: { select: { propertyName: true } },
              tenant: { select: { tenantCode: true, fullName: true } },
              invoice: { select: { invoiceNumber: true, totalAmount: true, balanceDue: true } },
              collectedByUser: { select: { fullName: true } },
              receipts: { orderBy: { createdAt: 'desc' } },
            },
          }),
          tx.paymentRefund.findMany({
            where: { organizationId, tenantId },
            orderBy: { createdAt: 'desc' },
            include: {
              payment: { select: { paymentCode: true } },
              invoice: { select: { invoiceNumber: true } },
              tenant: { select: { fullName: true } },
              approvedByUser: { select: { fullName: true } },
            },
          }),
          tx.paymentReceipt.findMany({
            where: { organizationId, tenantId },
            orderBy: { createdAt: 'desc' },
          }),
        ]);

        return {
          summary,
          invoices: billingLedger.invoices,
          payments: paymentRows.map((p) => this.mapPaymentRow(p)),
          refunds: refundRows.map((rf) => ({
            id: rf.id,
            organizationId: rf.organizationId,
            paymentId: rf.paymentId,
            paymentCode: rf.payment.paymentCode,
            invoiceId: rf.invoiceId,
            invoiceNumber: rf.invoice.invoiceNumber,
            tenantId: rf.tenantId,
            tenantName: rf.tenant.fullName,
            refundNumber: rf.refundNumber,
            refundType: rf.refundType as RefundType,
            refundChannel: rf.refundChannel as RefundChannel,
            amount: rf.amount.toFixed(2),
            reason: rf.reason,
            refundReference: rf.refundReference,
            gatewayRefundId: rf.gatewayRefundId,
            refundDate: rf.refundDate.toISOString(),
            status: rf.status as RefundStatus,
            approvedByName: rf.approvedByUser.fullName,
            createdAt: rf.createdAt.toISOString(),
          })),
          receipts: receiptRows.map(mapReceiptRow),
        };
      },
    );
  }

  // ===========================================================================
  // 8. Financial Collection Reports & Dashboard Integration
  // ===========================================================================

  async getPaymentSummaryReportInTx(
    tx: DbClient,
    organizationId: string,
    query: { propertyId?: string; fromDate?: string; toDate?: string },
  ): Promise<PaymentReportsSummaryData> {
    const todayIst = todayIstIsoDate();
    const thisMonthKey = todayIst.slice(0, 7);

    const paymentDateFilter =
      query.fromDate || query.toDate
        ? {
            paymentDate: {
              ...(query.fromDate ? { gte: new Date(`${query.fromDate}T00:00:00.000Z`) } : {}),
              ...(query.toDate ? { lte: new Date(`${query.toDate}T23:59:59.999Z`) } : {}),
            },
          }
        : {};

    const [properties, invoices, payments, refunds] = await Promise.all([
      tx.property.findMany({
        where: {
          organizationId,
          ...(query.propertyId ? { id: query.propertyId } : {}),
        },
        select: { id: true, propertyName: true },
      }),
      tx.invoice.findMany({
        where: {
          organizationId,
          ...(query.propertyId ? { propertyId: query.propertyId } : {}),
          status: { notIn: ['cancelled', 'void'] },
        },
        select: {
          propertyId: true,
          status: true,
          balanceDue: true,
          dueDate: true,
        },
      }),
      tx.payment.findMany({
        where: {
          organizationId,
          ...(query.propertyId ? { propertyId: query.propertyId } : {}),
          ...paymentDateFilter,
        },
        select: {
          id: true,
          propertyId: true,
          paymentMethod: true,
          amount: true,
          refundedAmount: true,
          paymentDate: true,
          status: true,
          invoice: { select: { status: true } },
        },
      }),
      tx.paymentRefund.findMany({
        where: {
          organizationId,
          status: 'completed',
          ...(query.propertyId ? { payment: { propertyId: query.propertyId } } : {}),
          ...(query.fromDate || query.toDate
            ? {
                refundDate: {
                  ...(query.fromDate ? { gte: new Date(`${query.fromDate}T00:00:00.000Z`) } : {}),
                  ...(query.toDate ? { lte: new Date(`${query.toDate}T23:59:59.999Z`) } : {}),
                },
              }
            : {}),
        },
        select: {
          amount: true,
          refundDate: true,
          payment: { select: { propertyId: true } },
        },
      }),
    ]);

    let todaysCollectionsPaise = 0;
    let thisMonthGrossPaise = 0;
    let thisMonthRefundsPaise = 0;
    let totalGrossPaise = 0;
    let totalRefundsPaise = 0;
    let partialPaymentsTotalPaise = 0;
    let partialPaymentsCount = 0;
    let successfulOnlineTotalPaise = 0;
    let successfulOnlineCount = 0;
    let cashCollectionsTotalPaise = 0;
    let cashCollectionsCount = 0;
    let pendingTransactionsCount = 0;
    let failedTransactionsCount = 0;

    const methodMap = new Map<PaymentMethod, { totalPaise: number; count: number }>();
    for (const m of PAYMENT_METHODS) {
      methodMap.set(m, { totalPaise: 0, count: 0 });
    }

    const propertyStats = new Map<
      string,
      {
        propertyId: string;
        propertyName: string;
        grossPaise: number;
        refundPaise: number;
        outstandingPaise: number;
        count: number;
      }
    >();
    for (const prop of properties) {
      propertyStats.set(prop.id, {
        propertyId: prop.id,
        propertyName: prop.propertyName,
        grossPaise: 0,
        refundPaise: 0,
        outstandingPaise: 0,
        count: 0,
      });
    }

    const dailyMap = new Map<string, { grossPaise: number; refundPaise: number; count: number }>();
    const monthlyMap = new Map<
      string,
      { grossPaise: number; refundPaise: number; count: number }
    >();

    for (const p of payments) {
      if (p.status === 'initiated' || p.status === 'pending') {
        pendingTransactionsCount += 1;
        continue;
      }
      if (p.status === 'failed') {
        failedTransactionsCount += 1;
        continue;
      }
      if (!isConfirmedStatus(p.status)) {
        continue;
      }

      const amountP = toPaise(p.amount);
      const dayKey = istDateOnly(p.paymentDate);
      const monthKey = istMonthKey(p.paymentDate);

      totalGrossPaise += amountP;
      if (dayKey === todayIst) todaysCollectionsPaise += amountP;
      if (monthKey === thisMonthKey) thisMonthGrossPaise += amountP;

      if (p.invoice.status === 'partially_paid') {
        partialPaymentsTotalPaise += amountP;
        partialPaymentsCount += 1;
      }
      if (p.paymentMethod === 'payment_gateway') {
        successfulOnlineTotalPaise += amountP;
        successfulOnlineCount += 1;
      }
      if (p.paymentMethod === 'cash') {
        cashCollectionsTotalPaise += amountP;
        cashCollectionsCount += 1;
      }

      const mBucket = methodMap.get(p.paymentMethod as PaymentMethod);
      if (mBucket) {
        mBucket.totalPaise += amountP;
        mBucket.count += 1;
      }

      const pBucket = propertyStats.get(p.propertyId);
      if (pBucket) {
        pBucket.grossPaise += amountP;
        pBucket.count += 1;
      }

      const dBucket = dailyMap.get(dayKey) ?? { grossPaise: 0, refundPaise: 0, count: 0 };
      dBucket.grossPaise += amountP;
      dBucket.count += 1;
      dailyMap.set(dayKey, dBucket);

      const moBucket = monthlyMap.get(monthKey) ?? { grossPaise: 0, refundPaise: 0, count: 0 };
      moBucket.grossPaise += amountP;
      moBucket.count += 1;
      monthlyMap.set(monthKey, moBucket);
    }

    for (const rf of refunds) {
      const rfP = toPaise(rf.amount);
      const dayKey = istDateOnly(rf.refundDate);
      const monthKey = istMonthKey(rf.refundDate);

      totalRefundsPaise += rfP;
      if (monthKey === thisMonthKey) thisMonthRefundsPaise += rfP;

      const pBucket = propertyStats.get(rf.payment.propertyId);
      if (pBucket) pBucket.refundPaise += rfP;

      const dBucket = dailyMap.get(dayKey) ?? { grossPaise: 0, refundPaise: 0, count: 0 };
      dBucket.refundPaise += rfP;
      dailyMap.set(dayKey, dBucket);

      const moBucket = monthlyMap.get(monthKey) ?? { grossPaise: 0, refundPaise: 0, count: 0 };
      moBucket.refundPaise += rfP;
      monthlyMap.set(monthKey, moBucket);
    }

    let totalOutstandingPaise = 0;
    let totalOverduePaise = 0;
    for (const inv of invoices) {
      const balP = toPaise(inv.balanceDue);
      totalOutstandingPaise += balP;
      if (balP > 0 && (inv.status === 'overdue' || isoDateOnly(inv.dueDate) < todayIst)) {
        totalOverduePaise += balP;
      }
      const pBucket = propertyStats.get(inv.propertyId);
      if (pBucket) pBucket.outstandingPaise += balP;
    }

    const dailyTrend = Array.from(dailyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, val]) => ({
        date,
        grossCollected: fromPaise(val.grossPaise),
        refundedAmount: fromPaise(val.refundPaise),
        netCollected: fromPaise(Math.max(0, val.grossPaise - val.refundPaise)),
        count: val.count,
      }));

    const monthlyTrend = Array.from(monthlyMap.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([monthKey, val]) => ({
        monthKey,
        grossCollected: fromPaise(val.grossPaise),
        refundedAmount: fromPaise(val.refundPaise),
        netCollected: fromPaise(Math.max(0, val.grossPaise - val.refundPaise)),
        count: val.count,
      }));

    return {
      currency: 'INR',
      todaysCollections: fromPaise(todaysCollectionsPaise),
      thisMonthGrossCollections: fromPaise(thisMonthGrossPaise),
      thisMonthRefunds: fromPaise(thisMonthRefundsPaise),
      thisMonthNetCollections: fromPaise(Math.max(0, thisMonthGrossPaise - thisMonthRefundsPaise)),
      totalGrossCollected: fromPaise(totalGrossPaise),
      totalRefunds: fromPaise(totalRefundsPaise),
      totalNetCollected: fromPaise(Math.max(0, totalGrossPaise - totalRefundsPaise)),
      totalOutstanding: fromPaise(totalOutstandingPaise),
      totalOverdue: fromPaise(totalOverduePaise),
      partialPaymentsTotal: fromPaise(partialPaymentsTotalPaise),
      partialPaymentsCount,
      successfulOnlineTotal: fromPaise(successfulOnlineTotalPaise),
      successfulOnlineCount,
      cashCollectionsTotal: fromPaise(cashCollectionsTotalPaise),
      cashCollectionsCount,
      pendingTransactionsCount,
      failedTransactionsCount,
      methodBreakdown: Array.from(methodMap.entries())
        .filter(([, v]) => v.count > 0)
        .map(([method, v]) => ({
          method,
          totalAmount: fromPaise(v.totalPaise),
          count: v.count,
        })),
      byProperty: Array.from(propertyStats.values()).map((p) => ({
        propertyId: p.propertyId,
        propertyName: p.propertyName,
        grossCollected: fromPaise(p.grossPaise),
        refundedAmount: fromPaise(p.refundPaise),
        netCollected: fromPaise(Math.max(0, p.grossPaise - p.refundPaise)),
        outstandingAmount: fromPaise(p.outstandingPaise),
        count: p.count,
      })),
      dailyTrend,
      monthlyTrend,
    };
  }

  async getPaymentSummaryReport(
    actorUserId: string,
    organizationId: string,
    query: { propertyId?: string; fromDate?: string; toDate?: string },
  ): Promise<PaymentReportsSummaryData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, [
          'payments.reports.view',
          'payments.view',
          'reports.view',
          'payments.manage',
        ]);
        return this.getPaymentSummaryReportInTx(tx, organizationId, query);
      },
    );
  }

  // ===========================================================================
  // 9. Payment Reminders & Multi-Channel Dispatch
  // ===========================================================================

  async listReminders(
    actorUserId: string,
    organizationId: string,
  ): Promise<{ reminders: PaymentReminderData[]; history: PaymentReminderLogData[] }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, [
          'payment_reminders.manage',
          'payments.view',
          'payments.manage',
        ]);

        const [reminders, logs] = await Promise.all([
          tx.paymentReminder.findMany({
            where: { organizationId },
            orderBy: { updatedAt: 'desc' },
            include: { property: { select: { propertyName: true } } },
          }),
          tx.paymentReminderLog.findMany({
            where: { organizationId },
            take: 50,
            orderBy: { sentAt: 'desc' },
            include: {
              invoice: { select: { invoiceNumber: true } },
              tenant: { select: { fullName: true } },
            },
          }),
        ]);

        return {
          reminders: reminders.map((r) => ({
            id: r.id,
            organizationId: r.organizationId,
            propertyId: r.propertyId,
            propertyName: r.property?.propertyName ?? null,
            scheduleName: r.scheduleName,
            upcomingDueDays: r.upcomingDueDays,
            remindDueToday: r.remindDueToday,
            overdueIntervalDays: r.overdueIntervalDays,
            remindPartialBalance: r.remindPartialBalance,
            channelInApp: r.channelInApp,
            channelEmail: r.channelEmail,
            channelWhatsapp: r.channelWhatsapp,
            isEnabled: r.isEnabled,
            optedOutTenantIds: r.optedOutTenantIds,
            updatedAt: r.updatedAt.toISOString(),
          })),
          history: logs.map((l) => ({
            id: l.id,
            organizationId: l.organizationId,
            reminderId: l.reminderId,
            invoiceId: l.invoiceId,
            invoiceNumber: l.invoice.invoiceNumber,
            tenantId: l.tenantId,
            tenantName: l.tenant.fullName,
            triggerType: l.triggerType as ReminderTriggerType,
            channel: l.channel as ReminderChannel,
            recipient: l.recipient,
            deliveryStatus: l.deliveryStatus as ReminderDeliveryStatus,
            messagePreview: l.messagePreview,
            errorMessage: l.errorMessage,
            sentAt: l.sentAt.toISOString(),
          })),
        };
      },
    );
  }

  async upsertReminder(
    actorUserId: string,
    organizationId: string,
    input: UpsertPaymentReminderInput,
    meta: RequestMetadata,
  ): Promise<PaymentReminderData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['payment_reminders.manage', 'payments.manage']);

        if (input.propertyId) {
          const prop = await tx.property.findFirst({
            where: { organizationId, id: input.propertyId },
            select: { id: true },
          });
          if (!prop) throw notFound('Target property was not found in active organization');
        }

        const optedOutIds = Array.from(new Set(input.optedOutTenantIds ?? []));

        const row = input.id
          ? await tx.paymentReminder.update({
              where: { id: input.id },
              data: {
                propertyId: input.propertyId ?? null,
                scheduleName: input.scheduleName.trim(),
                upcomingDueDays: input.upcomingDueDays ?? 3,
                remindDueToday: input.remindDueToday ?? true,
                overdueIntervalDays: input.overdueIntervalDays ?? 3,
                remindPartialBalance: input.remindPartialBalance ?? true,
                channelInApp: input.channelInApp ?? true,
                channelEmail: input.channelEmail ?? true,
                channelWhatsapp: input.channelWhatsapp ?? false,
                isEnabled: input.isEnabled ?? true,
                optedOutTenantIds: optedOutIds,
              },
              include: { property: { select: { propertyName: true } } },
            })
          : await tx.paymentReminder.create({
              data: {
                organizationId,
                propertyId: input.propertyId ?? null,
                scheduleName: input.scheduleName.trim(),
                upcomingDueDays: input.upcomingDueDays ?? 3,
                remindDueToday: input.remindDueToday ?? true,
                overdueIntervalDays: input.overdueIntervalDays ?? 3,
                remindPartialBalance: input.remindPartialBalance ?? true,
                channelInApp: input.channelInApp ?? true,
                channelEmail: input.channelEmail ?? true,
                channelWhatsapp: input.channelWhatsapp ?? false,
                isEnabled: input.isEnabled ?? true,
                optedOutTenantIds: optedOutIds,
                createdByUserId: actorUserId,
              },
              include: { property: { select: { propertyName: true } } },
            });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'PAYMENT_REMINDER_CONFIG_SAVED',
          targetType: 'payment_reminder',
          targetId: row.id,
          metadata: {
            scheduleName: row.scheduleName,
            isEnabled: row.isEnabled,
            channelInApp: row.channelInApp,
            channelEmail: row.channelEmail,
            channelWhatsapp: row.channelWhatsapp,
          },
          ipAddress: meta.ipAddress,
        });

        return {
          id: row.id,
          organizationId: row.organizationId,
          propertyId: row.propertyId,
          propertyName: row.property?.propertyName ?? null,
          scheduleName: row.scheduleName,
          upcomingDueDays: row.upcomingDueDays,
          remindDueToday: row.remindDueToday,
          overdueIntervalDays: row.overdueIntervalDays,
          remindPartialBalance: row.remindPartialBalance,
          channelInApp: row.channelInApp,
          channelEmail: row.channelEmail,
          channelWhatsapp: row.channelWhatsapp,
          isEnabled: row.isEnabled,
          optedOutTenantIds: row.optedOutTenantIds,
          updatedAt: row.updatedAt.toISOString(),
        };
      },
    );
  }

  async listReminderHistory(
    actorUserId: string,
    organizationId: string,
    query: { page: number; limit: number },
  ): Promise<{ items: PaymentReminderLogData[]; total: number; page: number; limit: number }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, [
          'payment_reminders.manage',
          'payments.view',
          'payments.manage',
        ]);

        const skip = (query.page - 1) * query.limit;
        const [total, logs] = await Promise.all([
          tx.paymentReminderLog.count({ where: { organizationId } }),
          tx.paymentReminderLog.findMany({
            where: { organizationId },
            skip,
            take: query.limit,
            orderBy: { sentAt: 'desc' },
            include: {
              invoice: { select: { invoiceNumber: true } },
              tenant: { select: { fullName: true } },
            },
          }),
        ]);
        return {
          items: logs.map((l) => ({
            id: l.id,
            organizationId: l.organizationId,
            reminderId: l.reminderId,
            invoiceId: l.invoiceId,
            invoiceNumber: l.invoice.invoiceNumber,
            tenantId: l.tenantId,
            tenantName: l.tenant.fullName,
            triggerType: l.triggerType as ReminderTriggerType,
            channel: l.channel as ReminderChannel,
            recipient: l.recipient,
            deliveryStatus: l.deliveryStatus as ReminderDeliveryStatus,
            messagePreview: l.messagePreview,
            errorMessage: l.errorMessage,
            sentAt: l.sentAt.toISOString(),
          })),
          total,
          page: query.page,
          limit: query.limit,
        };
      },
    );
  }

  async dispatchReminders(
    actorUserId: string,
    organizationId: string,
    meta: RequestMetadata,
  ): Promise<{ sentCount: number; skippedCount: number; failedCount: number }> {
    const today = todayIstIsoDate();

    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['payment_reminders.manage', 'payments.manage']);

        const configs = await tx.paymentReminder.findMany({
          where: { organizationId, isEnabled: true },
        });
        if (configs.length === 0) {
          return { sentCount: 0, skippedCount: 0, failedCount: 0 };
        }

        const openInvoices = await tx.invoice.findMany({
          where: {
            organizationId,
            status: { in: ['issued', 'partially_paid', 'overdue'] },
            balanceDue: { gt: new Prisma.Decimal('0.00') },
          },
          include: {
            tenant: { select: { id: true, fullName: true, email: true, phoneNumber: true } },
          },
        });

        let sentCount = 0;
        let skippedCount = 0;
        let failedCount = 0;

        for (const cfg of configs) {
          const optedOutSet = new Set(cfg.optedOutTenantIds);
          const upcomingCutoff = addDaysIso(today, cfg.upcomingDueDays);

          for (const inv of openInvoices) {
            if (cfg.propertyId && inv.propertyId !== cfg.propertyId) continue;

            const dueDay = isoDateOnly(inv.dueDate);
            let triggerType: ReminderTriggerType | null = null;
            if (dueDay < today) {
              triggerType = 'overdue';
            } else if (dueDay === today && cfg.remindDueToday) {
              triggerType = 'due_today';
            } else if (inv.status === 'partially_paid' && cfg.remindPartialBalance) {
              triggerType = 'partial_balance';
            } else if (dueDay > today && dueDay <= upcomingCutoff) {
              triggerType = 'upcoming_due';
            }
            if (!triggerType) continue;

            const channels: ReminderChannel[] = [];
            if (cfg.channelInApp) channels.push('in_app');
            if (cfg.channelEmail) channels.push('email');
            if (cfg.channelWhatsapp) channels.push('whatsapp');

            const messageText = `Reminder: Invoice ${inv.invoiceNumber} for INR ${inv.balanceDue.toFixed(2)} is ${triggerType.replace(/_/g, ' ')} (due ${dueDay}).`;

            for (const channel of channels) {
              const dedupKey = `${inv.id}:${triggerType}:${channel}:${today}`;
              const already = await tx.paymentReminderLog.findUnique({
                where: { organizationId_dedupKey: { organizationId, dedupKey } },
                select: { id: true },
              });
              if (already) {
                skippedCount += 1;
                continue;
              }

              if (optedOutSet.has(inv.tenantId)) {
                await tx.paymentReminderLog.create({
                  data: {
                    organizationId,
                    reminderId: cfg.id,
                    invoiceId: inv.id,
                    tenantId: inv.tenantId,
                    triggerType,
                    channel,
                    recipient: null,
                    dedupKey,
                    deliveryStatus: 'skipped_opt_out',
                    messagePreview: messageText,
                  },
                });
                skippedCount += 1;
                continue;
              }

              let deliveryStatus: ReminderDeliveryStatus = 'sent';
              let recipient: string | null = null;
              let errorMessage: string | null = null;

              if (channel === 'in_app') {
                recipient = inv.tenant.fullName;
                const alertKey = `payment_reminder:${dedupKey}`;
                const existingAlert = await tx.notification.findFirst({
                  where: { organizationId, notificationKey: alertKey },
                  select: { id: true },
                });
                if (existingAlert) {
                  await tx.notification.update({
                    where: { id: existingAlert.id },
                    data: {
                      message: messageText,
                      severity: triggerType === 'overdue' ? 'warning' : 'info',
                    },
                  });
                } else {
                  await tx.notification.create({
                    data: {
                      organizationId,
                      propertyId: inv.propertyId,
                      notificationKey: alertKey,
                      category: 'payment',
                      severity: triggerType === 'overdue' ? 'warning' : 'info',
                      title: `Payment Reminder: ${inv.invoiceNumber}`,
                      message: messageText,
                      actionPath: `/app/billing/invoices/${inv.id}`,
                      metadata: {
                        invoiceId: inv.id,
                        tenantId: inv.tenantId,
                        triggerType,
                      } as Prisma.InputJsonValue,
                    },
                  });
                }
              } else if (channel === 'email') {
                recipient = inv.tenant.email;
                if (!recipient) {
                  deliveryStatus = 'failed';
                  errorMessage = 'Tenant does not have a registered email address';
                } else if (!this.emailAdapter) {
                  deliveryStatus = 'not_configured';
                  errorMessage = 'Email adapter is not configured';
                } else {
                  try {
                    await this.emailAdapter.send({
                      to: recipient,
                      subject: `Roomorah Rent Reminder - ${inv.invoiceNumber}`,
                      text: messageText,
                      html: `<p>${messageText}</p>`,
                      kind: 'payment_reminder',
                    });
                  } catch (err) {
                    deliveryStatus = 'not_configured';
                    errorMessage =
                      err instanceof Error ? err.message : 'Email delivery unavailable';
                  }
                }
              } else if (channel === 'whatsapp') {
                recipient = inv.tenant.phoneNumber;
                if (!this.whatsappAdapter) {
                  deliveryStatus = 'not_configured';
                  errorMessage = 'WhatsApp delivery provider is not configured';
                } else {
                  const res = await this.whatsappAdapter.send({
                    toPhone: recipient,
                    body: messageText,
                    metadata: { invoiceId: inv.id, tenantId: inv.tenantId },
                  });
                  deliveryStatus = res.status;
                  errorMessage = res.errorMessage ?? null;
                }
              }

              await tx.paymentReminderLog.create({
                data: {
                  organizationId,
                  reminderId: cfg.id,
                  invoiceId: inv.id,
                  tenantId: inv.tenantId,
                  triggerType,
                  channel,
                  recipient,
                  dedupKey,
                  deliveryStatus,
                  messagePreview: messageText,
                  errorMessage,
                },
              });

              if (deliveryStatus === 'sent') sentCount += 1;
              else failedCount += 1;
            }
          }
        }

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'PAYMENT_REMINDERS_DISPATCHED',
          targetType: 'payment_reminder',
          metadata: { sentCount, skippedCount, failedCount },
          ipAddress: meta.ipAddress,
        });

        return { sentCount, skippedCount, failedCount };
      },
    );
  }
}

export { randomBytes };
