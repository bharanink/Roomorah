import { randomUUID } from 'node:crypto';
import { Prisma, type PrismaClient } from '@prisma/client';
import type {
  AccountingJobLogData,
  AccountingJobType,
  AccountingSummaryReportData,
  ApproveExpenseInput,
  CashFlowAccountData,
  CashFlowReportData,
  CreateExpenseCategoryInput,
  CreateExpenseInput,
  CreateMaintenanceRequestInput,
  CreateOtherIncomeInput,
  CreateRecurringExpenseInput,
  CreateStaffSalaryExpenseInput,
  CreateVendorInput,
  ExpenseApprovalData,
  ExpenseApprovalRuleData,
  ExpenseApprovalStage,
  ExpenseAttachmentData,
  ExpenseAttachmentType,
  ExpenseAuditItem,
  ExpenseCategoryData,
  ExpenseData,
  ExpenseDetailData,
  ExpenseDomain,
  ExpensePaymentData,
  ExpenseStatus,
  ExpenseType,
  MaintenanceCategory,
  MaintenancePriority,
  MaintenanceRequestData,
  MaintenanceStatus,
  MarkExpensePaidInput,
  OtherIncomeCategory,
  OtherIncomeData,
  PaymentMethod,
  PermissionKey,
  ProfitLossReportData,
  PropertyFinancialReportItem,
  RecurringExpenseData,
  RecurringExpenseFrequency,
  RejectExpenseInput,
  StaffSalaryExpenseData,
  StaffSalaryStatus,
  UpdateExpenseCategoryInput,
  UpdateExpenseInput,
  UpdateMaintenanceRequestInput,
  UpdateRecurringExpenseInput,
  UpdateVendorInput,
  UpsertCashFlowAccountInput,
  UpsertExpenseApprovalRuleInput,
  VendorData,
  VendorPaymentDetails,
  VendorStatus,
} from '@roomorah/shared-types';
import type { AppEnv } from '../config/env.js';
import {
  buildAccountingReportPdf,
  buildExpensesCsv,
  buildExpensesPdf,
  buildVendorsCsv,
} from '../lib/accounting-export.js';
import {
  addDaysIso,
  daysInMonth,
  fromPaise,
  toPaise,
  todayIstIsoDate,
} from '../lib/billing-math.js';
import { badRequest, conflict, forbidden, notFound, unauthorized } from '../lib/errors.js';
import { withSystemAuthContext, withTenantContext, type DbClient } from '../lib/prisma.js';
import {
  assertExpenseAttachmentPath,
  buildExpenseAttachmentPath,
  type LogoStorageAdapter,
  signAttachmentDownloadToken,
  validateTenantDocumentFile,
  verifyAttachmentDownloadToken,
} from '../lib/storage.js';
import { writeAuditLog } from './audit.service.js';
import { loadActiveMembershipContext } from './rbac.service.js';

interface RequestMetadata {
  ipAddress?: string;
}

const APPROVED_EXPENSE_STATUSES = ['approved', 'partially_paid', 'paid', 'overdue'] as const;

function assertAnyPermission(
  permissions: readonly PermissionKey[],
  allowed: readonly PermissionKey[],
): void {
  if (!allowed.some((perm) => permissions.includes(perm))) {
    throw forbidden(`Missing required permission (${allowed.join(' or ')})`);
  }
}

function isoDateOnly(value: Date | string | null | undefined): string {
  if (!value) return todayIstIsoDate();
  return value instanceof Date ? value.toISOString().slice(0, 10) : String(value).slice(0, 10);
}

function advanceCalendarMonths(isoDay: string, monthsToAdd: number): string {
  const [yStr, mStr, dStr] = isoDay.split('-');
  const y = Number.parseInt(yStr ?? '2026', 10);
  const m = Number.parseInt(mStr ?? '1', 10);
  const d = Number.parseInt(dStr ?? '1', 10);
  const zeroMonth = m - 1 + monthsToAdd;
  const targetYear = y + Math.floor(zeroMonth / 12);
  const targetMonth = (zeroMonth % 12) + 1;
  const maxDay = daysInMonth(targetYear, targetMonth);
  const safeDay = Math.min(d, maxDay);
  return `${targetYear}-${String(targetMonth).padStart(2, '0')}-${String(safeDay).padStart(2, '0')}`;
}

export function computeNextExecutionDate(
  currentIso: string,
  frequency: RecurringExpenseFrequency,
  customIntervalDays?: number | null,
): string {
  switch (frequency) {
    case 'daily':
      return addDaysIso(currentIso, 1);
    case 'weekly':
      return addDaysIso(currentIso, 7);
    case 'monthly':
      return advanceCalendarMonths(currentIso, 1);
    case 'quarterly':
      return advanceCalendarMonths(currentIso, 3);
    case 'yearly':
      return advanceCalendarMonths(currentIso, 12);
    case 'custom':
      return addDaysIso(currentIso, Math.max(1, customIntervalDays ?? 30));
  }
}

export class ExpenseService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly env: AppEnv,
    private readonly storage: LogoStorageAdapter,
  ) {}

  private async nextSequenceCode(
    tx: DbClient,
    table:
      | 'vendors'
      | 'expenses'
      | 'expense_payments'
      | 'recurring_expenses'
      | 'maintenance_requests'
      | 'staff_salary_expenses'
      | 'other_income_records',
    column:
      | 'vendor_code'
      | 'expense_code'
      | 'payment_code'
      | 'schedule_code'
      | 'request_code'
      | 'salary_code'
      | 'income_code',
    prefix: 'VND' | 'EXP' | 'EPAY' | 'REC' | 'MNT' | 'SAL' | 'INC',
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

  private async recordExpenseAudit(
    tx: DbClient,
    params: {
      organizationId: string;
      expenseId?: string | null;
      entityType: string;
      entityId: string;
      action: string;
      previousState?: Record<string, unknown>;
      newState?: Record<string, unknown>;
      actorUserId?: string | null;
    },
  ): Promise<void> {
    await tx.expenseAuditHistory.create({
      data: {
        organizationId: params.organizationId,
        expenseId: params.expenseId ?? null,
        entityType: params.entityType,
        entityId: params.entityId,
        action: params.action,
        previousState: (params.previousState ?? {}) as Prisma.InputJsonValue,
        newState: (params.newState ?? {}) as Prisma.InputJsonValue,
        actorUserId: params.actorUserId ?? null,
      },
    });
  }

  private assertCategoryAllowedForRole(
    category: { displayName: string; isActive: boolean; allowedRoleNames: readonly string[] },
    roleName: string,
    permissions: readonly PermissionKey[],
  ): void {
    if (!category.isActive) {
      throw badRequest(`Expense category "${category.displayName}" is inactive`);
    }
    if (
      category.allowedRoleNames.length > 0 &&
      !permissions.includes('expenses.categories.manage') &&
      !permissions.includes('expenses.manage') &&
      !category.allowedRoleNames.includes(roleName)
    ) {
      throw forbidden(`Category "${category.displayName}" is restricted for role ${roleName}`);
    }
  }

  private async resolveEffectiveApprovalRule(
    tx: DbClient,
    organizationId: string,
    propertyId?: string | null,
  ): Promise<{
    id: string;
    organizationId: string;
    propertyId: string | null;
    ruleName: string;
    singleLevelMaxAmount: Prisma.Decimal;
    multiLevelThresholdAmount: Prisma.Decimal;
    enforceSegregationOfDuties: boolean;
    managerApprovalEnabled: boolean;
    isActive: boolean;
    updatedAt: Date;
  }> {
    const rules = await tx.expenseApprovalRule.findMany({
      where: {
        organizationId,
        isActive: true,
        OR: [...(propertyId ? [{ propertyId }] : []), { propertyId: null }],
      },
    });
    const propRule = propertyId ? rules.find((r) => r.propertyId === propertyId) : undefined;
    const orgRule = rules.find((r) => r.propertyId === null);
    if (propRule) return propRule;
    if (orgRule) return orgRule;

    return tx.expenseApprovalRule.create({
      data: {
        organizationId,
        propertyId: null,
        ruleName: 'Default Expense Approval Policy',
        singleLevelMaxAmount: new Prisma.Decimal('5000.00'),
        multiLevelThresholdAmount: new Prisma.Decimal('15000.00'),
        enforceSegregationOfDuties: true,
        managerApprovalEnabled: true,
        isActive: true,
      },
    });
  }

  private mapVendor(
    row: {
      id: string;
      organizationId: string;
      vendorCode: string;
      vendorName: string;
      businessName: string | null;
      contactPerson: string | null;
      phoneNumber: string;
      email: string | null;
      address: string | null;
      gstin: string | null;
      vendorCategory: string;
      paymentDetails: Prisma.JsonValue;
      notes: string | null;
      status: string;
      createdAt: Date;
      updatedAt: Date;
      expenses?: readonly {
        amount: Prisma.Decimal;
        paidAmount: Prisma.Decimal;
        balanceDue: Prisma.Decimal;
        status: string;
      }[];
    },
    canViewPaymentDetails: boolean,
  ): VendorData {
    let billed = 0;
    let paid = 0;
    let due = 0;
    let count = 0;
    if (row.expenses) {
      for (const e of row.expenses) {
        if (e.status === 'cancelled' || e.status === 'rejected') continue;
        count += 1;
        billed += toPaise(e.amount);
        paid += toPaise(e.paidAmount);
        due += toPaise(e.balanceDue);
      }
    }

    return {
      id: row.id,
      organizationId: row.organizationId,
      vendorCode: row.vendorCode,
      vendorName: row.vendorName,
      businessName: row.businessName,
      contactPerson: row.contactPerson,
      phoneNumber: row.phoneNumber,
      email: row.email,
      address: row.address,
      gstin: row.gstin,
      vendorCategory: row.vendorCategory,
      paymentDetails: canViewPaymentDetails
        ? ((row.paymentDetails as VendorPaymentDetails) ?? {})
        : null,
      paymentDetailsMasked: !canViewPaymentDetails,
      notes: row.notes,
      status: row.status as VendorStatus,
      totalBilled: fromPaise(billed),
      totalPaid: fromPaise(paid),
      outstandingPayable: fromPaise(due),
      expenseCount: count,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private mapExpenseRow(row: {
    id: string;
    organizationId: string;
    propertyId: string | null;
    categoryId: string;
    subcategoryId: string | null;
    vendorId: string | null;
    expenseCode: string;
    recurringExpenseId: string | null;
    title: string;
    description: string | null;
    expenseType: string;
    currency: string;
    amount: Prisma.Decimal;
    paidAmount: Prisma.Decimal;
    balanceDue: Prisma.Decimal;
    paymentMethod: string | null;
    expenseDate: Date;
    dueDate: Date | null;
    status: string;
    approvalStage: string;
    referenceNumber: string | null;
    billingPeriodKey: string | null;
    utilityProvider: string | null;
    utilityMeterId: string | null;
    notes: string | null;
    isArchived: boolean;
    createdByUserId: string | null;
    approvedAt: Date | null;
    rejectedAt: Date | null;
    rejectionReason: string | null;
    createdAt: Date;
    updatedAt: Date;
    property?: { propertyName: string } | null;
    category: { categoryKey: string; displayName: string };
    subcategory?: { displayName: string } | null;
    vendor?: { vendorName: string } | null;
    createdByUser?: { fullName: string } | null;
    approvedByUser?: { fullName: string } | null;
    rejectedByUser?: { fullName: string } | null;
  }): ExpenseData {
    return {
      id: row.id,
      organizationId: row.organizationId,
      propertyId: row.propertyId,
      propertyName: row.property?.propertyName ?? null,
      categoryId: row.categoryId,
      categoryKey: row.category.categoryKey,
      categoryName: row.category.displayName,
      subcategoryId: row.subcategoryId,
      subcategoryName: row.subcategory?.displayName ?? null,
      vendorId: row.vendorId,
      vendorName: row.vendor?.vendorName ?? null,
      expenseCode: row.expenseCode,
      recurringExpenseId: row.recurringExpenseId,
      title: row.title,
      description: row.description,
      expenseType: row.expenseType as ExpenseType,
      currency: row.currency,
      amount: row.amount.toFixed(2),
      paidAmount: row.paidAmount.toFixed(2),
      balanceDue: row.balanceDue.toFixed(2),
      paymentMethod: (row.paymentMethod as PaymentMethod | null) ?? null,
      expenseDate: isoDateOnly(row.expenseDate),
      dueDate: row.dueDate ? isoDateOnly(row.dueDate) : null,
      status: row.status as ExpenseStatus,
      approvalStage: row.approvalStage as ExpenseApprovalStage,
      referenceNumber: row.referenceNumber,
      billingPeriodKey: row.billingPeriodKey,
      utilityProvider: row.utilityProvider,
      utilityMeterId: row.utilityMeterId,
      notes: row.notes,
      isArchived: row.isArchived,
      createdByUserId: row.createdByUserId,
      createdByName: row.createdByUser?.fullName ?? null,
      approvedByName: row.approvedByUser?.fullName ?? null,
      approvedAt: row.approvedAt ? row.approvedAt.toISOString() : null,
      rejectedByName: row.rejectedByUser?.fullName ?? null,
      rejectedAt: row.rejectedAt ? row.rejectedAt.toISOString() : null,
      rejectionReason: row.rejectionReason,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private async fetchExpenseDetailInTx(
    tx: DbClient,
    organizationId: string,
    expenseId: string,
  ): Promise<ExpenseDetailData> {
    const row = await tx.expense.findFirst({
      where: { organizationId, id: expenseId },
      include: {
        property: { select: { propertyName: true } },
        category: { select: { categoryKey: true, displayName: true } },
        subcategory: { select: { displayName: true } },
        vendor: { select: { vendorName: true } },
        createdByUser: { select: { fullName: true } },
        approvedByUser: { select: { fullName: true } },
        rejectedByUser: { select: { fullName: true } },
        approvals: {
          orderBy: { decidedAt: 'asc' },
          include: { actorUser: { select: { fullName: true } } },
        },
        payments: {
          orderBy: { paymentDate: 'desc' },
          include: { paidByUser: { select: { fullName: true } } },
        },
        attachments: {
          where: { isArchived: false },
          orderBy: { createdAt: 'desc' },
          include: { uploadedByUser: { select: { fullName: true } } },
        },
        auditHistory: {
          orderBy: { createdAt: 'desc' },
          take: 25,
          include: { actorUser: { select: { fullName: true } } },
        },
      },
    });
    if (!row) {
      throw notFound('Expense record was not found in active organization');
    }

    const base = this.mapExpenseRow(row);
    const approvals: ExpenseApprovalData[] = row.approvals.map((a) => ({
      id: a.id,
      organizationId: a.organizationId,
      expenseId: a.expenseId,
      approvalLevel: a.approvalLevel,
      decision: a.decision as ExpenseApprovalData['decision'],
      comments: a.comments,
      actorName: a.actorUser?.fullName ?? null,
      decidedAt: a.decidedAt.toISOString(),
    }));
    const payments: ExpensePaymentData[] = row.payments.map((p) => ({
      id: p.id,
      organizationId: p.organizationId,
      expenseId: p.expenseId,
      propertyId: p.propertyId,
      vendorId: p.vendorId,
      paymentCode: p.paymentCode,
      paymentMethod: p.paymentMethod as PaymentMethod,
      currency: p.currency,
      amount: p.amount.toFixed(2),
      paymentDate: p.paymentDate.toISOString(),
      referenceNumber: p.referenceNumber,
      status: p.status as ExpensePaymentData['status'],
      reversalReason: p.reversalReason,
      notes: p.notes,
      paidByName: p.paidByUser?.fullName ?? null,
      createdAt: p.createdAt.toISOString(),
    }));
    const attachments: ExpenseAttachmentData[] = row.attachments.map((att) => ({
      id: att.id,
      organizationId: att.organizationId,
      expenseId: att.expenseId,
      attachmentType: att.attachmentType as ExpenseAttachmentType,
      fileName: att.fileName,
      mimeType: att.mimeType,
      sizeBytes: att.sizeBytes,
      isArchived: att.isArchived,
      uploadedByName: att.uploadedByUser?.fullName ?? null,
      createdAt: att.createdAt.toISOString(),
    }));
    const auditHistory: ExpenseAuditItem[] = row.auditHistory.map((h) => ({
      id: h.id,
      organizationId: h.organizationId,
      expenseId: h.expenseId,
      entityType: h.entityType,
      entityId: h.entityId,
      action: h.action,
      previousState: (h.previousState as Record<string, unknown>) ?? {},
      newState: (h.newState as Record<string, unknown>) ?? {},
      actorName: h.actorUser?.fullName ?? null,
      createdAt: h.createdAt.toISOString(),
    }));

    return {
      ...base,
      approvals,
      payments,
      attachments,
      auditHistory,
    };
  }

  // ===========================================================================
  // 1. Expense Categories & Subcategories
  // ===========================================================================

  async listCategories(
    actorUserId: string,
    organizationId: string,
    includeInactive = false,
  ): Promise<{ categories: ExpenseCategoryData[] }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, [
          'expenses.view',
          'expenses.create',
          'expenses.categories.manage',
          'expenses.manage',
          'maintenance.manage',
        ]);

        const rows = await tx.expenseCategory.findMany({
          where: {
            OR: [{ organizationId: null }, { organizationId }],
            ...(includeInactive ? {} : { isActive: true }),
          },
          include: { parentCategory: { select: { displayName: true } } },
          orderBy: [{ isSystem: 'desc' }, { displayName: 'asc' }],
        });

        const canSeeAllCategories =
          ctx.permissions.includes('expenses.categories.manage') ||
          ctx.permissions.includes('expenses.manage');

        const filtered = canSeeAllCategories
          ? rows
          : rows.filter(
              (c) => c.allowedRoleNames.length === 0 || c.allowedRoleNames.includes(ctx.roleName),
            );

        return {
          categories: filtered.map((c) => ({
            id: c.id,
            organizationId: c.organizationId,
            parentCategoryId: c.parentCategoryId,
            parentCategoryName: c.parentCategory?.displayName ?? null,
            categoryKey: c.categoryKey,
            displayName: c.displayName,
            description: c.description,
            expenseDomain: c.expenseDomain as ExpenseDomain,
            isSystem: c.isSystem,
            isActive: c.isActive,
            allowedRoleNames: c.allowedRoleNames,
            createdAt: c.createdAt.toISOString(),
            updatedAt: c.updatedAt.toISOString(),
          })),
        };
      },
    );
  }

  async createCategory(
    actorUserId: string,
    organizationId: string,
    input: CreateExpenseCategoryInput,
    meta: RequestMetadata,
  ): Promise<ExpenseCategoryData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['expenses.categories.manage', 'expenses.manage']);

        if (input.parentCategoryId) {
          const parent = await tx.expenseCategory.findFirst({
            where: {
              id: input.parentCategoryId,
              OR: [{ organizationId: null }, { organizationId }],
            },
          });
          if (!parent) throw notFound('Parent expense category was not found');
        }

        const existingKey = await tx.expenseCategory.findFirst({
          where: {
            organizationId,
            categoryKey: input.categoryKey.trim().toLowerCase(),
          },
        });
        if (existingKey) {
          throw conflict('CATEGORY_EXISTS', `Category key "${input.categoryKey}" already exists`);
        }

        const created = await tx.expenseCategory.create({
          data: {
            organizationId,
            parentCategoryId: input.parentCategoryId ?? null,
            categoryKey: input.categoryKey.trim().toLowerCase(),
            displayName: input.displayName.trim(),
            description: input.description ?? null,
            expenseDomain: input.expenseDomain ?? 'operating',
            isSystem: false,
            isActive: true,
            allowedRoleNames: input.allowedRoleNames ? [...input.allowedRoleNames] : [],
          },
          include: { parentCategory: { select: { displayName: true } } },
        });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'EXPENSE_CATEGORY_CREATED',
          targetType: 'expense_category',
          targetId: created.id,
          metadata: { categoryKey: created.categoryKey, displayName: created.displayName },
          ipAddress: meta.ipAddress,
        });

        return {
          id: created.id,
          organizationId: created.organizationId,
          parentCategoryId: created.parentCategoryId,
          parentCategoryName: created.parentCategory?.displayName ?? null,
          categoryKey: created.categoryKey,
          displayName: created.displayName,
          description: created.description,
          expenseDomain: created.expenseDomain as ExpenseDomain,
          isSystem: created.isSystem,
          isActive: created.isActive,
          allowedRoleNames: created.allowedRoleNames,
          createdAt: created.createdAt.toISOString(),
          updatedAt: created.updatedAt.toISOString(),
        };
      },
    );
  }

  async updateCategory(
    actorUserId: string,
    organizationId: string,
    categoryId: string,
    input: UpdateExpenseCategoryInput,
    meta: RequestMetadata,
  ): Promise<ExpenseCategoryData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['expenses.categories.manage', 'expenses.manage']);

        const cat = await tx.expenseCategory.findFirst({
          where: { id: categoryId, organizationId },
        });
        if (!cat) {
          throw notFound('Custom organization expense category was not found');
        }

        const updated = await tx.expenseCategory.update({
          where: { id: cat.id },
          data: {
            ...(input.displayName !== undefined ? { displayName: input.displayName.trim() } : {}),
            ...(input.description !== undefined ? { description: input.description } : {}),
            ...(input.expenseDomain !== undefined ? { expenseDomain: input.expenseDomain } : {}),
            ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
            ...(input.allowedRoleNames !== undefined
              ? { allowedRoleNames: [...input.allowedRoleNames] }
              : {}),
          },
          include: { parentCategory: { select: { displayName: true } } },
        });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'EXPENSE_CATEGORY_UPDATED',
          targetType: 'expense_category',
          targetId: updated.id,
          metadata: { categoryKey: updated.categoryKey, isActive: updated.isActive },
          ipAddress: meta.ipAddress,
        });

        return {
          id: updated.id,
          organizationId: updated.organizationId,
          parentCategoryId: updated.parentCategoryId,
          parentCategoryName: updated.parentCategory?.displayName ?? null,
          categoryKey: updated.categoryKey,
          displayName: updated.displayName,
          description: updated.description,
          expenseDomain: updated.expenseDomain as ExpenseDomain,
          isSystem: updated.isSystem,
          isActive: updated.isActive,
          allowedRoleNames: updated.allowedRoleNames,
          createdAt: updated.createdAt.toISOString(),
          updatedAt: updated.updatedAt.toISOString(),
        };
      },
    );
  }

  // ===========================================================================
  // 2. Vendors Management
  // ===========================================================================

  async listVendors(
    actorUserId: string,
    organizationId: string,
    query: { status?: VendorStatus; search?: string },
  ): Promise<{ vendors: VendorData[] }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, [
          'expenses.view',
          'vendors.manage',
          'maintenance.manage',
          'expenses.manage',
        ]);
        const canViewPayDetails =
          ctx.permissions.includes('vendors.payment_details.view') ||
          ctx.permissions.includes('expenses.manage');

        const rows = await tx.vendor.findMany({
          where: {
            organizationId,
            ...(query.status ? { status: query.status } : {}),
            ...(query.search
              ? {
                  OR: [
                    { vendorName: { contains: query.search, mode: 'insensitive' } },
                    { businessName: { contains: query.search, mode: 'insensitive' } },
                    { vendorCode: { contains: query.search, mode: 'insensitive' } },
                    { phoneNumber: { contains: query.search, mode: 'insensitive' } },
                  ],
                }
              : {}),
          },
          include: {
            expenses: {
              select: { amount: true, paidAmount: true, balanceDue: true, status: true },
            },
          },
          orderBy: { createdAt: 'desc' },
        });

        return { vendors: rows.map((r) => this.mapVendor(r, canViewPayDetails)) };
      },
    );
  }

  async getVendor(
    actorUserId: string,
    organizationId: string,
    vendorId: string,
  ): Promise<VendorData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, [
          'expenses.view',
          'vendors.manage',
          'maintenance.manage',
          'expenses.manage',
        ]);
        const canViewPayDetails =
          ctx.permissions.includes('vendors.payment_details.view') ||
          ctx.permissions.includes('expenses.manage');

        const row = await tx.vendor.findFirst({
          where: { organizationId, id: vendorId },
          include: {
            expenses: {
              select: { amount: true, paidAmount: true, balanceDue: true, status: true },
            },
          },
        });
        if (!row) throw notFound('Vendor was not found in active organization');
        return this.mapVendor(row, canViewPayDetails);
      },
    );
  }

  async createVendor(
    actorUserId: string,
    organizationId: string,
    input: CreateVendorInput,
    meta: RequestMetadata,
  ): Promise<VendorData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['vendors.manage', 'expenses.manage']);
        const canViewPayDetails =
          ctx.permissions.includes('vendors.payment_details.view') ||
          ctx.permissions.includes('expenses.manage');

        const vendorCode = await this.nextSequenceCode(
          tx,
          'vendors',
          'vendor_code',
          'VND',
          organizationId,
        );
        const created = await tx.vendor.create({
          data: {
            organizationId,
            vendorCode,
            vendorName: input.vendorName.trim(),
            businessName: input.businessName ?? null,
            contactPerson: input.contactPerson ?? null,
            phoneNumber: input.phoneNumber.trim(),
            email: input.email ? input.email.trim() : null,
            address: input.address ?? null,
            gstin: input.gstin ?? null,
            vendorCategory: input.vendorCategory ?? 'general',
            paymentDetails: (input.paymentDetails ?? {}) as Prisma.InputJsonValue,
            notes: input.notes ?? null,
            status: 'active',
            createdByUserId: actorUserId,
          },
        });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'VENDOR_CREATED',
          targetType: 'vendor',
          targetId: created.id,
          metadata: { vendorCode: created.vendorCode, vendorName: created.vendorName },
          ipAddress: meta.ipAddress,
        });

        return this.mapVendor(created, canViewPayDetails);
      },
    );
  }

  async updateVendor(
    actorUserId: string,
    organizationId: string,
    vendorId: string,
    input: UpdateVendorInput,
    meta: RequestMetadata,
  ): Promise<VendorData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['vendors.manage', 'expenses.manage']);
        const canViewPayDetails =
          ctx.permissions.includes('vendors.payment_details.view') ||
          ctx.permissions.includes('expenses.manage');

        const existing = await tx.vendor.findFirst({ where: { organizationId, id: vendorId } });
        if (!existing) throw notFound('Vendor was not found in active organization');

        if (input.paymentDetails !== undefined && !canViewPayDetails) {
          throw forbidden('Updating vendor payment details requires vendors.payment_details.view');
        }

        const updated = await tx.vendor.update({
          where: { id: existing.id },
          data: {
            ...(input.vendorName !== undefined ? { vendorName: input.vendorName.trim() } : {}),
            ...(input.businessName !== undefined ? { businessName: input.businessName } : {}),
            ...(input.contactPerson !== undefined ? { contactPerson: input.contactPerson } : {}),
            ...(input.phoneNumber !== undefined ? { phoneNumber: input.phoneNumber.trim() } : {}),
            ...(input.email !== undefined
              ? { email: input.email ? input.email.trim() : null }
              : {}),
            ...(input.address !== undefined ? { address: input.address } : {}),
            ...(input.gstin !== undefined ? { gstin: input.gstin } : {}),
            ...(input.vendorCategory !== undefined ? { vendorCategory: input.vendorCategory } : {}),
            ...(input.paymentDetails !== undefined
              ? { paymentDetails: input.paymentDetails as Prisma.InputJsonValue }
              : {}),
            ...(input.notes !== undefined ? { notes: input.notes } : {}),
            ...(input.status !== undefined ? { status: input.status } : {}),
          },
          include: {
            expenses: {
              select: { amount: true, paidAmount: true, balanceDue: true, status: true },
            },
          },
        });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'VENDOR_UPDATED',
          targetType: 'vendor',
          targetId: updated.id,
          metadata: { vendorCode: updated.vendorCode, status: updated.status },
          ipAddress: meta.ipAddress,
        });

        return this.mapVendor(updated, canViewPayDetails);
      },
    );
  }

  async getVendorExpenses(
    actorUserId: string,
    organizationId: string,
    vendorId: string,
  ): Promise<{ vendor: VendorData; expenses: ExpenseData[] }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, [
          'expenses.view',
          'vendors.manage',
          'expenses.manage',
        ]);
        const canViewPayDetails =
          ctx.permissions.includes('vendors.payment_details.view') ||
          ctx.permissions.includes('expenses.manage');

        const vendorRow = await tx.vendor.findFirst({
          where: { organizationId, id: vendorId },
          include: {
            expenses: {
              select: { amount: true, paidAmount: true, balanceDue: true, status: true },
            },
          },
        });
        if (!vendorRow) throw notFound('Vendor was not found in active organization');

        const expenses = await tx.expense.findMany({
          where: { organizationId, vendorId },
          include: {
            property: { select: { propertyName: true } },
            category: { select: { categoryKey: true, displayName: true } },
            subcategory: { select: { displayName: true } },
            vendor: { select: { vendorName: true } },
            createdByUser: { select: { fullName: true } },
            approvedByUser: { select: { fullName: true } },
            rejectedByUser: { select: { fullName: true } },
          },
          orderBy: { expenseDate: 'desc' },
        });

        return {
          vendor: this.mapVendor(vendorRow, canViewPayDetails),
          expenses: expenses.map((e) => this.mapExpenseRow(e)),
        };
      },
    );
  }

  async exportVendorsCsv(actorUserId: string, organizationId: string): Promise<string> {
    const { vendors } = await withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['accounting.reports.export', 'vendors.manage']);
        const rows = await tx.vendor.findMany({
          where: { organizationId },
          include: {
            expenses: {
              select: { amount: true, paidAmount: true, balanceDue: true, status: true },
            },
          },
          orderBy: { vendorName: 'asc' },
        });
        return { vendors: rows.map((r) => this.mapVendor(r, false)) };
      },
    );
    return buildVendorsCsv(vendors);
  }

  // ===========================================================================
  // 3. Approval Rules & Expense Lifecycle (Create, Edit, Approve, Reject, Pay)
  // ===========================================================================

  async getApprovalRule(
    actorUserId: string,
    organizationId: string,
    propertyId?: string,
  ): Promise<ExpenseApprovalRuleData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['expenses.view', 'expenses.manage']);
        const r = await this.resolveEffectiveApprovalRule(tx, organizationId, propertyId);
        return {
          id: r.id,
          organizationId: r.organizationId,
          propertyId: r.propertyId,
          ruleName: r.ruleName,
          singleLevelMaxAmount: r.singleLevelMaxAmount.toFixed(2),
          multiLevelThresholdAmount: r.multiLevelThresholdAmount.toFixed(2),
          enforceSegregationOfDuties: r.enforceSegregationOfDuties,
          managerApprovalEnabled: r.managerApprovalEnabled,
          isActive: r.isActive,
          updatedAt: r.updatedAt.toISOString(),
        };
      },
    );
  }

  async upsertApprovalRule(
    actorUserId: string,
    organizationId: string,
    input: UpsertExpenseApprovalRuleInput,
    meta: RequestMetadata,
  ): Promise<ExpenseApprovalRuleData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['expenses.categories.manage', 'expenses.manage']);

        if (input.propertyId) {
          const prop = await tx.property.findFirst({
            where: { organizationId, id: input.propertyId },
          });
          if (!prop) throw notFound('Property was not found in active organization');
        }

        const existing = await tx.expenseApprovalRule.findFirst({
          where: { organizationId, propertyId: input.propertyId ?? null },
        });
        const data = {
          ruleName: input.ruleName.trim(),
          singleLevelMaxAmount: new Prisma.Decimal(fromPaise(toPaise(input.singleLevelMaxAmount))),
          multiLevelThresholdAmount: new Prisma.Decimal(
            fromPaise(toPaise(input.multiLevelThresholdAmount)),
          ),
          enforceSegregationOfDuties: input.enforceSegregationOfDuties ?? true,
          managerApprovalEnabled: input.managerApprovalEnabled ?? true,
          isActive: input.isActive ?? true,
          updatedByUserId: actorUserId,
        };
        const saved = existing
          ? await tx.expenseApprovalRule.update({ where: { id: existing.id }, data })
          : await tx.expenseApprovalRule.create({
              data: { organizationId, propertyId: input.propertyId ?? null, ...data },
            });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'EXPENSE_APPROVAL_RULE_SAVED',
          targetType: 'expense_approval_rule',
          targetId: saved.id,
          metadata: {
            enforceSegregationOfDuties: saved.enforceSegregationOfDuties,
            multiLevelThresholdAmount: saved.multiLevelThresholdAmount.toFixed(2),
          },
          ipAddress: meta.ipAddress,
        });

        return {
          id: saved.id,
          organizationId: saved.organizationId,
          propertyId: saved.propertyId,
          ruleName: saved.ruleName,
          singleLevelMaxAmount: saved.singleLevelMaxAmount.toFixed(2),
          multiLevelThresholdAmount: saved.multiLevelThresholdAmount.toFixed(2),
          enforceSegregationOfDuties: saved.enforceSegregationOfDuties,
          managerApprovalEnabled: saved.managerApprovalEnabled,
          isActive: saved.isActive,
          updatedAt: saved.updatedAt.toISOString(),
        };
      },
    );
  }

  async createExpense(
    actorUserId: string,
    organizationId: string,
    input: CreateExpenseInput,
    meta: RequestMetadata,
  ): Promise<ExpenseDetailData> {
    const amountPaise = toPaise(input.amount);
    if (amountPaise <= 0) throw badRequest('Expense amount must be greater than zero');

    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['expenses.create', 'expenses.manage']);

        if (input.idempotencyKey) {
          const existingIdemp = await tx.expense.findFirst({
            where: { organizationId, idempotencyKey: input.idempotencyKey },
            select: { id: true },
          });
          if (existingIdemp) {
            return this.fetchExpenseDetailInTx(tx, organizationId, existingIdemp.id);
          }
        }

        if (input.propertyId) {
          const prop = await tx.property.findFirst({
            where: { organizationId, id: input.propertyId },
          });
          if (!prop) throw notFound('Target property was not found in active organization');
        }

        const cat = await tx.expenseCategory.findFirst({
          where: {
            id: input.categoryId,
            OR: [{ organizationId: null }, { organizationId }],
          },
        });
        if (!cat) throw notFound('Expense category was not found');
        this.assertCategoryAllowedForRole(cat, ctx.roleName, ctx.permissions);

        if (input.subcategoryId) {
          const sub = await tx.expenseCategory.findFirst({
            where: {
              id: input.subcategoryId,
              OR: [{ organizationId: null }, { organizationId }],
            },
          });
          if (!sub) throw notFound('Expense subcategory was not found');
          this.assertCategoryAllowedForRole(sub, ctx.roleName, ctx.permissions);
        }

        if (input.vendorId) {
          const vendor = await tx.vendor.findFirst({
            where: { organizationId, id: input.vendorId },
          });
          if (!vendor) throw notFound('Vendor was not found in active organization');
        }

        if (input.utilityMeterId) {
          const meter = await tx.utilityMeter.findFirst({
            where: { organizationId, id: input.utilityMeterId },
          });
          if (!meter) throw notFound('Utility meter was not found in active organization');
        }

        const rule = await this.resolveEffectiveApprovalRule(tx, organizationId, input.propertyId);
        const submitForApproval = input.submitForApproval ?? true;

        let initialStatus: ExpenseStatus = submitForApproval ? 'pending_approval' : 'draft';
        let approvalStage: ExpenseApprovalStage = submitForApproval ? 'pending_l1' : 'none';
        let paidPaise = 0;

        if (input.markPaidImmediately) {
          assertAnyPermission(ctx.permissions, ['expenses.approve', 'expenses.manage']);
          assertAnyPermission(ctx.permissions, ['expenses.mark_paid', 'expenses.manage']);
          if (rule.enforceSegregationOfDuties) {
            throw forbidden(
              'Segregation of duties requires an independent approver before marking an expense paid',
            );
          }
          paidPaise = input.paidAmount ? toPaise(input.paidAmount) : amountPaise;
          if (paidPaise <= 0 || paidPaise > amountPaise) {
            throw badRequest('Initial paidAmount must be between 0.01 and full expense amount');
          }
          approvalStage = 'approved';
          initialStatus = paidPaise === amountPaise ? 'paid' : 'partially_paid';
        }

        const balanceDuePaise = amountPaise - paidPaise;
        const expenseCode = await this.nextSequenceCode(
          tx,
          'expenses',
          'expense_code',
          'EXP',
          organizationId,
        );

        const created = await tx.expense.create({
          data: {
            organizationId,
            propertyId: input.propertyId ?? null,
            categoryId: cat.id,
            subcategoryId: input.subcategoryId ?? null,
            vendorId: input.vendorId ?? null,
            expenseCode,
            idempotencyKey: input.idempotencyKey ?? null,
            title: input.title.trim(),
            description: input.description ?? null,
            expenseType: input.expenseType ?? 'operating',
            currency: 'INR',
            amount: new Prisma.Decimal(fromPaise(amountPaise)),
            paidAmount: new Prisma.Decimal(fromPaise(paidPaise)),
            balanceDue: new Prisma.Decimal(fromPaise(balanceDuePaise)),
            paymentMethod: input.paymentMethod ?? null,
            expenseDate: new Date(`${input.expenseDate}T00:00:00.000Z`),
            dueDate: input.dueDate ? new Date(`${input.dueDate}T00:00:00.000Z`) : null,
            status: initialStatus,
            approvalStage,
            referenceNumber: input.referenceNumber ?? null,
            billingPeriodKey: input.billingPeriodKey ?? null,
            utilityProvider: input.utilityProvider ?? null,
            utilityMeterId: input.utilityMeterId ?? null,
            notes: input.notes ?? null,
            createdByUserId: actorUserId,
            ...(input.markPaidImmediately
              ? { approvedByUserId: actorUserId, approvedAt: new Date() }
              : {}),
          },
        });

        if (paidPaise > 0) {
          const payCode = await this.nextSequenceCode(
            tx,
            'expense_payments',
            'payment_code',
            'EPAY',
            organizationId,
          );
          await tx.expensePayment.create({
            data: {
              organizationId,
              expenseId: created.id,
              propertyId: created.propertyId,
              vendorId: created.vendorId,
              paymentCode: payCode,
              paymentMethod: input.paymentMethod ?? 'bank_transfer',
              currency: 'INR',
              amount: new Prisma.Decimal(fromPaise(paidPaise)),
              paymentDate: new Date(),
              referenceNumber: input.referenceNumber ?? null,
              notes: 'Direct settlement at expense creation',
              paidByUserId: actorUserId,
            },
          });
        }

        await this.recordExpenseAudit(tx, {
          organizationId,
          expenseId: created.id,
          entityType: 'expense',
          entityId: created.id,
          action: 'EXPENSE_CREATED',
          newState: {
            expenseCode: created.expenseCode,
            status: created.status,
            amount: created.amount.toFixed(2),
          },
          actorUserId,
        });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'EXPENSE_CREATED',
          targetType: 'expense',
          targetId: created.id,
          metadata: {
            expenseCode: created.expenseCode,
            amount: created.amount.toFixed(2),
            status: created.status,
          },
          ipAddress: meta.ipAddress,
        });

        return this.fetchExpenseDetailInTx(tx, organizationId, created.id);
      },
    );
  }

  async listExpenses(
    actorUserId: string,
    organizationId: string,
    query: {
      propertyId?: string;
      categoryId?: string;
      vendorId?: string;
      expenseType?: ExpenseType;
      status?: ExpenseStatus;
      fromDate?: string;
      toDate?: string;
      includeArchived: boolean;
      search?: string;
      sortBy: 'expenseDate' | 'amount' | 'createdAt';
      sortOrder: 'asc' | 'desc';
      page: number;
      limit: number;
    },
  ): Promise<{
    items: ExpenseData[];
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['expenses.view', 'expenses.manage']);

        const where: Prisma.ExpenseWhereInput = {
          organizationId,
          ...(query.includeArchived ? {} : { isArchived: false }),
          ...(query.propertyId ? { propertyId: query.propertyId } : {}),
          ...(query.categoryId ? { categoryId: query.categoryId } : {}),
          ...(query.vendorId ? { vendorId: query.vendorId } : {}),
          ...(query.expenseType ? { expenseType: query.expenseType } : {}),
          ...(query.status ? { status: query.status } : {}),
          ...(!ctx.permissions.includes('salary_expenses.view')
            ? { expenseType: query.expenseType === 'salary' ? '__none__' : { not: 'salary' } }
            : {}),
          ...(query.fromDate || query.toDate
            ? {
                expenseDate: {
                  ...(query.fromDate ? { gte: new Date(`${query.fromDate}T00:00:00.000Z`) } : {}),
                  ...(query.toDate ? { lte: new Date(`${query.toDate}T00:00:00.000Z`) } : {}),
                },
              }
            : {}),
          ...(query.search
            ? {
                OR: [
                  { expenseCode: { contains: query.search, mode: 'insensitive' } },
                  { title: { contains: query.search, mode: 'insensitive' } },
                  { referenceNumber: { contains: query.search, mode: 'insensitive' } },
                  { vendor: { vendorName: { contains: query.search, mode: 'insensitive' } } },
                ],
              }
            : {}),
        };

        const skip = (query.page - 1) * query.limit;
        const orderBy: Prisma.ExpenseOrderByWithRelationInput =
          query.sortBy === 'amount'
            ? { amount: query.sortOrder }
            : query.sortBy === 'createdAt'
              ? { createdAt: query.sortOrder }
              : { expenseDate: query.sortOrder };

        const [total, rows] = await Promise.all([
          tx.expense.count({ where }),
          tx.expense.findMany({
            where,
            skip,
            take: query.limit,
            orderBy,
            include: {
              property: { select: { propertyName: true } },
              category: { select: { categoryKey: true, displayName: true } },
              subcategory: { select: { displayName: true } },
              vendor: { select: { vendorName: true } },
              createdByUser: { select: { fullName: true } },
              approvedByUser: { select: { fullName: true } },
              rejectedByUser: { select: { fullName: true } },
            },
          }),
        ]);

        return {
          items: rows.map((r) => this.mapExpenseRow(r)),
          page: query.page,
          limit: query.limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / query.limit)),
        };
      },
    );
  }

  async getExpenseDetails(
    actorUserId: string,
    organizationId: string,
    expenseId: string,
  ): Promise<ExpenseDetailData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['expenses.view', 'expenses.manage']);
        const detail = await this.fetchExpenseDetailInTx(tx, organizationId, expenseId);
        if (detail.expenseType === 'salary' && !ctx.permissions.includes('salary_expenses.view')) {
          throw forbidden('Viewing staff salary expense details requires salary_expenses.view');
        }
        return detail;
      },
    );
  }

  async updateExpense(
    actorUserId: string,
    organizationId: string,
    expenseId: string,
    input: UpdateExpenseInput,
    meta: RequestMetadata,
  ): Promise<ExpenseDetailData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['expenses.update', 'expenses.manage']);

        const existing = await tx.expense.findFirst({ where: { organizationId, id: expenseId } });
        if (!existing) throw notFound('Expense was not found in active organization');
        if (
          existing.status === 'paid' ||
          existing.status === 'partially_paid' ||
          existing.status === 'archived'
        ) {
          throw conflict(
            'EXPENSE_FINALIZED',
            `Cannot directly edit an expense in "${existing.status}" status`,
          );
        }

        const nextAmountPaise =
          input.amount !== undefined ? toPaise(input.amount) : toPaise(existing.amount);
        const submitStatus =
          input.submitForApproval === true && existing.status === 'draft'
            ? { status: 'pending_approval', approvalStage: 'pending_l1' }
            : {};

        await tx.expense.update({
          where: { id: existing.id },
          data: {
            ...(input.propertyId !== undefined ? { propertyId: input.propertyId } : {}),
            ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
            ...(input.subcategoryId !== undefined ? { subcategoryId: input.subcategoryId } : {}),
            ...(input.vendorId !== undefined ? { vendorId: input.vendorId } : {}),
            ...(input.title !== undefined ? { title: input.title.trim() } : {}),
            ...(input.description !== undefined ? { description: input.description } : {}),
            ...(input.expenseType !== undefined ? { expenseType: input.expenseType } : {}),
            ...(input.amount !== undefined
              ? {
                  amount: new Prisma.Decimal(fromPaise(nextAmountPaise)),
                  balanceDue: new Prisma.Decimal(fromPaise(nextAmountPaise)),
                }
              : {}),
            ...(input.expenseDate !== undefined
              ? { expenseDate: new Date(`${input.expenseDate}T00:00:00.000Z`) }
              : {}),
            ...(input.dueDate !== undefined
              ? { dueDate: input.dueDate ? new Date(`${input.dueDate}T00:00:00.000Z`) : null }
              : {}),
            ...(input.referenceNumber !== undefined
              ? { referenceNumber: input.referenceNumber }
              : {}),
            ...(input.billingPeriodKey !== undefined
              ? { billingPeriodKey: input.billingPeriodKey }
              : {}),
            ...(input.utilityProvider !== undefined
              ? { utilityProvider: input.utilityProvider }
              : {}),
            ...(input.utilityMeterId !== undefined ? { utilityMeterId: input.utilityMeterId } : {}),
            ...(input.notes !== undefined ? { notes: input.notes } : {}),
            ...submitStatus,
          },
        });

        await this.recordExpenseAudit(tx, {
          organizationId,
          expenseId: existing.id,
          entityType: 'expense',
          entityId: existing.id,
          action: 'EXPENSE_UPDATED',
          previousState: { title: existing.title, amount: existing.amount.toFixed(2) },
          newState: {
            title: input.title ?? existing.title,
            amount: fromPaise(nextAmountPaise),
          },
          actorUserId,
        });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'EXPENSE_UPDATED',
          targetType: 'expense',
          targetId: existing.id,
          metadata: { expenseCode: existing.expenseCode },
          ipAddress: meta.ipAddress,
        });

        return this.fetchExpenseDetailInTx(tx, organizationId, existing.id);
      },
    );
  }

  async deleteDraftExpense(
    actorUserId: string,
    organizationId: string,
    expenseId: string,
    meta: RequestMetadata,
  ): Promise<{ deleted: boolean }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['expenses.archive', 'expenses.manage']);

        const existing = await tx.expense.findFirst({
          where: { organizationId, id: expenseId },
          include: {
            _count: {
              select: { approvals: true, payments: true, attachments: true },
            },
          },
        });
        if (!existing) throw notFound('Expense was not found in active organization');
        if (
          existing.status !== 'draft' ||
          toPaise(existing.paidAmount) > 0 ||
          existing._count.approvals > 0 ||
          existing._count.payments > 0 ||
          existing._count.attachments > 0
        ) {
          throw conflict(
            'EXPENSE_FINALIZED',
            'Only empty draft expenses with zero approvals, attachments or payments can be deleted; finalized expenses must be archived',
          );
        }

        await tx.expenseAuditHistory.updateMany({
          where: { organizationId, expenseId: existing.id },
          data: { expenseId: null },
        });
        await this.recordExpenseAudit(tx, {
          organizationId,
          expenseId: null,
          entityType: 'expense',
          entityId: existing.id,
          action: 'DRAFT_EXPENSE_DELETED',
          previousState: { status: existing.status, expenseCode: existing.expenseCode },
          newState: { deleted: true },
          actorUserId,
        });
        await tx.expense.delete({ where: { id: existing.id } });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'DRAFT_EXPENSE_DELETED',
          targetType: 'expense',
          targetId: existing.id,
          metadata: { expenseCode: existing.expenseCode },
          ipAddress: meta.ipAddress,
        });

        return { deleted: true };
      },
    );
  }

  async approveExpense(
    actorUserId: string,
    organizationId: string,
    expenseId: string,
    input: ApproveExpenseInput,
    meta: RequestMetadata,
  ): Promise<ExpenseDetailData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['expenses.approve', 'expenses.manage']);

        const existing = await tx.expense.findFirst({ where: { organizationId, id: expenseId } });
        if (!existing) throw notFound('Expense was not found in active organization');
        if (existing.status !== 'pending_approval' && existing.status !== 'draft') {
          throw conflict(
            'EXPENSE_CONFLICT',
            `Cannot approve expense in "${existing.status}" status`,
          );
        }

        const rule = await this.resolveEffectiveApprovalRule(
          tx,
          organizationId,
          existing.propertyId,
        );
        if (rule.enforceSegregationOfDuties && existing.createdByUserId === actorUserId) {
          throw forbidden('Segregation of duties prevents approving your own submitted expense');
        }

        const amountPaise = toPaise(existing.amount);
        const singleMaxPaise = toPaise(rule.singleLevelMaxAmount);
        const multiThreshPaise = toPaise(rule.multiLevelThresholdAmount);
        const isSeniorApprover =
          ctx.roleName === 'BUSINESS_OWNER' ||
          ctx.roleName === 'SUPER_ADMIN' ||
          ctx.roleName === 'ACCOUNTANT';

        if (!isSeniorApprover && !rule.managerApprovalEnabled) {
          throw forbidden('Manager-level approval is disabled by organization policy');
        }
        if (!isSeniorApprover && amountPaise > multiThreshPaise) {
          // Records Level 1 approval and escalates to Level 2 Owner/Accountant review
          if (existing.approvalStage === 'pending_l2') {
            throw forbidden(
              'Level 2 approval above policy threshold requires Business Owner or Accountant',
            );
          }
          await tx.expenseApproval.create({
            data: {
              organizationId,
              expenseId: existing.id,
              approvalLevel: 1,
              decision: 'approved',
              comments: input.comments ?? 'Level 1 manager sign-off; escalated to Level 2',
              actorUserId,
            },
          });
          await tx.expense.update({
            where: { id: existing.id },
            data: { status: 'pending_approval', approvalStage: 'pending_l2' },
          });
          return this.fetchExpenseDetailInTx(tx, organizationId, existing.id);
        }

        const level =
          existing.approvalStage === 'pending_l2' || amountPaise > singleMaxPaise ? 2 : 1;
        await tx.expenseApproval.create({
          data: {
            organizationId,
            expenseId: existing.id,
            approvalLevel: level,
            decision: 'approved',
            comments: input.comments ?? null,
            actorUserId,
          },
        });

        await tx.expense.update({
          where: { id: existing.id },
          data: {
            status: 'approved',
            approvalStage: 'approved',
            approvedByUserId: actorUserId,
            approvedAt: new Date(),
          },
        });

        await this.recordExpenseAudit(tx, {
          organizationId,
          expenseId: existing.id,
          entityType: 'expense',
          entityId: existing.id,
          action: 'EXPENSE_APPROVED',
          previousState: { status: existing.status, approvalStage: existing.approvalStage },
          newState: { status: 'approved', approvalStage: 'approved', level },
          actorUserId,
        });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'EXPENSE_APPROVED',
          targetType: 'expense',
          targetId: existing.id,
          metadata: { expenseCode: existing.expenseCode, level },
          ipAddress: meta.ipAddress,
        });

        return this.fetchExpenseDetailInTx(tx, organizationId, existing.id);
      },
    );
  }

  async rejectExpense(
    actorUserId: string,
    organizationId: string,
    expenseId: string,
    input: RejectExpenseInput,
    meta: RequestMetadata,
  ): Promise<ExpenseDetailData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, [
          'expenses.reject',
          'expenses.approve',
          'expenses.manage',
        ]);

        const existing = await tx.expense.findFirst({ where: { organizationId, id: expenseId } });
        if (!existing) throw notFound('Expense was not found in active organization');
        if (existing.status !== 'pending_approval' && existing.status !== 'draft') {
          throw conflict(
            'EXPENSE_CONFLICT',
            `Cannot reject expense in "${existing.status}" status`,
          );
        }

        await tx.expenseApproval.create({
          data: {
            organizationId,
            expenseId: existing.id,
            approvalLevel: existing.approvalStage === 'pending_l2' ? 2 : 1,
            decision: 'rejected',
            comments: input.reason.trim(),
            actorUserId,
          },
        });

        await tx.expense.update({
          where: { id: existing.id },
          data: {
            status: 'rejected',
            approvalStage: 'rejected',
            rejectedByUserId: actorUserId,
            rejectedAt: new Date(),
            rejectionReason: input.reason.trim(),
          },
        });

        await this.recordExpenseAudit(tx, {
          organizationId,
          expenseId: existing.id,
          entityType: 'expense',
          entityId: existing.id,
          action: 'EXPENSE_REJECTED',
          previousState: { status: existing.status },
          newState: { status: 'rejected', reason: input.reason.trim() },
          actorUserId,
        });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'EXPENSE_REJECTED',
          targetType: 'expense',
          targetId: existing.id,
          metadata: { expenseCode: existing.expenseCode },
          ipAddress: meta.ipAddress,
        });

        return this.fetchExpenseDetailInTx(tx, organizationId, existing.id);
      },
    );
  }

  async markExpensePaid(
    actorUserId: string,
    organizationId: string,
    expenseId: string,
    input: MarkExpensePaidInput,
    meta: RequestMetadata,
  ): Promise<ExpenseDetailData> {
    const payPaise = toPaise(input.amount);
    if (payPaise <= 0) throw badRequest('Expense payment amount must be positive');

    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['expenses.mark_paid', 'expenses.manage']);

        await tx.$queryRawUnsafe(
          `SELECT id FROM public.expenses WHERE organization_id = $1::uuid AND id = $2::uuid FOR UPDATE`,
          organizationId,
          expenseId,
        );

        const existing = await tx.expense.findFirst({ where: { organizationId, id: expenseId } });
        if (!existing) throw notFound('Expense was not found in active organization');
        if (
          existing.status !== 'approved' &&
          existing.status !== 'partially_paid' &&
          existing.status !== 'overdue'
        ) {
          throw conflict(
            'EXPENSE_CONFLICT',
            `Expense must be approved before recording payment (current status: ${existing.status})`,
          );
        }

        const totalPaise = toPaise(existing.amount);
        const prevPaidPaise = toPaise(existing.paidAmount);
        const balanceDuePaise = toPaise(existing.balanceDue);

        if (payPaise > balanceDuePaise) {
          throw conflict(
            'EXPENSE_CONFLICT',
            `Payment INR ${fromPaise(payPaise)} exceeds remaining expense payable INR ${fromPaise(balanceDuePaise)}`,
          );
        }

        const newPaidPaise = prevPaidPaise + payPaise;
        const newBalancePaise = Math.max(0, totalPaise - newPaidPaise);
        const nextStatus: ExpenseStatus = newBalancePaise === 0 ? 'paid' : 'partially_paid';

        const paymentCode = await this.nextSequenceCode(
          tx,
          'expense_payments',
          'payment_code',
          'EPAY',
          organizationId,
        );
        const payTimestamp = input.paymentDate
          ? /^\d{4}-\d{2}-\d{2}$/.test(input.paymentDate)
            ? new Date(`${input.paymentDate}T12:00:00.000Z`)
            : new Date(input.paymentDate)
          : new Date();

        await tx.expensePayment.create({
          data: {
            organizationId,
            expenseId: existing.id,
            propertyId: existing.propertyId,
            vendorId: existing.vendorId,
            paymentCode,
            paymentMethod: input.paymentMethod,
            currency: existing.currency,
            amount: new Prisma.Decimal(fromPaise(payPaise)),
            paymentDate: payTimestamp,
            referenceNumber: input.referenceNumber ?? null,
            notes: input.notes ?? null,
            paidByUserId: actorUserId,
          },
        });

        await tx.expense.update({
          where: { id: existing.id },
          data: {
            paidAmount: new Prisma.Decimal(fromPaise(newPaidPaise)),
            balanceDue: new Prisma.Decimal(fromPaise(newBalancePaise)),
            paymentMethod: input.paymentMethod,
            status: nextStatus,
          },
        });

        if (existing.expenseType === 'salary') {
          await tx.staffSalaryExpense.updateMany({
            where: { organizationId, expenseId: existing.id },
            data: {
              paymentStatus: nextStatus === 'paid' ? 'paid' : 'partially_paid',
              paymentDate: payTimestamp,
              ...(input.referenceNumber ? { referenceNumber: input.referenceNumber } : {}),
            },
          });
        }

        await this.recordExpenseAudit(tx, {
          organizationId,
          expenseId: existing.id,
          entityType: 'expense_payment',
          entityId: existing.id,
          action: 'EXPENSE_PAYMENT_RECORDED',
          previousState: { paidAmount: existing.paidAmount.toFixed(2), status: existing.status },
          newState: {
            paymentCode,
            paidAmount: fromPaise(newPaidPaise),
            status: nextStatus,
          },
          actorUserId,
        });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'EXPENSE_PAYMENT_RECORDED',
          targetType: 'expense',
          targetId: existing.id,
          metadata: {
            expenseCode: existing.expenseCode,
            paymentCode,
            amountPaid: fromPaise(payPaise),
            status: nextStatus,
          },
          ipAddress: meta.ipAddress,
        });

        return this.fetchExpenseDetailInTx(tx, organizationId, existing.id);
      },
    );
  }

  async archiveExpense(
    actorUserId: string,
    organizationId: string,
    expenseId: string,
    meta: RequestMetadata,
  ): Promise<ExpenseDetailData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['expenses.archive', 'expenses.manage']);

        const existing = await tx.expense.findFirst({ where: { organizationId, id: expenseId } });
        if (!existing) throw notFound('Expense was not found in active organization');

        await tx.expense.update({
          where: { id: existing.id },
          data: { isArchived: true, archivedAt: new Date() },
        });

        await this.recordExpenseAudit(tx, {
          organizationId,
          expenseId: existing.id,
          entityType: 'expense',
          entityId: existing.id,
          action: 'EXPENSE_ARCHIVED',
          previousState: { isArchived: existing.isArchived },
          newState: { isArchived: true },
          actorUserId,
        });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'EXPENSE_ARCHIVED',
          targetType: 'expense',
          targetId: existing.id,
          metadata: { expenseCode: existing.expenseCode },
          ipAddress: meta.ipAddress,
        });

        return this.fetchExpenseDetailInTx(tx, organizationId, existing.id);
      },
    );
  }

  async exportExpenses(
    actorUserId: string,
    organizationId: string,
    query: {
      propertyId?: string;
      status?: ExpenseStatus;
      fromDate?: string;
      toDate?: string;
      format: 'csv' | 'pdf';
    },
  ): Promise<{ buffer: Buffer | string; contentType: string; filename: string }> {
    const { items, orgName } = await withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['accounting.reports.export', 'expenses.manage']);

        const [orgRow, rows] = await Promise.all([
          tx.organization.findUnique({ where: { id: organizationId }, select: { name: true } }),
          tx.expense.findMany({
            where: {
              organizationId,
              isArchived: false,
              ...(query.propertyId ? { propertyId: query.propertyId } : {}),
              ...(query.status ? { status: query.status } : {}),
              ...(query.fromDate || query.toDate
                ? {
                    expenseDate: {
                      ...(query.fromDate
                        ? { gte: new Date(`${query.fromDate}T00:00:00.000Z`) }
                        : {}),
                      ...(query.toDate ? { lte: new Date(`${query.toDate}T00:00:00.000Z`) } : {}),
                    },
                  }
                : {}),
            },
            include: {
              property: { select: { propertyName: true } },
              category: { select: { categoryKey: true, displayName: true } },
              subcategory: { select: { displayName: true } },
              vendor: { select: { vendorName: true } },
              createdByUser: { select: { fullName: true } },
              approvedByUser: { select: { fullName: true } },
              rejectedByUser: { select: { fullName: true } },
            },
            orderBy: { expenseDate: 'desc' },
          }),
        ]);

        return {
          orgName: orgRow?.name ?? 'Roomorah PG',
          items: rows.map((r) => this.mapExpenseRow(r)),
        };
      },
    );

    if (query.format === 'pdf') {
      return {
        buffer: buildExpensesPdf(orgName, items),
        contentType: 'application/pdf',
        filename: 'roomorah-expenses.pdf',
      };
    }
    return {
      buffer: buildExpensesCsv(items),
      contentType: 'text/csv; charset=utf-8',
      filename: 'roomorah-expenses.csv',
    };
  }

  // ===========================================================================
  // 4. Private Expense Attachments & Signed URLs
  // ===========================================================================

  async uploadAttachment(
    actorUserId: string,
    organizationId: string,
    expenseId: string,
    attachmentType: ExpenseAttachmentType,
    fileName: string,
    buffer: Buffer,
    declaredMimeType: string | undefined,
    meta: RequestMetadata,
  ): Promise<ExpenseAttachmentData> {
    const validated = validateTenantDocumentFile(buffer, declaredMimeType);
    const storagePath = buildExpenseAttachmentPath(organizationId, expenseId, validated.mimeType);

    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, [
          'expenses.update',
          'expenses.create',
          'maintenance.manage',
          'expenses.manage',
        ]);

        const expense = await tx.expense.findFirst({ where: { organizationId, id: expenseId } });
        if (!expense) throw notFound('Expense was not found in active organization');

        await this.storage.putObject(storagePath, buffer, validated.mimeType);
        const att = await tx.expenseAttachment.create({
          data: {
            organizationId,
            expenseId: expense.id,
            attachmentType,
            fileName: fileName.slice(0, 250) || 'attachment',
            mimeType: validated.mimeType,
            sizeBytes: validated.sizeBytes,
            storagePath,
            uploadedByUserId: actorUserId,
          },
          include: { uploadedByUser: { select: { fullName: true } } },
        });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'EXPENSE_ATTACHMENT_UPLOADED',
          targetType: 'expense_attachment',
          targetId: att.id,
          metadata: { expenseCode: expense.expenseCode, attachmentType },
          ipAddress: meta.ipAddress,
        });

        return {
          id: att.id,
          organizationId: att.organizationId,
          expenseId: att.expenseId,
          attachmentType: att.attachmentType as ExpenseAttachmentType,
          fileName: att.fileName,
          mimeType: att.mimeType,
          sizeBytes: att.sizeBytes,
          isArchived: att.isArchived,
          uploadedByName: att.uploadedByUser?.fullName ?? null,
          createdAt: att.createdAt.toISOString(),
        };
      },
    );
  }

  async createSignedAttachmentUrl(
    actorUserId: string,
    organizationId: string,
    expenseId: string,
    attachmentId: string,
    baseUrl: string,
  ): Promise<{ signedUrl: string; expiresInSeconds: number }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['expenses.view', 'expenses.manage']);

        const att = await tx.expenseAttachment.findFirst({
          where: { organizationId, expenseId, id: attachmentId, isArchived: false },
          select: { id: true },
        });
        if (!att) throw notFound('Expense attachment was not found in active organization');

        const expiresInSeconds = 300;
        const token = signAttachmentDownloadToken(
          {
            orgId: organizationId,
            expenseId,
            attachmentId,
            exp: Math.floor(Date.now() / 1000) + expiresInSeconds,
          },
          this.env.JWT_ACCESS_SECRET,
        );
        return {
          signedUrl: `${baseUrl}/api/v1/expenses/${expenseId}/attachments/${attachmentId}/download?token=${encodeURIComponent(token)}`,
          expiresInSeconds,
        };
      },
    );
  }

  async downloadAttachment(params: {
    expenseId: string;
    attachmentId: string;
    signedToken?: string;
    auth?: { userId: string; organizationId: string };
  }): Promise<{ data: Buffer; mimeType: string; filename: string }> {
    let orgId: string;
    if (params.signedToken) {
      const claims = verifyAttachmentDownloadToken(params.signedToken, this.env.JWT_ACCESS_SECRET);
      if (
        !claims ||
        claims.expenseId !== params.expenseId ||
        claims.attachmentId !== params.attachmentId
      ) {
        throw unauthorized('Invalid or expired signed attachment URL');
      }
      orgId = claims.orgId;
    } else if (params.auth) {
      orgId = params.auth.organizationId;
    } else {
      throw unauthorized('Authentication or signed URL token is required');
    }

    const row = await withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: params.auth?.userId ?? '', organizationId: orgId },
      async (tx) => {
        if (params.auth) {
          const ctx = await loadActiveMembershipContext(tx, params.auth.userId, orgId);
          assertAnyPermission(ctx.permissions, ['expenses.view', 'expenses.manage']);
        }
        const att = await tx.expenseAttachment.findFirst({
          where: {
            organizationId: orgId,
            expenseId: params.expenseId,
            id: params.attachmentId,
            isArchived: false,
          },
        });
        if (!att) throw notFound('Expense attachment was not found');
        assertExpenseAttachmentPath(orgId, att.storagePath);
        return att;
      },
    );

    const file = await this.storage.getObject(row.storagePath);
    if (!file) throw notFound('Stored attachment bytes were not found');
    return { data: file.data, mimeType: row.mimeType, filename: row.fileName };
  }

  // ===========================================================================
  // 5. Recurring Expenses & Scheduled Jobs
  // ===========================================================================

  async listRecurringExpenses(
    actorUserId: string,
    organizationId: string,
  ): Promise<{ recurringExpenses: RecurringExpenseData[] }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, [
          'expenses.view',
          'recurring_expenses.manage',
          'expenses.manage',
        ]);

        const rows = await tx.recurringExpense.findMany({
          where: { organizationId },
          include: {
            property: { select: { propertyName: true } },
            category: { select: { displayName: true } },
            vendor: { select: { vendorName: true } },
          },
          orderBy: { nextExecutionDate: 'asc' },
        });

        return {
          recurringExpenses: rows.map((r) => ({
            id: r.id,
            organizationId: r.organizationId,
            propertyId: r.propertyId,
            propertyName: r.property?.propertyName ?? null,
            categoryId: r.categoryId,
            categoryName: r.category.displayName,
            vendorId: r.vendorId,
            vendorName: r.vendor?.vendorName ?? null,
            scheduleCode: r.scheduleCode,
            title: r.title,
            description: r.description,
            expenseType: r.expenseType as ExpenseType,
            frequency: r.frequency as RecurringExpenseFrequency,
            customIntervalDays: r.customIntervalDays,
            expectedAmount: r.expectedAmount.toFixed(2),
            currency: r.currency,
            startDate: isoDateOnly(r.startDate),
            endDate: r.endDate ? isoDateOnly(r.endDate) : null,
            nextExecutionDate: isoDateOnly(r.nextExecutionDate),
            autoApprove: r.autoApprove,
            isActive: r.isActive,
            lastExecutedAt: r.lastExecutedAt ? r.lastExecutedAt.toISOString() : null,
            updatedAt: r.updatedAt.toISOString(),
          })),
        };
      },
    );
  }

  async createRecurringExpense(
    actorUserId: string,
    organizationId: string,
    input: CreateRecurringExpenseInput,
    meta: RequestMetadata,
  ): Promise<RecurringExpenseData> {
    const amountPaise = toPaise(input.expectedAmount);
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['recurring_expenses.manage', 'expenses.manage']);

        if (input.propertyId) {
          const prop = await tx.property.findFirst({
            where: { organizationId, id: input.propertyId },
          });
          if (!prop) throw notFound('Target property was not found in active organization');
        }
        const cat = await tx.expenseCategory.findFirst({
          where: {
            id: input.categoryId,
            OR: [{ organizationId: null }, { organizationId }],
          },
        });
        if (!cat) throw notFound('Expense category was not found');
        if (input.vendorId) {
          const v = await tx.vendor.findFirst({ where: { organizationId, id: input.vendorId } });
          if (!v) throw notFound('Vendor was not found in active organization');
        }

        const scheduleCode = await this.nextSequenceCode(
          tx,
          'recurring_expenses',
          'schedule_code',
          'REC',
          organizationId,
        );
        const created = await tx.recurringExpense.create({
          data: {
            organizationId,
            propertyId: input.propertyId ?? null,
            categoryId: cat.id,
            vendorId: input.vendorId ?? null,
            scheduleCode,
            title: input.title.trim(),
            description: input.description ?? null,
            expenseType: input.expenseType ?? 'operating',
            frequency: input.frequency,
            customIntervalDays: input.customIntervalDays ?? null,
            expectedAmount: new Prisma.Decimal(fromPaise(amountPaise)),
            currency: 'INR',
            startDate: new Date(`${input.startDate}T00:00:00.000Z`),
            endDate: input.endDate ? new Date(`${input.endDate}T00:00:00.000Z`) : null,
            nextExecutionDate: new Date(`${input.startDate}T00:00:00.000Z`),
            autoApprove: input.autoApprove ?? false,
            isActive: true,
            createdByUserId: actorUserId,
          },
          include: {
            property: { select: { propertyName: true } },
            category: { select: { displayName: true } },
            vendor: { select: { vendorName: true } },
          },
        });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'RECURRING_EXPENSE_CREATED',
          targetType: 'recurring_expense',
          targetId: created.id,
          metadata: { scheduleCode: created.scheduleCode, frequency: created.frequency },
          ipAddress: meta.ipAddress,
        });

        return {
          id: created.id,
          organizationId: created.organizationId,
          propertyId: created.propertyId,
          propertyName: created.property?.propertyName ?? null,
          categoryId: created.categoryId,
          categoryName: created.category.displayName,
          vendorId: created.vendorId,
          vendorName: created.vendor?.vendorName ?? null,
          scheduleCode: created.scheduleCode,
          title: created.title,
          description: created.description,
          expenseType: created.expenseType as ExpenseType,
          frequency: created.frequency as RecurringExpenseFrequency,
          customIntervalDays: created.customIntervalDays,
          expectedAmount: created.expectedAmount.toFixed(2),
          currency: created.currency,
          startDate: isoDateOnly(created.startDate),
          endDate: created.endDate ? isoDateOnly(created.endDate) : null,
          nextExecutionDate: isoDateOnly(created.nextExecutionDate),
          autoApprove: created.autoApprove,
          isActive: created.isActive,
          lastExecutedAt: null,
          updatedAt: created.updatedAt.toISOString(),
        };
      },
    );
  }

  async updateRecurringExpense(
    actorUserId: string,
    organizationId: string,
    recurringId: string,
    input: UpdateRecurringExpenseInput,
    meta: RequestMetadata,
  ): Promise<RecurringExpenseData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['recurring_expenses.manage', 'expenses.manage']);

        const existing = await tx.recurringExpense.findFirst({
          where: { organizationId, id: recurringId },
        });
        if (!existing) throw notFound('Recurring expense schedule was not found');

        const updated = await tx.recurringExpense.update({
          where: { id: existing.id },
          data: {
            ...(input.title !== undefined ? { title: input.title.trim() } : {}),
            ...(input.description !== undefined ? { description: input.description } : {}),
            ...(input.expectedAmount !== undefined
              ? { expectedAmount: new Prisma.Decimal(fromPaise(toPaise(input.expectedAmount))) }
              : {}),
            ...(input.frequency !== undefined ? { frequency: input.frequency } : {}),
            ...(input.customIntervalDays !== undefined
              ? { customIntervalDays: input.customIntervalDays }
              : {}),
            ...(input.endDate !== undefined
              ? { endDate: input.endDate ? new Date(`${input.endDate}T00:00:00.000Z`) : null }
              : {}),
            ...(input.nextExecutionDate !== undefined
              ? { nextExecutionDate: new Date(`${input.nextExecutionDate}T00:00:00.000Z`) }
              : {}),
            ...(input.autoApprove !== undefined ? { autoApprove: input.autoApprove } : {}),
            ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          },
          include: {
            property: { select: { propertyName: true } },
            category: { select: { displayName: true } },
            vendor: { select: { vendorName: true } },
          },
        });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'RECURRING_EXPENSE_UPDATED',
          targetType: 'recurring_expense',
          targetId: updated.id,
          metadata: { scheduleCode: updated.scheduleCode, isActive: updated.isActive },
          ipAddress: meta.ipAddress,
        });

        return {
          id: updated.id,
          organizationId: updated.organizationId,
          propertyId: updated.propertyId,
          propertyName: updated.property?.propertyName ?? null,
          categoryId: updated.categoryId,
          categoryName: updated.category.displayName,
          vendorId: updated.vendorId,
          vendorName: updated.vendor?.vendorName ?? null,
          scheduleCode: updated.scheduleCode,
          title: updated.title,
          description: updated.description,
          expenseType: updated.expenseType as ExpenseType,
          frequency: updated.frequency as RecurringExpenseFrequency,
          customIntervalDays: updated.customIntervalDays,
          expectedAmount: updated.expectedAmount.toFixed(2),
          currency: updated.currency,
          startDate: isoDateOnly(updated.startDate),
          endDate: updated.endDate ? isoDateOnly(updated.endDate) : null,
          nextExecutionDate: isoDateOnly(updated.nextExecutionDate),
          autoApprove: updated.autoApprove,
          isActive: updated.isActive,
          lastExecutedAt: updated.lastExecutedAt ? updated.lastExecutedAt.toISOString() : null,
          updatedAt: updated.updatedAt.toISOString(),
        };
      },
    );
  }

  private async runRecurringInOrgTx(
    tx: DbClient,
    organizationId: string,
    todayIso: string,
    actorUserId?: string | null,
  ): Promise<{ processed: number; created: number; skipped: number }> {
    const schedules = await tx.recurringExpense.findMany({
      where: {
        organizationId,
        isActive: true,
        nextExecutionDate: { lte: new Date(`${todayIso}T00:00:00.000Z`) },
      },
    });

    let created = 0;
    let skipped = 0;
    for (const sched of schedules) {
      const execDateIso = isoDateOnly(sched.nextExecutionDate);
      if (sched.endDate && execDateIso > isoDateOnly(sched.endDate)) {
        await tx.recurringExpense.update({
          where: { id: sched.id },
          data: { isActive: false },
        });
        skipped += 1;
        continue;
      }

      const duplicate = await tx.expense.findFirst({
        where: {
          organizationId,
          recurringExpenseId: sched.id,
          expenseDate: new Date(`${execDateIso}T00:00:00.000Z`),
          status: { not: 'cancelled' },
        },
        select: { id: true },
      });

      if (duplicate) {
        skipped += 1;
      } else {
        const expCode = await this.nextSequenceCode(
          tx,
          'expenses',
          'expense_code',
          'EXP',
          organizationId,
        );
        const amountStr = sched.expectedAmount.toFixed(2);
        const createdExp = await tx.expense.create({
          data: {
            organizationId,
            propertyId: sched.propertyId,
            categoryId: sched.categoryId,
            vendorId: sched.vendorId,
            expenseCode: expCode,
            recurringExpenseId: sched.id,
            idempotencyKey: `recurring:${sched.id}:${execDateIso}`,
            title: `${sched.title} (${execDateIso})`,
            description: sched.description,
            expenseType: sched.expenseType,
            currency: sched.currency,
            amount: new Prisma.Decimal(amountStr),
            balanceDue: new Prisma.Decimal(amountStr),
            expenseDate: new Date(`${execDateIso}T00:00:00.000Z`),
            dueDate: new Date(`${addDaysIso(execDateIso, 5)}T00:00:00.000Z`),
            status: sched.autoApprove ? 'approved' : 'pending_approval',
            approvalStage: sched.autoApprove ? 'approved' : 'pending_l1',
            createdByUserId: actorUserId ?? sched.createdByUserId,
          },
        });
        created += 1;
        await this.recordExpenseAudit(tx, {
          organizationId,
          expenseId: createdExp.id,
          entityType: 'expense',
          entityId: createdExp.id,
          action: 'RECURRING_EXPENSE_GENERATED',
          newState: { scheduleCode: sched.scheduleCode, expenseDate: execDateIso },
          actorUserId: actorUserId ?? sched.createdByUserId,
        });
      }

      const nextDateIso = computeNextExecutionDate(
        execDateIso,
        sched.frequency as RecurringExpenseFrequency,
        sched.customIntervalDays,
      );
      const reachedEnd = Boolean(sched.endDate && nextDateIso > isoDateOnly(sched.endDate));
      await tx.recurringExpense.update({
        where: { id: sched.id },
        data: {
          nextExecutionDate: new Date(`${nextDateIso}T00:00:00.000Z`),
          lastExecutedAt: new Date(),
          isActive: !reachedEnd,
        },
      });
    }

    const runKey = `${todayIso}:${randomUUID().slice(0, 8)}`;
    await tx.accountingJobLog.create({
      data: {
        organizationId,
        jobType: 'recurring_expenses',
        runKey,
        status: 'completed',
        itemsProcessed: schedules.length,
        itemsCreated: created,
        itemsSkipped: skipped,
        completedAt: new Date(),
      },
    });

    // Upcoming & Overdue Expense Reminders + Approval Alerts
    const inThreeDaysIso = addDaysIso(todayIso, 3);
    const unpaidExpenses = await tx.expense.findMany({
      where: {
        organizationId,
        status: { in: ['approved', 'partially_paid', 'pending_approval'] },
        balanceDue: { gt: new Prisma.Decimal('0.00') },
      },
    });

    let reminderNotifications = 0;
    for (const exp of unpaidExpenses) {
      if (exp.status === 'pending_approval') {
        const alertKey = `expense_approval:${exp.id}:${todayIso}`;
        const exists = await tx.notification.findFirst({
          where: { organizationId, notificationKey: alertKey },
          select: { id: true },
        });
        if (!exists) {
          await tx.notification.create({
            data: {
              organizationId,
              propertyId: exp.propertyId,
              category: 'expense',
              severity: 'info',
              notificationKey: alertKey,
              title: `Expense Approval Pending: ${exp.expenseCode}`,
              message: `${exp.title} (INR ${exp.amount.toFixed(2)}) awaits approval.`,
              actionPath: `/app/expenses/${exp.id}`,
            },
          });
          reminderNotifications += 1;
        }
        continue;
      }

      if (!exp.dueDate) continue;
      const dueIso = isoDateOnly(exp.dueDate);
      if (dueIso < todayIso) {
        await tx.expense.update({
          where: { id: exp.id },
          data: { status: 'overdue' },
        });
        const alertKey = `expense_overdue:${exp.id}:${todayIso}`;
        const exists = await tx.notification.findFirst({
          where: { organizationId, notificationKey: alertKey },
          select: { id: true },
        });
        if (!exists) {
          await tx.notification.create({
            data: {
              organizationId,
              propertyId: exp.propertyId,
              category: 'expense',
              severity: 'warning',
              notificationKey: alertKey,
              title: `Overdue Expense: ${exp.expenseCode}`,
              message: `${exp.title} due on ${dueIso} has balance INR ${exp.balanceDue.toFixed(2)}.`,
              actionPath: `/app/expenses/${exp.id}`,
            },
          });
          reminderNotifications += 1;
        }
      } else if (dueIso <= inThreeDaysIso) {
        const alertKey = `expense_upcoming:${exp.id}:${todayIso}`;
        const exists = await tx.notification.findFirst({
          where: { organizationId, notificationKey: alertKey },
          select: { id: true },
        });
        if (!exists) {
          await tx.notification.create({
            data: {
              organizationId,
              propertyId: exp.propertyId,
              category: 'expense',
              severity: 'info',
              notificationKey: alertKey,
              title: `Upcoming Expense Due: ${exp.expenseCode}`,
              message: `${exp.title} is due on ${dueIso} (INR ${exp.balanceDue.toFixed(2)}).`,
              actionPath: `/app/expenses/${exp.id}`,
            },
          });
          reminderNotifications += 1;
        }
      }
    }

    if (reminderNotifications > 0) {
      await tx.accountingJobLog.create({
        data: {
          organizationId,
          jobType: 'upcoming_expense_reminders',
          runKey: `${todayIso}:${randomUUID().slice(0, 8)}`,
          status: 'completed',
          itemsProcessed: unpaidExpenses.length,
          itemsCreated: reminderNotifications,
          itemsSkipped: 0,
          completedAt: new Date(),
        },
      });
    }

    return { processed: schedules.length, created, skipped };
  }

  async runRecurringExpensesForOrg(
    actorUserId: string,
    organizationId: string,
  ): Promise<{ processed: number; created: number; skipped: number }> {
    const todayIso = todayIstIsoDate();
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['recurring_expenses.manage', 'expenses.manage']);
        return this.runRecurringInOrgTx(tx, organizationId, todayIso, actorUserId);
      },
    );
  }

  async runScheduledAccountingTick(): Promise<{
    organizationsProcessed: number;
    recurringCreated: number;
  }> {
    const todayIso = todayIstIsoDate();
    const orgs = await withSystemAuthContext(this.prisma, this.env.DB_APP_ROLE, async (tx) =>
      tx.organization.findMany({ where: { status: 'active' }, select: { id: true } }),
    );
    let recurringCreated = 0;
    for (const org of orgs) {
      try {
        const res = await withSystemAuthContext(this.prisma, this.env.DB_APP_ROLE, async (tx) =>
          this.runRecurringInOrgTx(tx, org.id, todayIso, null),
        );
        recurringCreated += res.created;
      } catch {
        // Isolate failures per organization cleanly so remaining orgs execute safely
      }
    }
    return { organizationsProcessed: orgs.length, recurringCreated };
  }

  async listAccountingJobLogs(
    actorUserId: string,
    organizationId: string,
  ): Promise<{ logs: AccountingJobLogData[] }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, [
          'expenses.view',
          'recurring_expenses.manage',
          'accounting.reports.view',
          'expenses.manage',
        ]);
        const rows = await tx.accountingJobLog.findMany({
          where: { organizationId },
          orderBy: { startedAt: 'desc' },
          take: 50,
        });
        return {
          logs: rows.map((l) => ({
            id: l.id,
            organizationId: l.organizationId,
            jobType: l.jobType as AccountingJobType,
            runKey: l.runKey,
            status: l.status as AccountingJobLogData['status'],
            itemsProcessed: l.itemsProcessed,
            itemsCreated: l.itemsCreated,
            itemsSkipped: l.itemsSkipped,
            errorSummary: l.errorSummary,
            startedAt: l.startedAt.toISOString(),
            completedAt: l.completedAt ? l.completedAt.toISOString() : null,
          })),
        };
      },
    );
  }

  // ===========================================================================
  // 6. Maintenance Requests & Maintenance Expenses
  // ===========================================================================

  async listMaintenanceRequests(
    actorUserId: string,
    organizationId: string,
    query: { propertyId?: string; roomId?: string; status?: MaintenanceStatus },
  ): Promise<{ requests: MaintenanceRequestData[] }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, [
          'maintenance.manage',
          'expenses.view',
          'expenses.manage',
        ]);

        const rows = await tx.maintenanceRequest.findMany({
          where: {
            organizationId,
            ...(query.propertyId ? { propertyId: query.propertyId } : {}),
            ...(query.roomId ? { roomId: query.roomId } : {}),
            ...(query.status ? { status: query.status } : {}),
          },
          include: {
            property: { select: { propertyName: true } },
            room: { select: { roomNumber: true } },
            bed: { select: { bedLabel: true } },
            vendor: { select: { vendorName: true } },
            reportedByUser: { select: { fullName: true } },
            maintenanceExpenses: {
              include: { expense: { select: { expenseCode: true, status: true } } },
            },
          },
          orderBy: { requestedDate: 'desc' },
        });

        return {
          requests: rows.map((mr) => ({
            id: mr.id,
            organizationId: mr.organizationId,
            propertyId: mr.propertyId,
            propertyName: mr.property.propertyName,
            roomId: mr.roomId,
            roomNumber: mr.room?.roomNumber ?? null,
            bedId: mr.bedId,
            bedLabel: mr.bed?.bedLabel ?? null,
            vendorId: mr.vendorId,
            vendorName: mr.vendor?.vendorName ?? null,
            requestCode: mr.requestCode,
            title: mr.title,
            description: mr.description,
            maintenanceCategory: mr.maintenanceCategory as MaintenanceCategory,
            priority: mr.priority as MaintenancePriority,
            estimatedCost: mr.estimatedCost.toFixed(2),
            actualCost: mr.actualCost ? mr.actualCost.toFixed(2) : null,
            status: mr.status as MaintenanceStatus,
            requestedDate: isoDateOnly(mr.requestedDate),
            completionDate: mr.completionDate ? isoDateOnly(mr.completionDate) : null,
            reportedByName: mr.reportedByUser?.fullName ?? null,
            linkedExpenses: mr.maintenanceExpenses.map((me) => ({
              id: me.id,
              expenseId: me.expenseId,
              expenseCode: me.expense.expenseCode,
              assetType: me.assetType,
              actualCost: me.actualCost.toFixed(2),
              status: me.expense.status as ExpenseStatus,
            })),
            createdAt: mr.createdAt.toISOString(),
            updatedAt: mr.updatedAt.toISOString(),
          })),
        };
      },
    );
  }

  async createMaintenanceRequest(
    actorUserId: string,
    organizationId: string,
    input: CreateMaintenanceRequestInput,
    meta: RequestMetadata,
  ): Promise<MaintenanceRequestData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['maintenance.manage', 'expenses.manage']);

        const prop = await tx.property.findFirst({
          where: { organizationId, id: input.propertyId },
        });
        if (!prop) throw notFound('Property was not found in active organization');
        if (input.roomId) {
          const room = await tx.room.findFirst({
            where: { organizationId, propertyId: input.propertyId, id: input.roomId },
          });
          if (!room) throw notFound('Room was not found in target property');
        }
        if (input.bedId) {
          const bed = await tx.bed.findFirst({ where: { organizationId, id: input.bedId } });
          if (!bed) throw notFound('Bed was not found in active organization');
        }
        if (input.vendorId) {
          const v = await tx.vendor.findFirst({ where: { organizationId, id: input.vendorId } });
          if (!v) throw notFound('Vendor was not found in active organization');
        }

        const estPaise = toPaise(input.estimatedCost ?? '0.00');
        const actualPaise = input.actualCost ? toPaise(input.actualCost) : null;
        const reqDateIso = input.requestedDate ?? todayIstIsoDate();
        const requestCode = await this.nextSequenceCode(
          tx,
          'maintenance_requests',
          'request_code',
          'MNT',
          organizationId,
        );

        const mr = await tx.maintenanceRequest.create({
          data: {
            organizationId,
            propertyId: input.propertyId,
            roomId: input.roomId ?? null,
            bedId: input.bedId ?? null,
            vendorId: input.vendorId ?? null,
            requestCode,
            title: input.title.trim(),
            description: input.description ?? null,
            maintenanceCategory: input.maintenanceCategory,
            priority: input.priority ?? 'medium',
            estimatedCost: new Prisma.Decimal(fromPaise(estPaise)),
            actualCost: actualPaise !== null ? new Prisma.Decimal(fromPaise(actualPaise)) : null,
            status: input.completionDate ? 'completed' : 'open',
            requestedDate: new Date(`${reqDateIso}T00:00:00.000Z`),
            completionDate: input.completionDate
              ? new Date(`${input.completionDate}T00:00:00.000Z`)
              : null,
            reportedByUserId: actorUserId,
          },
        });

        if (input.recordExpense && actualPaise !== null && actualPaise > 0) {
          const fallbackCategory = input.expenseCategoryId
            ? await tx.expenseCategory.findFirst({
                where: {
                  id: input.expenseCategoryId,
                  OR: [{ organizationId: null }, { organizationId }],
                },
              })
            : await tx.expenseCategory.findFirst({
                where: { categoryKey: 'maintenance', organizationId: null },
              });
          if (!fallbackCategory) throw notFound('Maintenance expense category was not found');

          const expCode = await this.nextSequenceCode(
            tx,
            'expenses',
            'expense_code',
            'EXP',
            organizationId,
          );
          const createdExp = await tx.expense.create({
            data: {
              organizationId,
              propertyId: input.propertyId,
              categoryId: fallbackCategory.id,
              vendorId: input.vendorId ?? null,
              expenseCode: expCode,
              title: `${mr.requestCode}: ${mr.title}`,
              description: mr.description,
              expenseType:
                input.maintenanceCategory === 'furniture' ||
                input.maintenanceCategory === 'appliances'
                  ? 'asset'
                  : 'maintenance',
              currency: 'INR',
              amount: new Prisma.Decimal(fromPaise(actualPaise)),
              balanceDue: new Prisma.Decimal(fromPaise(actualPaise)),
              expenseDate: new Date(`${input.completionDate ?? reqDateIso}T00:00:00.000Z`),
              status: 'pending_approval',
              approvalStage: 'pending_l1',
              createdByUserId: actorUserId,
            },
          });

          await tx.maintenanceExpense.create({
            data: {
              organizationId,
              maintenanceRequestId: mr.id,
              expenseId: createdExp.id,
              propertyId: input.propertyId,
              roomId: input.roomId ?? null,
              bedId: input.bedId ?? null,
              assetType: input.assetType ?? input.maintenanceCategory,
              estimatedCost: new Prisma.Decimal(fromPaise(estPaise)),
              actualCost: new Prisma.Decimal(fromPaise(actualPaise)),
              completionDate: input.completionDate
                ? new Date(`${input.completionDate}T00:00:00.000Z`)
                : null,
            },
          });
        }

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'MAINTENANCE_REQUEST_CREATED',
          targetType: 'maintenance_request',
          targetId: mr.id,
          metadata: { requestCode: mr.requestCode, category: mr.maintenanceCategory },
          ipAddress: meta.ipAddress,
        });

        const refreshed = await tx.maintenanceRequest.findFirstOrThrow({
          where: { id: mr.id },
          include: {
            property: { select: { propertyName: true } },
            room: { select: { roomNumber: true } },
            bed: { select: { bedLabel: true } },
            vendor: { select: { vendorName: true } },
            reportedByUser: { select: { fullName: true } },
            maintenanceExpenses: {
              include: { expense: { select: { expenseCode: true, status: true } } },
            },
          },
        });

        return {
          id: refreshed.id,
          organizationId: refreshed.organizationId,
          propertyId: refreshed.propertyId,
          propertyName: refreshed.property.propertyName,
          roomId: refreshed.roomId,
          roomNumber: refreshed.room?.roomNumber ?? null,
          bedId: refreshed.bedId,
          bedLabel: refreshed.bed?.bedLabel ?? null,
          vendorId: refreshed.vendorId,
          vendorName: refreshed.vendor?.vendorName ?? null,
          requestCode: refreshed.requestCode,
          title: refreshed.title,
          description: refreshed.description,
          maintenanceCategory: refreshed.maintenanceCategory as MaintenanceCategory,
          priority: refreshed.priority as MaintenancePriority,
          estimatedCost: refreshed.estimatedCost.toFixed(2),
          actualCost: refreshed.actualCost ? refreshed.actualCost.toFixed(2) : null,
          status: refreshed.status as MaintenanceStatus,
          requestedDate: isoDateOnly(refreshed.requestedDate),
          completionDate: refreshed.completionDate ? isoDateOnly(refreshed.completionDate) : null,
          reportedByName: refreshed.reportedByUser?.fullName ?? null,
          linkedExpenses: refreshed.maintenanceExpenses.map((me) => ({
            id: me.id,
            expenseId: me.expenseId,
            expenseCode: me.expense.expenseCode,
            assetType: me.assetType,
            actualCost: me.actualCost.toFixed(2),
            status: me.expense.status as ExpenseStatus,
          })),
          createdAt: refreshed.createdAt.toISOString(),
          updatedAt: refreshed.updatedAt.toISOString(),
        };
      },
    );
  }

  async updateMaintenanceRequest(
    actorUserId: string,
    organizationId: string,
    requestId: string,
    input: UpdateMaintenanceRequestInput,
    meta: RequestMetadata,
  ): Promise<MaintenanceRequestData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['maintenance.manage', 'expenses.manage']);

        const existing = await tx.maintenanceRequest.findFirst({
          where: { organizationId, id: requestId },
        });
        if (!existing) throw notFound('Maintenance request was not found in active organization');

        const actualPaise =
          input.actualCost !== undefined
            ? input.actualCost
              ? toPaise(input.actualCost)
              : null
            : existing.actualCost
              ? toPaise(existing.actualCost)
              : null;

        await tx.maintenanceRequest.update({
          where: { id: existing.id },
          data: {
            ...(input.vendorId !== undefined ? { vendorId: input.vendorId } : {}),
            ...(input.title !== undefined ? { title: input.title.trim() } : {}),
            ...(input.description !== undefined ? { description: input.description } : {}),
            ...(input.priority !== undefined ? { priority: input.priority } : {}),
            ...(input.estimatedCost !== undefined
              ? { estimatedCost: new Prisma.Decimal(fromPaise(toPaise(input.estimatedCost))) }
              : {}),
            ...(input.actualCost !== undefined
              ? {
                  actualCost:
                    actualPaise !== null ? new Prisma.Decimal(fromPaise(actualPaise)) : null,
                }
              : {}),
            ...(input.status !== undefined ? { status: input.status } : {}),
            ...(input.completionDate !== undefined
              ? {
                  completionDate: input.completionDate
                    ? new Date(`${input.completionDate}T00:00:00.000Z`)
                    : null,
                }
              : {}),
          },
        });

        if (input.recordExpense && actualPaise !== null && actualPaise > 0) {
          const alreadyLinked = await tx.maintenanceExpense.findFirst({
            where: { organizationId, maintenanceRequestId: existing.id },
          });
          if (!alreadyLinked) {
            const cat = input.expenseCategoryId
              ? await tx.expenseCategory.findFirst({ where: { id: input.expenseCategoryId } })
              : await tx.expenseCategory.findFirst({
                  where: { categoryKey: 'repairs', organizationId: null },
                });
            if (!cat) throw notFound('Repair expense category was not found');
            const expCode = await this.nextSequenceCode(
              tx,
              'expenses',
              'expense_code',
              'EXP',
              organizationId,
            );
            const createdExp = await tx.expense.create({
              data: {
                organizationId,
                propertyId: existing.propertyId,
                categoryId: cat.id,
                vendorId: input.vendorId ?? existing.vendorId,
                expenseCode: expCode,
                title: `${existing.requestCode}: ${input.title ?? existing.title}`,
                expenseType: 'maintenance',
                currency: 'INR',
                amount: new Prisma.Decimal(fromPaise(actualPaise)),
                balanceDue: new Prisma.Decimal(fromPaise(actualPaise)),
                expenseDate: new Date(`${input.completionDate ?? todayIstIsoDate()}T00:00:00.000Z`),
                status: 'pending_approval',
                approvalStage: 'pending_l1',
                createdByUserId: actorUserId,
              },
            });
            await tx.maintenanceExpense.create({
              data: {
                organizationId,
                maintenanceRequestId: existing.id,
                expenseId: createdExp.id,
                propertyId: existing.propertyId,
                roomId: existing.roomId,
                bedId: existing.bedId,
                assetType: input.assetType ?? existing.maintenanceCategory,
                estimatedCost: existing.estimatedCost,
                actualCost: new Prisma.Decimal(fromPaise(actualPaise)),
                completionDate: input.completionDate
                  ? new Date(`${input.completionDate}T00:00:00.000Z`)
                  : existing.completionDate,
              },
            });
          }
        }

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'MAINTENANCE_REQUEST_UPDATED',
          targetType: 'maintenance_request',
          targetId: existing.id,
          metadata: { requestCode: existing.requestCode, status: input.status ?? existing.status },
          ipAddress: meta.ipAddress,
        });

        const refreshed = await tx.maintenanceRequest.findFirstOrThrow({
          where: { id: existing.id },
          include: {
            property: { select: { propertyName: true } },
            room: { select: { roomNumber: true } },
            bed: { select: { bedLabel: true } },
            vendor: { select: { vendorName: true } },
            reportedByUser: { select: { fullName: true } },
            maintenanceExpenses: {
              include: { expense: { select: { expenseCode: true, status: true } } },
            },
          },
        });

        return {
          id: refreshed.id,
          organizationId: refreshed.organizationId,
          propertyId: refreshed.propertyId,
          propertyName: refreshed.property.propertyName,
          roomId: refreshed.roomId,
          roomNumber: refreshed.room?.roomNumber ?? null,
          bedId: refreshed.bedId,
          bedLabel: refreshed.bed?.bedLabel ?? null,
          vendorId: refreshed.vendorId,
          vendorName: refreshed.vendor?.vendorName ?? null,
          requestCode: refreshed.requestCode,
          title: refreshed.title,
          description: refreshed.description,
          maintenanceCategory: refreshed.maintenanceCategory as MaintenanceCategory,
          priority: refreshed.priority as MaintenancePriority,
          estimatedCost: refreshed.estimatedCost.toFixed(2),
          actualCost: refreshed.actualCost ? refreshed.actualCost.toFixed(2) : null,
          status: refreshed.status as MaintenanceStatus,
          requestedDate: isoDateOnly(refreshed.requestedDate),
          completionDate: refreshed.completionDate ? isoDateOnly(refreshed.completionDate) : null,
          reportedByName: refreshed.reportedByUser?.fullName ?? null,
          linkedExpenses: refreshed.maintenanceExpenses.map((me) => ({
            id: me.id,
            expenseId: me.expenseId,
            expenseCode: me.expense.expenseCode,
            assetType: me.assetType,
            actualCost: me.actualCost.toFixed(2),
            status: me.expense.status as ExpenseStatus,
          })),
          createdAt: refreshed.createdAt.toISOString(),
          updatedAt: refreshed.updatedAt.toISOString(),
        };
      },
    );
  }

  // ===========================================================================
  // 7. Staff Salary Expense Records (Strictly Restricted RBAC)
  // ===========================================================================

  async listStaffSalaries(
    actorUserId: string,
    organizationId: string,
    query: { propertyId?: string; salaryPeriodKey?: string },
  ): Promise<{ salaries: StaffSalaryExpenseData[] }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['salary_expenses.view', 'salary_expenses.manage']);

        const rows = await tx.staffSalaryExpense.findMany({
          where: {
            organizationId,
            ...(query.propertyId ? { propertyId: query.propertyId } : {}),
            ...(query.salaryPeriodKey ? { salaryPeriodKey: query.salaryPeriodKey } : {}),
          },
          include: {
            property: { select: { propertyName: true } },
            expense: { select: { expenseCode: true } },
            createdByUser: { select: { fullName: true } },
          },
          orderBy: [{ salaryPeriodKey: 'desc' }, { createdAt: 'desc' }],
        });

        return {
          salaries: rows.map((s) => ({
            id: s.id,
            organizationId: s.organizationId,
            propertyId: s.propertyId,
            propertyName: s.property?.propertyName ?? null,
            expenseId: s.expenseId,
            expenseCode: s.expense?.expenseCode ?? null,
            salaryCode: s.salaryCode,
            employeeReference: s.employeeReference,
            employeeName: s.employeeName,
            roleLabel: s.roleLabel,
            salaryPeriodKey: s.salaryPeriodKey,
            currency: s.currency,
            baseSalary: s.baseSalary.toFixed(2),
            allowances: s.allowances.toFixed(2),
            deductions: s.deductions.toFixed(2),
            netPayable: s.netPayable.toFixed(2),
            paymentStatus: s.paymentStatus as StaffSalaryStatus,
            paymentDate: s.paymentDate ? isoDateOnly(s.paymentDate) : null,
            referenceNumber: s.referenceNumber,
            notes: s.notes,
            createdByName: s.createdByUser?.fullName ?? null,
            createdAt: s.createdAt.toISOString(),
            updatedAt: s.updatedAt.toISOString(),
          })),
        };
      },
    );
  }

  async createStaffSalary(
    actorUserId: string,
    organizationId: string,
    input: CreateStaffSalaryExpenseInput,
    meta: RequestMetadata,
  ): Promise<StaffSalaryExpenseData> {
    const baseP = toPaise(input.baseSalary);
    const allowP = toPaise(input.allowances ?? '0.00');
    const dedP = toPaise(input.deductions ?? '0.00');
    const netP = baseP + allowP - dedP;
    if (netP < 0) {
      throw badRequest('Net salary payable cannot be negative after deductions');
    }

    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['salary_expenses.manage']);

        if (input.propertyId) {
          const prop = await tx.property.findFirst({
            where: { organizationId, id: input.propertyId },
          });
          if (!prop) throw notFound('Property was not found in active organization');
        }

        const salaryCode = await this.nextSequenceCode(
          tx,
          'staff_salary_expenses',
          'salary_code',
          'SAL',
          organizationId,
        );

        let linkedExpenseId: string | null = null;
        let linkedExpenseCode: string | null = null;
        if (input.createLinkedExpense !== false && netP > 0) {
          const salCat = await tx.expenseCategory.findFirst({
            where: { categoryKey: 'staff_salaries', organizationId: null },
          });
          if (!salCat) throw notFound('Staff salaries category was not found');
          const expCode = await this.nextSequenceCode(
            tx,
            'expenses',
            'expense_code',
            'EXP',
            organizationId,
          );
          const isPaid = input.paymentStatus === 'paid';
          const expStatus: ExpenseStatus = isPaid
            ? 'paid'
            : input.paymentStatus === 'approved'
              ? 'approved'
              : 'pending_approval';
          const createdExp = await tx.expense.create({
            data: {
              organizationId,
              propertyId: input.propertyId ?? null,
              categoryId: salCat.id,
              expenseCode: expCode,
              title: `Salary ${input.salaryPeriodKey} - ${input.employeeName} (${input.roleLabel})`,
              expenseType: 'salary',
              currency: 'INR',
              amount: new Prisma.Decimal(fromPaise(netP)),
              paidAmount: isPaid ? new Prisma.Decimal(fromPaise(netP)) : new Prisma.Decimal('0.00'),
              balanceDue: isPaid ? new Prisma.Decimal('0.00') : new Prisma.Decimal(fromPaise(netP)),
              paymentMethod: isPaid ? 'bank_transfer' : null,
              expenseDate: new Date(`${input.paymentDate ?? todayIstIsoDate()}T00:00:00.000Z`),
              status: expStatus,
              approvalStage: isPaid || expStatus === 'approved' ? 'approved' : 'pending_l1',
              referenceNumber: input.referenceNumber ?? null,
              billingPeriodKey: input.salaryPeriodKey,
              createdByUserId: actorUserId,
            },
          });
          linkedExpenseId = createdExp.id;
          linkedExpenseCode = createdExp.expenseCode;

          if (isPaid) {
            const payCode = await this.nextSequenceCode(
              tx,
              'expense_payments',
              'payment_code',
              'EPAY',
              organizationId,
            );
            await tx.expensePayment.create({
              data: {
                organizationId,
                expenseId: createdExp.id,
                propertyId: input.propertyId ?? null,
                paymentCode: payCode,
                paymentMethod: 'bank_transfer',
                currency: 'INR',
                amount: new Prisma.Decimal(fromPaise(netP)),
                paymentDate: new Date(`${input.paymentDate ?? todayIstIsoDate()}T12:00:00.000Z`),
                referenceNumber: input.referenceNumber ?? null,
                paidByUserId: actorUserId,
              },
            });
          }
        }

        const created = await tx.staffSalaryExpense.create({
          data: {
            organizationId,
            propertyId: input.propertyId ?? null,
            expenseId: linkedExpenseId,
            salaryCode,
            employeeReference: input.employeeReference.trim(),
            employeeName: input.employeeName.trim(),
            roleLabel: input.roleLabel.trim(),
            salaryPeriodKey: input.salaryPeriodKey.trim(),
            currency: 'INR',
            baseSalary: new Prisma.Decimal(fromPaise(baseP)),
            allowances: new Prisma.Decimal(fromPaise(allowP)),
            deductions: new Prisma.Decimal(fromPaise(dedP)),
            netPayable: new Prisma.Decimal(fromPaise(netP)),
            paymentStatus: input.paymentStatus ?? 'pending',
            paymentDate: input.paymentDate ? new Date(`${input.paymentDate}T00:00:00.000Z`) : null,
            referenceNumber: input.referenceNumber ?? null,
            notes: input.notes ?? null,
            createdByUserId: actorUserId,
          },
          include: {
            property: { select: { propertyName: true } },
            createdByUser: { select: { fullName: true } },
          },
        });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'STAFF_SALARY_EXPENSE_RECORDED',
          targetType: 'staff_salary_expense',
          targetId: created.id,
          metadata: { salaryCode: created.salaryCode, salaryPeriodKey: created.salaryPeriodKey },
          ipAddress: meta.ipAddress,
        });

        return {
          id: created.id,
          organizationId: created.organizationId,
          propertyId: created.propertyId,
          propertyName: created.property?.propertyName ?? null,
          expenseId: created.expenseId,
          expenseCode: linkedExpenseCode,
          salaryCode: created.salaryCode,
          employeeReference: created.employeeReference,
          employeeName: created.employeeName,
          roleLabel: created.roleLabel,
          salaryPeriodKey: created.salaryPeriodKey,
          currency: created.currency,
          baseSalary: created.baseSalary.toFixed(2),
          allowances: created.allowances.toFixed(2),
          deductions: created.deductions.toFixed(2),
          netPayable: created.netPayable.toFixed(2),
          paymentStatus: created.paymentStatus as StaffSalaryStatus,
          paymentDate: created.paymentDate ? isoDateOnly(created.paymentDate) : null,
          referenceNumber: created.referenceNumber,
          notes: created.notes,
          createdByName: created.createdByUser?.fullName ?? null,
          createdAt: created.createdAt.toISOString(),
          updatedAt: created.updatedAt.toISOString(),
        };
      },
    );
  }

  // ===========================================================================
  // 8. Non-Rent Income & Opening Cash Balance Configuration
  // ===========================================================================

  async listOtherIncome(
    actorUserId: string,
    organizationId: string,
    query: { propertyId?: string; fromDate?: string; toDate?: string },
  ): Promise<{ records: OtherIncomeData[] }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, [
          'accounting.reports.view',
          'expenses.view',
          'expenses.manage',
        ]);

        const rows = await tx.otherIncomeRecord.findMany({
          where: {
            organizationId,
            ...(query.propertyId ? { propertyId: query.propertyId } : {}),
            ...(query.fromDate || query.toDate
              ? {
                  receivedDate: {
                    ...(query.fromDate ? { gte: new Date(`${query.fromDate}T00:00:00.000Z`) } : {}),
                    ...(query.toDate ? { lte: new Date(`${query.toDate}T00:00:00.000Z`) } : {}),
                  },
                }
              : {}),
          },
          include: {
            property: { select: { propertyName: true } },
            recordedByUser: { select: { fullName: true } },
          },
          orderBy: { receivedDate: 'desc' },
        });

        return {
          records: rows.map((r) => ({
            id: r.id,
            organizationId: r.organizationId,
            propertyId: r.propertyId,
            propertyName: r.property?.propertyName ?? null,
            incomeCode: r.incomeCode,
            incomeCategory: r.incomeCategory as OtherIncomeCategory,
            title: r.title,
            description: r.description,
            currency: r.currency,
            amount: r.amount.toFixed(2),
            receivedDate: isoDateOnly(r.receivedDate),
            paymentMethod: r.paymentMethod as PaymentMethod,
            referenceNumber: r.referenceNumber,
            status: r.status as OtherIncomeData['status'],
            reversalReason: r.reversalReason,
            notes: r.notes,
            recordedByName: r.recordedByUser?.fullName ?? null,
            createdAt: r.createdAt.toISOString(),
          })),
        };
      },
    );
  }

  async createOtherIncome(
    actorUserId: string,
    organizationId: string,
    input: CreateOtherIncomeInput,
    meta: RequestMetadata,
  ): Promise<OtherIncomeData> {
    const amountPaise = toPaise(input.amount);
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['expenses.manage', 'expenses.create']);

        if (input.propertyId) {
          const prop = await tx.property.findFirst({
            where: { organizationId, id: input.propertyId },
          });
          if (!prop) throw notFound('Property was not found in active organization');
        }

        const incomeCode = await this.nextSequenceCode(
          tx,
          'other_income_records',
          'income_code',
          'INC',
          organizationId,
        );
        const created = await tx.otherIncomeRecord.create({
          data: {
            organizationId,
            propertyId: input.propertyId ?? null,
            incomeCode,
            incomeCategory: input.incomeCategory,
            title: input.title.trim(),
            description: input.description ?? null,
            currency: 'INR',
            amount: new Prisma.Decimal(fromPaise(amountPaise)),
            receivedDate: new Date(`${input.receivedDate}T00:00:00.000Z`),
            paymentMethod: input.paymentMethod,
            referenceNumber: input.referenceNumber ?? null,
            status: 'confirmed',
            notes: input.notes ?? null,
            recordedByUserId: actorUserId,
          },
          include: {
            property: { select: { propertyName: true } },
            recordedByUser: { select: { fullName: true } },
          },
        });

        await this.recordExpenseAudit(tx, {
          organizationId,
          entityType: 'other_income',
          entityId: created.id,
          action: 'OTHER_INCOME_RECORDED',
          newState: { incomeCode: created.incomeCode, amount: created.amount.toFixed(2) },
          actorUserId,
        });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'OTHER_INCOME_RECORDED',
          targetType: 'other_income_record',
          targetId: created.id,
          metadata: { incomeCode: created.incomeCode, amount: created.amount.toFixed(2) },
          ipAddress: meta.ipAddress,
        });

        return {
          id: created.id,
          organizationId: created.organizationId,
          propertyId: created.propertyId,
          propertyName: created.property?.propertyName ?? null,
          incomeCode: created.incomeCode,
          incomeCategory: created.incomeCategory as OtherIncomeCategory,
          title: created.title,
          description: created.description,
          currency: created.currency,
          amount: created.amount.toFixed(2),
          receivedDate: isoDateOnly(created.receivedDate),
          paymentMethod: created.paymentMethod as PaymentMethod,
          referenceNumber: created.referenceNumber,
          status: created.status as OtherIncomeData['status'],
          reversalReason: created.reversalReason,
          notes: created.notes,
          recordedByName: created.recordedByUser?.fullName ?? null,
          createdAt: created.createdAt.toISOString(),
        };
      },
    );
  }

  async getCashFlowAccount(
    actorUserId: string,
    organizationId: string,
    propertyId?: string,
  ): Promise<CashFlowAccountData | null> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['accounting.reports.view', 'expenses.view']);
        const acc = await tx.cashFlowAccount.findFirst({
          where: { organizationId, propertyId: propertyId ?? null },
        });
        if (!acc) return null;
        return {
          id: acc.id,
          organizationId: acc.organizationId,
          propertyId: acc.propertyId,
          accountName: acc.accountName,
          currency: acc.currency,
          openingBalance: acc.openingBalance.toFixed(2),
          openingBalanceDate: isoDateOnly(acc.openingBalanceDate),
          notes: acc.notes,
          updatedAt: acc.updatedAt.toISOString(),
        };
      },
    );
  }

  async upsertCashFlowAccount(
    actorUserId: string,
    organizationId: string,
    input: UpsertCashFlowAccountInput,
    meta: RequestMetadata,
  ): Promise<CashFlowAccountData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['expenses.manage', 'expenses.categories.manage']);

        if (input.propertyId) {
          const prop = await tx.property.findFirst({
            where: { organizationId, id: input.propertyId },
          });
          if (!prop) throw notFound('Property was not found in active organization');
        }

        const existing = await tx.cashFlowAccount.findFirst({
          where: { organizationId, propertyId: input.propertyId ?? null },
        });
        const data = {
          accountName: input.accountName.trim(),
          openingBalance: new Prisma.Decimal(fromPaise(toPaise(input.openingBalance))),
          openingBalanceDate: new Date(`${input.openingBalanceDate}T00:00:00.000Z`),
          notes: input.notes ?? null,
        };
        const saved = existing
          ? await tx.cashFlowAccount.update({ where: { id: existing.id }, data })
          : await tx.cashFlowAccount.create({
              data: {
                organizationId,
                propertyId: input.propertyId ?? null,
                currency: 'INR',
                ...data,
              },
            });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'CASH_FLOW_ACCOUNT_SAVED',
          targetType: 'cash_flow_account',
          targetId: saved.id,
          metadata: { openingBalance: saved.openingBalance.toFixed(2) },
          ipAddress: meta.ipAddress,
        });

        return {
          id: saved.id,
          organizationId: saved.organizationId,
          propertyId: saved.propertyId,
          accountName: saved.accountName,
          currency: saved.currency,
          openingBalance: saved.openingBalance.toFixed(2),
          openingBalanceDate: isoDateOnly(saved.openingBalanceDate),
          notes: saved.notes,
          updatedAt: saved.updatedAt.toISOString(),
        };
      },
    );
  }

  // ===========================================================================
  // 9. Accounting Summary, Accrual vs Cash P&L, Cash Flow & Property Reports
  // ===========================================================================

  private async computeFinancialDatasetInTx(
    tx: DbClient,
    organizationId: string,
    query: { propertyId?: string; fromDate?: string; toDate?: string },
  ) {
    const todayIso = todayIstIsoDate();
    const fromIso = query.fromDate ?? `${todayIso.slice(0, 7)}-01`;
    const toIso = query.toDate ?? todayIso;
    const fromDay = new Date(`${fromIso}T00:00:00.000Z`);
    const toDay = new Date(`${toIso}T23:59:59.999Z`);

    const [
      properties,
      expenses,
      expensePayments,
      invoices,
      rentPayments,
      rentRefunds,
      otherIncome,
      cashAccount,
    ] = await Promise.all([
      tx.property.findMany({
        where: {
          organizationId,
          ...(query.propertyId ? { id: query.propertyId } : {}),
        },
        select: { id: true, propertyName: true },
      }),
      tx.expense.findMany({
        where: {
          organizationId,
          isArchived: false,
          ...(query.propertyId ? { propertyId: query.propertyId } : {}),
          expenseDate: { gte: fromDay, lte: toDay },
        },
        include: { category: { select: { id: true, categoryKey: true, displayName: true } } },
      }),
      tx.expensePayment.findMany({
        where: {
          organizationId,
          status: 'completed',
          ...(query.propertyId ? { propertyId: query.propertyId } : {}),
          paymentDate: { gte: fromDay, lte: toDay },
        },
      }),
      tx.invoice.findMany({
        where: {
          organizationId,
          ...(query.propertyId ? { propertyId: query.propertyId } : {}),
          status: { notIn: ['draft', 'cancelled', 'void'] },
          invoiceDate: { gte: fromDay, lte: toDay },
        },
        select: {
          propertyId: true,
          totalAmount: true,
          additionalChargesTotal: true,
          lateFeeTotal: true,
        },
      }),
      tx.payment.findMany({
        where: {
          organizationId,
          ...(query.propertyId ? { propertyId: query.propertyId } : {}),
          status: { in: ['successful', 'partially_refunded', 'refunded'] },
          paymentDate: { gte: fromDay, lte: toDay },
        },
        select: { propertyId: true, amount: true, paymentDate: true },
      }),
      tx.paymentRefund.findMany({
        where: {
          organizationId,
          status: 'completed',
          ...(query.propertyId ? { payment: { propertyId: query.propertyId } } : {}),
          refundDate: { gte: fromDay, lte: toDay },
        },
        select: { amount: true, refundDate: true, payment: { select: { propertyId: true } } },
      }),
      tx.otherIncomeRecord.findMany({
        where: {
          organizationId,
          status: 'confirmed',
          ...(query.propertyId ? { propertyId: query.propertyId } : {}),
          receivedDate: { gte: fromDay, lte: toDay },
        },
      }),
      tx.cashFlowAccount.findFirst({
        where: {
          organizationId,
          propertyId: query.propertyId ?? null,
        },
      }),
    ]);

    return {
      todayIso,
      fromIso,
      toIso,
      properties,
      expenses,
      expensePayments,
      invoices,
      rentPayments,
      rentRefunds,
      otherIncome,
      cashAccount,
    };
  }

  async getAccountingSummaryInTx(
    tx: DbClient,
    organizationId: string,
    query: { propertyId?: string; fromDate?: string; toDate?: string },
  ): Promise<AccountingSummaryReportData> {
    const ds = await this.computeFinancialDatasetInTx(tx, organizationId, query);
    const thisMonthKey = ds.todayIso.slice(0, 7);

    let totalApprovedPaise = 0;
    let thisMonthExpensesPaise = 0;
    let totalExpensesPaidPaise = 0;
    let totalExpensesPayablePaise = 0;
    let pendingApprovalCount = 0;
    let overdueExpensesCount = 0;
    let operatingPaise = 0;
    let utilityPaise = 0;
    let maintenancePaise = 0;
    let salaryPaise = 0;
    let assetPaise = 0;

    const catMap = new Map<
      string,
      {
        categoryId: string;
        categoryKey: string;
        categoryName: string;
        total: number;
        paid: number;
        count: number;
      }
    >();
    const monthlyMap = new Map<string, { inflows: number; outflows: number; approved: number }>();

    for (const e of ds.expenses) {
      if (e.status === 'pending_approval') pendingApprovalCount += 1;
      if (e.status === 'overdue') overdueExpensesCount += 1;
      if (!(APPROVED_EXPENSE_STATUSES as readonly string[]).includes(e.status)) {
        continue;
      }

      const amtP = toPaise(e.amount);
      const dueP = toPaise(e.balanceDue);
      const dayIso = isoDateOnly(e.expenseDate);
      const mKey = dayIso.slice(0, 7);

      totalApprovedPaise += amtP;
      totalExpensesPayablePaise += dueP;
      if (mKey === thisMonthKey) thisMonthExpensesPaise += amtP;

      if (e.expenseType === 'utility') utilityPaise += amtP;
      else if (e.expenseType === 'maintenance') maintenancePaise += amtP;
      else if (e.expenseType === 'salary') salaryPaise += amtP;
      else if (e.expenseType === 'asset') assetPaise += amtP;
      else operatingPaise += amtP;

      const cBucket = catMap.get(e.category.id) ?? {
        categoryId: e.category.id,
        categoryKey: e.category.categoryKey,
        categoryName: e.category.displayName,
        total: 0,
        paid: 0,
        count: 0,
      };
      cBucket.total += amtP;
      cBucket.paid += toPaise(e.paidAmount);
      cBucket.count += 1;
      catMap.set(e.category.id, cBucket);

      const mBucket = monthlyMap.get(mKey) ?? { inflows: 0, outflows: 0, approved: 0 };
      mBucket.approved += amtP;
      monthlyMap.set(mKey, mBucket);
    }

    for (const ep of ds.expensePayments) {
      const amtP = toPaise(ep.amount);
      totalExpensesPaidPaise += amtP;
      const mKey = isoDateOnly(ep.paymentDate).slice(0, 7);
      const mBucket = monthlyMap.get(mKey) ?? { inflows: 0, outflows: 0, approved: 0 };
      mBucket.outflows += amtP;
      monthlyMap.set(mKey, mBucket);
    }

    let rentBilledPaise = 0;
    let utilityRecoveriesPaise = 0;
    let lateFeesRefPaise = 0;
    for (const inv of ds.invoices) {
      rentBilledPaise += toPaise(inv.totalAmount);
      utilityRecoveriesPaise += toPaise(inv.additionalChargesTotal);
      lateFeesRefPaise += toPaise(inv.lateFeeTotal);
    }

    let rentGrossPaise = 0;
    for (const p of ds.rentPayments) {
      const amtP = toPaise(p.amount);
      rentGrossPaise += amtP;
      const mKey = isoDateOnly(p.paymentDate).slice(0, 7);
      const mBucket = monthlyMap.get(mKey) ?? { inflows: 0, outflows: 0, approved: 0 };
      mBucket.inflows += amtP;
      monthlyMap.set(mKey, mBucket);
    }

    let refundsPaise = 0;
    for (const rf of ds.rentRefunds) {
      const rfP = toPaise(rf.amount);
      refundsPaise += rfP;
      const mKey = isoDateOnly(rf.refundDate).slice(0, 7);
      const mBucket = monthlyMap.get(mKey) ?? { inflows: 0, outflows: 0, approved: 0 };
      mBucket.inflows -= rfP;
      monthlyMap.set(mKey, mBucket);
    }

    let otherIncomePaise = 0;
    for (const inc of ds.otherIncome) {
      const amtP = toPaise(inc.amount);
      otherIncomePaise += amtP;
      const mKey = isoDateOnly(inc.receivedDate).slice(0, 7);
      const mBucket = monthlyMap.get(mKey) ?? { inflows: 0, outflows: 0, approved: 0 };
      mBucket.inflows += amtP;
      monthlyMap.set(mKey, mBucket);
    }

    const rentNetPaise = Math.max(0, rentGrossPaise - refundsPaise);
    const totalInflowsPaise = rentNetPaise + otherIncomePaise;
    const netCashOperatingPaise = totalInflowsPaise - totalExpensesPaidPaise;

    return {
      currency: 'INR',
      fromDate: ds.fromIso,
      toDate: ds.toIso,
      totalExpensesApproved: fromPaise(totalApprovedPaise),
      thisMonthExpenses: fromPaise(thisMonthExpensesPaise),
      totalExpensesPaid: fromPaise(totalExpensesPaidPaise),
      totalExpensesPayable: fromPaise(totalExpensesPayablePaise),
      pendingApprovalCount,
      overdueExpensesCount,
      operatingExpensesTotal: fromPaise(operatingPaise),
      utilityExpensesTotal: fromPaise(utilityPaise),
      maintenanceExpensesTotal: fromPaise(maintenancePaise),
      salaryExpensesTotal: fromPaise(salaryPaise),
      assetExpensesTotal: fromPaise(assetPaise),
      rentBilledTotal: fromPaise(rentBilledPaise),
      rentCollectedNetTotal: fromPaise(rentNetPaise),
      lateFeesCollectedRef: fromPaise(lateFeesRefPaise),
      utilityRecoveriesBilled: fromPaise(utilityRecoveriesPaise),
      otherIncomeTotal: fromPaise(otherIncomePaise),
      refundsTotal: fromPaise(refundsPaise),
      netCashOperatingBalance: fromPaise(netCashOperatingPaise),
      byCategory: Array.from(catMap.values())
        .sort((a, b) => b.total - a.total)
        .map((c) => ({
          categoryId: c.categoryId,
          categoryKey: c.categoryKey,
          categoryName: c.categoryName,
          totalAmount: fromPaise(c.total),
          paidAmount: fromPaise(c.paid),
          count: c.count,
        })),
      monthlyTrend: Array.from(monthlyMap.entries())
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([monthKey, m]) => ({
          monthKey,
          cashInflows: fromPaise(m.inflows),
          expenseOutflows: fromPaise(m.outflows),
          approvedExpenses: fromPaise(m.approved),
          netCashMovement: fromPaise(m.inflows - m.outflows),
        })),
    };
  }

  async getAccountingSummary(
    actorUserId: string,
    organizationId: string,
    query: { propertyId?: string; fromDate?: string; toDate?: string },
  ): Promise<AccountingSummaryReportData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, [
          'accounting.reports.view',
          'expenses.view',
          'expenses.manage',
        ]);
        return this.getAccountingSummaryInTx(tx, organizationId, query);
      },
    );
  }

  async getProfitLossReport(
    actorUserId: string,
    organizationId: string,
    query: { propertyId?: string; fromDate?: string; toDate?: string },
  ): Promise<ProfitLossReportData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['accounting.reports.view', 'expenses.manage']);

        const ds = await this.computeFinancialDatasetInTx(tx, organizationId, query);

        let rentBilledP = 0;
        let otherIncomeP = 0;
        let opExpP = 0;
        let utilExpP = 0;
        let maintExpP = 0;
        let salExpP = 0;
        let assetExpP = 0;
        let rentGrossP = 0;
        let refundsP = 0;
        let cashPaidExpP = 0;

        const propAcc = new Map<
          string,
          {
            propertyId: string;
            propertyName: string;
            rentBilled: number;
            rentGross: number;
            refunds: number;
            otherIncome: number;
            approvedExpenses: number;
            expensesPaid: number;
            operating: number;
            utility: number;
            maintenance: number;
            salary: number;
          }
        >();
        for (const p of ds.properties) {
          propAcc.set(p.id, {
            propertyId: p.id,
            propertyName: p.propertyName,
            rentBilled: 0,
            rentGross: 0,
            refunds: 0,
            otherIncome: 0,
            approvedExpenses: 0,
            expensesPaid: 0,
            operating: 0,
            utility: 0,
            maintenance: 0,
            salary: 0,
          });
        }

        for (const inv of ds.invoices) {
          const amt = toPaise(inv.totalAmount);
          rentBilledP += amt;
          const b = propAcc.get(inv.propertyId);
          if (b) b.rentBilled += amt;
        }
        for (const inc of ds.otherIncome) {
          const amt = toPaise(inc.amount);
          otherIncomeP += amt;
          if (inc.propertyId) {
            const b = propAcc.get(inc.propertyId);
            if (b) b.otherIncome += amt;
          }
        }
        for (const p of ds.rentPayments) {
          const amt = toPaise(p.amount);
          rentGrossP += amt;
          const b = propAcc.get(p.propertyId);
          if (b) b.rentGross += amt;
        }
        for (const rf of ds.rentRefunds) {
          const amt = toPaise(rf.amount);
          refundsP += amt;
          const b = propAcc.get(rf.payment.propertyId);
          if (b) b.refunds += amt;
        }
        for (const e of ds.expenses) {
          if (!(APPROVED_EXPENSE_STATUSES as readonly string[]).includes(e.status)) continue;
          const amt = toPaise(e.amount);
          if (e.expenseType === 'utility') utilExpP += amt;
          else if (e.expenseType === 'maintenance') maintExpP += amt;
          else if (e.expenseType === 'salary') salExpP += amt;
          else if (e.expenseType === 'asset') assetExpP += amt;
          else opExpP += amt;

          if (e.propertyId) {
            const b = propAcc.get(e.propertyId);
            if (b) {
              b.approvedExpenses += amt;
              if (e.expenseType === 'utility') b.utility += amt;
              else if (e.expenseType === 'maintenance') b.maintenance += amt;
              else if (e.expenseType === 'salary') b.salary += amt;
              else b.operating += amt;
            }
          }
        }
        for (const ep of ds.expensePayments) {
          const amt = toPaise(ep.amount);
          cashPaidExpP += amt;
          if (ep.propertyId) {
            const b = propAcc.get(ep.propertyId);
            if (b) b.expensesPaid += amt;
          }
        }

        const totalAccrualRev = rentBilledP + otherIncomeP;
        const totalApprovedExp = opExpP + utilExpP + maintExpP + salExpP + assetExpP;
        const rentNetP = Math.max(0, rentGrossP - refundsP);
        const totalCashIn = rentNetP + otherIncomeP;

        const byProperty: PropertyFinancialReportItem[] = Array.from(propAcc.values()).map((b) => {
          const netRent = Math.max(0, b.rentGross - b.refunds);
          const cashIn = netRent + b.otherIncome;
          return {
            propertyId: b.propertyId,
            propertyName: b.propertyName,
            rentBilled: fromPaise(b.rentBilled),
            rentCollectedNet: fromPaise(netRent),
            otherIncomeCollected: fromPaise(b.otherIncome),
            totalCashInflows: fromPaise(cashIn),
            approvedExpenses: fromPaise(b.approvedExpenses),
            expensesPaid: fromPaise(b.expensesPaid),
            operatingExpenses: fromPaise(b.operating),
            utilityExpenses: fromPaise(b.utility),
            maintenanceExpenses: fromPaise(b.maintenance),
            salaryExpenses: fromPaise(b.salary),
            netCashFlow: fromPaise(cashIn - b.expensesPaid),
            accrualOperatingMargin: fromPaise(b.rentBilled + b.otherIncome - b.approvedExpenses),
          };
        });

        return {
          currency: 'INR',
          fromDate: ds.fromIso,
          toDate: ds.toIso,
          methodologyNote:
            'Accrual summary compares billed rent + confirmed non-rent income against approved expenses. Cash summary compares net collected cash (gross receipts minus refunds) + confirmed other income against completed expense payments. Pending bills and unpaid invoices are strictly excluded from cash movement.',
          accrualBasis: {
            rentRevenueBilled: fromPaise(rentBilledP),
            otherIncomeConfirmed: fromPaise(otherIncomeP),
            totalAccrualRevenue: fromPaise(totalAccrualRev),
            operatingExpensesApproved: fromPaise(opExpP),
            utilityExpensesApproved: fromPaise(utilExpP),
            maintenanceExpensesApproved: fromPaise(maintExpP),
            salaryExpensesApproved: fromPaise(salExpP),
            assetExpensesApproved: fromPaise(assetExpP),
            totalApprovedExpenses: fromPaise(totalApprovedExp),
            accrualOperatingSurplusDeficit: fromPaise(totalAccrualRev - totalApprovedExp),
          },
          cashBasis: {
            rentCollectionsGross: fromPaise(rentGrossP),
            refundsDeducted: fromPaise(refundsP),
            rentCollectionsNet: fromPaise(rentNetP),
            otherIncomeReceived: fromPaise(otherIncomeP),
            totalCashInflows: fromPaise(totalCashIn),
            expensePaymentsMade: fromPaise(cashPaidExpP),
            netCashFlow: fromPaise(totalCashIn - cashPaidExpP),
          },
          byProperty,
        };
      },
    );
  }

  async getCashFlowReport(
    actorUserId: string,
    organizationId: string,
    query: { propertyId?: string; fromDate?: string; toDate?: string },
  ): Promise<CashFlowReportData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['accounting.reports.view', 'expenses.manage']);

        const ds = await this.computeFinancialDatasetInTx(tx, organizationId, query);
        const openingPaise = ds.cashAccount ? toPaise(ds.cashAccount.openingBalance) : 0;

        let rentGrossP = 0;
        let refundsP = 0;
        let otherIncomeP = 0;
        let expensePaidP = 0;

        const bucketMap = new Map<string, { inflows: number; outflows: number }>();

        for (const p of ds.rentPayments) {
          const amt = toPaise(p.amount);
          rentGrossP += amt;
          const d = isoDateOnly(p.paymentDate);
          const cur = bucketMap.get(d) ?? { inflows: 0, outflows: 0 };
          cur.inflows += amt;
          bucketMap.set(d, cur);
        }
        for (const rf of ds.rentRefunds) {
          const amt = toPaise(rf.amount);
          refundsP += amt;
          const d = isoDateOnly(rf.refundDate);
          const cur = bucketMap.get(d) ?? { inflows: 0, outflows: 0 };
          cur.outflows += amt;
          bucketMap.set(d, cur);
        }
        for (const inc of ds.otherIncome) {
          const amt = toPaise(inc.amount);
          otherIncomeP += amt;
          const d = isoDateOnly(inc.receivedDate);
          const cur = bucketMap.get(d) ?? { inflows: 0, outflows: 0 };
          cur.inflows += amt;
          bucketMap.set(d, cur);
        }
        for (const ep of ds.expensePayments) {
          const amt = toPaise(ep.amount);
          expensePaidP += amt;
          const d = isoDateOnly(ep.paymentDate);
          const cur = bucketMap.get(d) ?? { inflows: 0, outflows: 0 };
          cur.outflows += amt;
          bucketMap.set(d, cur);
        }

        const netRentP = Math.max(0, rentGrossP - refundsP);
        const totalInP = netRentP + otherIncomeP;
        const netMovementP = totalInP - expensePaidP;
        const closingP = openingPaise + netMovementP;

        return {
          currency: 'INR',
          fromDate: ds.fromIso,
          toDate: ds.toIso,
          openingBalanceConfigured: Boolean(ds.cashAccount),
          openingCashBalance: fromPaise(openingPaise),
          openingBalanceDate: ds.cashAccount
            ? isoDateOnly(ds.cashAccount.openingBalanceDate)
            : null,
          moneyReceivedRentNet: fromPaise(netRentP),
          moneyReceivedOtherIncome: fromPaise(otherIncomeP),
          totalMoneyReceived: fromPaise(totalInP),
          refundsOutflow: fromPaise(refundsP),
          moneySpentExpenses: fromPaise(expensePaidP),
          netCashMovement: fromPaise(netMovementP),
          closingCashBalance: fromPaise(closingP),
          dailyBuckets: Array.from(bucketMap.entries())
            .sort(([a], [b]) => a.localeCompare(b))
            .map(([date, b]) => ({
              date,
              cashInflows: fromPaise(b.inflows),
              cashOutflows: fromPaise(b.outflows),
              netMovement: fromPaise(b.inflows - b.outflows),
            })),
        };
      },
    );
  }

  async exportFinancialReportPdf(
    actorUserId: string,
    organizationId: string,
    query: { propertyId?: string; fromDate?: string; toDate?: string },
  ): Promise<{ buffer: Buffer; filename: string }> {
    const [pnl, cashFlow, org] = await Promise.all([
      this.getProfitLossReport(actorUserId, organizationId, query),
      this.getCashFlowReport(actorUserId, organizationId, query),
      withTenantContext(
        this.prisma,
        this.env.DB_APP_ROLE,
        { userId: actorUserId, organizationId },
        async (tx) => {
          const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
          assertAnyPermission(ctx.permissions, [
            'accounting.reports.export',
            'accounting.reports.view',
          ]);
          return tx.organization.findUnique({
            where: { id: organizationId },
            select: { name: true },
          });
        },
      ),
    ]);
    return {
      buffer: buildAccountingReportPdf(org?.name ?? 'Roomorah PG', pnl, cashFlow),
      filename: `roomorah-financial-report-${pnl.fromDate}-to-${pnl.toDate}.pdf`,
    };
  }
}
