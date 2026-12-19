import { Prisma, type PrismaClient } from '@prisma/client';
import type {
  AssignStaffShiftInput,
  CreateStaffInput,
  CreateStaffLeaveRequestInput,
  CreateStaffPerformanceNoteInput,
  CreateStaffRoleInput,
  CreateStaffShiftInput,
  GenerateStaffPayrollInput,
  MarkStaffAttendanceInput,
  PaymentMethod,
  PermissionKey,
  RecordStaffSalaryPaymentInput,
  ReviewStaffLeaveRequestInput,
  StaffAttendanceData,
  StaffAttendanceReportData,
  StaffAttendanceStatus,
  StaffBankDetails,
  StaffDashboardSummaryData,
  StaffDetailData,
  StaffDocumentData,
  StaffDocumentType,
  StaffEmploymentStatus,
  StaffEmploymentType,
  StaffLeaveBalanceData,
  StaffLeaveRequestData,
  StaffLeaveStatus,
  StaffLeaveType,
  StaffMemberData,
  StaffPayrollData,
  StaffPayrollStatus,
  StaffPerformanceNoteData,
  StaffPerformanceNoteType,
  StaffRoleData,
  StaffSalaryPaymentData,
  StaffSalaryStructureData,
  StaffShiftAssignmentData,
  StaffShiftData,
  StaffShiftType,
  UpdateStaffInput,
  UpdateStaffRoleInput,
  UpdateStaffShiftInput,
  UpdateStaffStatusInput,
  UpsertStaffSalaryStructureInput,
} from '@roomorah/shared-types';
import type { AppEnv } from '../config/env.js';
import { daysInMonth, fromPaise, toPaise, todayIstIsoDate } from '../lib/billing-math.js';
import { badRequest, conflict, forbidden, notFound, unauthorized } from '../lib/errors.js';
import { withTenantContext, type DbClient } from '../lib/prisma.js';
import { buildSalarySlipPdf } from '../lib/staff-pdf.js';
import {
  assertStaffDocumentPath,
  assertStaffPhotoPath,
  buildStaffDocumentPath,
  buildStaffPhotoPath,
  type LogoStorageAdapter,
  signStaffDocumentToken,
  validateLogoFile,
  validateTenantDocumentFile,
  verifyStaffDocumentToken,
} from '../lib/storage.js';
import { writeAuditLog } from './audit.service.js';
import { loadActiveMembershipContext } from './rbac.service.js';

interface RequestMetadata {
  ipAddress?: string;
}

const DEFAULT_LEAVE_ALLOCATIONS: Record<StaffLeaveType, string> = {
  casual: '12.0',
  sick: '8.0',
  emergency: '5.0',
  unpaid: '30.0',
};

function assertAnyPermission(
  permissions: readonly PermissionKey[],
  allowed: readonly PermissionKey[],
): void {
  if (!allowed.some((perm) => permissions.includes(perm))) {
    throw forbidden(`Missing required permission (${allowed.join(' or ')})`);
  }
}

function isoDateOnly(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function toUtcDate(dayIso: string): Date {
  return new Date(`${dayIso}T00:00:00.000Z`);
}

function parseShiftMinutes(timeStr: string): number {
  const [hStr, mStr] = timeStr.split(':');
  return Number(hStr) * 60 + Number(mStr);
}

function shiftsTimeOverlap(
  a: { startTime: string; endTime: string; crossesMidnight: boolean },
  b: { startTime: string; endTime: string; crossesMidnight: boolean },
): boolean {
  const aStart = parseShiftMinutes(a.startTime);
  let aEnd = parseShiftMinutes(a.endTime);
  if (a.crossesMidnight || aEnd <= aStart) aEnd += 1440;

  const bStart = parseShiftMinutes(b.startTime);
  let bEnd = parseShiftMinutes(b.endTime);
  if (b.crossesMidnight || bEnd <= bStart) bEnd += 1440;

  return aStart < bEnd && bStart < aEnd;
}

function enumerateMonthDays(periodKey: string): string[] {
  const [yStr, mStr] = periodKey.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const total = daysInMonth(year, month);
  const out: string[] = [];
  for (let day = 1; day <= total; day += 1) {
    out.push(`${yStr}-${mStr}-${String(day).padStart(2, '0')}`);
  }
  return out;
}

export class StaffService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly env: AppEnv,
    private readonly storage: LogoStorageAdapter,
  ) {}

  private async nextSequenceCode(
    tx: DbClient,
    table:
      | 'staff'
      | 'staff_shifts'
      | 'staff_leave_requests'
      | 'staff_payroll'
      | 'staff_salary_payments'
      | 'expenses'
      | 'expense_payments',
    column:
      | 'staff_code'
      | 'shift_code'
      | 'request_code'
      | 'payroll_code'
      | 'payment_code'
      | 'expense_code',
    prefix: 'STF' | 'SHF' | 'LEV' | 'PAYR' | 'SALP' | 'EXP' | 'EPAY',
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

  /**
   * Resolves property-level access for the authenticated member.
   * Owners, Super Admins, and Accountants see all organization properties;
   * operational staff linked to explicit `staffPropertyAssignments` are restricted
   * to their assigned property IDs cleanly at the server layer.
   */
  private async resolveAllowedPropertyIdsInTx(
    tx: DbClient,
    actorUserId: string,
    organizationId: string,
    roleName: string,
  ): Promise<Set<string> | null> {
    if (roleName === 'SUPER_ADMIN' || roleName === 'BUSINESS_OWNER' || roleName === 'ACCOUNTANT') {
      return null;
    }

    const linkedStaff = await tx.staff.findFirst({
      where: { organizationId, userId: actorUserId, isDeleted: false },
      include: {
        propertyAssignments: {
          where: { isActive: true },
          select: { propertyId: true },
        },
      },
    });
    if (!linkedStaff || linkedStaff.propertyAssignments.length === 0) {
      return null;
    }
    return new Set(linkedStaff.propertyAssignments.map((p) => p.propertyId));
  }

  private assertPropertyAllowed(
    allowedPropertyIds: Set<string> | null,
    propertyIds: readonly string[],
  ): void {
    if (!allowedPropertyIds) return;
    if (propertyIds.length === 0 || !propertyIds.some((pid) => allowedPropertyIds.has(pid))) {
      throw forbidden('Cross-property staff access denied for your assigned property scope');
    }
  }

  private async logActivityInTx(
    tx: DbClient,
    params: {
      organizationId: string;
      staffId: string;
      action: string;
      entityType: string;
      entityId: string;
      previousState?: Record<string, unknown>;
      newState?: Record<string, unknown>;
      actorUserId?: string | null;
    },
  ): Promise<void> {
    await tx.staffActivityLog.create({
      data: {
        organizationId: params.organizationId,
        staffId: params.staffId,
        action: params.action,
        entityType: params.entityType,
        entityId: params.entityId,
        previousState: (params.previousState ?? {}) as Prisma.InputJsonValue,
        newState: (params.newState ?? {}) as Prisma.InputJsonValue,
        actorUserId: params.actorUserId ?? null,
      },
    });
  }

  private mapRole(row: {
    id: string;
    organizationId: string | null;
    roleKey: string;
    displayName: string;
    description: string | null;
    rbacRoleName: string | null;
    defaultPermissions: string[];
    isSystem: boolean;
    isActive: boolean;
    createdAt: Date;
    updatedAt: Date;
  }): StaffRoleData {
    return {
      id: row.id,
      organizationId: row.organizationId,
      roleKey: row.roleKey,
      displayName: row.displayName,
      description: row.description,
      rbacRoleName: row.rbacRoleName,
      defaultPermissions: row.defaultPermissions,
      isSystem: row.isSystem,
      isActive: row.isActive,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private mapStaffMember(
    row: {
      id: string;
      organizationId: string;
      userId: string | null;
      staffCode: string;
      fullName: string;
      photoPath: string | null;
      photoMimeType: string | null;
      phoneNumber: string;
      email: string | null;
      address: string | null;
      emergencyContactName: string | null;
      emergencyContactPhone: string | null;
      emergencyContactRelation: string | null;
      joiningDate: Date;
      relievingDate: Date | null;
      employmentType: string;
      staffRoleId: string | null;
      designation: string;
      employmentStatus: string;
      bankDetails: Prisma.JsonValue;
      notes: string | null;
      createdAt: Date;
      updatedAt: Date;
      propertyAssignments: readonly {
        id: string;
        propertyId: string;
        isPrimary: boolean;
        assignedFrom: Date;
        assignedTo: Date | null;
        isActive: boolean;
        property: { propertyName: string; propertyCode: string };
      }[];
      shiftAssignments?: readonly {
        isActive: boolean;
        shift: { shiftName: string };
      }[];
      salaryStructures?: readonly {
        isActive: boolean;
        netMonthlySalary: Prisma.Decimal;
      }[];
    },
    canViewBankAndSalary: boolean,
  ): StaffMemberData {
    const activeShift = row.shiftAssignments?.find((s) => s.isActive);
    const activeSalary = row.salaryStructures?.find((s) => s.isActive);
    return {
      id: row.id,
      organizationId: row.organizationId,
      userId: row.userId,
      staffCode: row.staffCode,
      fullName: row.fullName,
      hasPhoto: Boolean(row.photoPath),
      photoMimeType: row.photoMimeType,
      phoneNumber: row.phoneNumber,
      email: row.email,
      address: row.address,
      emergencyContactName: row.emergencyContactName,
      emergencyContactPhone: row.emergencyContactPhone,
      emergencyContactRelation: row.emergencyContactRelation,
      joiningDate: isoDateOnly(row.joiningDate),
      relievingDate: row.relievingDate ? isoDateOnly(row.relievingDate) : null,
      employmentType: row.employmentType as StaffEmploymentType,
      staffRoleId: row.staffRoleId,
      designation: row.designation,
      employmentStatus: row.employmentStatus as StaffEmploymentStatus,
      bankDetails: canViewBankAndSalary ? ((row.bankDetails as StaffBankDetails) ?? {}) : null,
      bankDetailsMasked: !canViewBankAndSalary,
      notes: row.notes,
      assignedProperties: row.propertyAssignments.map((p) => ({
        id: p.id,
        propertyId: p.propertyId,
        propertyName: p.property.propertyName,
        propertyCode: p.property.propertyCode,
        isPrimary: p.isPrimary,
        assignedFrom: isoDateOnly(p.assignedFrom),
        assignedTo: p.assignedTo ? isoDateOnly(p.assignedTo) : null,
        isActive: p.isActive,
      })),
      activeShiftName: activeShift?.shift.shiftName ?? null,
      activeSalaryNetMonthly:
        canViewBankAndSalary && activeSalary ? activeSalary.netMonthlySalary.toFixed(2) : null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  private mapPayroll(row: {
    id: string;
    organizationId: string;
    staffId: string;
    propertyId: string | null;
    payrollCode: string;
    payrollPeriodKey: string;
    periodStart: Date;
    periodEnd: Date;
    currency: string;
    workingDays: number;
    presentDays: Prisma.Decimal;
    halfDays: Prisma.Decimal;
    absentDays: Prisma.Decimal;
    unpaidLeaveDays: Prisma.Decimal;
    paidLeaveDays: Prisma.Decimal;
    basicAmount: Prisma.Decimal;
    allowancesAmount: Prisma.Decimal;
    bonusesAmount: Prisma.Decimal;
    grossEarnings: Prisma.Decimal;
    attendanceDeduction: Prisma.Decimal;
    otherDeductions: Prisma.Decimal;
    netPayable: Prisma.Decimal;
    paidAmount: Prisma.Decimal;
    balanceDue: Prisma.Decimal;
    status: string;
    notes: string | null;
    approvedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
    staff: { staffCode: string; fullName: string; designation: string };
    property: { propertyName: string } | null;
    approvedByUser: { fullName: string } | null;
    items: readonly { id: string; itemType: string; label: string; amount: Prisma.Decimal }[];
    payments: readonly {
      id: string;
      organizationId: string;
      payrollId: string;
      staffId: string;
      propertyId: string | null;
      expenseId: string | null;
      paymentCode: string;
      currency: string;
      amount: Prisma.Decimal;
      paymentMethod: string;
      paymentDate: Date;
      transactionReference: string | null;
      notes: string | null;
      createdAt: Date;
      property: { propertyName: string } | null;
      paidByUser: { fullName: string } | null;
    }[];
  }): StaffPayrollData {
    return {
      id: row.id,
      organizationId: row.organizationId,
      staffId: row.staffId,
      staffCode: row.staff.staffCode,
      staffName: row.staff.fullName,
      designation: row.staff.designation,
      propertyId: row.propertyId,
      propertyName: row.property?.propertyName ?? null,
      payrollCode: row.payrollCode,
      payrollPeriodKey: row.payrollPeriodKey,
      periodStart: isoDateOnly(row.periodStart),
      periodEnd: isoDateOnly(row.periodEnd),
      currency: row.currency,
      workingDays: row.workingDays,
      presentDays: row.presentDays.toFixed(1),
      halfDays: row.halfDays.toFixed(1),
      absentDays: row.absentDays.toFixed(1),
      unpaidLeaveDays: row.unpaidLeaveDays.toFixed(1),
      paidLeaveDays: row.paidLeaveDays.toFixed(1),
      basicAmount: row.basicAmount.toFixed(2),
      allowancesAmount: row.allowancesAmount.toFixed(2),
      bonusesAmount: row.bonusesAmount.toFixed(2),
      grossEarnings: row.grossEarnings.toFixed(2),
      attendanceDeduction: row.attendanceDeduction.toFixed(2),
      otherDeductions: row.otherDeductions.toFixed(2),
      netPayable: row.netPayable.toFixed(2),
      paidAmount: row.paidAmount.toFixed(2),
      balanceDue: row.balanceDue.toFixed(2),
      status: row.status as StaffPayrollStatus,
      notes: row.notes,
      approvedByName: row.approvedByUser?.fullName ?? null,
      approvedAt: row.approvedAt ? row.approvedAt.toISOString() : null,
      items: row.items.map((it) => ({
        id: it.id,
        itemType: it.itemType as 'earning' | 'deduction' | 'attendance_adjustment',
        label: it.label,
        amount: it.amount.toFixed(2),
      })),
      payments: row.payments.map((p) => ({
        id: p.id,
        organizationId: p.organizationId,
        payrollId: p.payrollId,
        payrollCode: row.payrollCode,
        staffId: p.staffId,
        staffCode: row.staff.staffCode,
        staffName: row.staff.fullName,
        propertyId: p.propertyId,
        propertyName: p.property?.propertyName ?? null,
        expenseId: p.expenseId,
        paymentCode: p.paymentCode,
        currency: p.currency,
        amount: p.amount.toFixed(2),
        paymentMethod: p.paymentMethod as PaymentMethod,
        paymentDate: isoDateOnly(p.paymentDate),
        transactionReference: p.transactionReference,
        notes: p.notes,
        paidByName: p.paidByUser?.fullName ?? null,
        createdAt: p.createdAt.toISOString(),
      })),
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }

  // ===========================================================================
  // 1. Staff Roles / Designations
  // ===========================================================================

  async listRoles(
    actorUserId: string,
    organizationId: string,
    includeInactive = false,
  ): Promise<{ roles: StaffRoleData[] }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['staff.view', 'staff.roles.manage', 'staff.manage']);

        const rows = await tx.staffRole.findMany({
          where: {
            OR: [{ organizationId: null }, { organizationId }],
            ...(includeInactive ? {} : { isActive: true }),
          },
          orderBy: [{ isSystem: 'desc' }, { displayName: 'asc' }],
        });
        return { roles: rows.map((r) => this.mapRole(r)) };
      },
    );
  }

  async createRole(
    actorUserId: string,
    organizationId: string,
    input: CreateStaffRoleInput,
    meta: RequestMetadata,
  ): Promise<StaffRoleData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['staff.roles.manage', 'staff.manage']);

        const dup = await tx.staffRole.findFirst({
          where: { organizationId, roleKey: input.roleKey },
        });
        if (dup) {
          throw conflict('STAFF_ROLE_DUPLICATE', 'Staff designation key already exists');
        }

        const created = await tx.staffRole.create({
          data: {
            organizationId,
            roleKey: input.roleKey,
            displayName: input.displayName.trim(),
            description: input.description ?? null,
            rbacRoleName: input.rbacRoleName ?? null,
            defaultPermissions: [...(input.defaultPermissions ?? [])],
            isSystem: false,
            isActive: true,
          },
        });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'STAFF_ROLE_CREATED',
          targetType: 'staff_role',
          targetId: created.id,
          metadata: { roleKey: created.roleKey, displayName: created.displayName },
          ipAddress: meta.ipAddress,
        });

        return this.mapRole(created);
      },
    );
  }

  async updateRole(
    actorUserId: string,
    organizationId: string,
    roleId: string,
    input: UpdateStaffRoleInput,
  ): Promise<StaffRoleData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['staff.roles.manage', 'staff.manage']);

        const existing = await tx.staffRole.findFirst({
          where: { id: roleId, organizationId },
        });
        if (!existing || existing.isSystem) {
          throw notFound('Custom staff designation was not found in active organization');
        }

        const updated = await tx.staffRole.update({
          where: { id: existing.id },
          data: {
            ...(input.displayName !== undefined ? { displayName: input.displayName.trim() } : {}),
            ...(input.description !== undefined ? { description: input.description } : {}),
            ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
            ...(input.defaultPermissions !== undefined
              ? { defaultPermissions: [...input.defaultPermissions] }
              : {}),
          },
        });
        return this.mapRole(updated);
      },
    );
  }

  // ===========================================================================
  // 2. Staff CRUD & Multi-Property Assignment
  // ===========================================================================

  private async fetchStaffDetailInTx(
    tx: DbClient,
    organizationId: string,
    staffId: string,
    canViewPayrollAndBank: boolean,
    canViewDocsAndNotes: boolean,
  ): Promise<StaffDetailData> {
    const row = await tx.staff.findFirst({
      where: { organizationId, id: staffId, isDeleted: false },
      include: {
        propertyAssignments: {
          include: { property: { select: { propertyName: true, propertyCode: true } } },
          orderBy: [{ isActive: 'desc' }, { isPrimary: 'desc' }, { createdAt: 'desc' }],
        },
        shiftAssignments: {
          where: { isActive: true },
          include: {
            staff: { select: { staffCode: true, fullName: true } },
            shift: {
              select: {
                shiftCode: true,
                shiftName: true,
                shiftType: true,
                startTime: true,
                endTime: true,
              },
            },
            property: { select: { propertyName: true } },
            assignedByUser: { select: { fullName: true } },
          },
          orderBy: { effectiveFrom: 'desc' },
        },
        salaryStructures: canViewPayrollAndBank
          ? {
              orderBy: [{ isActive: 'desc' }, { effectiveFrom: 'desc' }],
            }
          : false,
        leaveBalances: {
          orderBy: [{ leaveYear: 'desc' }, { leaveType: 'asc' }],
        },
        leaveRequests: {
          include: {
            property: { select: { propertyName: true } },
            reviewedByUser: { select: { fullName: true } },
          },
          orderBy: { createdAt: 'desc' },
          take: 20,
        },
        attendanceRecords: {
          include: {
            property: { select: { propertyName: true } },
            markedByUser: { select: { fullName: true } },
          },
          orderBy: { attendanceDate: 'desc' },
          take: 31,
        },
        activityLogs: {
          include: { actorUser: { select: { fullName: true } } },
          orderBy: { createdAt: 'desc' },
          take: 40,
        },
      },
    });
    if (!row) throw notFound('Staff employee was not found in active organization');

    const [salaryRevisionRows, payrollRows, documentRows, performanceNoteRows] = await Promise.all([
      canViewPayrollAndBank
        ? tx.staffSalaryRevision.findMany({
            where: { organizationId, staffId },
            include: { changedByUser: { select: { fullName: true } } },
            orderBy: { createdAt: 'desc' },
            take: 20,
          })
        : Promise.resolve([]),
      canViewPayrollAndBank
        ? tx.staffPayroll.findMany({
            where: { organizationId, staffId },
            include: {
              staff: { select: { staffCode: true, fullName: true, designation: true } },
              property: { select: { propertyName: true } },
              approvedByUser: { select: { fullName: true } },
              items: true,
              payments: {
                include: {
                  property: { select: { propertyName: true } },
                  paidByUser: { select: { fullName: true } },
                },
                orderBy: { createdAt: 'desc' },
              },
            },
            orderBy: { payrollPeriodKey: 'desc' },
            take: 12,
          })
        : Promise.resolve([]),
      canViewDocsAndNotes
        ? tx.staffDocument.findMany({
            where: { organizationId, staffId, isArchived: false },
            include: { uploadedByUser: { select: { fullName: true } } },
            orderBy: { createdAt: 'desc' },
          })
        : Promise.resolve([]),
      canViewDocsAndNotes
        ? tx.staffPerformanceNote.findMany({
            where: { organizationId, staffId },
            include: { createdByUser: { select: { fullName: true } } },
            orderBy: { createdAt: 'desc' },
            take: 30,
          })
        : Promise.resolve([]),
    ]);

    const base = this.mapStaffMember(
      {
        ...row,
        salaryStructures: Array.isArray(row.salaryStructures) ? row.salaryStructures : [],
      },
      canViewPayrollAndBank,
    );

    const activeStruct =
      canViewPayrollAndBank && Array.isArray(row.salaryStructures)
        ? (row.salaryStructures.find((s) => s.isActive) ?? null)
        : null;

    return {
      ...base,
      salaryStructure: activeStruct
        ? {
            id: activeStruct.id,
            organizationId: activeStruct.organizationId,
            staffId: activeStruct.staffId,
            staffCode: row.staffCode,
            staffName: row.fullName,
            designation: row.designation,
            currency: activeStruct.currency,
            basicSalary: activeStruct.basicSalary.toFixed(2),
            allowances: activeStruct.allowances.toFixed(2),
            bonuses: activeStruct.bonuses.toFixed(2),
            deductions: activeStruct.deductions.toFixed(2),
            netMonthlySalary: activeStruct.netMonthlySalary.toFixed(2),
            effectiveFrom: isoDateOnly(activeStruct.effectiveFrom),
            isActive: activeStruct.isActive,
            notes: activeStruct.notes,
            createdAt: activeStruct.createdAt.toISOString(),
            updatedAt: activeStruct.updatedAt.toISOString(),
          }
        : null,
      salaryRevisions: salaryRevisionRows.map((rev) => ({
        id: rev.id,
        organizationId: rev.organizationId,
        staffId: rev.staffId,
        salaryStructureId: rev.salaryStructureId,
        previousBasic: rev.previousBasic.toFixed(2),
        newBasic: rev.newBasic.toFixed(2),
        previousAllowances: rev.previousAllowances.toFixed(2),
        newAllowances: rev.newAllowances.toFixed(2),
        previousBonuses: rev.previousBonuses.toFixed(2),
        newBonuses: rev.newBonuses.toFixed(2),
        previousDeductions: rev.previousDeductions.toFixed(2),
        newDeductions: rev.newDeductions.toFixed(2),
        previousNet: rev.previousNet.toFixed(2),
        newNet: rev.newNet.toFixed(2),
        revisionReason: rev.revisionReason,
        effectiveFrom: isoDateOnly(rev.effectiveFrom),
        changedByName: rev.changedByUser?.fullName ?? null,
        createdAt: rev.createdAt.toISOString(),
      })),
      leaveBalances: row.leaveBalances.map((lb) => ({
        id: lb.id,
        organizationId: lb.organizationId,
        staffId: lb.staffId,
        leaveYear: lb.leaveYear,
        leaveType: lb.leaveType as StaffLeaveType,
        allocatedDays: lb.allocatedDays.toFixed(1),
        usedDays: lb.usedDays.toFixed(1),
        remainingDays: lb.remainingDays.toFixed(1),
      })),
      leaveRequests: row.leaveRequests.map((lr) => ({
        id: lr.id,
        organizationId: lr.organizationId,
        staffId: lr.staffId,
        staffCode: row.staffCode,
        staffName: row.fullName,
        designation: row.designation,
        propertyId: lr.propertyId,
        propertyName: lr.property?.propertyName ?? null,
        requestCode: lr.requestCode,
        leaveType: lr.leaveType as StaffLeaveType,
        startDate: isoDateOnly(lr.startDate),
        endDate: isoDateOnly(lr.endDate),
        totalDays: lr.totalDays.toFixed(1),
        reason: lr.reason,
        status: lr.status as StaffLeaveStatus,
        reviewedByName: lr.reviewedByUser?.fullName ?? null,
        reviewedAt: lr.reviewedAt ? lr.reviewedAt.toISOString() : null,
        approvalComments: lr.approvalComments,
        createdAt: lr.createdAt.toISOString(),
      })),
      shiftAssignments: row.shiftAssignments.map((sa) => ({
        id: sa.id,
        organizationId: sa.organizationId,
        staffId: sa.staffId,
        staffCode: row.staffCode,
        staffName: row.fullName,
        shiftId: sa.shiftId,
        shiftCode: sa.shift.shiftCode,
        shiftName: sa.shift.shiftName,
        shiftType: sa.shift.shiftType as StaffShiftType,
        startTime: sa.shift.startTime,
        endTime: sa.shift.endTime,
        propertyId: sa.propertyId,
        propertyName: sa.property?.propertyName ?? null,
        effectiveFrom: isoDateOnly(sa.effectiveFrom),
        effectiveTo: sa.effectiveTo ? isoDateOnly(sa.effectiveTo) : null,
        isActive: sa.isActive,
        notes: sa.notes,
        assignedByName: sa.assignedByUser?.fullName ?? null,
        createdAt: sa.createdAt.toISOString(),
      })),
      recentAttendance: row.attendanceRecords.map((att) => ({
        id: att.id,
        organizationId: att.organizationId,
        staffId: att.staffId,
        staffCode: row.staffCode,
        staffName: row.fullName,
        designation: row.designation,
        propertyId: att.propertyId,
        propertyName: att.property?.propertyName ?? null,
        attendanceDate: isoDateOnly(att.attendanceDate),
        status: att.status as StaffAttendanceStatus,
        checkInAt: att.checkInAt ? att.checkInAt.toISOString() : null,
        checkOutAt: att.checkOutAt ? att.checkOutAt.toISOString() : null,
        workMinutes: att.workMinutes,
        notes: att.notes,
        markedByName: att.markedByUser?.fullName ?? null,
        createdAt: att.createdAt.toISOString(),
        updatedAt: att.updatedAt.toISOString(),
      })),
      payrolls: payrollRows.map((p) => this.mapPayroll(p)),
      documents: documentRows.map((doc) => ({
        id: doc.id,
        organizationId: doc.organizationId,
        staffId: doc.staffId,
        documentType: doc.documentType as StaffDocumentType,
        title: doc.title,
        documentNumberMasked: doc.documentNumberMasked,
        fileName: doc.fileName,
        mimeType: doc.mimeType,
        sizeBytes: doc.sizeBytes,
        expiryDate: doc.expiryDate ? isoDateOnly(doc.expiryDate) : null,
        isArchived: doc.isArchived,
        uploadedByName: doc.uploadedByUser?.fullName ?? null,
        createdAt: doc.createdAt.toISOString(),
      })),
      performanceNotes: performanceNoteRows.map((n) => ({
        id: n.id,
        organizationId: n.organizationId,
        staffId: n.staffId,
        noteType: n.noteType as StaffPerformanceNoteType,
        rating: n.rating,
        noteContent: n.noteContent,
        createdByName: n.createdByUser?.fullName ?? null,
        createdAt: n.createdAt.toISOString(),
      })),
      activityLogs: row.activityLogs.map((l) => ({
        id: l.id,
        organizationId: l.organizationId,
        staffId: l.staffId,
        action: l.action,
        entityType: l.entityType,
        entityId: l.entityId,
        previousState: (l.previousState as Record<string, unknown>) ?? {},
        newState: (l.newState as Record<string, unknown>) ?? {},
        actorName: l.actorUser?.fullName ?? null,
        createdAt: l.createdAt.toISOString(),
      })),
    };
  }

  async listStaff(
    actorUserId: string,
    organizationId: string,
    query: {
      propertyId?: string;
      employmentStatus?: StaffEmploymentStatus;
      employmentType?: StaffEmploymentType;
      designation?: string;
      search?: string;
      page: number;
      limit: number;
    },
  ): Promise<{
    items: StaffMemberData[];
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
        assertAnyPermission(ctx.permissions, ['staff.view', 'staff.manage']);

        const allowedProps = await this.resolveAllowedPropertyIdsInTx(
          tx,
          actorUserId,
          organizationId,
          ctx.roleName,
        );
        if (query.propertyId && allowedProps && !allowedProps.has(query.propertyId)) {
          throw forbidden('Requested property is outside your assigned property scope');
        }

        const canViewBankAndSalary =
          ctx.permissions.includes('staff.payroll.view') ||
          ctx.permissions.includes('staff.payroll.manage') ||
          ctx.permissions.includes('salary_expenses.view');

        const propFilterIds = query.propertyId
          ? [query.propertyId]
          : allowedProps
            ? Array.from(allowedProps)
            : null;

        const where: Prisma.StaffWhereInput = {
          organizationId,
          isDeleted: false,
          ...(query.employmentStatus ? { employmentStatus: query.employmentStatus } : {}),
          ...(query.employmentType ? { employmentType: query.employmentType } : {}),
          ...(query.designation
            ? { designation: { contains: query.designation, mode: 'insensitive' } }
            : {}),
          ...(propFilterIds
            ? {
                propertyAssignments: {
                  some: { isActive: true, propertyId: { in: propFilterIds } },
                },
              }
            : {}),
          ...(query.search
            ? {
                OR: [
                  { fullName: { contains: query.search, mode: 'insensitive' } },
                  { staffCode: { contains: query.search, mode: 'insensitive' } },
                  { phoneNumber: { contains: query.search, mode: 'insensitive' } },
                  { email: { contains: query.search, mode: 'insensitive' } },
                  { designation: { contains: query.search, mode: 'insensitive' } },
                ],
              }
            : {}),
        };

        const [total, rows] = await Promise.all([
          tx.staff.count({ where }),
          tx.staff.findMany({
            where,
            include: {
              propertyAssignments: {
                where: { isActive: true },
                include: { property: { select: { propertyName: true, propertyCode: true } } },
              },
              shiftAssignments: {
                where: { isActive: true },
                include: { shift: { select: { shiftName: true } } },
                take: 1,
              },
              salaryStructures: canViewBankAndSalary
                ? { where: { isActive: true }, take: 1 }
                : false,
            },
            orderBy: { createdAt: 'desc' },
            skip: (query.page - 1) * query.limit,
            take: query.limit,
          }),
        ]);

        return {
          items: rows.map((r) =>
            this.mapStaffMember(
              {
                ...r,
                salaryStructures: Array.isArray(r.salaryStructures) ? r.salaryStructures : [],
              },
              canViewBankAndSalary,
            ),
          ),
          page: query.page,
          limit: query.limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / query.limit)),
        };
      },
    );
  }

  async createStaff(
    actorUserId: string,
    organizationId: string,
    input: CreateStaffInput,
    meta: RequestMetadata,
  ): Promise<StaffDetailData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['staff.create', 'staff.manage']);

        const uniqueProps = Array.from(new Set(input.propertyIds));
        const props = await tx.property.findMany({
          where: { organizationId, id: { in: uniqueProps } },
          select: { id: true },
        });
        if (props.length !== uniqueProps.length) {
          throw notFound('One or more assigned properties do not belong to active organization');
        }

        const allowedProps = await this.resolveAllowedPropertyIdsInTx(
          tx,
          actorUserId,
          organizationId,
          ctx.roleName,
        );
        if (allowedProps && uniqueProps.some((pid) => !allowedProps.has(pid))) {
          throw forbidden('Cannot register staff into properties outside your assigned scope');
        }

        let resolvedDesignation = input.designation.trim();
        if (input.staffRoleId) {
          const role = await tx.staffRole.findFirst({
            where: {
              id: input.staffRoleId,
              isActive: true,
              OR: [{ organizationId: null }, { organizationId }],
            },
          });
          if (!role) throw notFound('Staff designation role was not found');
          resolvedDesignation = role.displayName;
        }

        const staffCode = await this.nextSequenceCode(
          tx,
          'staff',
          'staff_code',
          'STF',
          organizationId,
        );
        const created = await tx.staff.create({
          data: {
            organizationId,
            userId: input.userId ?? null,
            staffCode,
            fullName: input.fullName.trim(),
            phoneNumber: input.phoneNumber.trim(),
            email: input.email ? input.email.trim() : null,
            address: input.address ?? null,
            emergencyContactName: input.emergencyContactName ?? null,
            emergencyContactPhone: input.emergencyContactPhone ?? null,
            emergencyContactRelation: input.emergencyContactRelation ?? null,
            joiningDate: toUtcDate(input.joiningDate),
            employmentType: input.employmentType ?? 'full_time',
            staffRoleId: input.staffRoleId ?? null,
            designation: resolvedDesignation,
            employmentStatus: 'active',
            bankDetails: (input.bankDetails ?? {}) as Prisma.InputJsonValue,
            notes: input.notes ?? null,
            createdByUserId: actorUserId,
          },
        });

        const primaryId = input.primaryPropertyId ?? uniqueProps[0]!;
        for (const propId of uniqueProps) {
          await tx.staffPropertyAssignment.create({
            data: {
              organizationId,
              staffId: created.id,
              propertyId: propId,
              isPrimary: propId === primaryId,
              assignedFrom: toUtcDate(input.joiningDate),
              isActive: true,
            },
          });
        }

        // Seed annual leave balances for joining year
        const leaveYear = Number(input.joiningDate.slice(0, 4));
        for (const lType of ['casual', 'sick', 'emergency', 'unpaid'] as const) {
          const days = DEFAULT_LEAVE_ALLOCATIONS[lType];
          await tx.staffLeaveBalance.create({
            data: {
              organizationId,
              staffId: created.id,
              leaveYear,
              leaveType: lType,
              allocatedDays: new Prisma.Decimal(days),
              usedDays: new Prisma.Decimal('0.0'),
              remainingDays: new Prisma.Decimal(days),
            },
          });
        }

        if (input.initialSalary) {
          assertAnyPermission(ctx.permissions, ['staff.payroll.manage', 'staff.manage']);
          const basicP = toPaise(input.initialSalary.basicSalary);
          const allowP = toPaise(input.initialSalary.allowances ?? '0.00');
          const bonusP = toPaise(input.initialSalary.bonuses ?? '0.00');
          const dedP = toPaise(input.initialSalary.deductions ?? '0.00');
          const netP = basicP + allowP + bonusP - dedP;
          if (netP < 0) throw badRequest('Net salary cannot be negative');

          const struct = await tx.staffSalaryStructure.create({
            data: {
              organizationId,
              staffId: created.id,
              currency: 'INR',
              basicSalary: new Prisma.Decimal(fromPaise(basicP)),
              allowances: new Prisma.Decimal(fromPaise(allowP)),
              bonuses: new Prisma.Decimal(fromPaise(bonusP)),
              deductions: new Prisma.Decimal(fromPaise(dedP)),
              netMonthlySalary: new Prisma.Decimal(fromPaise(netP)),
              effectiveFrom: toUtcDate(input.joiningDate),
              isActive: true,
              createdByUserId: actorUserId,
            },
          });
          await tx.staffSalaryRevision.create({
            data: {
              organizationId,
              staffId: created.id,
              salaryStructureId: struct.id,
              newBasic: struct.basicSalary,
              newAllowances: struct.allowances,
              newBonuses: struct.bonuses,
              newDeductions: struct.deductions,
              newNet: struct.netMonthlySalary,
              revisionReason: 'Initial onboarding salary configuration',
              effectiveFrom: toUtcDate(input.joiningDate),
              changedByUserId: actorUserId,
            },
          });
        }

        await this.logActivityInTx(tx, {
          organizationId,
          staffId: created.id,
          action: 'STAFF_CREATED',
          entityType: 'staff',
          entityId: created.id,
          newState: {
            staffCode: created.staffCode,
            fullName: created.fullName,
            designation: created.designation,
            propertyCount: uniqueProps.length,
          },
          actorUserId,
        });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'STAFF_CREATED',
          targetType: 'staff',
          targetId: created.id,
          metadata: { staffCode: created.staffCode, designation: created.designation },
          ipAddress: meta.ipAddress,
        });

        const canViewPay =
          ctx.permissions.includes('staff.payroll.view') ||
          ctx.permissions.includes('staff.payroll.manage');
        return this.fetchStaffDetailInTx(tx, organizationId, created.id, canViewPay, true);
      },
    );
  }

  async getStaffDetails(
    actorUserId: string,
    organizationId: string,
    staffId: string,
  ): Promise<StaffDetailData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['staff.view', 'staff.manage']);

        const allowedProps = await this.resolveAllowedPropertyIdsInTx(
          tx,
          actorUserId,
          organizationId,
          ctx.roleName,
        );
        const target = await tx.staff.findFirst({
          where: { organizationId, id: staffId, isDeleted: false },
          include: {
            propertyAssignments: { where: { isActive: true }, select: { propertyId: true } },
          },
        });
        if (!target) throw notFound('Staff employee was not found in active organization');
        this.assertPropertyAllowed(
          allowedProps,
          target.propertyAssignments.map((p) => p.propertyId),
        );

        const canViewPay =
          ctx.permissions.includes('staff.payroll.view') ||
          ctx.permissions.includes('staff.payroll.manage') ||
          ctx.permissions.includes('salary_expenses.view');
        const canViewDocs =
          ctx.permissions.includes('staff.documents.manage') ||
          ctx.permissions.includes('staff.update') ||
          ctx.permissions.includes('staff.manage') ||
          ctx.permissions.includes('staff.view');

        return this.fetchStaffDetailInTx(tx, organizationId, staffId, canViewPay, canViewDocs);
      },
    );
  }

  async updateStaff(
    actorUserId: string,
    organizationId: string,
    staffId: string,
    input: UpdateStaffInput,
    meta: RequestMetadata,
  ): Promise<StaffDetailData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['staff.update', 'staff.manage']);

        const existing = await tx.staff.findFirst({
          where: { organizationId, id: staffId, isDeleted: false },
          include: {
            propertyAssignments: { where: { isActive: true }, select: { propertyId: true } },
          },
        });
        if (!existing) throw notFound('Staff employee was not found in active organization');

        const allowedProps = await this.resolveAllowedPropertyIdsInTx(
          tx,
          actorUserId,
          organizationId,
          ctx.roleName,
        );
        this.assertPropertyAllowed(
          allowedProps,
          existing.propertyAssignments.map((p) => p.propertyId),
        );

        if (input.propertyIds) {
          const uniqueProps = Array.from(new Set(input.propertyIds));
          const props = await tx.property.findMany({
            where: { organizationId, id: { in: uniqueProps } },
            select: { id: true },
          });
          if (props.length !== uniqueProps.length) {
            throw notFound('Assigned property does not belong to active organization');
          }
          await tx.staffPropertyAssignment.updateMany({
            where: { organizationId, staffId, isActive: true },
            data: { isActive: false, assignedTo: toUtcDate(todayIstIsoDate()) },
          });
          const primaryId = input.primaryPropertyId ?? uniqueProps[0]!;
          for (const propId of uniqueProps) {
            await tx.staffPropertyAssignment.create({
              data: {
                organizationId,
                staffId,
                propertyId: propId,
                isPrimary: propId === primaryId,
                assignedFrom: toUtcDate(todayIstIsoDate()),
                isActive: true,
              },
            });
          }
        }

        await tx.staff.update({
          where: { id: staffId },
          data: {
            ...(input.fullName !== undefined ? { fullName: input.fullName.trim() } : {}),
            ...(input.phoneNumber !== undefined ? { phoneNumber: input.phoneNumber.trim() } : {}),
            ...(input.email !== undefined
              ? { email: input.email ? input.email.trim() : null }
              : {}),
            ...(input.address !== undefined ? { address: input.address } : {}),
            ...(input.emergencyContactName !== undefined
              ? { emergencyContactName: input.emergencyContactName }
              : {}),
            ...(input.emergencyContactPhone !== undefined
              ? { emergencyContactPhone: input.emergencyContactPhone }
              : {}),
            ...(input.emergencyContactRelation !== undefined
              ? { emergencyContactRelation: input.emergencyContactRelation }
              : {}),
            ...(input.relievingDate !== undefined
              ? { relievingDate: input.relievingDate ? toUtcDate(input.relievingDate) : null }
              : {}),
            ...(input.employmentType !== undefined ? { employmentType: input.employmentType } : {}),
            ...(input.staffRoleId !== undefined ? { staffRoleId: input.staffRoleId } : {}),
            ...(input.designation !== undefined ? { designation: input.designation.trim() } : {}),
            ...(input.bankDetails !== undefined
              ? { bankDetails: input.bankDetails as Prisma.InputJsonValue }
              : {}),
            ...(input.notes !== undefined ? { notes: input.notes } : {}),
          },
        });

        await this.logActivityInTx(tx, {
          organizationId,
          staffId,
          action: 'STAFF_UPDATED',
          entityType: 'staff',
          entityId: staffId,
          previousState: { fullName: existing.fullName, designation: existing.designation },
          newState: {
            fullName: input.fullName ?? existing.fullName,
            designation: input.designation ?? existing.designation,
          },
          actorUserId,
        });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'STAFF_UPDATED',
          targetType: 'staff',
          targetId: staffId,
          metadata: { staffCode: existing.staffCode },
          ipAddress: meta.ipAddress,
        });

        const canViewPay =
          ctx.permissions.includes('staff.payroll.view') ||
          ctx.permissions.includes('staff.payroll.manage');
        return this.fetchStaffDetailInTx(tx, organizationId, staffId, canViewPay, true);
      },
    );
  }

  async updateStaffStatus(
    actorUserId: string,
    organizationId: string,
    staffId: string,
    input: UpdateStaffStatusInput,
    meta: RequestMetadata,
  ): Promise<StaffDetailData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['staff.status.update', 'staff.manage']);

        const existing = await tx.staff.findFirst({
          where: { organizationId, id: staffId, isDeleted: false },
        });
        if (!existing) throw notFound('Staff employee was not found in active organization');

        await tx.staff.update({
          where: { id: staffId },
          data: {
            employmentStatus: input.employmentStatus,
            ...(input.relievingDate !== undefined
              ? { relievingDate: input.relievingDate ? toUtcDate(input.relievingDate) : null }
              : {}),
          },
        });

        await this.logActivityInTx(tx, {
          organizationId,
          staffId,
          action: 'STAFF_STATUS_CHANGED',
          entityType: 'staff',
          entityId: staffId,
          previousState: { employmentStatus: existing.employmentStatus },
          newState: { employmentStatus: input.employmentStatus, reason: input.reason ?? null },
          actorUserId,
        });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'STAFF_STATUS_CHANGED',
          targetType: 'staff',
          targetId: staffId,
          metadata: {
            staffCode: existing.staffCode,
            fromStatus: existing.employmentStatus,
            toStatus: input.employmentStatus,
          },
          ipAddress: meta.ipAddress,
        });

        const canViewPay =
          ctx.permissions.includes('staff.payroll.view') ||
          ctx.permissions.includes('staff.payroll.manage');
        return this.fetchStaffDetailInTx(tx, organizationId, staffId, canViewPay, true);
      },
    );
  }

  async uploadStaffPhoto(
    actorUserId: string,
    organizationId: string,
    staffId: string,
    buffer: Buffer,
    declaredMimeType?: string,
  ): Promise<StaffDetailData> {
    const validated = validateLogoFile(buffer, declaredMimeType);
    const storagePath = buildStaffPhotoPath(organizationId, staffId, validated.mimeType);

    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['staff.update', 'staff.manage']);

        const existing = await tx.staff.findFirst({
          where: { organizationId, id: staffId, isDeleted: false },
        });
        if (!existing) throw notFound('Staff employee was not found in active organization');

        await this.storage.putObject(storagePath, buffer, validated.mimeType);
        if (existing.photoPath) {
          await this.storage.deleteObject(existing.photoPath).catch(() => {});
        }
        await tx.staff.update({
          where: { id: staffId },
          data: { photoPath: storagePath, photoMimeType: validated.mimeType },
        });

        const canViewPay =
          ctx.permissions.includes('staff.payroll.view') ||
          ctx.permissions.includes('staff.payroll.manage');
        return this.fetchStaffDetailInTx(tx, organizationId, staffId, canViewPay, true);
      },
    );
  }

  async getStaffPhoto(
    actorUserId: string,
    organizationId: string,
    staffId: string,
  ): Promise<{ data: Buffer; mimeType: string }> {
    const photoPath = await withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['staff.view', 'staff.manage']);
        const staff = await tx.staff.findFirst({
          where: { organizationId, id: staffId, isDeleted: false },
          select: { photoPath: true },
        });
        if (!staff || !staff.photoPath) throw notFound('Staff photo was not found');
        assertStaffPhotoPath(organizationId, staff.photoPath);
        return staff.photoPath;
      },
    );
    const obj = await this.storage.getObject(photoPath);
    if (!obj) throw notFound('Staff photo file was not found');
    return obj;
  }

  // ===========================================================================
  // 3. Attendance Management
  // ===========================================================================

  async markAttendance(
    actorUserId: string,
    organizationId: string,
    input: MarkStaffAttendanceInput,
    meta: RequestMetadata,
  ): Promise<StaffAttendanceData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['staff.attendance.manage', 'staff.manage']);

        const staff = await tx.staff.findFirst({
          where: { organizationId, id: input.staffId, isDeleted: false },
          include: {
            propertyAssignments: {
              where: { isActive: true },
              select: { propertyId: true, isPrimary: true },
            },
          },
        });
        if (!staff) throw notFound('Staff employee was not found in active organization');

        const allowedProps = await this.resolveAllowedPropertyIdsInTx(
          tx,
          actorUserId,
          organizationId,
          ctx.roleName,
        );
        this.assertPropertyAllowed(
          allowedProps,
          staff.propertyAssignments.map((p) => p.propertyId),
        );

        const propertyId =
          input.propertyId ??
          staff.propertyAssignments.find((p) => p.isPrimary)?.propertyId ??
          staff.propertyAssignments[0]?.propertyId ??
          null;
        if (propertyId && allowedProps && !allowedProps.has(propertyId)) {
          throw forbidden('Cross-property attendance marking denied');
        }

        const dateObj = toUtcDate(input.attendanceDate);
        const duplicate = await tx.staffAttendance.findFirst({
          where: { organizationId, staffId: input.staffId, attendanceDate: dateObj },
        });
        if (duplicate) {
          throw conflict(
            'DUPLICATE_ATTENDANCE',
            `Attendance already recorded for ${staff.fullName} on ${input.attendanceDate}`,
          );
        }

        let workMinutes = 0;
        const checkIn = input.checkInAt ? new Date(input.checkInAt) : null;
        const checkOut = input.checkOutAt ? new Date(input.checkOutAt) : null;
        if (checkIn && checkOut) {
          workMinutes = Math.min(
            1440,
            Math.max(0, Math.round((checkOut.getTime() - checkIn.getTime()) / 60000)),
          );
        }

        const created = await tx.staffAttendance.create({
          data: {
            organizationId,
            staffId: input.staffId,
            propertyId,
            attendanceDate: dateObj,
            status: input.status,
            checkInAt: checkIn,
            checkOutAt: checkOut,
            workMinutes,
            notes: input.notes ?? null,
            markedByUserId: actorUserId,
          },
          include: {
            staff: { select: { staffCode: true, fullName: true, designation: true } },
            property: { select: { propertyName: true } },
            markedByUser: { select: { fullName: true } },
          },
        });

        await this.logActivityInTx(tx, {
          organizationId,
          staffId: input.staffId,
          action: 'ATTENDANCE_MARKED',
          entityType: 'staff_attendance',
          entityId: created.id,
          newState: { date: input.attendanceDate, status: input.status, workMinutes },
          actorUserId,
        });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'STAFF_ATTENDANCE_MARKED',
          targetType: 'staff_attendance',
          targetId: created.id,
          metadata: {
            staffCode: staff.staffCode,
            date: input.attendanceDate,
            status: input.status,
          },
          ipAddress: meta.ipAddress,
        });

        return {
          id: created.id,
          organizationId: created.organizationId,
          staffId: created.staffId,
          staffCode: created.staff.staffCode,
          staffName: created.staff.fullName,
          designation: created.staff.designation,
          propertyId: created.propertyId,
          propertyName: created.property?.propertyName ?? null,
          attendanceDate: isoDateOnly(created.attendanceDate),
          status: created.status as StaffAttendanceStatus,
          checkInAt: created.checkInAt ? created.checkInAt.toISOString() : null,
          checkOutAt: created.checkOutAt ? created.checkOutAt.toISOString() : null,
          workMinutes: created.workMinutes,
          notes: created.notes,
          markedByName: created.markedByUser?.fullName ?? null,
          createdAt: created.createdAt.toISOString(),
          updatedAt: created.updatedAt.toISOString(),
        };
      },
    );
  }

  async listAttendanceReport(
    actorUserId: string,
    organizationId: string,
    query: {
      propertyId?: string;
      staffId?: string;
      fromDate?: string;
      toDate?: string;
      status?: StaffAttendanceStatus;
    },
  ): Promise<StaffAttendanceReportData> {
    const todayIso = todayIstIsoDate();
    const fromIso = query.fromDate ?? `${todayIso.slice(0, 7)}-01`;
    const toIso = query.toDate ?? todayIso;

    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, [
          'staff.attendance.view',
          'staff.view',
          'staff.manage',
        ]);

        const allowedProps = await this.resolveAllowedPropertyIdsInTx(
          tx,
          actorUserId,
          organizationId,
          ctx.roleName,
        );
        if (query.propertyId && allowedProps && !allowedProps.has(query.propertyId)) {
          throw forbidden('Requested property is outside your assigned property scope');
        }

        const propIds = query.propertyId
          ? [query.propertyId]
          : allowedProps
            ? Array.from(allowedProps)
            : null;

        const rows = await tx.staffAttendance.findMany({
          where: {
            organizationId,
            ...(propIds ? { propertyId: { in: propIds } } : {}),
            ...(query.staffId ? { staffId: query.staffId } : {}),
            ...(query.status ? { status: query.status } : {}),
            attendanceDate: { gte: toUtcDate(fromIso), lte: toUtcDate(toIso) },
          },
          include: {
            staff: { select: { staffCode: true, fullName: true, designation: true } },
            property: { select: { propertyName: true } },
            markedByUser: { select: { fullName: true } },
          },
          orderBy: [{ attendanceDate: 'desc' }, { createdAt: 'desc' }],
        });

        let presentCount = 0;
        let absentCount = 0;
        let halfDayCount = 0;
        let lateCount = 0;
        let onLeaveCount = 0;

        const staffAgg = new Map<
          string,
          {
            staffId: string;
            staffCode: string;
            staffName: string;
            designation: string;
            presentDays: number;
            halfDays: number;
            absentDays: number;
            lateDays: number;
            onLeaveDays: number;
          }
        >();

        for (const r of rows) {
          if (r.status === 'present') presentCount += 1;
          else if (r.status === 'absent') absentCount += 1;
          else if (r.status === 'half_day') halfDayCount += 1;
          else if (r.status === 'late') lateCount += 1;
          else if (r.status === 'on_leave') onLeaveCount += 1;

          const cur = staffAgg.get(r.staffId) ?? {
            staffId: r.staffId,
            staffCode: r.staff.staffCode,
            staffName: r.staff.fullName,
            designation: r.staff.designation,
            presentDays: 0,
            halfDays: 0,
            absentDays: 0,
            lateDays: 0,
            onLeaveDays: 0,
          };
          if (r.status === 'present') cur.presentDays += 1;
          else if (r.status === 'half_day') cur.halfDays += 1;
          else if (r.status === 'absent') cur.absentDays += 1;
          else if (r.status === 'late') cur.lateDays += 1;
          else if (r.status === 'on_leave') cur.onLeaveDays += 1;
          staffAgg.set(r.staffId, cur);
        }

        return {
          fromDate: fromIso,
          toDate: toIso,
          totalRecords: rows.length,
          presentCount,
          absentCount,
          halfDayCount,
          lateCount,
          onLeaveCount,
          items: rows.map((r) => ({
            id: r.id,
            organizationId: r.organizationId,
            staffId: r.staffId,
            staffCode: r.staff.staffCode,
            staffName: r.staff.fullName,
            designation: r.staff.designation,
            propertyId: r.propertyId,
            propertyName: r.property?.propertyName ?? null,
            attendanceDate: isoDateOnly(r.attendanceDate),
            status: r.status as StaffAttendanceStatus,
            checkInAt: r.checkInAt ? r.checkInAt.toISOString() : null,
            checkOutAt: r.checkOutAt ? r.checkOutAt.toISOString() : null,
            workMinutes: r.workMinutes,
            notes: r.notes,
            markedByName: r.markedByUser?.fullName ?? null,
            createdAt: r.createdAt.toISOString(),
            updatedAt: r.updatedAt.toISOString(),
          })),
          byStaff: Array.from(staffAgg.values()),
        };
      },
    );
  }

  // ===========================================================================
  // 4. Shift Management & Conflict-Free Assignments
  // ===========================================================================

  async listShifts(
    actorUserId: string,
    organizationId: string,
    propertyId?: string,
  ): Promise<{ shifts: StaffShiftData[]; assignments: StaffShiftAssignmentData[] }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['staff.shifts.view', 'staff.view', 'staff.manage']);

        const allowedProps = await this.resolveAllowedPropertyIdsInTx(
          tx,
          actorUserId,
          organizationId,
          ctx.roleName,
        );
        if (propertyId && allowedProps && !allowedProps.has(propertyId)) {
          throw forbidden('Requested property is outside your assigned property scope');
        }

        const [shifts, assignments] = await Promise.all([
          tx.staffShift.findMany({
            where: {
              organizationId,
              ...(propertyId ? { OR: [{ propertyId }, { propertyId: null }] } : {}),
            },
            include: { property: { select: { propertyName: true } } },
            orderBy: { startTime: 'asc' },
          }),
          tx.staffShiftAssignment.findMany({
            where: {
              organizationId,
              ...(propertyId ? { propertyId } : {}),
              ...(allowedProps && !propertyId
                ? { OR: [{ propertyId: { in: Array.from(allowedProps) } }, { propertyId: null }] }
                : {}),
            },
            include: {
              staff: { select: { staffCode: true, fullName: true } },
              shift: {
                select: {
                  shiftCode: true,
                  shiftName: true,
                  shiftType: true,
                  startTime: true,
                  endTime: true,
                },
              },
              property: { select: { propertyName: true } },
              assignedByUser: { select: { fullName: true } },
            },
            orderBy: [{ isActive: 'desc' }, { effectiveFrom: 'desc' }],
          }),
        ]);

        return {
          shifts: shifts.map((s) => ({
            id: s.id,
            organizationId: s.organizationId,
            propertyId: s.propertyId,
            propertyName: s.property?.propertyName ?? null,
            shiftCode: s.shiftCode,
            shiftName: s.shiftName,
            shiftType: s.shiftType as StaffShiftType,
            startTime: s.startTime,
            endTime: s.endTime,
            crossesMidnight: s.crossesMidnight,
            description: s.description,
            isActive: s.isActive,
            createdAt: s.createdAt.toISOString(),
            updatedAt: s.updatedAt.toISOString(),
          })),
          assignments: assignments.map((a) => ({
            id: a.id,
            organizationId: a.organizationId,
            staffId: a.staffId,
            staffCode: a.staff.staffCode,
            staffName: a.staff.fullName,
            shiftId: a.shiftId,
            shiftCode: a.shift.shiftCode,
            shiftName: a.shift.shiftName,
            shiftType: a.shift.shiftType as StaffShiftType,
            startTime: a.shift.startTime,
            endTime: a.shift.endTime,
            propertyId: a.propertyId,
            propertyName: a.property?.propertyName ?? null,
            effectiveFrom: isoDateOnly(a.effectiveFrom),
            effectiveTo: a.effectiveTo ? isoDateOnly(a.effectiveTo) : null,
            isActive: a.isActive,
            notes: a.notes,
            assignedByName: a.assignedByUser?.fullName ?? null,
            createdAt: a.createdAt.toISOString(),
          })),
        };
      },
    );
  }

  async createShift(
    actorUserId: string,
    organizationId: string,
    input: CreateStaffShiftInput,
  ): Promise<StaffShiftData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['staff.shifts.manage', 'staff.manage']);

        if (input.propertyId) {
          const prop = await tx.property.findFirst({
            where: { organizationId, id: input.propertyId },
          });
          if (!prop) throw notFound('Property was not found in active organization');
        }

        const shiftCode = await this.nextSequenceCode(
          tx,
          'staff_shifts',
          'shift_code',
          'SHF',
          organizationId,
        );
        const crosses =
          input.crossesMidnight ??
          parseShiftMinutes(input.endTime) <= parseShiftMinutes(input.startTime);

        const created = await tx.staffShift.create({
          data: {
            organizationId,
            propertyId: input.propertyId ?? null,
            shiftCode,
            shiftName: input.shiftName.trim(),
            shiftType: input.shiftType,
            startTime: input.startTime,
            endTime: input.endTime,
            crossesMidnight: crosses,
            description: input.description ?? null,
            isActive: true,
          },
          include: { property: { select: { propertyName: true } } },
        });

        return {
          id: created.id,
          organizationId: created.organizationId,
          propertyId: created.propertyId,
          propertyName: created.property?.propertyName ?? null,
          shiftCode: created.shiftCode,
          shiftName: created.shiftName,
          shiftType: created.shiftType as StaffShiftType,
          startTime: created.startTime,
          endTime: created.endTime,
          crossesMidnight: created.crossesMidnight,
          description: created.description,
          isActive: created.isActive,
          createdAt: created.createdAt.toISOString(),
          updatedAt: created.updatedAt.toISOString(),
        };
      },
    );
  }

  async updateShift(
    actorUserId: string,
    organizationId: string,
    shiftId: string,
    input: UpdateStaffShiftInput,
  ): Promise<StaffShiftData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['staff.shifts.manage', 'staff.manage']);

        const existing = await tx.staffShift.findFirst({ where: { organizationId, id: shiftId } });
        if (!existing) throw notFound('Shift was not found in active organization');

        const updated = await tx.staffShift.update({
          where: { id: shiftId },
          data: {
            ...(input.shiftName !== undefined ? { shiftName: input.shiftName.trim() } : {}),
            ...(input.shiftType !== undefined ? { shiftType: input.shiftType } : {}),
            ...(input.startTime !== undefined ? { startTime: input.startTime } : {}),
            ...(input.endTime !== undefined ? { endTime: input.endTime } : {}),
            ...(input.crossesMidnight !== undefined
              ? { crossesMidnight: input.crossesMidnight }
              : {}),
            ...(input.description !== undefined ? { description: input.description } : {}),
            ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          },
          include: { property: { select: { propertyName: true } } },
        });

        return {
          id: updated.id,
          organizationId: updated.organizationId,
          propertyId: updated.propertyId,
          propertyName: updated.property?.propertyName ?? null,
          shiftCode: updated.shiftCode,
          shiftName: updated.shiftName,
          shiftType: updated.shiftType as StaffShiftType,
          startTime: updated.startTime,
          endTime: updated.endTime,
          crossesMidnight: updated.crossesMidnight,
          description: updated.description,
          isActive: updated.isActive,
          createdAt: updated.createdAt.toISOString(),
          updatedAt: updated.updatedAt.toISOString(),
        };
      },
    );
  }

  async assignShift(
    actorUserId: string,
    organizationId: string,
    input: AssignStaffShiftInput,
    meta: RequestMetadata,
  ): Promise<StaffShiftAssignmentData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['staff.shifts.manage', 'staff.manage']);

        const [staff, shift] = await Promise.all([
          tx.staff.findFirst({ where: { organizationId, id: input.staffId, isDeleted: false } }),
          tx.staffShift.findFirst({ where: { organizationId, id: input.shiftId, isActive: true } }),
        ]);
        if (!staff) throw notFound('Staff employee was not found in active organization');
        if (!shift) throw notFound('Active staff shift was not found in active organization');

        if (input.propertyId) {
          const prop = await tx.property.findFirst({
            where: { organizationId, id: input.propertyId },
          });
          if (!prop) throw notFound('Property was not found in active organization');
        }

        const existingAssignments = await tx.staffShiftAssignment.findMany({
          where: { organizationId, staffId: input.staffId, isActive: true },
          include: { shift: true },
        });
        const newEndIso = input.effectiveTo ?? '9999-12-31';
        for (const ea of existingAssignments) {
          const eaFrom = isoDateOnly(ea.effectiveFrom);
          const eaTo = ea.effectiveTo ? isoDateOnly(ea.effectiveTo) : '9999-12-31';
          const datesOverlap = eaFrom <= newEndIso && input.effectiveFrom <= eaTo;
          if (datesOverlap && shiftsTimeOverlap(ea.shift, shift)) {
            throw conflict(
              'SHIFT_CONFLICT',
              `Conflicting overlapping shift "${ea.shift.shiftName}" (${ea.shift.startTime}-${ea.shift.endTime}) already assigned for this period`,
            );
          }
        }

        const created = await tx.staffShiftAssignment.create({
          data: {
            organizationId,
            staffId: input.staffId,
            shiftId: input.shiftId,
            propertyId: input.propertyId ?? shift.propertyId ?? null,
            effectiveFrom: toUtcDate(input.effectiveFrom),
            effectiveTo: input.effectiveTo ? toUtcDate(input.effectiveTo) : null,
            isActive: true,
            notes: input.notes ?? null,
            assignedByUserId: actorUserId,
          },
          include: {
            staff: { select: { staffCode: true, fullName: true } },
            shift: {
              select: {
                shiftCode: true,
                shiftName: true,
                shiftType: true,
                startTime: true,
                endTime: true,
              },
            },
            property: { select: { propertyName: true } },
            assignedByUser: { select: { fullName: true } },
          },
        });

        await this.logActivityInTx(tx, {
          organizationId,
          staffId: input.staffId,
          action: 'SHIFT_ASSIGNED',
          entityType: 'staff_shift_assignment',
          entityId: created.id,
          newState: {
            shiftName: shift.shiftName,
            effectiveFrom: input.effectiveFrom,
            effectiveTo: input.effectiveTo ?? null,
          },
          actorUserId,
        });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'STAFF_SHIFT_ASSIGNED',
          targetType: 'staff_shift_assignment',
          targetId: created.id,
          metadata: { staffCode: staff.staffCode, shiftName: shift.shiftName },
          ipAddress: meta.ipAddress,
        });

        return {
          id: created.id,
          organizationId: created.organizationId,
          staffId: created.staffId,
          staffCode: created.staff.staffCode,
          staffName: created.staff.fullName,
          shiftId: created.shiftId,
          shiftCode: created.shift.shiftCode,
          shiftName: created.shift.shiftName,
          shiftType: created.shift.shiftType as StaffShiftType,
          startTime: created.shift.startTime,
          endTime: created.shift.endTime,
          propertyId: created.propertyId,
          propertyName: created.property?.propertyName ?? null,
          effectiveFrom: isoDateOnly(created.effectiveFrom),
          effectiveTo: created.effectiveTo ? isoDateOnly(created.effectiveTo) : null,
          isActive: created.isActive,
          notes: created.notes,
          assignedByName: created.assignedByUser?.fullName ?? null,
          createdAt: created.createdAt.toISOString(),
        };
      },
    );
  }

  // ===========================================================================
  // 5. Leave Requests & Leave Balances
  // ===========================================================================

  async listLeaves(
    actorUserId: string,
    organizationId: string,
    query: { propertyId?: string; staffId?: string; status?: StaffLeaveStatus },
  ): Promise<{ requests: StaffLeaveRequestData[]; balances: StaffLeaveBalanceData[] }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, [
          'staff.leave.view',
          'staff.leave.request',
          'staff.manage',
        ]);

        const allowedProps = await this.resolveAllowedPropertyIdsInTx(
          tx,
          actorUserId,
          organizationId,
          ctx.roleName,
        );
        if (query.propertyId && allowedProps && !allowedProps.has(query.propertyId)) {
          throw forbidden('Requested property is outside your assigned property scope');
        }

        const [requests, balances] = await Promise.all([
          tx.staffLeaveRequest.findMany({
            where: {
              organizationId,
              ...(query.propertyId ? { propertyId: query.propertyId } : {}),
              ...(allowedProps && !query.propertyId
                ? { OR: [{ propertyId: { in: Array.from(allowedProps) } }, { propertyId: null }] }
                : {}),
              ...(query.staffId ? { staffId: query.staffId } : {}),
              ...(query.status ? { status: query.status } : {}),
            },
            include: {
              staff: { select: { staffCode: true, fullName: true, designation: true } },
              property: { select: { propertyName: true } },
              reviewedByUser: { select: { fullName: true } },
            },
            orderBy: { createdAt: 'desc' },
          }),
          tx.staffLeaveBalance.findMany({
            where: {
              organizationId,
              ...(query.staffId ? { staffId: query.staffId } : {}),
            },
            orderBy: [{ leaveYear: 'desc' }, { leaveType: 'asc' }],
          }),
        ]);

        return {
          requests: requests.map((r) => ({
            id: r.id,
            organizationId: r.organizationId,
            staffId: r.staffId,
            staffCode: r.staff.staffCode,
            staffName: r.staff.fullName,
            designation: r.staff.designation,
            propertyId: r.propertyId,
            propertyName: r.property?.propertyName ?? null,
            requestCode: r.requestCode,
            leaveType: r.leaveType as StaffLeaveType,
            startDate: isoDateOnly(r.startDate),
            endDate: isoDateOnly(r.endDate),
            totalDays: r.totalDays.toFixed(1),
            reason: r.reason,
            status: r.status as StaffLeaveStatus,
            reviewedByName: r.reviewedByUser?.fullName ?? null,
            reviewedAt: r.reviewedAt ? r.reviewedAt.toISOString() : null,
            approvalComments: r.approvalComments,
            createdAt: r.createdAt.toISOString(),
          })),
          balances: balances.map((b) => ({
            id: b.id,
            organizationId: b.organizationId,
            staffId: b.staffId,
            leaveYear: b.leaveYear,
            leaveType: b.leaveType as StaffLeaveType,
            allocatedDays: b.allocatedDays.toFixed(1),
            usedDays: b.usedDays.toFixed(1),
            remainingDays: b.remainingDays.toFixed(1),
          })),
        };
      },
    );
  }

  async createLeaveRequest(
    actorUserId: string,
    organizationId: string,
    input: CreateStaffLeaveRequestInput,
    meta: RequestMetadata,
  ): Promise<StaffLeaveRequestData> {
    const startMs = toUtcDate(input.startDate).getTime();
    const endMs = toUtcDate(input.endDate).getTime();
    const totalDays = Math.round((endMs - startMs) / 86_400_000) + 1;
    const leaveYear = Number(input.startDate.slice(0, 4));

    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['staff.leave.request', 'staff.manage']);

        const staff = await tx.staff.findFirst({
          where: { organizationId, id: input.staffId, isDeleted: false },
          include: {
            propertyAssignments: {
              where: { isActive: true },
              select: { propertyId: true, isPrimary: true },
            },
          },
        });
        if (!staff) throw notFound('Staff employee was not found in active organization');

        let balance = await tx.staffLeaveBalance.findUnique({
          where: {
            organizationId_staffId_leaveYear_leaveType: {
              organizationId,
              staffId: input.staffId,
              leaveYear,
              leaveType: input.leaveType,
            },
          },
        });
        if (!balance) {
          const alloc = DEFAULT_LEAVE_ALLOCATIONS[input.leaveType];
          balance = await tx.staffLeaveBalance.create({
            data: {
              organizationId,
              staffId: input.staffId,
              leaveYear,
              leaveType: input.leaveType,
              allocatedDays: new Prisma.Decimal(alloc),
              usedDays: new Prisma.Decimal('0.0'),
              remainingDays: new Prisma.Decimal(alloc),
            },
          });
        }

        if (input.leaveType !== 'unpaid' && Number(balance.remainingDays) < totalDays) {
          throw conflict(
            'INSUFFICIENT_LEAVE_BALANCE',
            `Requested ${totalDays} day(s) exceeds remaining ${balance.remainingDays.toFixed(1)} ${input.leaveType} leave days`,
          );
        }

        const requestCode = await this.nextSequenceCode(
          tx,
          'staff_leave_requests',
          'request_code',
          'LEV',
          organizationId,
        );
        const propertyId =
          input.propertyId ??
          staff.propertyAssignments.find((p) => p.isPrimary)?.propertyId ??
          staff.propertyAssignments[0]?.propertyId ??
          null;

        const created = await tx.staffLeaveRequest.create({
          data: {
            organizationId,
            staffId: input.staffId,
            propertyId,
            requestCode,
            leaveType: input.leaveType,
            startDate: toUtcDate(input.startDate),
            endDate: toUtcDate(input.endDate),
            totalDays: new Prisma.Decimal(totalDays.toFixed(1)),
            reason: input.reason.trim(),
            status: 'pending',
            requestedByUserId: actorUserId,
          },
          include: {
            staff: { select: { staffCode: true, fullName: true, designation: true } },
            property: { select: { propertyName: true } },
            reviewedByUser: { select: { fullName: true } },
          },
        });

        await this.logActivityInTx(tx, {
          organizationId,
          staffId: input.staffId,
          action: 'LEAVE_REQUESTED',
          entityType: 'staff_leave_request',
          entityId: created.id,
          newState: {
            requestCode,
            leaveType: input.leaveType,
            totalDays,
            startDate: input.startDate,
            endDate: input.endDate,
          },
          actorUserId,
        });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'STAFF_LEAVE_REQUESTED',
          targetType: 'staff_leave_request',
          targetId: created.id,
          metadata: { requestCode, staffCode: staff.staffCode, totalDays },
          ipAddress: meta.ipAddress,
        });

        return {
          id: created.id,
          organizationId: created.organizationId,
          staffId: created.staffId,
          staffCode: created.staff.staffCode,
          staffName: created.staff.fullName,
          designation: created.staff.designation,
          propertyId: created.propertyId,
          propertyName: created.property?.propertyName ?? null,
          requestCode: created.requestCode,
          leaveType: created.leaveType as StaffLeaveType,
          startDate: isoDateOnly(created.startDate),
          endDate: isoDateOnly(created.endDate),
          totalDays: created.totalDays.toFixed(1),
          reason: created.reason,
          status: created.status as StaffLeaveStatus,
          reviewedByName: created.reviewedByUser?.fullName ?? null,
          reviewedAt: null,
          approvalComments: null,
          createdAt: created.createdAt.toISOString(),
        };
      },
    );
  }

  async reviewLeaveRequest(
    actorUserId: string,
    organizationId: string,
    requestId: string,
    input: ReviewStaffLeaveRequestInput,
    meta: RequestMetadata,
  ): Promise<StaffLeaveRequestData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        if (input.decision !== 'cancelled') {
          assertAnyPermission(ctx.permissions, ['staff.leave.approve', 'staff.manage']);
        } else {
          assertAnyPermission(ctx.permissions, [
            'staff.leave.request',
            'staff.leave.approve',
            'staff.manage',
          ]);
        }

        const existing = await tx.staffLeaveRequest.findFirst({
          where: { organizationId, id: requestId },
        });
        if (!existing) throw notFound('Leave request was not found in active organization');
        if (existing.status !== 'pending') {
          throw conflict(
            'LEAVE_CONFLICT',
            `Cannot review leave request in "${existing.status}" status`,
          );
        }

        if (input.decision === 'approved') {
          const leaveYear = existing.startDate.getUTCFullYear();
          const balance = await tx.staffLeaveBalance.findUnique({
            where: {
              organizationId_staffId_leaveYear_leaveType: {
                organizationId,
                staffId: existing.staffId,
                leaveYear,
                leaveType: existing.leaveType,
              },
            },
          });
          if (balance) {
            const nextUsed = Number(balance.usedDays) + Number(existing.totalDays);
            const nextRemaining = Math.max(0, Number(balance.allocatedDays) - nextUsed);
            if (
              existing.leaveType !== 'unpaid' &&
              Number(balance.remainingDays) < Number(existing.totalDays)
            ) {
              throw conflict(
                'INSUFFICIENT_LEAVE_BALANCE',
                'Remaining leave balance is insufficient for approval',
              );
            }
            await tx.staffLeaveBalance.update({
              where: { id: balance.id },
              data: {
                usedDays: new Prisma.Decimal(nextUsed.toFixed(1)),
                remainingDays: new Prisma.Decimal(nextRemaining.toFixed(1)),
              },
            });
          }
        }

        const updated = await tx.staffLeaveRequest.update({
          where: { id: existing.id },
          data: {
            status: input.decision,
            reviewedByUserId: actorUserId,
            reviewedAt: new Date(),
            approvalComments: input.comments ?? null,
          },
          include: {
            staff: { select: { staffCode: true, fullName: true, designation: true } },
            property: { select: { propertyName: true } },
            reviewedByUser: { select: { fullName: true } },
          },
        });

        await this.logActivityInTx(tx, {
          organizationId,
          staffId: existing.staffId,
          action: `LEAVE_${input.decision.toUpperCase()}`,
          entityType: 'staff_leave_request',
          entityId: existing.id,
          previousState: { status: existing.status },
          newState: { status: input.decision, comments: input.comments ?? null },
          actorUserId,
        });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: `STAFF_LEAVE_${input.decision.toUpperCase()}`,
          targetType: 'staff_leave_request',
          targetId: existing.id,
          metadata: { requestCode: existing.requestCode, decision: input.decision },
          ipAddress: meta.ipAddress,
        });

        return {
          id: updated.id,
          organizationId: updated.organizationId,
          staffId: updated.staffId,
          staffCode: updated.staff.staffCode,
          staffName: updated.staff.fullName,
          designation: updated.staff.designation,
          propertyId: updated.propertyId,
          propertyName: updated.property?.propertyName ?? null,
          requestCode: updated.requestCode,
          leaveType: updated.leaveType as StaffLeaveType,
          startDate: isoDateOnly(updated.startDate),
          endDate: isoDateOnly(updated.endDate),
          totalDays: updated.totalDays.toFixed(1),
          reason: updated.reason,
          status: updated.status as StaffLeaveStatus,
          reviewedByName: updated.reviewedByUser?.fullName ?? null,
          reviewedAt: updated.reviewedAt ? updated.reviewedAt.toISOString() : null,
          approvalComments: updated.approvalComments,
          createdAt: updated.createdAt.toISOString(),
        };
      },
    );
  }

  // ===========================================================================
  // 6. Salary Structures & Revisions
  // ===========================================================================

  async listSalaryStructures(
    actorUserId: string,
    organizationId: string,
    staffId?: string,
  ): Promise<{ structures: StaffSalaryStructureData[] }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['staff.payroll.view', 'staff.payroll.manage']);

        const rows = await tx.staffSalaryStructure.findMany({
          where: {
            organizationId,
            isActive: true,
            ...(staffId ? { staffId } : {}),
          },
          include: { staff: { select: { staffCode: true, fullName: true, designation: true } } },
          orderBy: { createdAt: 'desc' },
        });
        return {
          structures: rows.map((s) => ({
            id: s.id,
            organizationId: s.organizationId,
            staffId: s.staffId,
            staffCode: s.staff.staffCode,
            staffName: s.staff.fullName,
            designation: s.staff.designation,
            currency: s.currency,
            basicSalary: s.basicSalary.toFixed(2),
            allowances: s.allowances.toFixed(2),
            bonuses: s.bonuses.toFixed(2),
            deductions: s.deductions.toFixed(2),
            netMonthlySalary: s.netMonthlySalary.toFixed(2),
            effectiveFrom: isoDateOnly(s.effectiveFrom),
            isActive: s.isActive,
            notes: s.notes,
            createdAt: s.createdAt.toISOString(),
            updatedAt: s.updatedAt.toISOString(),
          })),
        };
      },
    );
  }

  async upsertSalaryStructure(
    actorUserId: string,
    organizationId: string,
    input: UpsertStaffSalaryStructureInput,
    meta: RequestMetadata,
  ): Promise<StaffSalaryStructureData> {
    const basicP = toPaise(input.basicSalary);
    const allowP = toPaise(input.allowances ?? '0.00');
    const bonusP = toPaise(input.bonuses ?? '0.00');
    const dedP = toPaise(input.deductions ?? '0.00');
    const netP = basicP + allowP + bonusP - dedP;
    if (netP < 0) {
      throw badRequest('Net monthly salary cannot be negative after deductions');
    }

    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['staff.payroll.manage']);

        const staff = await tx.staff.findFirst({
          where: { organizationId, id: input.staffId, isDeleted: false },
        });
        if (!staff) throw notFound('Staff employee was not found in active organization');

        const prev = await tx.staffSalaryStructure.findFirst({
          where: { organizationId, staffId: input.staffId, isActive: true },
        });

        if (prev) {
          await tx.staffSalaryStructure.update({
            where: { id: prev.id },
            data: { isActive: false },
          });
        }

        const created = await tx.staffSalaryStructure.create({
          data: {
            organizationId,
            staffId: input.staffId,
            currency: 'INR',
            basicSalary: new Prisma.Decimal(fromPaise(basicP)),
            allowances: new Prisma.Decimal(fromPaise(allowP)),
            bonuses: new Prisma.Decimal(fromPaise(bonusP)),
            deductions: new Prisma.Decimal(fromPaise(dedP)),
            netMonthlySalary: new Prisma.Decimal(fromPaise(netP)),
            effectiveFrom: toUtcDate(input.effectiveFrom),
            isActive: true,
            notes: input.notes ?? null,
            createdByUserId: actorUserId,
          },
        });

        await tx.staffSalaryRevision.create({
          data: {
            organizationId,
            staffId: input.staffId,
            salaryStructureId: created.id,
            previousBasic: prev?.basicSalary ?? new Prisma.Decimal('0.00'),
            newBasic: created.basicSalary,
            previousAllowances: prev?.allowances ?? new Prisma.Decimal('0.00'),
            newAllowances: created.allowances,
            previousBonuses: prev?.bonuses ?? new Prisma.Decimal('0.00'),
            newBonuses: created.bonuses,
            previousDeductions: prev?.deductions ?? new Prisma.Decimal('0.00'),
            newDeductions: created.deductions,
            previousNet: prev?.netMonthlySalary ?? new Prisma.Decimal('0.00'),
            newNet: created.netMonthlySalary,
            revisionReason: input.revisionReason.trim(),
            effectiveFrom: toUtcDate(input.effectiveFrom),
            changedByUserId: actorUserId,
          },
        });

        await this.logActivityInTx(tx, {
          organizationId,
          staffId: input.staffId,
          action: prev ? 'SALARY_REVISED' : 'SALARY_CONFIGURED',
          entityType: 'staff_salary_structure',
          entityId: created.id,
          previousState: prev ? { netMonthlySalary: prev.netMonthlySalary.toFixed(2) } : {},
          newState: {
            netMonthlySalary: fromPaise(netP),
            revisionReason: input.revisionReason,
          },
          actorUserId,
        });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'STAFF_SALARY_STRUCTURE_UPDATED',
          targetType: 'staff_salary_structure',
          targetId: created.id,
          metadata: { staffCode: staff.staffCode, netMonthlySalary: fromPaise(netP) },
          ipAddress: meta.ipAddress,
        });

        return {
          id: created.id,
          organizationId: created.organizationId,
          staffId: created.staffId,
          staffCode: staff.staffCode,
          staffName: staff.fullName,
          designation: staff.designation,
          currency: created.currency,
          basicSalary: created.basicSalary.toFixed(2),
          allowances: created.allowances.toFixed(2),
          bonuses: created.bonuses.toFixed(2),
          deductions: created.deductions.toFixed(2),
          netMonthlySalary: created.netMonthlySalary.toFixed(2),
          effectiveFrom: isoDateOnly(created.effectiveFrom),
          isActive: created.isActive,
          notes: created.notes,
          createdAt: created.createdAt.toISOString(),
          updatedAt: created.updatedAt.toISOString(),
        };
      },
    );
  }

  // ===========================================================================
  // 7 & 8. Monthly Payroll Processing, Slip PDF & Salary Payments
  // ===========================================================================

  async generatePayroll(
    actorUserId: string,
    organizationId: string,
    input: GenerateStaffPayrollInput,
    meta: RequestMetadata,
  ): Promise<{ generatedCount: number; skippedCount: number; payrolls: StaffPayrollData[] }> {
    const days = enumerateMonthDays(input.payrollPeriodKey);
    const periodStartIso = days[0]!;
    const periodEndIso = days[days.length - 1]!;
    const workingDays = days.length;
    const periodStartDate = toUtcDate(periodStartIso);
    const periodEndDate = toUtcDate(periodEndIso);

    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['staff.payroll.manage']);

        const staffList = await tx.staff.findMany({
          where: {
            organizationId,
            isDeleted: false,
            employmentStatus: { in: ['active', 'on_leave'] },
            ...(input.staffId ? { id: input.staffId } : {}),
            ...(input.propertyId
              ? {
                  propertyAssignments: {
                    some: { isActive: true, propertyId: input.propertyId },
                  },
                }
              : {}),
          },
          include: {
            salaryStructures: { where: { isActive: true }, take: 1 },
            propertyAssignments: { where: { isActive: true } },
          },
          orderBy: { staffCode: 'asc' },
        });

        if (input.staffId && staffList.length === 0) {
          throw notFound('Eligible staff employee was not found in active organization');
        }

        const generated: StaffPayrollData[] = [];
        let skippedCount = 0;

        for (const emp of staffList) {
          const struct = emp.salaryStructures[0];
          if (!struct) {
            if (input.staffId) {
              throw badRequest(
                `Staff employee ${emp.staffCode} does not have an active salary structure`,
              );
            }
            skippedCount += 1;
            continue;
          }

          const existingPayroll = await tx.staffPayroll.findFirst({
            where: {
              organizationId,
              staffId: emp.id,
              payrollPeriodKey: input.payrollPeriodKey,
              status: { not: 'cancelled' },
            },
          });
          if (existingPayroll) {
            if (input.staffId) {
              throw conflict(
                'DUPLICATE_PAYROLL',
                `Payroll for ${emp.fullName} in ${input.payrollPeriodKey} already exists (${existingPayroll.payrollCode})`,
              );
            }
            skippedCount += 1;
            continue;
          }

          const [attendanceRows, approvedLeaves] = await Promise.all([
            tx.staffAttendance.findMany({
              where: {
                organizationId,
                staffId: emp.id,
                attendanceDate: { gte: periodStartDate, lte: periodEndDate },
              },
            }),
            tx.staffLeaveRequest.findMany({
              where: {
                organizationId,
                staffId: emp.id,
                status: 'approved',
                startDate: { lte: periodEndDate },
                endDate: { gte: periodStartDate },
              },
            }),
          ]);

          let presentDays = 0;
          let halfDays = 0;
          let absentDays = 0;
          const absentDates = new Set<string>();
          const halfDates = new Set<string>();

          for (const a of attendanceRows) {
            const dIso = isoDateOnly(a.attendanceDate);
            if (a.status === 'present' || a.status === 'late') presentDays += 1;
            else if (a.status === 'half_day') {
              halfDays += 1;
              halfDates.add(dIso);
            } else if (a.status === 'absent') {
              absentDays += 1;
              absentDates.add(dIso);
            }
          }

          const unpaidLeaveDates = new Set<string>();
          const paidLeaveDates = new Set<string>();
          for (const lv of approvedLeaves) {
            const lvStart = isoDateOnly(lv.startDate);
            const lvEnd = isoDateOnly(lv.endDate);
            for (const dIso of days) {
              if (dIso >= lvStart && dIso <= lvEnd) {
                if (lv.leaveType === 'unpaid') unpaidLeaveDates.add(dIso);
                else paidLeaveDates.add(dIso);
              }
            }
          }

          // Deduplicate absent attendance against approved unpaid leave dates to never double-deduct
          let nonLeaveAbsent = 0;
          for (const dIso of absentDates) {
            if (!unpaidLeaveDates.has(dIso) && !paidLeaveDates.has(dIso)) {
              nonLeaveAbsent += 1;
            }
          }
          let effectiveHalfDays = 0;
          for (const dIso of halfDates) {
            if (!unpaidLeaveDates.has(dIso) && !paidLeaveDates.has(dIso)) {
              effectiveHalfDays += 0.5;
            }
          }
          const unpaidUnits = unpaidLeaveDates.size + nonLeaveAbsent + effectiveHalfDays;

          const basicP = toPaise(struct.basicSalary);
          const allowP = toPaise(struct.allowances);
          const bonusP = toPaise(struct.bonuses);
          const otherDedP = toPaise(struct.deductions);
          const grossP = basicP + allowP + bonusP;

          const dailyRateP = Math.round(grossP / workingDays);
          const attendanceDedP = Math.min(grossP, Math.round(unpaidUnits * dailyRateP));
          const netPayableP = Math.max(0, grossP - attendanceDedP - otherDedP);

          const payrollCode = await this.nextSequenceCode(
            tx,
            'staff_payroll',
            'payroll_code',
            'PAYR',
            organizationId,
          );
          const propId =
            input.propertyId ??
            emp.propertyAssignments.find((p) => p.isPrimary)?.propertyId ??
            emp.propertyAssignments[0]?.propertyId ??
            null;

          const createdPayroll = await tx.staffPayroll.create({
            data: {
              organizationId,
              staffId: emp.id,
              propertyId: propId,
              salaryStructureId: struct.id,
              payrollCode,
              payrollPeriodKey: input.payrollPeriodKey,
              periodStart: periodStartDate,
              periodEnd: periodEndDate,
              currency: 'INR',
              workingDays,
              presentDays: new Prisma.Decimal(presentDays.toFixed(1)),
              halfDays: new Prisma.Decimal(halfDays.toFixed(1)),
              absentDays: new Prisma.Decimal(absentDays.toFixed(1)),
              unpaidLeaveDays: new Prisma.Decimal(unpaidLeaveDates.size.toFixed(1)),
              paidLeaveDays: new Prisma.Decimal(paidLeaveDates.size.toFixed(1)),
              basicAmount: new Prisma.Decimal(fromPaise(basicP)),
              allowancesAmount: new Prisma.Decimal(fromPaise(allowP)),
              bonusesAmount: new Prisma.Decimal(fromPaise(bonusP)),
              grossEarnings: new Prisma.Decimal(fromPaise(grossP)),
              attendanceDeduction: new Prisma.Decimal(fromPaise(attendanceDedP)),
              otherDeductions: new Prisma.Decimal(fromPaise(otherDedP)),
              netPayable: new Prisma.Decimal(fromPaise(netPayableP)),
              paidAmount: new Prisma.Decimal('0.00'),
              balanceDue: new Prisma.Decimal(fromPaise(netPayableP)),
              status: 'draft',
              notes: input.notes ?? null,
              generatedByUserId: actorUserId,
            },
          });

          const itemDefs: Array<{
            itemType: 'earning' | 'deduction' | 'attendance_adjustment';
            label: string;
            amount: string;
          }> = [{ itemType: 'earning', label: 'Basic Salary', amount: fromPaise(basicP) }];
          if (allowP > 0)
            itemDefs.push({ itemType: 'earning', label: 'Allowances', amount: fromPaise(allowP) });
          if (bonusP > 0)
            itemDefs.push({ itemType: 'earning', label: 'Bonuses', amount: fromPaise(bonusP) });
          if (attendanceDedP > 0) {
            itemDefs.push({
              itemType: 'attendance_adjustment',
              label: `Attendance / Unpaid Leave Deduction (${unpaidUnits} day units)`,
              amount: fromPaise(attendanceDedP),
            });
          }
          if (otherDedP > 0) {
            itemDefs.push({
              itemType: 'deduction',
              label: 'Configured Deductions',
              amount: fromPaise(otherDedP),
            });
          }
          for (const it of itemDefs) {
            await tx.staffPayrollItem.create({
              data: {
                organizationId,
                payrollId: createdPayroll.id,
                itemType: it.itemType,
                label: it.label,
                amount: new Prisma.Decimal(it.amount),
              },
            });
          }

          await this.logActivityInTx(tx, {
            organizationId,
            staffId: emp.id,
            action: 'PAYROLL_GENERATED',
            entityType: 'staff_payroll',
            entityId: createdPayroll.id,
            newState: {
              payrollCode,
              period: input.payrollPeriodKey,
              netPayable: fromPaise(netPayableP),
              attendanceDeduction: fromPaise(attendanceDedP),
            },
            actorUserId,
          });

          await writeAuditLog(tx, {
            actorUserId,
            organizationId,
            action: 'STAFF_PAYROLL_GENERATED',
            targetType: 'staff_payroll',
            targetId: createdPayroll.id,
            metadata: { payrollCode, staffCode: emp.staffCode, period: input.payrollPeriodKey },
            ipAddress: meta.ipAddress,
          });

          const loaded = await tx.staffPayroll.findUniqueOrThrow({
            where: { id: createdPayroll.id },
            include: {
              staff: { select: { staffCode: true, fullName: true, designation: true } },
              property: { select: { propertyName: true } },
              approvedByUser: { select: { fullName: true } },
              items: true,
              payments: {
                include: {
                  property: { select: { propertyName: true } },
                  paidByUser: { select: { fullName: true } },
                },
              },
            },
          });
          generated.push(this.mapPayroll(loaded));
        }

        return { generatedCount: generated.length, skippedCount, payrolls: generated };
      },
    );
  }

  async listPayrolls(
    actorUserId: string,
    organizationId: string,
    query: {
      propertyId?: string;
      staffId?: string;
      payrollPeriodKey?: string;
      status?: StaffPayrollStatus;
      page: number;
      limit: number;
    },
  ): Promise<{
    items: StaffPayrollData[];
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
        assertAnyPermission(ctx.permissions, ['staff.payroll.view', 'staff.payroll.manage']);

        const where: Prisma.StaffPayrollWhereInput = {
          organizationId,
          ...(query.propertyId ? { propertyId: query.propertyId } : {}),
          ...(query.staffId ? { staffId: query.staffId } : {}),
          ...(query.payrollPeriodKey ? { payrollPeriodKey: query.payrollPeriodKey } : {}),
          ...(query.status ? { status: query.status } : {}),
        };

        const [total, rows] = await Promise.all([
          tx.staffPayroll.count({ where }),
          tx.staffPayroll.findMany({
            where,
            include: {
              staff: { select: { staffCode: true, fullName: true, designation: true } },
              property: { select: { propertyName: true } },
              approvedByUser: { select: { fullName: true } },
              items: true,
              payments: {
                include: {
                  property: { select: { propertyName: true } },
                  paidByUser: { select: { fullName: true } },
                },
                orderBy: { createdAt: 'desc' },
              },
            },
            orderBy: [{ payrollPeriodKey: 'desc' }, { createdAt: 'desc' }],
            skip: (query.page - 1) * query.limit,
            take: query.limit,
          }),
        ]);

        return {
          items: rows.map((r) => this.mapPayroll(r)),
          page: query.page,
          limit: query.limit,
          total,
          totalPages: Math.max(1, Math.ceil(total / query.limit)),
        };
      },
    );
  }

  async approvePayroll(
    actorUserId: string,
    organizationId: string,
    payrollId: string,
    meta: RequestMetadata,
  ): Promise<StaffPayrollData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['staff.payroll.manage']);

        await tx.$queryRawUnsafe(
          `SELECT id FROM public.staff_payroll WHERE organization_id = $1::uuid AND id = $2::uuid FOR UPDATE`,
          organizationId,
          payrollId,
        );

        const existing = await tx.staffPayroll.findFirst({
          where: { organizationId, id: payrollId },
        });
        if (!existing) throw notFound('Payroll record was not found in active organization');
        if (existing.status !== 'draft') {
          throw conflict(
            'PAYROLL_ALREADY_FINALIZED',
            `Cannot approve payroll in "${existing.status}" status`,
          );
        }

        const updated = await tx.staffPayroll.update({
          where: { id: payrollId },
          data: {
            status: 'approved',
            approvedByUserId: actorUserId,
            approvedAt: new Date(),
          },
          include: {
            staff: { select: { staffCode: true, fullName: true, designation: true } },
            property: { select: { propertyName: true } },
            approvedByUser: { select: { fullName: true } },
            items: true,
            payments: {
              include: {
                property: { select: { propertyName: true } },
                paidByUser: { select: { fullName: true } },
              },
            },
          },
        });

        await this.logActivityInTx(tx, {
          organizationId,
          staffId: existing.staffId,
          action: 'PAYROLL_APPROVED',
          entityType: 'staff_payroll',
          entityId: payrollId,
          previousState: { status: 'draft' },
          newState: { status: 'approved' },
          actorUserId,
        });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'STAFF_PAYROLL_APPROVED',
          targetType: 'staff_payroll',
          targetId: payrollId,
          metadata: { payrollCode: existing.payrollCode },
          ipAddress: meta.ipAddress,
        });

        return this.mapPayroll(updated);
      },
    );
  }

  async generateSalarySlipPdf(
    actorUserId: string,
    organizationId: string,
    payrollId: string,
  ): Promise<{ buffer: Buffer; filename: string }> {
    const { orgName, payroll } = await withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['staff.payroll.view', 'staff.payroll.manage']);

        const [org, row] = await Promise.all([
          tx.organization.findUnique({ where: { id: organizationId }, select: { name: true } }),
          tx.staffPayroll.findFirst({
            where: { organizationId, id: payrollId },
            include: {
              staff: { select: { staffCode: true, fullName: true, designation: true } },
              property: { select: { propertyName: true } },
              approvedByUser: { select: { fullName: true } },
              items: true,
              payments: {
                include: {
                  property: { select: { propertyName: true } },
                  paidByUser: { select: { fullName: true } },
                },
                orderBy: { createdAt: 'desc' },
              },
            },
          }),
        ]);
        if (!row) throw notFound('Payroll record was not found in active organization');
        return { orgName: org?.name ?? 'Roomorah PG', payroll: this.mapPayroll(row) };
      },
    );

    return {
      buffer: buildSalarySlipPdf(orgName, payroll),
      filename: `${payroll.payrollCode}-salary-slip.pdf`,
    };
  }

  async listSalaryPayments(
    actorUserId: string,
    organizationId: string,
    query: { propertyId?: string; staffId?: string },
  ): Promise<{ payments: StaffSalaryPaymentData[] }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['staff.payroll.view', 'staff.payroll.manage']);

        const rows = await tx.staffSalaryPayment.findMany({
          where: {
            organizationId,
            ...(query.propertyId ? { propertyId: query.propertyId } : {}),
            ...(query.staffId ? { staffId: query.staffId } : {}),
          },
          include: {
            payroll: { select: { payrollCode: true } },
            staff: { select: { staffCode: true, fullName: true } },
            property: { select: { propertyName: true } },
            paidByUser: { select: { fullName: true } },
          },
          orderBy: [{ paymentDate: 'desc' }, { createdAt: 'desc' }],
        });

        return {
          payments: rows.map((p) => ({
            id: p.id,
            organizationId: p.organizationId,
            payrollId: p.payrollId,
            payrollCode: p.payroll.payrollCode,
            staffId: p.staffId,
            staffCode: p.staff.staffCode,
            staffName: p.staff.fullName,
            propertyId: p.propertyId,
            propertyName: p.property?.propertyName ?? null,
            expenseId: p.expenseId,
            paymentCode: p.paymentCode,
            currency: p.currency,
            amount: p.amount.toFixed(2),
            paymentMethod: p.paymentMethod as PaymentMethod,
            paymentDate: isoDateOnly(p.paymentDate),
            transactionReference: p.transactionReference,
            notes: p.notes,
            paidByName: p.paidByUser?.fullName ?? null,
            createdAt: p.createdAt.toISOString(),
          })),
        };
      },
    );
  }

  async recordSalaryPayment(
    actorUserId: string,
    organizationId: string,
    payrollId: string,
    input: RecordStaffSalaryPaymentInput,
    meta: RequestMetadata,
  ): Promise<{ payment: StaffSalaryPaymentData; payroll: StaffPayrollData }> {
    const payPaise = toPaise(input.amount);
    if (payPaise <= 0) throw badRequest('Payment amount must be greater than zero');

    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['staff.payroll.manage']);

        await tx.$queryRawUnsafe(
          `SELECT id FROM public.staff_payroll WHERE organization_id = $1::uuid AND id = $2::uuid FOR UPDATE`,
          organizationId,
          payrollId,
        );

        const existing = await tx.staffPayroll.findFirst({
          where: { organizationId, id: payrollId },
          include: { staff: { select: { staffCode: true, fullName: true, designation: true } } },
        });
        if (!existing) throw notFound('Payroll record was not found in active organization');
        if (existing.status === 'draft' || existing.status === 'cancelled') {
          throw conflict(
            'PAYROLL_NOT_APPROVED',
            `Payroll must be approved before recording payments (current status: ${existing.status})`,
          );
        }

        const netP = toPaise(existing.netPayable);
        const alreadyPaidP = toPaise(existing.paidAmount);
        const remainingP = Math.max(0, netP - alreadyPaidP);
        if (payPaise > remainingP) {
          throw conflict(
            'SALARY_OVERPAYMENT',
            `Payment INR ${fromPaise(payPaise)} exceeds outstanding payroll balance INR ${fromPaise(remainingP)}`,
          );
        }

        let linkedExpenseId: string | null = null;
        if (input.linkToExpenseLedger !== false) {
          const salCat = await tx.expenseCategory.findFirst({
            where: { categoryKey: 'staff_salaries', organizationId: null },
          });
          if (salCat) {
            const expCode = await this.nextSequenceCode(
              tx,
              'expenses',
              'expense_code',
              'EXP',
              organizationId,
            );
            const epayCode = await this.nextSequenceCode(
              tx,
              'expense_payments',
              'payment_code',
              'EPAY',
              organizationId,
            );
            const createdExp = await tx.expense.create({
              data: {
                organizationId,
                propertyId: existing.propertyId,
                categoryId: salCat.id,
                expenseCode: expCode,
                title: `Payroll ${existing.payrollPeriodKey} - ${existing.staff.fullName} (${existing.payrollCode})`,
                expenseType: 'salary',
                currency: 'INR',
                amount: new Prisma.Decimal(fromPaise(payPaise)),
                paidAmount: new Prisma.Decimal(fromPaise(payPaise)),
                balanceDue: new Prisma.Decimal('0.00'),
                paymentMethod: input.paymentMethod,
                expenseDate: toUtcDate(input.paymentDate),
                status: 'paid',
                approvalStage: 'approved',
                approvedByUserId: actorUserId,
                approvedAt: new Date(),
                referenceNumber: input.transactionReference ?? null,
                billingPeriodKey: existing.payrollPeriodKey,
                createdByUserId: actorUserId,
              },
            });
            await tx.expensePayment.create({
              data: {
                organizationId,
                expenseId: createdExp.id,
                propertyId: existing.propertyId,
                paymentCode: epayCode,
                currency: 'INR',
                amount: new Prisma.Decimal(fromPaise(payPaise)),
                paymentMethod: input.paymentMethod,
                paymentDate: toUtcDate(input.paymentDate),
                referenceNumber: input.transactionReference ?? null,
                notes: input.notes ?? null,
                paidByUserId: actorUserId,
              },
            });
            linkedExpenseId = createdExp.id;
          }
        }

        const paymentCode = await this.nextSequenceCode(
          tx,
          'staff_salary_payments',
          'payment_code',
          'SALP',
          organizationId,
        );
        const createdPayment = await tx.staffSalaryPayment.create({
          data: {
            organizationId,
            payrollId: existing.id,
            staffId: existing.staffId,
            propertyId: existing.propertyId,
            expenseId: linkedExpenseId,
            paymentCode,
            currency: 'INR',
            amount: new Prisma.Decimal(fromPaise(payPaise)),
            paymentMethod: input.paymentMethod,
            paymentDate: toUtcDate(input.paymentDate),
            transactionReference: input.transactionReference ?? null,
            notes: input.notes ?? null,
            paidByUserId: actorUserId,
          },
          include: {
            property: { select: { propertyName: true } },
            paidByUser: { select: { fullName: true } },
          },
        });

        const nextPaidP = alreadyPaidP + payPaise;
        const nextBalanceP = Math.max(0, netP - nextPaidP);
        const nextStatus: StaffPayrollStatus = nextBalanceP === 0 ? 'paid' : 'partially_paid';

        const updatedPayroll = await tx.staffPayroll.update({
          where: { id: existing.id },
          data: {
            paidAmount: new Prisma.Decimal(fromPaise(nextPaidP)),
            balanceDue: new Prisma.Decimal(fromPaise(nextBalanceP)),
            status: nextStatus,
          },
          include: {
            staff: { select: { staffCode: true, fullName: true, designation: true } },
            property: { select: { propertyName: true } },
            approvedByUser: { select: { fullName: true } },
            items: true,
            payments: {
              include: {
                property: { select: { propertyName: true } },
                paidByUser: { select: { fullName: true } },
              },
              orderBy: { createdAt: 'desc' },
            },
          },
        });

        await this.logActivityInTx(tx, {
          organizationId,
          staffId: existing.staffId,
          action: 'SALARY_PAYMENT_RECORDED',
          entityType: 'staff_salary_payment',
          entityId: createdPayment.id,
          newState: {
            paymentCode,
            amount: fromPaise(payPaise),
            payrollStatus: nextStatus,
            balanceDue: fromPaise(nextBalanceP),
          },
          actorUserId,
        });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'STAFF_SALARY_PAYMENT_RECORDED',
          targetType: 'staff_salary_payment',
          targetId: createdPayment.id,
          metadata: { paymentCode, payrollCode: existing.payrollCode, amount: fromPaise(payPaise) },
          ipAddress: meta.ipAddress,
        });

        return {
          payment: {
            id: createdPayment.id,
            organizationId: createdPayment.organizationId,
            payrollId: createdPayment.payrollId,
            payrollCode: existing.payrollCode,
            staffId: createdPayment.staffId,
            staffCode: existing.staff.staffCode,
            staffName: existing.staff.fullName,
            propertyId: createdPayment.propertyId,
            propertyName: createdPayment.property?.propertyName ?? null,
            expenseId: createdPayment.expenseId,
            paymentCode: createdPayment.paymentCode,
            currency: createdPayment.currency,
            amount: createdPayment.amount.toFixed(2),
            paymentMethod: createdPayment.paymentMethod as PaymentMethod,
            paymentDate: isoDateOnly(createdPayment.paymentDate),
            transactionReference: createdPayment.transactionReference,
            notes: createdPayment.notes,
            paidByName: createdPayment.paidByUser?.fullName ?? null,
            createdAt: createdPayment.createdAt.toISOString(),
          },
          payroll: this.mapPayroll(updatedPayroll),
        };
      },
    );
  }

  // ===========================================================================
  // 9 & 10. Private Documents, Signed URLs & Performance Notes
  // ===========================================================================

  async uploadDocument(
    actorUserId: string,
    organizationId: string,
    staffId: string,
    metaInput: {
      documentType: StaffDocumentType;
      title: string;
      documentNumberMasked?: string | null;
      expiryDate?: string | null;
    },
    fileName: string,
    buffer: Buffer,
    declaredMimeType: string | undefined,
    meta: RequestMetadata,
  ): Promise<StaffDocumentData> {
    const validated = validateTenantDocumentFile(buffer, declaredMimeType);
    const storagePath = buildStaffDocumentPath(organizationId, staffId, validated.mimeType);

    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, [
          'staff.documents.manage',
          'staff.update',
          'staff.manage',
        ]);

        const staff = await tx.staff.findFirst({
          where: { organizationId, id: staffId, isDeleted: false },
        });
        if (!staff) throw notFound('Staff employee was not found in active organization');

        await this.storage.putObject(storagePath, buffer, validated.mimeType);
        const doc = await tx.staffDocument.create({
          data: {
            organizationId,
            staffId,
            documentType: metaInput.documentType,
            title: metaInput.title.trim(),
            documentNumberMasked: metaInput.documentNumberMasked ?? null,
            storagePath,
            fileName: fileName.slice(0, 250) || 'document',
            mimeType: validated.mimeType,
            sizeBytes: validated.sizeBytes,
            expiryDate: metaInput.expiryDate ? toUtcDate(metaInput.expiryDate) : null,
            uploadedByUserId: actorUserId,
          },
          include: { uploadedByUser: { select: { fullName: true } } },
        });

        await this.logActivityInTx(tx, {
          organizationId,
          staffId,
          action: 'DOCUMENT_UPLOADED',
          entityType: 'staff_document',
          entityId: doc.id,
          newState: { documentType: metaInput.documentType, title: metaInput.title },
          actorUserId,
        });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'STAFF_DOCUMENT_UPLOADED',
          targetType: 'staff_document',
          targetId: doc.id,
          metadata: { staffCode: staff.staffCode, documentType: metaInput.documentType },
          ipAddress: meta.ipAddress,
        });

        return {
          id: doc.id,
          organizationId: doc.organizationId,
          staffId: doc.staffId,
          documentType: doc.documentType as StaffDocumentType,
          title: doc.title,
          documentNumberMasked: doc.documentNumberMasked,
          fileName: doc.fileName,
          mimeType: doc.mimeType,
          sizeBytes: doc.sizeBytes,
          expiryDate: doc.expiryDate ? isoDateOnly(doc.expiryDate) : null,
          isArchived: doc.isArchived,
          uploadedByName: doc.uploadedByUser?.fullName ?? null,
          createdAt: doc.createdAt.toISOString(),
        };
      },
    );
  }

  async createSignedDocumentUrl(
    actorUserId: string,
    organizationId: string,
    staffId: string,
    documentId: string,
    baseUrl: string,
  ): Promise<{ signedUrl: string; expiresInSeconds: number }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, [
          'staff.documents.manage',
          'staff.view',
          'staff.manage',
        ]);

        const doc = await tx.staffDocument.findFirst({
          where: { organizationId, staffId, id: documentId, isArchived: false },
          select: { id: true },
        });
        if (!doc) throw notFound('Staff document was not found in active organization');

        const expiresInSeconds = 300;
        const token = signStaffDocumentToken(
          {
            orgId: organizationId,
            staffId,
            documentId,
            exp: Math.floor(Date.now() / 1000) + expiresInSeconds,
          },
          this.env.JWT_ACCESS_SECRET,
        );
        return {
          signedUrl: `${baseUrl}/api/v1/staff/${staffId}/documents/${documentId}/download?token=${encodeURIComponent(token)}`,
          expiresInSeconds,
        };
      },
    );
  }

  async downloadDocument(params: {
    staffId: string;
    documentId: string;
    signedToken?: string;
    auth?: { userId: string; organizationId: string };
  }): Promise<{ data: Buffer; mimeType: string; filename: string }> {
    let orgId: string;
    if (params.signedToken) {
      const claims = verifyStaffDocumentToken(params.signedToken, this.env.JWT_ACCESS_SECRET);
      if (!claims || claims.staffId !== params.staffId || claims.documentId !== params.documentId) {
        throw unauthorized('Invalid or expired signed staff document URL');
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
          assertAnyPermission(ctx.permissions, [
            'staff.documents.manage',
            'staff.view',
            'staff.manage',
          ]);
        }
        const doc = await tx.staffDocument.findFirst({
          where: {
            organizationId: orgId,
            staffId: params.staffId,
            id: params.documentId,
            isArchived: false,
          },
        });
        if (!doc) throw notFound('Staff document was not found');
        assertStaffDocumentPath(orgId, doc.storagePath);
        return doc;
      },
    );

    const file = await this.storage.getObject(row.storagePath);
    if (!file) throw notFound('Stored staff document bytes were not found');
    return { data: file.data, mimeType: row.mimeType, filename: row.fileName };
  }

  async archiveDocument(
    actorUserId: string,
    organizationId: string,
    staffId: string,
    documentId: string,
  ): Promise<StaffDocumentData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['staff.documents.manage', 'staff.manage']);

        const doc = await tx.staffDocument.findFirst({
          where: { organizationId, staffId, id: documentId },
        });
        if (!doc) throw notFound('Staff document was not found');

        const updated = await tx.staffDocument.update({
          where: { id: documentId },
          data: { isArchived: true },
          include: { uploadedByUser: { select: { fullName: true } } },
        });

        await this.logActivityInTx(tx, {
          organizationId,
          staffId,
          action: 'DOCUMENT_ARCHIVED',
          entityType: 'staff_document',
          entityId: documentId,
          newState: { title: doc.title, isArchived: true },
          actorUserId,
        });

        return {
          id: updated.id,
          organizationId: updated.organizationId,
          staffId: updated.staffId,
          documentType: updated.documentType as StaffDocumentType,
          title: updated.title,
          documentNumberMasked: updated.documentNumberMasked,
          fileName: updated.fileName,
          mimeType: updated.mimeType,
          sizeBytes: updated.sizeBytes,
          expiryDate: updated.expiryDate ? isoDateOnly(updated.expiryDate) : null,
          isArchived: updated.isArchived,
          uploadedByName: updated.uploadedByUser?.fullName ?? null,
          createdAt: updated.createdAt.toISOString(),
        };
      },
    );
  }

  async addPerformanceNote(
    actorUserId: string,
    organizationId: string,
    staffId: string,
    input: CreateStaffPerformanceNoteInput,
    meta: RequestMetadata,
  ): Promise<StaffPerformanceNoteData> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['staff.update', 'staff.manage']);

        const staff = await tx.staff.findFirst({
          where: { organizationId, id: staffId, isDeleted: false },
        });
        if (!staff) throw notFound('Staff employee was not found in active organization');

        const created = await tx.staffPerformanceNote.create({
          data: {
            organizationId,
            staffId,
            noteType: input.noteType ?? 'performance',
            rating: input.rating ?? null,
            noteContent: input.noteContent.trim(),
            createdByUserId: actorUserId,
          },
          include: { createdByUser: { select: { fullName: true } } },
        });

        await this.logActivityInTx(tx, {
          organizationId,
          staffId,
          action: 'PERFORMANCE_NOTE_ADDED',
          entityType: 'staff_performance_note',
          entityId: created.id,
          newState: { noteType: created.noteType, rating: created.rating },
          actorUserId,
        });

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'STAFF_PERFORMANCE_NOTE_ADDED',
          targetType: 'staff_performance_note',
          targetId: created.id,
          metadata: { staffCode: staff.staffCode, noteType: created.noteType },
          ipAddress: meta.ipAddress,
        });

        return {
          id: created.id,
          organizationId: created.organizationId,
          staffId: created.staffId,
          noteType: created.noteType as StaffPerformanceNoteType,
          rating: created.rating,
          noteContent: created.noteContent,
          createdByName: created.createdByUser?.fullName ?? null,
          createdAt: created.createdAt.toISOString(),
        };
      },
    );
  }

  // ===========================================================================
  // 11. Staff Dashboard Metrics (Reused by Staff Dashboard & Owner Dashboard)
  // ===========================================================================

  async getStaffDashboardSummaryInTx(
    tx: DbClient,
    organizationId: string,
    opts?: {
      propertyId?: string;
      includePayrollAmounts?: boolean;
      allowedPropertyIds?: Set<string> | null;
    },
  ): Promise<StaffDashboardSummaryData> {
    const todayIso = todayIstIsoDate();
    const todayDate = toUtcDate(todayIso);
    const monthKey = todayIso.slice(0, 7);

    const propIds = opts?.propertyId
      ? [opts.propertyId]
      : opts?.allowedPropertyIds
        ? Array.from(opts.allowedPropertyIds)
        : null;

    const [staffRows, todayAttendance, activeShiftsCount, pendingLeavesCount, payrollRows] =
      await Promise.all([
        tx.staff.findMany({
          where: {
            organizationId,
            isDeleted: false,
            ...(propIds
              ? { propertyAssignments: { some: { isActive: true, propertyId: { in: propIds } } } }
              : {}),
          },
          select: { id: true, designation: true, employmentStatus: true },
        }),
        tx.staffAttendance.findMany({
          where: {
            organizationId,
            attendanceDate: todayDate,
            ...(propIds ? { propertyId: { in: propIds } } : {}),
          },
          select: { status: true },
        }),
        tx.staffShiftAssignment.count({
          where: {
            organizationId,
            isActive: true,
            effectiveFrom: { lte: todayDate },
            OR: [{ effectiveTo: null }, { effectiveTo: { gte: todayDate } }],
            ...(propIds ? { propertyId: { in: propIds } } : {}),
          },
        }),
        tx.staffLeaveRequest.count({
          where: {
            organizationId,
            status: 'pending',
            ...(propIds ? { propertyId: { in: propIds } } : {}),
          },
        }),
        opts?.includePayrollAmounts !== false
          ? tx.staffPayroll.findMany({
              where: {
                organizationId,
                status: { not: 'cancelled' },
                ...(propIds ? { propertyId: { in: propIds } } : {}),
              },
              select: {
                payrollPeriodKey: true,
                netPayable: true,
                paidAmount: true,
                balanceDue: true,
              },
            })
          : Promise.resolve([]),
      ]);

    const activeEmployees = staffRows.filter((s) => s.employmentStatus === 'active').length;
    const employeesOnLeave = staffRows.filter((s) => s.employmentStatus === 'on_leave').length;

    const desigMap = new Map<string, number>();
    for (const s of staffRows) {
      desigMap.set(s.designation, (desigMap.get(s.designation) ?? 0) + 1);
    }

    const attMap = new Map<StaffAttendanceStatus, number>();
    for (const a of todayAttendance) {
      const st = a.status as StaffAttendanceStatus;
      attMap.set(st, (attMap.get(st) ?? 0) + 1);
    }

    const presentTodayCount = (attMap.get('present') ?? 0) + (attMap.get('late') ?? 0);
    const absentTodayCount = attMap.get('absent') ?? 0;

    let monthPayrollP = 0;
    let monthPaidP = 0;
    let pendingSalaryP = 0;
    for (const p of payrollRows) {
      if (p.payrollPeriodKey === monthKey) {
        monthPayrollP += toPaise(p.netPayable);
        monthPaidP += toPaise(p.paidAmount);
      }
      pendingSalaryP += toPaise(p.balanceDue);
    }

    return {
      currency: 'INR',
      todayDate: todayIso,
      totalEmployees: staffRows.length,
      activeEmployees,
      employeesOnLeave,
      todaysAttendanceCount: todayAttendance.length,
      presentTodayCount,
      absentTodayCount,
      upcomingShiftsCount: activeShiftsCount,
      pendingLeaveRequestsCount: pendingLeavesCount,
      currentMonthPayrollTotal: fromPaise(monthPayrollP),
      currentMonthPayrollPaid: fromPaise(monthPaidP),
      pendingSalaryPaymentsTotal: fromPaise(pendingSalaryP),
      byDesignation: Array.from(desigMap.entries())
        .sort((a, b) => b[1] - a[1])
        .map(([designation, count]) => ({ designation, count })),
      attendanceBreakdownToday: Array.from(attMap.entries()).map(([status, count]) => ({
        status,
        count,
      })),
    };
  }

  async getStaffDashboard(
    actorUserId: string,
    organizationId: string,
    propertyId?: string,
  ): Promise<{ summary: StaffDashboardSummaryData }> {
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['staff.view', 'staff.manage']);

        const allowedProps = await this.resolveAllowedPropertyIdsInTx(
          tx,
          actorUserId,
          organizationId,
          ctx.roleName,
        );
        if (propertyId && allowedProps && !allowedProps.has(propertyId)) {
          throw forbidden('Requested property is outside your assigned property scope');
        }

        const includePayrollAmounts =
          ctx.permissions.includes('staff.payroll.view') ||
          ctx.permissions.includes('staff.payroll.manage');

        const summary = await this.getStaffDashboardSummaryInTx(tx, organizationId, {
          propertyId,
          includePayrollAmounts,
          allowedPropertyIds: allowedProps,
        });
        return { summary };
      },
    );
  }
}
