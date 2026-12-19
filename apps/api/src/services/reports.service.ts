import type { PrismaClient } from '@prisma/client';
import type {
  BiBusinessOverviewData,
  BiDatePreset,
  BiExpenseAnalyticsData,
  BiExpenseByCategoryItem,
  BiExportFormat,
  BiFinancialReportsData,
  BiOccupancyAnalyticsData,
  BiPaymentAnalyticsData,
  BiReportGranularity,
  BiReportSection,
  BiRevenueAnalyticsData,
  BiStaffReportsData,
  BiTenantReportsData,
  PermissionKey,
  StaffEmploymentStatus,
} from '@roomorah/shared-types';
import type { AppEnv } from '../config/env.js';
import {
  addDaysIso,
  daysInMonth,
  fromPaise,
  toPaise,
  todayIstIsoDate,
} from '../lib/billing-math.js';
import { buildBiCsv, buildBiPdf, buildBiXlsx, type BiExportTableInput } from '../lib/bi-export.js';
import { forbidden, notFound } from '../lib/errors.js';
import { type DbClient, withTenantContext } from '../lib/prisma.js';
import { writeAuditLog } from './audit.service.js';
import { loadActiveMembershipContext } from './rbac.service.js';

interface RequestMetadata {
  ipAddress?: string;
}

export interface BiFilterInput {
  preset?: BiDatePreset;
  propertyId?: string;
  fromDate?: string;
  toDate?: string;
}

export interface BiPaginatedFilterInput extends BiFilterInput {
  search?: string;
  status?: string;
  page?: number;
  limit?: number;
}

export interface BiRevenueFilterInput extends BiFilterInput {
  granularity?: BiReportGranularity;
}

function assertAnyPermission(
  permissions: readonly PermissionKey[],
  allowed: readonly PermissionKey[],
): void {
  if (!allowed.some((perm) => permissions.includes(perm))) {
    throw forbidden(`Missing required BI reporting permission (${allowed.join(' or ')})`);
  }
}

function parseNumToPaise(val: string | number | { toString(): string } | null | undefined): number {
  if (val === null || val === undefined) return 0;
  return toPaise(typeof val === 'string' || typeof val === 'number' ? val : val.toString());
}

function diffDaysInclusive(fromIso: string, toIso: string): number {
  const fromMs = Date.parse(`${fromIso}T00:00:00.000Z`);
  const toMs = Date.parse(`${toIso}T00:00:00.000Z`);
  return Math.max(1, Math.round((toMs - fromMs) / 86_400_000) + 1);
}

function percentageStr(numerator: number, denominator: number): string {
  if (denominator <= 0) return '0.0';
  return ((numerator / denominator) * 100).toFixed(1);
}

function classifyExpenseGroup(
  categoryKey: string,
  expenseType: string,
): 'electricity' | 'water' | 'maintenance' | 'food' | 'staff' | 'other' {
  const k = categoryKey.toLowerCase();
  if (k.includes('electric')) return 'electricity';
  if (k.includes('water')) return 'water';
  if (k.includes('food') || k.includes('grocer')) return 'food';
  if (k.includes('salary') || k.includes('staff') || expenseType === 'salary') return 'staff';
  if (k.includes('maint') || k.includes('repair') || expenseType === 'maintenance') {
    return 'maintenance';
  }
  return 'other';
}

export function resolveBiDateWindow(input: BiFilterInput): {
  preset: BiDatePreset;
  fromDate: string;
  toDate: string;
  previousFromDate: string;
  previousToDate: string;
} {
  const preset: BiDatePreset = input.preset ?? 'this_month';
  const todayIso = todayIstIsoDate();
  let fromDate: string;
  let toDate: string;

  if (preset === 'today') {
    fromDate = todayIso;
    toDate = todayIso;
  } else if (preset === 'this_week') {
    const dt = new Date(`${todayIso}T00:00:00.000Z`);
    const day = dt.getUTCDay(); // 0=Sun..6=Sat
    const diffToMonday = day === 0 ? 6 : day - 1;
    fromDate = addDaysIso(todayIso, -diffToMonday);
    toDate = todayIso;
  } else if (preset === 'last_month') {
    const yr = Number(todayIso.slice(0, 4));
    const mo = Number(todayIso.slice(5, 7));
    const prevYear = mo === 1 ? yr - 1 : yr;
    const prevMonth = mo === 1 ? 12 : mo - 1;
    const ym = `${prevYear}-${String(prevMonth).padStart(2, '0')}`;
    const lastDay = daysInMonth(prevYear, prevMonth);
    fromDate = `${ym}-01`;
    toDate = `${ym}-${String(lastDay).padStart(2, '0')}`;
  } else if (preset === 'this_year') {
    const yr = todayIso.slice(0, 4);
    fromDate = `${yr}-01-01`;
    toDate = `${yr}-12-31`;
  } else if (preset === 'custom' && input.fromDate && input.toDate) {
    fromDate = input.fromDate;
    toDate = input.toDate;
  } else {
    const yr = Number(todayIso.slice(0, 4));
    const mo = Number(todayIso.slice(5, 7));
    const ym = todayIso.slice(0, 7);
    const lastDay = daysInMonth(yr, mo);
    fromDate = input.fromDate ?? `${ym}-01`;
    toDate = input.toDate ?? `${ym}-${String(lastDay).padStart(2, '0')}`;
  }

  const span = diffDaysInclusive(fromDate, toDate);
  const previousToDate = addDaysIso(fromDate, -1);
  const previousFromDate = addDaysIso(previousToDate, -(span - 1));

  return { preset, fromDate, toDate, previousFromDate, previousToDate };
}

/**
 * Phase 12 Reports, Analytics & Business Intelligence service.
 * Reuses existing PostgreSQL business tables and Phase 12 security_invoker reporting views,
 * performs integer-paise arithmetic, and enforces RBAC + property-level scope isolation.
 */
export class ReportsService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly env: AppEnv,
  ) {}

  private async resolveScopedPropertiesInTx(
    tx: DbClient,
    userId: string,
    organizationId: string,
    roleName: string,
    requestedPropertyId?: string,
  ): Promise<{
    propertyIds: string[] | null;
    scopeLabel: string;
  }> {
    let allowedSet: Set<string> | null = null;
    if (!['SUPER_ADMIN', 'BUSINESS_OWNER', 'ADMIN'].includes(roleName)) {
      const staffRow = await tx.staff.findFirst({
        where: { organizationId, userId, isDeleted: false },
        select: {
          propertyAssignments: {
            where: { isActive: true },
            select: { propertyId: true },
          },
        },
      });
      if (staffRow && staffRow.propertyAssignments.length > 0) {
        allowedSet = new Set(staffRow.propertyAssignments.map((p) => p.propertyId));
      }
    }

    if (requestedPropertyId) {
      const prop = await tx.property.findFirst({
        where: { organizationId, id: requestedPropertyId },
        select: { id: true, propertyName: true, propertyCode: true },
      });
      if (!prop) {
        throw notFound('Requested property was not found in the active organization');
      }
      if (allowedSet && !allowedSet.has(requestedPropertyId)) {
        throw forbidden('Requested property is outside your assigned property scope');
      }
      return {
        propertyIds: [requestedPropertyId],
        scopeLabel: `${prop.propertyName} (${prop.propertyCode})`,
      };
    }

    if (allowedSet) {
      return {
        propertyIds: Array.from(allowedSet),
        scopeLabel: `Assigned Properties (${allowedSet.size})`,
      };
    }

    return {
      propertyIds: null,
      scopeLabel: 'All Properties',
    };
  }

  private async queryOverviewInTx(
    tx: DbClient,
    organizationId: string,
    permissions: readonly PermissionKey[],
    propertyIds: string[] | null,
    window: ReturnType<typeof resolveBiDateWindow>,
    requestedPropertyId?: string,
  ): Promise<BiBusinessOverviewData> {
    const financialPermitted =
      permissions.includes('reports.financial.view') ||
      permissions.includes('accounting.reports.view') ||
      permissions.includes('expenses.manage');
    const occupancyPermitted =
      permissions.includes('reports.occupancy.view') ||
      permissions.includes('occupancy.view') ||
      permissions.includes('rooms.view') ||
      permissions.includes('reports.view');
    const tenantsPermitted =
      permissions.includes('reports.tenants.view') ||
      permissions.includes('tenants.view') ||
      permissions.includes('reports.view');
    const staffPermitted =
      permissions.includes('reports.staff.view') || permissions.includes('staff.view');

    const propListParam = propertyIds && propertyIds.length > 0 ? propertyIds : null;
    const emptyScope = propertyIds !== null && propertyIds.length === 0;

    let totalProperties = 0;
    let totalRooms = 0;
    let totalBeds = 0;
    let occupiedBeds = 0;
    let vacantBeds = 0;
    let reservedBeds = 0;
    let totalActiveTenants = 0;

    if (!emptyScope) {
      const invRows = await tx.$queryRawUnsafe<
        Array<{
          prop_cnt: number;
          total_rooms: number;
          total_beds: number;
          occupied_beds: number;
          vacant_beds: number;
          reserved_beds: number;
        }>
      >(
        `
        SELECT
          COUNT(*)::int AS prop_cnt,
          COALESCE(SUM(total_rooms), 0)::int AS total_rooms,
          COALESCE(SUM(total_beds), 0)::int AS total_beds,
          COALESCE(SUM(occupied_beds), 0)::int AS occupied_beds,
          COALESCE(SUM(vacant_beds), 0)::int AS vacant_beds,
          COALESCE(SUM(reserved_beds), 0)::int AS reserved_beds
        FROM public.v_report_property_inventory_summary
        WHERE organization_id = $1::uuid
          AND ($2::uuid[] IS NULL OR property_id = ANY($2::uuid[]))
        `,
        organizationId,
        propListParam,
      );
      const r = invRows[0];
      if (r) {
        totalProperties = r.prop_cnt;
        totalRooms = r.total_rooms;
        totalBeds = r.total_beds;
        occupiedBeds = r.occupied_beds;
        vacantBeds = r.vacant_beds;
        reservedBeds = r.reserved_beds;
      }

      if (tenantsPermitted) {
        const tenantRows = await tx.$queryRawUnsafe<Array<{ cnt: number }>>(
          `
          SELECT COUNT(*)::int AS cnt
          FROM public.tenants
          WHERE organization_id = $1::uuid
            AND status = 'active'
            AND ($2::uuid[] IS NULL OR property_id = ANY($2::uuid[]))
          `,
          organizationId,
          propListParam,
        );
        totalActiveTenants = tenantRows[0]?.cnt ?? 0;
      }
    }

    const occPct = totalBeds > 0 ? ((occupiedBeds / totalBeds) * 100).toFixed(1) : '0.0';

    let collectedRevenue: string | null = null;
    let accruedIncome: string | null = null;
    let pendingRent: string | null = null;
    let totalExpenses: string | null = null;
    let paidExpenses: string | null = null;
    let netProfit: string | null = null;
    let netCashBalance: string | null = null;

    if (financialPermitted && !emptyScope) {
      const [payRows, refRows, invRows, incRows, expRows, epayRows] = await Promise.all([
        tx.$queryRawUnsafe<Array<{ total: string | null }>>(
          `
          SELECT COALESCE(SUM(amount), 0.00)::text AS total
          FROM public.payments
          WHERE organization_id = $1::uuid
            AND status IN ('successful', 'partially_refunded', 'refunded')
            AND (payment_date AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date
            AND ($4::uuid[] IS NULL OR property_id = ANY($4::uuid[]))
          `,
          organizationId,
          window.fromDate,
          window.toDate,
          propListParam,
        ),
        tx.$queryRawUnsafe<Array<{ total: string | null }>>(
          `
          SELECT COALESCE(SUM(rf.amount), 0.00)::text AS total
          FROM public.payment_refunds rf
          JOIN public.payments p
            ON p.organization_id = rf.organization_id AND p.id = rf.payment_id
          WHERE rf.organization_id = $1::uuid
            AND rf.status = 'completed'
            AND (rf.refund_date AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date
            AND ($4::uuid[] IS NULL OR p.property_id = ANY($4::uuid[]))
          `,
          organizationId,
          window.fromDate,
          window.toDate,
          propListParam,
        ),
        tx.$queryRawUnsafe<Array<{ billed: string | null; pending: string | null }>>(
          `
          SELECT
            COALESCE(SUM(total_amount) FILTER (
              WHERE status NOT IN ('draft', 'cancelled', 'void')
                AND invoice_date BETWEEN $2::date AND $3::date
            ), 0.00)::text AS billed,
            COALESCE(SUM(balance_due) FILTER (
              WHERE status IN ('issued', 'partially_paid', 'overdue')
            ), 0.00)::text AS pending
          FROM public.invoices
          WHERE organization_id = $1::uuid
            AND ($4::uuid[] IS NULL OR property_id = ANY($4::uuid[]))
          `,
          organizationId,
          window.fromDate,
          window.toDate,
          propListParam,
        ),
        tx.$queryRawUnsafe<Array<{ total: string | null }>>(
          `
          SELECT COALESCE(SUM(amount), 0.00)::text AS total
          FROM public.other_income_records
          WHERE organization_id = $1::uuid
            AND status = 'confirmed'
            AND received_date BETWEEN $2::date AND $3::date
            AND ($4::uuid[] IS NULL OR property_id = ANY($4::uuid[]) OR property_id IS NULL)
          `,
          organizationId,
          window.fromDate,
          window.toDate,
          propListParam,
        ),
        tx.$queryRawUnsafe<Array<{ total: string | null }>>(
          `
          SELECT COALESCE(SUM(amount), 0.00)::text AS total
          FROM public.expenses
          WHERE organization_id = $1::uuid
            AND status IN ('approved', 'partially_paid', 'paid', 'overdue')
            AND is_archived = false
            AND expense_date BETWEEN $2::date AND $3::date
            AND ($4::uuid[] IS NULL OR property_id = ANY($4::uuid[]) OR ($4::uuid[] IS NULL AND property_id IS NULL))
          `,
          organizationId,
          window.fromDate,
          window.toDate,
          propListParam,
        ),
        tx.$queryRawUnsafe<Array<{ total: string | null }>>(
          `
          SELECT COALESCE(SUM(amount), 0.00)::text AS total
          FROM public.expense_payments
          WHERE organization_id = $1::uuid
            AND payment_date BETWEEN $2::date AND $3::date
            AND ($4::uuid[] IS NULL OR property_id = ANY($4::uuid[]) OR ($4::uuid[] IS NULL AND property_id IS NULL))
          `,
          organizationId,
          window.fromDate,
          window.toDate,
          propListParam,
        ),
      ]);

      const payGrossP = parseNumToPaise(payRows[0]?.total);
      const refP = parseNumToPaise(refRows[0]?.total);
      const otherP = parseNumToPaise(incRows[0]?.total);
      const billedP = parseNumToPaise(invRows[0]?.billed);
      const pendingP = parseNumToPaise(invRows[0]?.pending);
      const expApprovedP = parseNumToPaise(expRows[0]?.total);
      const expPaidP = parseNumToPaise(epayRows[0]?.total);

      const collectedNetP = Math.max(0, payGrossP - refP) + otherP;
      const accruedTotalP = billedP + otherP;
      const netOperatingProfitP = accruedTotalP - expApprovedP;
      const netCashP = collectedNetP - expPaidP;

      collectedRevenue = fromPaise(collectedNetP);
      accruedIncome = fromPaise(accruedTotalP);
      pendingRent = fromPaise(pendingP);
      totalExpenses = fromPaise(expApprovedP);
      paidExpenses = fromPaise(expPaidP);
      netProfit = fromPaise(netOperatingProfitP);
      netCashBalance = fromPaise(netCashP);
    }

    return {
      currency: 'INR',
      preset: window.preset,
      fromDate: window.fromDate,
      toDate: window.toDate,
      propertyId: requestedPropertyId ?? null,
      financialPermitted,
      occupancyPermitted,
      tenantsPermitted,
      staffPermitted,
      totalProperties,
      totalRooms,
      totalBeds,
      occupiedBeds,
      vacantBeds,
      reservedBeds,
      occupancyPercentage: occPct,
      totalActiveTenants,
      monthlyRevenue: collectedRevenue,
      collectedRevenue,
      accruedIncome,
      pendingRent,
      totalExpenses,
      paidExpenses,
      netProfit,
      netCashBalance,
    };
  }

  // ===========================================================================
  // Module 1: Business Overview Dashboard
  // ===========================================================================

  async getBusinessOverview(
    actorUserId: string,
    organizationId: string,
    input: BiFilterInput,
  ): Promise<{ overview: BiBusinessOverviewData }> {
    const window = resolveBiDateWindow(input);
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['reports.view', 'owner_dashboard.view']);
        const scoped = await this.resolveScopedPropertiesInTx(
          tx,
          actorUserId,
          organizationId,
          ctx.roleName,
          input.propertyId,
        );
        const overview = await this.queryOverviewInTx(
          tx,
          organizationId,
          ctx.permissions,
          scoped.propertyIds,
          window,
          input.propertyId,
        );
        return { overview };
      },
    );
  }

  // ===========================================================================
  // Module 2: Revenue Analytics
  // ===========================================================================

  private async queryRevenueInTx(
    tx: DbClient,
    organizationId: string,
    propertyIds: string[] | null,
    window: ReturnType<typeof resolveBiDateWindow>,
    granularity: BiReportGranularity,
  ): Promise<BiRevenueAnalyticsData> {
    const propListParam = propertyIds && propertyIds.length > 0 ? propertyIds : null;
    const emptyScope = propertyIds !== null && propertyIds.length === 0;
    if (emptyScope) {
      return {
        currency: 'INR',
        fromDate: window.fromDate,
        toDate: window.toDate,
        granularity,
        totalCollectedNet: '0.00',
        totalBilledAccrued: '0.00',
        totalOtherIncome: '0.00',
        previousPeriodFromDate: window.previousFromDate,
        previousPeriodToDate: window.previousToDate,
        previousPeriodCollectedNet: '0.00',
        periodChangeAmount: '0.00',
        periodChangePercentage: '0.0',
        trend: [],
        byProperty: [],
        byPaymentMethod: [],
      };
    }

    const fmtExpr =
      granularity === 'daily'
        ? "to_char(d, 'YYYY-MM-DD')"
        : granularity === 'weekly'
          ? "to_char(date_trunc('week', d), 'IYYY-\"W\"IW')"
          : granularity === 'annual'
            ? "to_char(d, 'YYYY')"
            : "to_char(d, 'YYYY-MM')";

    const [
      payTrendRows,
      refTrendRows,
      invTrendRows,
      expTrendRows,
      otherIncRows,
      prevPayRows,
      prevRefRows,
      prevIncRows,
      byPropRows,
      byMethodRows,
    ] = await Promise.all([
      tx.$queryRawUnsafe<Array<{ pkey: string; total: string }>>(
        `
        SELECT ${fmtExpr.replace(/\bd\b/g, "(payment_date AT TIME ZONE 'Asia/Kolkata')::date")} AS pkey,
               COALESCE(SUM(amount), 0.00)::text AS total
        FROM public.payments
        WHERE organization_id = $1::uuid
          AND status IN ('successful', 'partially_refunded', 'refunded')
          AND (payment_date AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date
          AND ($4::uuid[] IS NULL OR property_id = ANY($4::uuid[]))
        GROUP BY 1
        `,
        organizationId,
        window.fromDate,
        window.toDate,
        propListParam,
      ),
      tx.$queryRawUnsafe<Array<{ pkey: string; total: string }>>(
        `
        SELECT ${fmtExpr.replace(/\bd\b/g, "(rf.refund_date AT TIME ZONE 'Asia/Kolkata')::date")} AS pkey,
               COALESCE(SUM(rf.amount), 0.00)::text AS total
        FROM public.payment_refunds rf
        JOIN public.payments p ON p.organization_id = rf.organization_id AND p.id = rf.payment_id
        WHERE rf.organization_id = $1::uuid
          AND rf.status = 'completed'
          AND (rf.refund_date AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date
          AND ($4::uuid[] IS NULL OR p.property_id = ANY($4::uuid[]))
        GROUP BY 1
        `,
        organizationId,
        window.fromDate,
        window.toDate,
        propListParam,
      ),
      tx.$queryRawUnsafe<Array<{ pkey: string; total: string }>>(
        `
        SELECT ${fmtExpr.replace(/\bd\b/g, 'invoice_date')} AS pkey,
               COALESCE(SUM(total_amount), 0.00)::text AS total
        FROM public.invoices
        WHERE organization_id = $1::uuid
          AND status NOT IN ('draft', 'cancelled', 'void')
          AND invoice_date BETWEEN $2::date AND $3::date
          AND ($4::uuid[] IS NULL OR property_id = ANY($4::uuid[]))
        GROUP BY 1
        `,
        organizationId,
        window.fromDate,
        window.toDate,
        propListParam,
      ),
      tx.$queryRawUnsafe<Array<{ pkey: string; total: string }>>(
        `
        SELECT ${fmtExpr.replace(/\bd\b/g, 'payment_date')} AS pkey,
               COALESCE(SUM(amount), 0.00)::text AS total
        FROM public.expense_payments
        WHERE organization_id = $1::uuid
          AND payment_date BETWEEN $2::date AND $3::date
          AND ($4::uuid[] IS NULL OR property_id = ANY($4::uuid[]) OR ($4::uuid[] IS NULL AND property_id IS NULL))
        GROUP BY 1
        `,
        organizationId,
        window.fromDate,
        window.toDate,
        propListParam,
      ),
      tx.$queryRawUnsafe<Array<{ pkey: string; total: string }>>(
        `
        SELECT ${fmtExpr.replace(/\bd\b/g, 'received_date')} AS pkey,
               COALESCE(SUM(amount), 0.00)::text AS total
        FROM public.other_income_records
        WHERE organization_id = $1::uuid
          AND status = 'confirmed'
          AND received_date BETWEEN $2::date AND $3::date
          AND ($4::uuid[] IS NULL OR property_id = ANY($4::uuid[]) OR property_id IS NULL)
        GROUP BY 1
        `,
        organizationId,
        window.fromDate,
        window.toDate,
        propListParam,
      ),
      tx.$queryRawUnsafe<Array<{ total: string | null }>>(
        `
        SELECT COALESCE(SUM(amount), 0.00)::text AS total
        FROM public.payments
        WHERE organization_id = $1::uuid
          AND status IN ('successful', 'partially_refunded', 'refunded')
          AND (payment_date AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date
          AND ($4::uuid[] IS NULL OR property_id = ANY($4::uuid[]))
        `,
        organizationId,
        window.previousFromDate,
        window.previousToDate,
        propListParam,
      ),
      tx.$queryRawUnsafe<Array<{ total: string | null }>>(
        `
        SELECT COALESCE(SUM(rf.amount), 0.00)::text AS total
        FROM public.payment_refunds rf
        JOIN public.payments p ON p.organization_id = rf.organization_id AND p.id = rf.payment_id
        WHERE rf.organization_id = $1::uuid
          AND rf.status = 'completed'
          AND (rf.refund_date AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date
          AND ($4::uuid[] IS NULL OR p.property_id = ANY($4::uuid[]))
        `,
        organizationId,
        window.previousFromDate,
        window.previousToDate,
        propListParam,
      ),
      tx.$queryRawUnsafe<Array<{ total: string | null }>>(
        `
        SELECT COALESCE(SUM(amount), 0.00)::text AS total
        FROM public.other_income_records
        WHERE organization_id = $1::uuid
          AND status = 'confirmed'
          AND received_date BETWEEN $2::date AND $3::date
          AND ($4::uuid[] IS NULL OR property_id = ANY($4::uuid[]) OR property_id IS NULL)
        `,
        organizationId,
        window.previousFromDate,
        window.previousToDate,
        propListParam,
      ),
      tx.$queryRawUnsafe<
        Array<{
          property_id: string;
          property_name: string;
          property_code: string;
          pay_gross: string;
          refunded: string;
          billed: string;
        }>
      >(
        `
        SELECT
          pr.id AS property_id,
          pr.property_name,
          pr.property_code,
          COALESCE((
            SELECT SUM(py.amount) FROM public.payments py
            WHERE py.organization_id = pr.organization_id
              AND py.property_id = pr.id
              AND py.status IN ('successful', 'partially_refunded', 'refunded')
              AND (py.payment_date AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date
          ), 0.00)::text AS pay_gross,
          COALESCE((
            SELECT SUM(rf.amount) FROM public.payment_refunds rf
            JOIN public.payments py ON py.organization_id = rf.organization_id AND py.id = rf.payment_id
            WHERE rf.organization_id = pr.organization_id
              AND py.property_id = pr.id
              AND rf.status = 'completed'
              AND (rf.refund_date AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date
          ), 0.00)::text AS refunded,
          COALESCE((
            SELECT SUM(iv.total_amount) FROM public.invoices iv
            WHERE iv.organization_id = pr.organization_id
              AND iv.property_id = pr.id
              AND iv.status NOT IN ('draft', 'cancelled', 'void')
              AND iv.invoice_date BETWEEN $2::date AND $3::date
          ), 0.00)::text AS billed
        FROM public.properties pr
        WHERE pr.organization_id = $1::uuid
          AND ($4::uuid[] IS NULL OR pr.id = ANY($4::uuid[]))
        ORDER BY pr.property_name ASC
        `,
        organizationId,
        window.fromDate,
        window.toDate,
        propListParam,
      ),
      tx.$queryRawUnsafe<Array<{ payment_method: string; total: string; cnt: number }>>(
        `
        SELECT
          payment_method,
          COALESCE(SUM(amount), 0.00)::text AS total,
          COUNT(*)::int AS cnt
        FROM public.payments
        WHERE organization_id = $1::uuid
          AND status IN ('successful', 'partially_refunded', 'refunded')
          AND (payment_date AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date
          AND ($4::uuid[] IS NULL OR property_id = ANY($4::uuid[]))
        GROUP BY payment_method
        ORDER BY SUM(amount) DESC
        `,
        organizationId,
        window.fromDate,
        window.toDate,
        propListParam,
      ),
    ]);

    const buckets = new Map<
      string,
      { pay: number; ref: number; inv: number; exp: number; inc: number }
    >();
    const touch = (k: string) => {
      let b = buckets.get(k);
      if (!b) {
        b = { pay: 0, ref: 0, inv: 0, exp: 0, inc: 0 };
        buckets.set(k, b);
      }
      return b;
    };

    let totalPayP = 0;
    let totalRefP = 0;
    let totalInvP = 0;
    let totalIncP = 0;

    for (const r of payTrendRows) {
      const p = parseNumToPaise(r.total);
      touch(r.pkey).pay += p;
      totalPayP += p;
    }
    for (const r of refTrendRows) {
      const p = parseNumToPaise(r.total);
      touch(r.pkey).ref += p;
      totalRefP += p;
    }
    for (const r of invTrendRows) {
      const p = parseNumToPaise(r.total);
      touch(r.pkey).inv += p;
      totalInvP += p;
    }
    for (const r of expTrendRows) {
      const p = parseNumToPaise(r.total);
      touch(r.pkey).exp += p;
    }
    for (const r of otherIncRows) {
      const p = parseNumToPaise(r.total);
      touch(r.pkey).inc += p;
      totalIncP += p;
    }

    const totalCollectedNetP = Math.max(0, totalPayP - totalRefP) + totalIncP;
    const prevCollectedNetP =
      Math.max(0, parseNumToPaise(prevPayRows[0]?.total) - parseNumToPaise(prevRefRows[0]?.total)) +
      parseNumToPaise(prevIncRows[0]?.total);
    const diffP = totalCollectedNetP - prevCollectedNetP;
    const pctChange =
      prevCollectedNetP > 0
        ? ((diffP / prevCollectedNetP) * 100).toFixed(1)
        : totalCollectedNetP > 0
          ? '100.0'
          : '0.0';

    const trend = Array.from(buckets.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([periodKey, b]) => {
        const net = Math.max(0, b.pay - b.ref) + b.inc;
        return {
          periodKey,
          label: periodKey,
          collectedNet: fromPaise(net),
          billedAccrued: fromPaise(b.inv + b.inc),
          expensesPaid: fromPaise(b.exp),
          refundsTotal: fromPaise(b.ref),
        };
      });

    const propCollectedDenom = byPropRows.reduce(
      (acc, r) => acc + Math.max(0, parseNumToPaise(r.pay_gross) - parseNumToPaise(r.refunded)),
      0,
    );
    const byProperty = byPropRows.map((r) => {
      const netP = Math.max(0, parseNumToPaise(r.pay_gross) - parseNumToPaise(r.refunded));
      const billedP = parseNumToPaise(r.billed);
      return {
        propertyId: r.property_id,
        propertyName: r.property_name,
        propertyCode: r.property_code,
        collectedNet: fromPaise(netP),
        billedAccrued: fromPaise(billedP),
        sharePercentage: percentageStr(netP, propCollectedDenom),
      };
    });

    const totalMethodGrossP = byMethodRows.reduce((acc, r) => acc + parseNumToPaise(r.total), 0);
    const byPaymentMethod = byMethodRows.map((r) => {
      const amtP = parseNumToPaise(r.total);
      return {
        method: r.payment_method,
        collectedAmount: fromPaise(amtP),
        transactionCount: r.cnt,
        percentage: percentageStr(amtP, totalMethodGrossP),
      };
    });

    return {
      currency: 'INR',
      fromDate: window.fromDate,
      toDate: window.toDate,
      granularity,
      totalCollectedNet: fromPaise(totalCollectedNetP),
      totalBilledAccrued: fromPaise(totalInvP + totalIncP),
      totalOtherIncome: fromPaise(totalIncP),
      previousPeriodFromDate: window.previousFromDate,
      previousPeriodToDate: window.previousToDate,
      previousPeriodCollectedNet: fromPaise(prevCollectedNetP),
      periodChangeAmount: fromPaise(diffP),
      periodChangePercentage: pctChange,
      trend,
      byProperty,
      byPaymentMethod,
    };
  }

  async getRevenueAnalytics(
    actorUserId: string,
    organizationId: string,
    input: BiRevenueFilterInput,
  ): Promise<{ revenue: BiRevenueAnalyticsData }> {
    const window = resolveBiDateWindow(input);
    const granularity = input.granularity ?? 'monthly';
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, [
          'reports.financial.view',
          'accounting.reports.view',
          'payments.reports.view',
        ]);
        const scoped = await this.resolveScopedPropertiesInTx(
          tx,
          actorUserId,
          organizationId,
          ctx.roleName,
          input.propertyId,
        );
        const revenue = await this.queryRevenueInTx(
          tx,
          organizationId,
          scoped.propertyIds,
          window,
          granularity,
        );
        return { revenue };
      },
    );
  }

  // ===========================================================================
  // Module 3: Payment Analytics
  // ===========================================================================

  private async queryPaymentAnalyticsInTx(
    tx: DbClient,
    organizationId: string,
    propertyIds: string[] | null,
    window: ReturnType<typeof resolveBiDateWindow>,
    search?: string,
    page = 1,
    limit = 20,
  ): Promise<BiPaymentAnalyticsData> {
    const propListParam = propertyIds && propertyIds.length > 0 ? propertyIds : null;
    const emptyScope = propertyIds !== null && propertyIds.length === 0;
    if (emptyScope) {
      return {
        currency: 'INR',
        fromDate: window.fromDate,
        toDate: window.toDate,
        totalCollected: '0.00',
        pendingPaymentsAmount: '0.00',
        overduePaymentsAmount: '0.00',
        partialPaymentsAmount: '0.00',
        advancePaymentsAmount: '0.00',
        refundsTotal: '0.00',
        collectionPercentage: '0.0',
        statusBreakdown: [],
        byProperty: [],
        tenantReports: [],
        page,
        limit,
        total: 0,
        totalPages: 1,
      };
    }

    const searchLike = search?.trim() ? `%${search.trim().toLowerCase()}%` : null;
    const offset = (page - 1) * limit;

    const [
      statusRows,
      invMetricRows,
      refRows,
      creditRows,
      byPropRows,
      tenantCountRows,
      tenantRows,
    ] = await Promise.all([
      tx.$queryRawUnsafe<Array<{ status: string; amount: string; cnt: number }>>(
        `
        SELECT status, COALESCE(SUM(amount), 0.00)::text AS amount, COUNT(*)::int AS cnt
        FROM public.payments
        WHERE organization_id = $1::uuid
          AND (payment_date AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date
          AND ($4::uuid[] IS NULL OR property_id = ANY($4::uuid[]))
        GROUP BY status
        ORDER BY cnt DESC
        `,
        organizationId,
        window.fromDate,
        window.toDate,
        propListParam,
      ),
      tx.$queryRawUnsafe<
        Array<{ billed: string; pending: string; overdue: string; partial: string }>
      >(
        `
        SELECT
          COALESCE(SUM(total_amount) FILTER (WHERE status NOT IN ('draft', 'cancelled', 'void')), 0.00)::text AS billed,
          COALESCE(SUM(balance_due) FILTER (WHERE status IN ('issued', 'partially_paid', 'overdue')), 0.00)::text AS pending,
          COALESCE(SUM(balance_due) FILTER (WHERE status = 'overdue'), 0.00)::text AS overdue,
          COALESCE(SUM(amount_paid) FILTER (WHERE status = 'partially_paid'), 0.00)::text AS partial
        FROM public.invoices
        WHERE organization_id = $1::uuid
          AND ($2::uuid[] IS NULL OR property_id = ANY($2::uuid[]))
        `,
        organizationId,
        propListParam,
      ),
      tx.$queryRawUnsafe<Array<{ total: string | null }>>(
        `
        SELECT COALESCE(SUM(rf.amount), 0.00)::text AS total
        FROM public.payment_refunds rf
        JOIN public.payments p ON p.organization_id = rf.organization_id AND p.id = rf.payment_id
        WHERE rf.organization_id = $1::uuid
          AND rf.status = 'completed'
          AND (rf.refund_date AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date
          AND ($4::uuid[] IS NULL OR p.property_id = ANY($4::uuid[]))
        `,
        organizationId,
        window.fromDate,
        window.toDate,
        propListParam,
      ),
      tx.$queryRawUnsafe<Array<{ total: string | null }>>(
        `
        SELECT COALESCE(SUM(l.credit_balance), 0.00)::text AS total
        FROM public.tenant_billing_ledger l
        JOIN public.tenants t ON t.organization_id = l.organization_id AND t.id = l.tenant_id
        WHERE l.organization_id = $1::uuid
          AND ($2::uuid[] IS NULL OR t.property_id = ANY($2::uuid[]))
        `,
        organizationId,
        propListParam,
      ),
      tx.$queryRawUnsafe<
        Array<{
          property_id: string;
          property_name: string;
          property_code: string;
          collected: string;
          refunded: string;
          billed: string;
          pending: string;
          overdue: string;
        }>
      >(
        `
        SELECT
          pr.id AS property_id,
          pr.property_name,
          pr.property_code,
          COALESCE((
            SELECT SUM(py.amount) FROM public.payments py
            WHERE py.organization_id = pr.organization_id AND py.property_id = pr.id
              AND py.status IN ('successful', 'partially_refunded', 'refunded')
              AND (py.payment_date AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date
          ), 0.00)::text AS collected,
          COALESCE((
            SELECT SUM(rf.amount) FROM public.payment_refunds rf
            JOIN public.payments py ON py.organization_id = rf.organization_id AND py.id = rf.payment_id
            WHERE rf.organization_id = pr.organization_id AND py.property_id = pr.id
              AND rf.status = 'completed'
              AND (rf.refund_date AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date
          ), 0.00)::text AS refunded,
          COALESCE((
            SELECT SUM(iv.total_amount) FROM public.invoices iv
            WHERE iv.organization_id = pr.organization_id AND iv.property_id = pr.id
              AND iv.status NOT IN ('draft', 'cancelled', 'void')
              AND iv.invoice_date BETWEEN $2::date AND $3::date
          ), 0.00)::text AS billed,
          COALESCE((
            SELECT SUM(iv.balance_due) FROM public.invoices iv
            WHERE iv.organization_id = pr.organization_id AND iv.property_id = pr.id
              AND iv.status IN ('issued', 'partially_paid', 'overdue')
          ), 0.00)::text AS pending,
          COALESCE((
            SELECT SUM(iv.balance_due) FROM public.invoices iv
            WHERE iv.organization_id = pr.organization_id AND iv.property_id = pr.id
              AND iv.status = 'overdue'
          ), 0.00)::text AS overdue
        FROM public.properties pr
        WHERE pr.organization_id = $1::uuid
          AND ($4::uuid[] IS NULL OR pr.id = ANY($4::uuid[]))
        ORDER BY pr.property_name ASC
        `,
        organizationId,
        window.fromDate,
        window.toDate,
        propListParam,
      ),
      tx.$queryRawUnsafe<Array<{ cnt: number }>>(
        `
        SELECT COUNT(*)::int AS cnt
        FROM public.v_report_tenant_financial_status vt
        WHERE vt.organization_id = $1::uuid
          AND ($2::uuid[] IS NULL OR vt.property_id = ANY($2::uuid[]))
          AND ($3::text IS NULL OR LOWER(vt.full_name) LIKE $3 OR LOWER(vt.tenant_code) LIKE $3)
        `,
        organizationId,
        propListParam,
        searchLike,
      ),
      tx.$queryRawUnsafe<
        Array<{
          tenant_id: string;
          tenant_code: string;
          full_name: string;
          property_name: string | null;
          total_billed: string;
          net_collected: string;
          outstanding_amount: string;
          overdue_amount: string;
          credit_balance: string;
        }>
      >(
        `
        SELECT
          vt.tenant_id,
          vt.tenant_code,
          vt.full_name,
          pr.property_name,
          vt.total_billed::text,
          vt.net_collected::text,
          vt.outstanding_amount::text,
          COALESCE((
            SELECT SUM(iv.balance_due) FROM public.invoices iv
            WHERE iv.organization_id = vt.organization_id
              AND iv.tenant_id = vt.tenant_id
              AND iv.status = 'overdue'
          ), 0.00)::text AS overdue_amount,
          COALESCE(l.credit_balance, 0.00)::text AS credit_balance
        FROM public.v_report_tenant_financial_status vt
        LEFT JOIN public.properties pr
          ON pr.organization_id = vt.organization_id AND pr.id = vt.property_id
        LEFT JOIN public.tenant_billing_ledger l
          ON l.organization_id = vt.organization_id AND l.tenant_id = vt.tenant_id
        WHERE vt.organization_id = $1::uuid
          AND ($2::uuid[] IS NULL OR vt.property_id = ANY($2::uuid[]))
          AND ($3::text IS NULL OR LOWER(vt.full_name) LIKE $3 OR LOWER(vt.tenant_code) LIKE $3)
        ORDER BY vt.outstanding_amount DESC, vt.full_name ASC
        LIMIT $4 OFFSET $5
        `,
        organizationId,
        propListParam,
        searchLike,
        limit,
        offset,
      ),
    ]);

    let collectedGrossP = 0;
    for (const st of statusRows) {
      if (['successful', 'partially_refunded', 'refunded'].includes(st.status)) {
        collectedGrossP += parseNumToPaise(st.amount);
      }
    }
    const refundsP = parseNumToPaise(refRows[0]?.total);
    const collectedNetP = Math.max(0, collectedGrossP - refundsP);
    const pendingP = parseNumToPaise(invMetricRows[0]?.pending);
    const overdueP = parseNumToPaise(invMetricRows[0]?.overdue);
    const partialP = parseNumToPaise(invMetricRows[0]?.partial);
    const advanceP = parseNumToPaise(creditRows[0]?.total);
    const collectionDenomP = collectedNetP + pendingP;

    const total = tenantCountRows[0]?.cnt ?? 0;

    return {
      currency: 'INR',
      fromDate: window.fromDate,
      toDate: window.toDate,
      totalCollected: fromPaise(collectedNetP),
      pendingPaymentsAmount: fromPaise(pendingP),
      overduePaymentsAmount: fromPaise(overdueP),
      partialPaymentsAmount: fromPaise(partialP),
      advancePaymentsAmount: fromPaise(advanceP),
      refundsTotal: fromPaise(refundsP),
      collectionPercentage: percentageStr(collectedNetP, collectionDenomP),
      statusBreakdown: statusRows.map((s) => ({
        status: s.status,
        amount: fromPaise(parseNumToPaise(s.amount)),
        count: s.cnt,
      })),
      byProperty: byPropRows.map((r) => {
        const netP = Math.max(0, parseNumToPaise(r.collected) - parseNumToPaise(r.refunded));
        const pendP = parseNumToPaise(r.pending);
        return {
          propertyId: r.property_id,
          propertyName: r.property_name,
          propertyCode: r.property_code,
          collectedAmount: fromPaise(netP),
          pendingAmount: fromPaise(pendP),
          overdueAmount: fromPaise(parseNumToPaise(r.overdue)),
          refundedAmount: fromPaise(parseNumToPaise(r.refunded)),
          collectionPercentage: percentageStr(netP, netP + pendP),
        };
      }),
      tenantReports: tenantRows.map((t) => {
        const bP = parseNumToPaise(t.total_billed);
        const pP = parseNumToPaise(t.net_collected);
        return {
          tenantId: t.tenant_id,
          tenantCode: t.tenant_code,
          fullName: t.full_name,
          propertyName: t.property_name,
          billedAmount: fromPaise(bP),
          paidAmount: fromPaise(pP),
          pendingAmount: fromPaise(parseNumToPaise(t.outstanding_amount)),
          overdueAmount: fromPaise(parseNumToPaise(t.overdue_amount)),
          advanceCredit: fromPaise(parseNumToPaise(t.credit_balance)),
          collectionPercentage: percentageStr(pP, bP),
        };
      }),
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async getPaymentAnalytics(
    actorUserId: string,
    organizationId: string,
    input: BiPaginatedFilterInput,
  ): Promise<{ payments: BiPaymentAnalyticsData }> {
    const window = resolveBiDateWindow(input);
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, [
          'reports.financial.view',
          'payments.reports.view',
          'payments.view',
        ]);
        const scoped = await this.resolveScopedPropertiesInTx(
          tx,
          actorUserId,
          organizationId,
          ctx.roleName,
          input.propertyId,
        );
        const payments = await this.queryPaymentAnalyticsInTx(
          tx,
          organizationId,
          scoped.propertyIds,
          window,
          input.search,
          input.page ?? 1,
          input.limit ?? 20,
        );
        return { payments };
      },
    );
  }

  // ===========================================================================
  // Module 4: Occupancy Analytics
  // ===========================================================================

  private async queryOccupancyInTx(
    tx: DbClient,
    organizationId: string,
    propertyIds: string[] | null,
    window: ReturnType<typeof resolveBiDateWindow>,
    search?: string,
    page = 1,
    limit = 20,
  ): Promise<BiOccupancyAnalyticsData> {
    const propListParam = propertyIds && propertyIds.length > 0 ? propertyIds : null;
    const emptyScope = propertyIds !== null && propertyIds.length === 0;
    if (emptyScope) {
      return {
        fromDate: window.fromDate,
        toDate: window.toDate,
        totalRooms: 0,
        totalAvailableBeds: 0,
        totalBeds: 0,
        occupiedBeds: 0,
        vacantBeds: 0,
        reservedBeds: 0,
        maintenanceBeds: 0,
        inactiveBeds: 0,
        occupancyPercentage: '0.0',
        byProperty: [],
        byRoom: [],
        historicalTrends: [],
        page,
        limit,
        total: 0,
        totalPages: 1,
      };
    }

    const searchLike = search?.trim() ? `%${search.trim().toLowerCase()}%` : null;
    const offset = (page - 1) * limit;

    const [propRows, roomCountRows, roomRows, trendRows] = await Promise.all([
      tx.$queryRawUnsafe<
        Array<{
          property_id: string;
          property_name: string;
          property_code: string;
          city: string;
          total_rooms: number;
          active_rooms: number;
          total_beds: number;
          occupied_beds: number;
          vacant_beds: number;
          reserved_beds: number;
          maintenance_beds: number;
          inactive_beds: number;
          occupancy_percentage: string;
        }>
      >(
        `
        SELECT
          property_id, property_name, property_code, city,
          total_rooms, active_rooms, total_beds,
          occupied_beds, vacant_beds, reserved_beds, maintenance_beds, inactive_beds,
          occupancy_percentage::text
        FROM public.v_report_property_inventory_summary
        WHERE organization_id = $1::uuid
          AND ($2::uuid[] IS NULL OR property_id = ANY($2::uuid[]))
        ORDER BY property_name ASC
        `,
        organizationId,
        propListParam,
      ),
      tx.$queryRawUnsafe<Array<{ cnt: number }>>(
        `
        SELECT COUNT(*)::int AS cnt
        FROM public.rooms r
        JOIN public.properties p ON p.organization_id = r.organization_id AND p.id = r.property_id
        WHERE r.organization_id = $1::uuid
          AND r.status <> 'archived'
          AND ($2::uuid[] IS NULL OR r.property_id = ANY($2::uuid[]))
          AND ($3::text IS NULL OR LOWER(r.room_number) LIKE $3 OR LOWER(p.property_name) LIKE $3)
        `,
        organizationId,
        propListParam,
        searchLike,
      ),
      tx.$queryRawUnsafe<
        Array<{
          room_id: string;
          property_id: string;
          property_name: string;
          building_name: string;
          floor_name: string;
          room_number: string;
          room_type: string;
          max_capacity: number;
          total_beds: number;
          occupied_beds: number;
          vacant_beds: number;
          reserved_beds: number;
          maintenance_beds: number;
        }>
      >(
        `
        SELECT
          r.id AS room_id,
          r.property_id,
          p.property_name,
          bldg.building_name,
          fl.floor_name,
          r.room_number,
          r.room_type,
          r.max_capacity::int,
          COUNT(bd.id)::int AS total_beds,
          COUNT(bd.id) FILTER (WHERE bd.status = 'occupied')::int AS occupied_beds,
          COUNT(bd.id) FILTER (WHERE bd.status = 'available')::int AS vacant_beds,
          COUNT(bd.id) FILTER (WHERE bd.status = 'reserved')::int AS reserved_beds,
          COUNT(bd.id) FILTER (WHERE bd.status = 'maintenance')::int AS maintenance_beds
        FROM public.rooms r
        JOIN public.properties p ON p.organization_id = r.organization_id AND p.id = r.property_id
        JOIN public.buildings bldg ON bldg.organization_id = r.organization_id AND bldg.id = r.building_id
        JOIN public.floors fl ON fl.organization_id = r.organization_id AND fl.id = r.floor_id
        LEFT JOIN public.beds bd ON bd.organization_id = r.organization_id AND bd.room_id = r.id
        WHERE r.organization_id = $1::uuid
          AND r.status <> 'archived'
          AND ($2::uuid[] IS NULL OR r.property_id = ANY($2::uuid[]))
          AND ($3::text IS NULL OR LOWER(r.room_number) LIKE $3 OR LOWER(p.property_name) LIKE $3)
        GROUP BY r.id, r.property_id, p.property_name, bldg.building_name, fl.floor_name, r.room_number, r.room_type, r.max_capacity
        ORDER BY p.property_name ASC, r.room_number ASC
        LIMIT $4 OFFSET $5
        `,
        organizationId,
        propListParam,
        searchLike,
        limit,
        offset,
      ),
      tx.$queryRawUnsafe<
        Array<{ month_key: string; checkins: number; checkouts: number; active_eom: number }>
      >(
        `
        WITH months AS (
          SELECT generate_series(
            date_trunc('month', $2::date),
            date_trunc('month', $3::date),
            interval '1 month'
          )::date AS m_start
        )
        SELECT
          to_char(m.m_start, 'YYYY-MM') AS month_key,
          (
            SELECT COUNT(*)::int FROM public.bed_allocations ba
            WHERE ba.organization_id = $1::uuid
              AND ($4::uuid[] IS NULL OR ba.property_id = ANY($4::uuid[]))
              AND COALESCE((ba.actual_checkin_at AT TIME ZONE 'Asia/Kolkata')::date, ba.start_date)
                  BETWEEN m.m_start AND (m.m_start + interval '1 month - 1 day')::date
              AND ba.status IN ('checked_in', 'checked_out', 'transferred')
          ) AS checkins,
          (
            SELECT COUNT(*)::int FROM public.bed_allocations ba
            WHERE ba.organization_id = $1::uuid
              AND ($4::uuid[] IS NULL OR ba.property_id = ANY($4::uuid[]))
              AND ba.actual_checkout_at IS NOT NULL
              AND (ba.actual_checkout_at AT TIME ZONE 'Asia/Kolkata')::date
                  BETWEEN m.m_start AND (m.m_start + interval '1 month - 1 day')::date
          ) AS checkouts,
          (
            SELECT COUNT(*)::int FROM public.bed_allocations ba
            WHERE ba.organization_id = $1::uuid
              AND ($4::uuid[] IS NULL OR ba.property_id = ANY($4::uuid[]))
              AND ba.status IN ('checked_in', 'checked_out')
              AND COALESCE((ba.actual_checkin_at AT TIME ZONE 'Asia/Kolkata')::date, ba.start_date)
                  <= (m.m_start + interval '1 month - 1 day')::date
              AND (
                ba.actual_checkout_at IS NULL
                OR (ba.actual_checkout_at AT TIME ZONE 'Asia/Kolkata')::date
                   > (m.m_start + interval '1 month - 1 day')::date
              )
          ) AS active_eom
        FROM months m
        ORDER BY m.m_start ASC
        `,
        organizationId,
        window.fromDate,
        window.toDate,
        propListParam,
      ),
    ]);

    let totalRooms = 0;
    let totalBeds = 0;
    let occupiedBeds = 0;
    let vacantBeds = 0;
    let reservedBeds = 0;
    let maintenanceBeds = 0;
    let inactiveBeds = 0;

    for (const p of propRows) {
      totalRooms += p.total_rooms;
      totalBeds += p.total_beds;
      occupiedBeds += p.occupied_beds;
      vacantBeds += p.vacant_beds;
      reservedBeds += p.reserved_beds;
      maintenanceBeds += p.maintenance_beds;
      inactiveBeds += p.inactive_beds;
    }

    const total = roomCountRows[0]?.cnt ?? 0;

    return {
      fromDate: window.fromDate,
      toDate: window.toDate,
      totalRooms,
      totalAvailableBeds: vacantBeds,
      totalBeds,
      occupiedBeds,
      vacantBeds,
      reservedBeds,
      maintenanceBeds,
      inactiveBeds,
      occupancyPercentage: percentageStr(occupiedBeds, totalBeds),
      byProperty: propRows.map((p) => ({
        propertyId: p.property_id,
        propertyName: p.property_name,
        propertyCode: p.property_code,
        city: p.city,
        totalRooms: p.total_rooms,
        activeRooms: p.active_rooms,
        totalBeds: p.total_beds,
        availableBeds: p.vacant_beds,
        occupiedBeds: p.occupied_beds,
        vacantBeds: p.vacant_beds,
        reservedBeds: p.reserved_beds,
        maintenanceBeds: p.maintenance_beds,
        inactiveBeds: p.inactive_beds,
        occupancyPercentage: p.occupancy_percentage,
      })),
      byRoom: roomRows.map((r) => ({
        roomId: r.room_id,
        propertyId: r.property_id,
        propertyName: r.property_name,
        buildingName: r.building_name,
        floorName: r.floor_name,
        roomNumber: r.room_number,
        roomType: r.room_type,
        maxCapacity: r.max_capacity,
        totalBeds: r.total_beds,
        occupiedBeds: r.occupied_beds,
        vacantBeds: r.vacant_beds,
        reservedBeds: r.reserved_beds,
        maintenanceBeds: r.maintenance_beds,
        occupancyPercentage: percentageStr(r.occupied_beds, r.total_beds),
      })),
      historicalTrends: trendRows.map((t) => ({
        monthKey: t.month_key,
        checkInsCount: t.checkins,
        checkOutsCount: t.checkouts,
        activeAllocationsEndOfMonth: t.active_eom,
        totalBedsBaseline: totalBeds,
        occupancyPercentage: percentageStr(t.active_eom, totalBeds),
      })),
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async getOccupancyAnalytics(
    actorUserId: string,
    organizationId: string,
    input: BiPaginatedFilterInput,
  ): Promise<{ occupancy: BiOccupancyAnalyticsData }> {
    const window = resolveBiDateWindow(input);
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, [
          'reports.occupancy.view',
          'occupancy.view',
          'rooms.view',
          'reports.view',
        ]);
        const scoped = await this.resolveScopedPropertiesInTx(
          tx,
          actorUserId,
          organizationId,
          ctx.roleName,
          input.propertyId,
        );
        const occupancy = await this.queryOccupancyInTx(
          tx,
          organizationId,
          scoped.propertyIds,
          window,
          input.search,
          input.page ?? 1,
          input.limit ?? 20,
        );
        return { occupancy };
      },
    );
  }

  // ===========================================================================
  // Module 5: Expense Analytics
  // ===========================================================================

  private async queryExpenseAnalyticsInTx(
    tx: DbClient,
    organizationId: string,
    propertyIds: string[] | null,
    window: ReturnType<typeof resolveBiDateWindow>,
  ): Promise<BiExpenseAnalyticsData> {
    const propListParam = propertyIds && propertyIds.length > 0 ? propertyIds : null;
    const emptyScope = propertyIds !== null && propertyIds.length === 0;
    if (emptyScope) {
      return {
        currency: 'INR',
        fromDate: window.fromDate,
        toDate: window.toDate,
        totalExpensesApproved: '0.00',
        totalExpensesPaid: '0.00',
        totalExpensesPayable: '0.00',
        electricityExpenses: '0.00',
        waterExpenses: '0.00',
        maintenanceExpenses: '0.00',
        foodExpenses: '0.00',
        staffExpenses: '0.00',
        otherExpenses: '0.00',
        byCategory: [],
        byProperty: [],
        monthlyTrend: [],
      };
    }

    const [catRows, propRows, monthRows] = await Promise.all([
      tx.$queryRawUnsafe<
        Array<{
          category_id: string;
          category_key: string;
          display_name: string;
          expense_type: string;
          approved_amt: string;
          paid_amt: string;
          due_amt: string;
          cnt: number;
        }>
      >(
        `
        SELECT
          c.id AS category_id,
          c.category_key,
          c.display_name,
          e.expense_type,
          COALESCE(SUM(e.amount), 0.00)::text AS approved_amt,
          COALESCE(SUM(e.paid_amount), 0.00)::text AS paid_amt,
          COALESCE(SUM(e.balance_due), 0.00)::text AS due_amt,
          COUNT(*)::int AS cnt
        FROM public.expenses e
        JOIN public.expense_categories c ON c.id = e.category_id
        WHERE e.organization_id = $1::uuid
          AND e.status IN ('approved', 'partially_paid', 'paid', 'overdue')
          AND e.is_archived = false
          AND e.expense_date BETWEEN $2::date AND $3::date
          AND ($4::uuid[] IS NULL OR e.property_id = ANY($4::uuid[]) OR ($4::uuid[] IS NULL AND e.property_id IS NULL))
        GROUP BY c.id, c.category_key, c.display_name, e.expense_type
        ORDER BY SUM(e.amount) DESC
        `,
        organizationId,
        window.fromDate,
        window.toDate,
        propListParam,
      ),
      tx.$queryRawUnsafe<
        Array<{
          property_id: string | null;
          property_name: string;
          approved_amt: string;
          paid_amt: string;
          cnt: number;
        }>
      >(
        `
        SELECT
          e.property_id,
          COALESCE(p.property_name, 'Organization Overhead') AS property_name,
          COALESCE(SUM(e.amount), 0.00)::text AS approved_amt,
          COALESCE(SUM(e.paid_amount), 0.00)::text AS paid_amt,
          COUNT(*)::int AS cnt
        FROM public.expenses e
        LEFT JOIN public.properties p ON p.organization_id = e.organization_id AND p.id = e.property_id
        WHERE e.organization_id = $1::uuid
          AND e.status IN ('approved', 'partially_paid', 'paid', 'overdue')
          AND e.is_archived = false
          AND e.expense_date BETWEEN $2::date AND $3::date
          AND ($4::uuid[] IS NULL OR e.property_id = ANY($4::uuid[]) OR ($4::uuid[] IS NULL AND e.property_id IS NULL))
        GROUP BY e.property_id, p.property_name
        ORDER BY SUM(e.amount) DESC
        `,
        organizationId,
        window.fromDate,
        window.toDate,
        propListParam,
      ),
      tx.$queryRawUnsafe<Array<{ month_key: string; approved_amt: string; paid_amt: string }>>(
        `
        SELECT
          to_char(e.expense_date, 'YYYY-MM') AS month_key,
          COALESCE(SUM(e.amount), 0.00)::text AS approved_amt,
          COALESCE(SUM(e.paid_amount), 0.00)::text AS paid_amt
        FROM public.expenses e
        WHERE e.organization_id = $1::uuid
          AND e.status IN ('approved', 'partially_paid', 'paid', 'overdue')
          AND e.is_archived = false
          AND e.expense_date BETWEEN $2::date AND $3::date
          AND ($4::uuid[] IS NULL OR e.property_id = ANY($4::uuid[]) OR ($4::uuid[] IS NULL AND e.property_id IS NULL))
        GROUP BY 1
        ORDER BY 1 ASC
        `,
        organizationId,
        window.fromDate,
        window.toDate,
        propListParam,
      ),
    ]);

    let totalApprovedP = 0;
    let totalPaidP = 0;
    let totalPayableP = 0;
    let elecP = 0;
    let waterP = 0;
    let maintP = 0;
    let foodP = 0;
    let staffP = 0;
    let otherP = 0;

    const mergedCatMap = new Map<
      string,
      {
        categoryId: string;
        categoryKey: string;
        categoryName: string;
        expenseGroup: BiExpenseByCategoryItem['expenseGroup'];
        approved: number;
        paid: number;
        due: number;
        count: number;
      }
    >();

    for (const r of catRows) {
      const appP = parseNumToPaise(r.approved_amt);
      const pdP = parseNumToPaise(r.paid_amt);
      const duP = parseNumToPaise(r.due_amt);
      const grp = classifyExpenseGroup(r.category_key, r.expense_type);

      totalApprovedP += appP;
      totalPaidP += pdP;
      totalPayableP += duP;
      if (grp === 'electricity') elecP += appP;
      else if (grp === 'water') waterP += appP;
      else if (grp === 'maintenance') maintP += appP;
      else if (grp === 'food') foodP += appP;
      else if (grp === 'staff') staffP += appP;
      else otherP += appP;

      const cur = mergedCatMap.get(r.category_id) ?? {
        categoryId: r.category_id,
        categoryKey: r.category_key,
        categoryName: r.display_name,
        expenseGroup: grp,
        approved: 0,
        paid: 0,
        due: 0,
        count: 0,
      };
      cur.approved += appP;
      cur.paid += pdP;
      cur.due += duP;
      cur.count += r.cnt;
      mergedCatMap.set(r.category_id, cur);
    }

    return {
      currency: 'INR',
      fromDate: window.fromDate,
      toDate: window.toDate,
      totalExpensesApproved: fromPaise(totalApprovedP),
      totalExpensesPaid: fromPaise(totalPaidP),
      totalExpensesPayable: fromPaise(totalPayableP),
      electricityExpenses: fromPaise(elecP),
      waterExpenses: fromPaise(waterP),
      maintenanceExpenses: fromPaise(maintP),
      foodExpenses: fromPaise(foodP),
      staffExpenses: fromPaise(staffP),
      otherExpenses: fromPaise(otherP),
      byCategory: Array.from(mergedCatMap.values())
        .sort((a, b) => b.approved - a.approved)
        .map((c) => ({
          categoryId: c.categoryId,
          categoryKey: c.categoryKey,
          categoryName: c.categoryName,
          expenseGroup: c.expenseGroup,
          approvedAmount: fromPaise(c.approved),
          paidAmount: fromPaise(c.paid),
          balanceDue: fromPaise(c.due),
          count: c.count,
          percentage: percentageStr(c.approved, totalApprovedP),
        })),
      byProperty: propRows.map((p) => {
        const appP = parseNumToPaise(p.approved_amt);
        return {
          propertyId: p.property_id,
          propertyName: p.property_name,
          approvedAmount: fromPaise(appP),
          paidAmount: fromPaise(parseNumToPaise(p.paid_amt)),
          count: p.cnt,
          percentage: percentageStr(appP, totalApprovedP),
        };
      }),
      monthlyTrend: monthRows.map((m) => ({
        monthKey: m.month_key,
        approvedAmount: fromPaise(parseNumToPaise(m.approved_amt)),
        paidAmount: fromPaise(parseNumToPaise(m.paid_amt)),
      })),
    };
  }

  async getExpenseAnalytics(
    actorUserId: string,
    organizationId: string,
    input: BiFilterInput,
  ): Promise<{ expenses: BiExpenseAnalyticsData }> {
    const window = resolveBiDateWindow(input);
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, [
          'reports.financial.view',
          'accounting.reports.view',
          'expenses.view',
        ]);
        const scoped = await this.resolveScopedPropertiesInTx(
          tx,
          actorUserId,
          organizationId,
          ctx.roleName,
          input.propertyId,
        );
        const expenses = await this.queryExpenseAnalyticsInTx(
          tx,
          organizationId,
          scoped.propertyIds,
          window,
        );
        return { expenses };
      },
    );
  }

  // ===========================================================================
  // Module 6: Financial Reports (Income, Expenses, NOI, Property Profitability, Outstanding)
  // ===========================================================================

  private async queryFinancialReportsInTx(
    tx: DbClient,
    organizationId: string,
    propertyIds: string[] | null,
    window: ReturnType<typeof resolveBiDateWindow>,
    search?: string,
    page = 1,
    limit = 20,
  ): Promise<BiFinancialReportsData> {
    const propListParam = propertyIds && propertyIds.length > 0 ? propertyIds : null;
    const emptyScope = propertyIds !== null && propertyIds.length === 0;
    const methodologyNote =
      'Pending, failed, or reversed payments are never counted as collected revenue. Accrued income uses issued/settled invoices plus confirmed other income; cash operating surplus reflects net collected inflows minus cash expense disbursements.';

    if (emptyScope) {
      return {
        currency: 'INR',
        fromDate: window.fromDate,
        toDate: window.toDate,
        incomeSummary: {
          collectedRentNet: '0.00',
          otherIncomeConfirmed: '0.00',
          totalCollectedIncome: '0.00',
          accruedRentBilled: '0.00',
          totalAccruedIncome: '0.00',
          pendingOutstandingRent: '0.00',
        },
        expenseSummary: {
          approvedExpensesTotal: '0.00',
          paidExpensesCash: '0.00',
          unpaidExpensesPayable: '0.00',
        },
        netOperatingIncome: '0.00',
        cashOperatingSurplus: '0.00',
        methodologyNote,
        monthlySummaries: [],
        propertyProfitability: [],
        outstandingRentItems: [],
        page,
        limit,
        total: 0,
        totalPages: 1,
      };
    }

    const fromMonth = window.fromDate.slice(0, 7);
    const toMonth = window.toDate.slice(0, 7);
    const searchLike = search?.trim() ? `%${search.trim().toLowerCase()}%` : null;
    const offset = (page - 1) * limit;

    const [overview, monthlyViewRows, propProfRows, unpaidExpRows, outCountRows, outRows] =
      await Promise.all([
        this.queryOverviewInTx(tx, organizationId, ['reports.financial.view'], propertyIds, window),
        tx.$queryRawUnsafe<
          Array<{
            month_key: string;
            collected_net: string;
            billed_amount: string;
            other_income_amount: string;
            approved_expenses: string;
            paid_expenses: string;
            pending_amount: string;
          }>
        >(
          `
        SELECT
          month_key,
          COALESCE(SUM(collected_net), 0.00)::text AS collected_net,
          COALESCE(SUM(billed_amount), 0.00)::text AS billed_amount,
          COALESCE(SUM(other_income_amount), 0.00)::text AS other_income_amount,
          COALESCE(SUM(approved_expenses), 0.00)::text AS approved_expenses,
          COALESCE(SUM(paid_expenses), 0.00)::text AS paid_expenses,
          COALESCE(SUM(pending_amount), 0.00)::text AS pending_amount
        FROM public.v_report_property_financial_monthly
        WHERE organization_id = $1::uuid
          AND month_key BETWEEN $2 AND $3
          AND ($4::uuid[] IS NULL OR property_id = ANY($4::uuid[]))
        GROUP BY month_key
        ORDER BY month_key ASC
        `,
          organizationId,
          fromMonth,
          toMonth,
          propListParam,
        ),
        tx.$queryRawUnsafe<
          Array<{
            property_id: string;
            property_name: string;
            property_code: string;
            collected_net: string;
            billed: string;
            other_inc: string;
            approved_exp: string;
            paid_exp: string;
            pending_rent: string;
          }>
        >(
          `
        SELECT
          pr.id AS property_id,
          pr.property_name,
          pr.property_code,
          GREATEST(0.00, COALESCE((
            SELECT SUM(py.amount) FROM public.payments py
            WHERE py.organization_id = pr.organization_id AND py.property_id = pr.id
              AND py.status IN ('successful', 'partially_refunded', 'refunded')
              AND (py.payment_date AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date
          ), 0.00) - COALESCE((
            SELECT SUM(rf.amount) FROM public.payment_refunds rf
            JOIN public.payments py ON py.organization_id = rf.organization_id AND py.id = rf.payment_id
            WHERE rf.organization_id = pr.organization_id AND py.property_id = pr.id
              AND rf.status = 'completed'
              AND (rf.refund_date AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date
          ), 0.00))::text AS collected_net,
          COALESCE((
            SELECT SUM(iv.total_amount) FROM public.invoices iv
            WHERE iv.organization_id = pr.organization_id AND iv.property_id = pr.id
              AND iv.status NOT IN ('draft', 'cancelled', 'void')
              AND iv.invoice_date BETWEEN $2::date AND $3::date
          ), 0.00)::text AS billed,
          COALESCE((
            SELECT SUM(oi.amount) FROM public.other_income_records oi
            WHERE oi.organization_id = pr.organization_id AND oi.property_id = pr.id
              AND oi.status = 'confirmed'
              AND oi.received_date BETWEEN $2::date AND $3::date
          ), 0.00)::text AS other_inc,
          COALESCE((
            SELECT SUM(ex.amount) FROM public.expenses ex
            WHERE ex.organization_id = pr.organization_id AND ex.property_id = pr.id
              AND ex.status IN ('approved', 'partially_paid', 'paid', 'overdue')
              AND ex.is_archived = false
              AND ex.expense_date BETWEEN $2::date AND $3::date
          ), 0.00)::text AS approved_exp,
          COALESCE((
            SELECT SUM(ep.amount) FROM public.expense_payments ep
            WHERE ep.organization_id = pr.organization_id AND ep.property_id = pr.id
              AND ep.payment_date BETWEEN $2::date AND $3::date
          ), 0.00)::text AS paid_exp,
          COALESCE((
            SELECT SUM(iv.balance_due) FROM public.invoices iv
            WHERE iv.organization_id = pr.organization_id AND iv.property_id = pr.id
              AND iv.status IN ('issued', 'partially_paid', 'overdue')
          ), 0.00)::text AS pending_rent
        FROM public.properties pr
        WHERE pr.organization_id = $1::uuid
          AND ($4::uuid[] IS NULL OR pr.id = ANY($4::uuid[]))
        ORDER BY pr.property_name ASC
        `,
          organizationId,
          window.fromDate,
          window.toDate,
          propListParam,
        ),
        tx.$queryRawUnsafe<Array<{ other_inc: string; payable: string }>>(
          `
        SELECT
          COALESCE((
            SELECT SUM(amount) FROM public.other_income_records
            WHERE organization_id = $1::uuid AND status = 'confirmed'
              AND received_date BETWEEN $2::date AND $3::date
              AND ($4::uuid[] IS NULL OR property_id = ANY($4::uuid[]) OR property_id IS NULL)
          ), 0.00)::text AS other_inc,
          COALESCE((
            SELECT SUM(balance_due) FROM public.expenses
            WHERE organization_id = $1::uuid
              AND status IN ('approved', 'partially_paid', 'overdue')
              AND is_archived = false
              AND ($4::uuid[] IS NULL OR property_id = ANY($4::uuid[]) OR ($4::uuid[] IS NULL AND property_id IS NULL))
          ), 0.00)::text AS payable
        `,
          organizationId,
          window.fromDate,
          window.toDate,
          propListParam,
        ),
        tx.$queryRawUnsafe<Array<{ cnt: number }>>(
          `
        SELECT COUNT(*)::int AS cnt
        FROM public.invoices iv
        WHERE iv.organization_id = $1::uuid
          AND iv.status IN ('issued', 'partially_paid', 'overdue')
          AND iv.balance_due > 0
          AND ($2::uuid[] IS NULL OR iv.property_id = ANY($2::uuid[]))
          AND ($3::text IS NULL OR LOWER(iv.tenant_name_snapshot) LIKE $3 OR LOWER(iv.invoice_number) LIKE $3)
        `,
          organizationId,
          propListParam,
          searchLike,
        ),
        tx.$queryRawUnsafe<
          Array<{
            id: string;
            invoice_number: string;
            tenant_id: string;
            tenant_code_snapshot: string;
            tenant_name_snapshot: string;
            property_id: string;
            property_name_snapshot: string;
            invoice_date: string;
            due_date: string;
            total_amount: string;
            amount_paid: string;
            balance_due: string;
            status: string;
            days_past_due: number;
          }>
        >(
          `
        SELECT
          iv.id,
          iv.invoice_number,
          iv.tenant_id,
          iv.tenant_code_snapshot,
          iv.tenant_name_snapshot,
          iv.property_id,
          iv.property_name_snapshot,
          iv.invoice_date::text,
          iv.due_date::text,
          iv.total_amount::text,
          iv.amount_paid::text,
          iv.balance_due::text,
          iv.status,
          GREATEST(0, ($4::date - iv.due_date))::int AS days_past_due
        FROM public.invoices iv
        WHERE iv.organization_id = $1::uuid
          AND iv.status IN ('issued', 'partially_paid', 'overdue')
          AND iv.balance_due > 0
          AND ($2::uuid[] IS NULL OR iv.property_id = ANY($2::uuid[]))
          AND ($3::text IS NULL OR LOWER(iv.tenant_name_snapshot) LIKE $3 OR LOWER(iv.invoice_number) LIKE $3)
        ORDER BY iv.due_date ASC, iv.balance_due DESC
        LIMIT $5 OFFSET $6
        `,
          organizationId,
          propListParam,
          searchLike,
          todayIstIsoDate(),
          limit,
          offset,
        ),
      ]);

    const otherIncP = parseNumToPaise(unpaidExpRows[0]?.other_inc);
    const totalCollectedP = parseNumToPaise(overview.collectedRevenue);
    const collectedRentNetP = Math.max(0, totalCollectedP - otherIncP);
    const totalAccruedP = parseNumToPaise(overview.accruedIncome);
    const accruedRentP = Math.max(0, totalAccruedP - otherIncP);
    const approvedExpP = parseNumToPaise(overview.totalExpenses);
    const paidExpP = parseNumToPaise(overview.paidExpenses);
    const unpaidPayableP = parseNumToPaise(unpaidExpRows[0]?.payable);
    const total = outCountRows[0]?.cnt ?? 0;

    return {
      currency: 'INR',
      fromDate: window.fromDate,
      toDate: window.toDate,
      incomeSummary: {
        collectedRentNet: fromPaise(collectedRentNetP),
        otherIncomeConfirmed: fromPaise(otherIncP),
        totalCollectedIncome: fromPaise(totalCollectedP),
        accruedRentBilled: fromPaise(accruedRentP),
        totalAccruedIncome: fromPaise(totalAccruedP),
        pendingOutstandingRent: overview.pendingRent ?? '0.00',
      },
      expenseSummary: {
        approvedExpensesTotal: fromPaise(approvedExpP),
        paidExpensesCash: fromPaise(paidExpP),
        unpaidExpensesPayable: fromPaise(unpaidPayableP),
      },
      netOperatingIncome: fromPaise(totalAccruedP - approvedExpP),
      cashOperatingSurplus: fromPaise(totalCollectedP - paidExpP),
      methodologyNote,
      monthlySummaries: monthlyViewRows.map((m) => {
        const colP = parseNumToPaise(m.collected_net) + parseNumToPaise(m.other_income_amount);
        const accP = parseNumToPaise(m.billed_amount) + parseNumToPaise(m.other_income_amount);
        const expP = parseNumToPaise(m.approved_expenses);
        return {
          monthKey: m.month_key,
          collectedRevenue: fromPaise(colP),
          accruedIncome: fromPaise(accP),
          otherIncome: fromPaise(parseNumToPaise(m.other_income_amount)),
          approvedExpenses: fromPaise(expP),
          paidExpenses: fromPaise(parseNumToPaise(m.paid_expenses)),
          netOperatingIncome: fromPaise(accP - expP),
          outstandingAtPeriodEnd: fromPaise(parseNumToPaise(m.pending_amount)),
        };
      }),
      propertyProfitability: propProfRows.map((p) => {
        const colP = parseNumToPaise(p.collected_net) + parseNumToPaise(p.other_inc);
        const accP = parseNumToPaise(p.billed) + parseNumToPaise(p.other_inc);
        const appExpP = parseNumToPaise(p.approved_exp);
        return {
          propertyId: p.property_id,
          propertyName: p.property_name,
          propertyCode: p.property_code,
          collectedRevenue: fromPaise(colP),
          accruedIncome: fromPaise(accP),
          approvedExpenses: fromPaise(appExpP),
          paidExpenses: fromPaise(parseNumToPaise(p.paid_exp)),
          netOperatingIncome: fromPaise(accP - appExpP),
          outstandingRent: fromPaise(parseNumToPaise(p.pending_rent)),
        };
      }),
      outstandingRentItems: outRows.map((o) => ({
        invoiceId: o.id,
        invoiceNumber: o.invoice_number,
        tenantId: o.tenant_id,
        tenantCode: o.tenant_code_snapshot,
        tenantName: o.tenant_name_snapshot,
        propertyId: o.property_id,
        propertyName: o.property_name_snapshot,
        invoiceDate: o.invoice_date,
        dueDate: o.due_date,
        totalAmount: fromPaise(parseNumToPaise(o.total_amount)),
        amountPaid: fromPaise(parseNumToPaise(o.amount_paid)),
        balanceDue: fromPaise(parseNumToPaise(o.balance_due)),
        status: o.status,
        daysPastDue: o.days_past_due,
      })),
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async getFinancialReports(
    actorUserId: string,
    organizationId: string,
    input: BiPaginatedFilterInput,
  ): Promise<{ financial: BiFinancialReportsData }> {
    const window = resolveBiDateWindow(input);
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, [
          'reports.financial.view',
          'accounting.reports.view',
          'expenses.manage',
        ]);
        const scoped = await this.resolveScopedPropertiesInTx(
          tx,
          actorUserId,
          organizationId,
          ctx.roleName,
          input.propertyId,
        );
        const financial = await this.queryFinancialReportsInTx(
          tx,
          organizationId,
          scoped.propertyIds,
          window,
          input.search,
          input.page ?? 1,
          input.limit ?? 20,
        );
        return { financial };
      },
    );
  }

  // ===========================================================================
  // Module 7: Tenant Reports
  // ===========================================================================

  private async queryTenantReportsInTx(
    tx: DbClient,
    organizationId: string,
    permissions: readonly PermissionKey[],
    propertyIds: string[] | null,
    window: ReturnType<typeof resolveBiDateWindow>,
    opts: { status?: string; search?: string; page?: number; limit?: number },
  ): Promise<BiTenantReportsData> {
    const canSeeBalances =
      permissions.includes('reports.financial.view') ||
      permissions.includes('accounting.reports.view') ||
      permissions.includes('expenses.manage');
    const propListParam = propertyIds && propertyIds.length > 0 ? propertyIds : null;
    const emptyScope = propertyIds !== null && propertyIds.length === 0;
    const page = opts.page ?? 1;
    const limit = opts.limit ?? 20;

    if (emptyScope) {
      return {
        currency: 'INR',
        fromDate: window.fromDate,
        toDate: window.toDate,
        totalTenants: 0,
        activeTenants: 0,
        inactiveTenants: 0,
        pendingTenants: 0,
        newRegistrationsCount: 0,
        checkInsCount: 0,
        checkOutsCount: 0,
        totalOutstandingBalance: canSeeBalances ? '0.00' : null,
        byProperty: [],
        tenants: [],
        checkInOutHistory: [],
        page,
        limit,
        total: 0,
        totalPages: 1,
      };
    }

    const searchLike = opts.search?.trim() ? `%${opts.search.trim().toLowerCase()}%` : null;
    const statusFilter = opts.status?.trim() || null;
    const offset = (page - 1) * limit;

    const [summaryRows, moveCountRows, propDistRows, tenantCountRows, tenantRows, historyRows] =
      await Promise.all([
        tx.$queryRawUnsafe<
          Array<{
            total_cnt: number;
            active_cnt: number;
            inactive_cnt: number;
            pending_cnt: number;
            new_reg_cnt: number;
            total_outstanding: string;
          }>
        >(
          `
          SELECT
            COUNT(*)::int AS total_cnt,
            COUNT(*) FILTER (WHERE tenant_status = 'active')::int AS active_cnt,
            COUNT(*) FILTER (WHERE tenant_status = 'inactive')::int AS inactive_cnt,
            COUNT(*) FILTER (WHERE tenant_status = 'pending')::int AS pending_cnt,
            COUNT(*) FILTER (
              WHERE (registered_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date
            )::int AS new_reg_cnt,
            COALESCE(SUM(outstanding_amount), 0.00)::text AS total_outstanding
          FROM public.v_report_tenant_financial_status
          WHERE organization_id = $1::uuid
            AND tenant_status <> 'archived'
            AND ($4::uuid[] IS NULL OR property_id = ANY($4::uuid[]))
          `,
          organizationId,
          window.fromDate,
          window.toDate,
          propListParam,
        ),
        tx.$queryRawUnsafe<Array<{ checkins: number; checkouts: number }>>(
          `
          SELECT
            COUNT(*) FILTER (
              WHERE actual_checkin_at IS NOT NULL
                AND (actual_checkin_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date
            )::int AS checkins,
            COUNT(*) FILTER (
              WHERE actual_checkout_at IS NOT NULL
                AND (actual_checkout_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date
            )::int AS checkouts
          FROM public.bed_allocations
          WHERE organization_id = $1::uuid
            AND ($4::uuid[] IS NULL OR property_id = ANY($4::uuid[]))
          `,
          organizationId,
          window.fromDate,
          window.toDate,
          propListParam,
        ),
        tx.$queryRawUnsafe<
          Array<{
            property_id: string | null;
            property_name: string;
            active_cnt: number;
            inactive_cnt: number;
            pending_cnt: number;
            total_cnt: number;
            outstanding: string;
          }>
        >(
          `
          SELECT
            vt.property_id,
            COALESCE(pr.property_name, 'Unassigned Property') AS property_name,
            COUNT(*) FILTER (WHERE vt.tenant_status = 'active')::int AS active_cnt,
            COUNT(*) FILTER (WHERE vt.tenant_status = 'inactive')::int AS inactive_cnt,
            COUNT(*) FILTER (WHERE vt.tenant_status = 'pending')::int AS pending_cnt,
            COUNT(*)::int AS total_cnt,
            COALESCE(SUM(vt.outstanding_amount), 0.00)::text AS outstanding
          FROM public.v_report_tenant_financial_status vt
          LEFT JOIN public.properties pr ON pr.organization_id = vt.organization_id AND pr.id = vt.property_id
          WHERE vt.organization_id = $1::uuid
            AND vt.tenant_status <> 'archived'
            AND ($2::uuid[] IS NULL OR vt.property_id = ANY($2::uuid[]))
          GROUP BY vt.property_id, pr.property_name
          ORDER BY total_cnt DESC
          `,
          organizationId,
          propListParam,
        ),
        tx.$queryRawUnsafe<Array<{ cnt: number }>>(
          `
          SELECT COUNT(*)::int AS cnt
          FROM public.v_report_tenant_financial_status vt
          WHERE vt.organization_id = $1::uuid
            AND vt.tenant_status <> 'archived'
            AND ($2::uuid[] IS NULL OR vt.property_id = ANY($2::uuid[]))
            AND ($3::text IS NULL OR vt.tenant_status = $3)
            AND ($4::text IS NULL OR LOWER(vt.full_name) LIKE $4 OR LOWER(vt.tenant_code) LIKE $4 OR vt.phone_number LIKE $4)
          `,
          organizationId,
          propListParam,
          statusFilter,
          searchLike,
        ),
        tx.$queryRawUnsafe<
          Array<{
            tenant_id: string;
            tenant_code: string;
            full_name: string;
            phone_number: string;
            property_name: string | null;
            tenant_status: string;
            registered_at: Date;
            last_checkin: Date | null;
            last_checkout: Date | null;
            outstanding_amount: string;
            overdue_invoices_count: number;
          }>
        >(
          `
          SELECT
            vt.tenant_id,
            vt.tenant_code,
            vt.full_name,
            vt.phone_number,
            pr.property_name,
            vt.tenant_status,
            vt.registered_at,
            (SELECT MAX(ba.actual_checkin_at) FROM public.bed_allocations ba WHERE ba.organization_id = vt.organization_id AND ba.tenant_id = vt.tenant_id) AS last_checkin,
            (SELECT MAX(ba.actual_checkout_at) FROM public.bed_allocations ba WHERE ba.organization_id = vt.organization_id AND ba.tenant_id = vt.tenant_id) AS last_checkout,
            vt.outstanding_amount::text,
            vt.overdue_invoices_count
          FROM public.v_report_tenant_financial_status vt
          LEFT JOIN public.properties pr ON pr.organization_id = vt.organization_id AND pr.id = vt.property_id
          WHERE vt.organization_id = $1::uuid
            AND vt.tenant_status <> 'archived'
            AND ($2::uuid[] IS NULL OR vt.property_id = ANY($2::uuid[]))
            AND ($3::text IS NULL OR vt.tenant_status = $3)
            AND ($4::text IS NULL OR LOWER(vt.full_name) LIKE $4 OR LOWER(vt.tenant_code) LIKE $4 OR vt.phone_number LIKE $4)
          ORDER BY vt.registered_at DESC
          LIMIT $5 OFFSET $6
          `,
          organizationId,
          propListParam,
          statusFilter,
          searchLike,
          limit,
          offset,
        ),
        tx.$queryRawUnsafe<
          Array<{
            event_type: string;
            allocation_code: string;
            tenant_code: string;
            full_name: string;
            property_name: string;
            room_number: string;
            bed_label: string;
            event_ts: Date;
          }>
        >(
          `
          SELECT * FROM (
            SELECT
              'check_in' AS event_type,
              ba.allocation_code,
              t.tenant_code,
              t.full_name,
              pr.property_name,
              rm.room_number,
              bd.bed_label,
              ba.actual_checkin_at AS event_ts
            FROM public.bed_allocations ba
            JOIN public.tenants t ON t.organization_id = ba.organization_id AND t.id = ba.tenant_id
            JOIN public.properties pr ON pr.organization_id = ba.organization_id AND pr.id = ba.property_id
            JOIN public.rooms rm ON rm.organization_id = ba.organization_id AND rm.id = ba.room_id
            JOIN public.beds bd ON bd.organization_id = ba.organization_id AND bd.id = ba.bed_id
            WHERE ba.organization_id = $1::uuid
              AND ba.actual_checkin_at IS NOT NULL
              AND (ba.actual_checkin_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date
              AND ($4::uuid[] IS NULL OR ba.property_id = ANY($4::uuid[]))
            UNION ALL
            SELECT
              'check_out' AS event_type,
              ba.allocation_code,
              t.tenant_code,
              t.full_name,
              pr.property_name,
              rm.room_number,
              bd.bed_label,
              ba.actual_checkout_at AS event_ts
            FROM public.bed_allocations ba
            JOIN public.tenants t ON t.organization_id = ba.organization_id AND t.id = ba.tenant_id
            JOIN public.properties pr ON pr.organization_id = ba.organization_id AND pr.id = ba.property_id
            JOIN public.rooms rm ON rm.organization_id = ba.organization_id AND rm.id = ba.room_id
            JOIN public.beds bd ON bd.organization_id = ba.organization_id AND bd.id = ba.bed_id
            WHERE ba.organization_id = $1::uuid
              AND ba.actual_checkout_at IS NOT NULL
              AND (ba.actual_checkout_at AT TIME ZONE 'Asia/Kolkata')::date BETWEEN $2::date AND $3::date
              AND ($4::uuid[] IS NULL OR ba.property_id = ANY($4::uuid[]))
          ) events
          ORDER BY event_ts DESC
          LIMIT 25
          `,
          organizationId,
          window.fromDate,
          window.toDate,
          propListParam,
        ),
      ]);

    const s = summaryRows[0];
    const total = tenantCountRows[0]?.cnt ?? 0;

    return {
      currency: 'INR',
      fromDate: window.fromDate,
      toDate: window.toDate,
      totalTenants: s?.total_cnt ?? 0,
      activeTenants: s?.active_cnt ?? 0,
      inactiveTenants: s?.inactive_cnt ?? 0,
      pendingTenants: s?.pending_cnt ?? 0,
      newRegistrationsCount: s?.new_reg_cnt ?? 0,
      checkInsCount: moveCountRows[0]?.checkins ?? 0,
      checkOutsCount: moveCountRows[0]?.checkouts ?? 0,
      totalOutstandingBalance: canSeeBalances
        ? fromPaise(parseNumToPaise(s?.total_outstanding))
        : null,
      byProperty: propDistRows.map((p) => ({
        propertyId: p.property_id,
        propertyName: p.property_name,
        activeCount: p.active_cnt,
        inactiveCount: p.inactive_cnt,
        pendingCount: p.pending_cnt,
        totalCount: p.total_cnt,
        outstandingBalance: canSeeBalances ? fromPaise(parseNumToPaise(p.outstanding)) : '0.00',
      })),
      tenants: tenantRows.map((t) => ({
        tenantId: t.tenant_id,
        tenantCode: t.tenant_code,
        fullName: t.full_name,
        phoneNumber: t.phone_number,
        propertyName: t.property_name,
        status: t.tenant_status,
        registeredAt: new Date(t.registered_at).toISOString().slice(0, 10),
        lastCheckInAt: t.last_checkin ? new Date(t.last_checkin).toISOString().slice(0, 10) : null,
        lastCheckOutAt: t.last_checkout
          ? new Date(t.last_checkout).toISOString().slice(0, 10)
          : null,
        outstandingBalance: canSeeBalances
          ? fromPaise(parseNumToPaise(t.outstanding_amount))
          : '0.00',
        overdueInvoicesCount: canSeeBalances ? t.overdue_invoices_count : 0,
      })),
      checkInOutHistory: historyRows.map((h) => ({
        eventType: h.event_type as 'check_in' | 'check_out',
        allocationCode: h.allocation_code,
        tenantCode: h.tenant_code,
        tenantName: h.full_name,
        propertyName: h.property_name,
        roomNumber: h.room_number,
        bedLabel: h.bed_label,
        eventDate: new Date(h.event_ts).toISOString().slice(0, 10),
      })),
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async getTenantReports(
    actorUserId: string,
    organizationId: string,
    input: BiPaginatedFilterInput,
  ): Promise<{ tenants: BiTenantReportsData }> {
    const window = resolveBiDateWindow(input);
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, [
          'reports.tenants.view',
          'tenants.view',
          'reports.view',
        ]);
        const scoped = await this.resolveScopedPropertiesInTx(
          tx,
          actorUserId,
          organizationId,
          ctx.roleName,
          input.propertyId,
        );
        const tenants = await this.queryTenantReportsInTx(
          tx,
          organizationId,
          ctx.permissions,
          scoped.propertyIds,
          window,
          {
            status: input.status,
            search: input.search,
            page: input.page,
            limit: input.limit,
          },
        );
        return { tenants };
      },
    );
  }

  // ===========================================================================
  // Module 8: Staff Reports (Phase 11 Integration + Payroll RBAC Masking)
  // ===========================================================================

  private async queryStaffReportsInTx(
    tx: DbClient,
    organizationId: string,
    permissions: readonly PermissionKey[],
    propertyIds: string[] | null,
    window: ReturnType<typeof resolveBiDateWindow>,
    opts: { search?: string; page?: number; limit?: number },
  ): Promise<BiStaffReportsData> {
    const payrollPermitted =
      permissions.includes('staff.payroll.view') || permissions.includes('staff.payroll.manage');
    const propListParam = propertyIds && propertyIds.length > 0 ? propertyIds : null;
    const emptyScope = propertyIds !== null && propertyIds.length === 0;
    const page = opts.page ?? 1;
    const limit = opts.limit ?? 20;

    if (emptyScope) {
      return {
        currency: 'INR',
        fromDate: window.fromDate,
        toDate: window.toDate,
        payrollPermitted,
        totalEmployees: 0,
        activeEmployees: 0,
        onLeaveEmployees: 0,
        attendanceSummary: {
          totalRecords: 0,
          present: 0,
          absent: 0,
          halfDay: 0,
          late: 0,
          onLeave: 0,
        },
        monthlyAttendanceTrend: [],
        leaveSummary: {
          totalRequests: 0,
          approved: 0,
          pending: 0,
          rejected: 0,
          totalApprovedDays: '0.0',
        },
        payrollSummary: {
          totalPayrolls: 0,
          grossEarningsTotal: payrollPermitted ? '0.00' : null,
          netPayableTotal: payrollPermitted ? '0.00' : null,
          paidTotal: payrollPermitted ? '0.00' : null,
          pendingTotal: payrollPermitted ? '0.00' : null,
        },
        salaryPaymentSummary: {
          paymentsCount: 0,
          totalDisbursed: payrollPermitted ? '0.00' : null,
        },
        byProperty: [],
        employees: [],
        page,
        limit,
        total: 0,
        totalPages: 1,
      };
    }

    const searchLike = opts.search?.trim() ? `%${opts.search.trim().toLowerCase()}%` : null;
    const offset = (page - 1) * limit;
    const fromMonth = window.fromDate.slice(0, 7);
    const toMonth = window.toDate.slice(0, 7);

    const [
      staffHeadcountRows,
      attMonthlyRows,
      leaveAggRows,
      payrollAggRows,
      salPayAggRows,
      propViewRows,
      empCountRows,
      empRows,
    ] = await Promise.all([
      tx.$queryRawUnsafe<Array<{ total_cnt: number; active_cnt: number; on_leave_cnt: number }>>(
        `
        SELECT
          COUNT(DISTINCT s.id)::int AS total_cnt,
          COUNT(DISTINCT s.id) FILTER (WHERE s.employment_status = 'active')::int AS active_cnt,
          COUNT(DISTINCT s.id) FILTER (WHERE s.employment_status = 'on_leave')::int AS on_leave_cnt
        FROM public.staff s
        LEFT JOIN public.staff_property_assignments spa
          ON spa.organization_id = s.organization_id AND spa.staff_id = s.id AND spa.is_active = true
        WHERE s.organization_id = $1::uuid
          AND s.is_deleted = false
          AND ($2::uuid[] IS NULL OR spa.property_id = ANY($2::uuid[]))
        `,
        organizationId,
        propListParam,
      ),
      tx.$queryRawUnsafe<
        Array<{
          month_key: string;
          present_cnt: number;
          absent_cnt: number;
          half_cnt: number;
          late_cnt: number;
          leave_cnt: number;
        }>
      >(
        `
        SELECT
          to_char(sa.attendance_date, 'YYYY-MM') AS month_key,
          COUNT(*) FILTER (WHERE sa.status = 'present')::int AS present_cnt,
          COUNT(*) FILTER (WHERE sa.status = 'absent')::int AS absent_cnt,
          COUNT(*) FILTER (WHERE sa.status = 'half_day')::int AS half_cnt,
          COUNT(*) FILTER (WHERE sa.status = 'late')::int AS late_cnt,
          COUNT(*) FILTER (WHERE sa.status = 'on_leave')::int AS leave_cnt
        FROM public.staff_attendance sa
        WHERE sa.organization_id = $1::uuid
          AND sa.attendance_date BETWEEN $2::date AND $3::date
          AND ($4::uuid[] IS NULL OR sa.property_id = ANY($4::uuid[]))
        GROUP BY 1
        ORDER BY 1 ASC
        `,
        organizationId,
        window.fromDate,
        window.toDate,
        propListParam,
      ),
      tx.$queryRawUnsafe<
        Array<{
          total_cnt: number;
          approved_cnt: number;
          pending_cnt: number;
          rejected_cnt: number;
          approved_days: string;
        }>
      >(
        `
        SELECT
          COUNT(*)::int AS total_cnt,
          COUNT(*) FILTER (WHERE status = 'approved')::int AS approved_cnt,
          COUNT(*) FILTER (WHERE status = 'pending')::int AS pending_cnt,
          COUNT(*) FILTER (WHERE status = 'rejected')::int AS rejected_cnt,
          COALESCE(SUM(total_days) FILTER (WHERE status = 'approved'), 0.0)::text AS approved_days
        FROM public.staff_leave_requests
        WHERE organization_id = $1::uuid
          AND start_date BETWEEN $2::date AND $3::date
          AND ($4::uuid[] IS NULL OR property_id = ANY($4::uuid[]))
        `,
        organizationId,
        window.fromDate,
        window.toDate,
        propListParam,
      ),
      payrollPermitted
        ? tx.$queryRawUnsafe<
            Array<{
              cnt: number;
              gross: string;
              net: string;
              paid: string;
              pending: string;
            }>
          >(
            `
            SELECT
              COUNT(*)::int AS cnt,
              COALESCE(SUM(gross_earnings), 0.00)::text AS gross,
              COALESCE(SUM(net_payable), 0.00)::text AS net,
              COALESCE(SUM(paid_amount), 0.00)::text AS paid,
              COALESCE(SUM(balance_due), 0.00)::text AS pending
            FROM public.staff_payroll
            WHERE organization_id = $1::uuid
              AND status <> 'cancelled'
              AND payroll_period_key BETWEEN $2 AND $3
              AND ($4::uuid[] IS NULL OR property_id = ANY($4::uuid[]) OR property_id IS NULL)
            `,
            organizationId,
            fromMonth,
            toMonth,
            propListParam,
          )
        : Promise.resolve([]),
      payrollPermitted
        ? tx.$queryRawUnsafe<Array<{ cnt: number; total: string }>>(
            `
            SELECT
              COUNT(*)::int AS cnt,
              COALESCE(SUM(amount), 0.00)::text AS total
            FROM public.staff_salary_payments
            WHERE organization_id = $1::uuid
              AND payment_date BETWEEN $2::date AND $3::date
              AND ($4::uuid[] IS NULL OR property_id = ANY($4::uuid[]) OR property_id IS NULL)
            `,
            organizationId,
            window.fromDate,
            window.toDate,
            propListParam,
          )
        : Promise.resolve([]),
      tx.$queryRawUnsafe<
        Array<{
          property_id: string;
          property_name: string;
          property_code: string;
          assigned_staff_count: number;
          active_staff_count: number;
          on_leave_staff_count: number;
        }>
      >(
        `
        SELECT property_id, property_name, property_code,
               assigned_staff_count, active_staff_count, on_leave_staff_count
        FROM public.v_report_staff_property_summary
        WHERE organization_id = $1::uuid
          AND ($2::uuid[] IS NULL OR property_id = ANY($2::uuid[]))
        ORDER BY property_name ASC
        `,
        organizationId,
        propListParam,
      ),
      tx.$queryRawUnsafe<Array<{ cnt: number }>>(
        `
        SELECT COUNT(DISTINCT s.id)::int AS cnt
        FROM public.staff s
        LEFT JOIN public.staff_property_assignments spa
          ON spa.organization_id = s.organization_id AND spa.staff_id = s.id AND spa.is_active = true
        WHERE s.organization_id = $1::uuid
          AND s.is_deleted = false
          AND ($2::uuid[] IS NULL OR spa.property_id = ANY($2::uuid[]))
          AND ($3::text IS NULL OR LOWER(s.full_name) LIKE $3 OR LOWER(s.staff_code) LIKE $3 OR LOWER(s.designation) LIKE $3)
        `,
        organizationId,
        propListParam,
        searchLike,
      ),
      tx.$queryRawUnsafe<
        Array<{
          id: string;
          staff_code: string;
          full_name: string;
          designation: string;
          employment_status: string;
          property_name: string | null;
          present_days: number;
          absent_days: number;
          half_days: number;
          late_days: number;
          leave_days_taken: string;
          payroll_net: string;
          payroll_paid: string;
        }>
      >(
        `
        SELECT
          s.id,
          s.staff_code,
          s.full_name,
          s.designation,
          s.employment_status,
          (
            SELECT p.property_name FROM public.staff_property_assignments spa
            JOIN public.properties p ON p.organization_id = spa.organization_id AND p.id = spa.property_id
            WHERE spa.organization_id = s.organization_id AND spa.staff_id = s.id AND spa.is_active = true
            ORDER BY spa.is_primary DESC, spa.created_at ASC LIMIT 1
          ) AS property_name,
          COALESCE((SELECT COUNT(*)::int FROM public.staff_attendance a WHERE a.organization_id = s.organization_id AND a.staff_id = s.id AND a.attendance_date BETWEEN $2::date AND $3::date AND a.status = 'present'), 0) AS present_days,
          COALESCE((SELECT COUNT(*)::int FROM public.staff_attendance a WHERE a.organization_id = s.organization_id AND a.staff_id = s.id AND a.attendance_date BETWEEN $2::date AND $3::date AND a.status = 'absent'), 0) AS absent_days,
          COALESCE((SELECT COUNT(*)::int FROM public.staff_attendance a WHERE a.organization_id = s.organization_id AND a.staff_id = s.id AND a.attendance_date BETWEEN $2::date AND $3::date AND a.status = 'half_day'), 0) AS half_days,
          COALESCE((SELECT COUNT(*)::int FROM public.staff_attendance a WHERE a.organization_id = s.organization_id AND a.staff_id = s.id AND a.attendance_date BETWEEN $2::date AND $3::date AND a.status = 'late'), 0) AS late_days,
          COALESCE((SELECT SUM(lr.total_days) FROM public.staff_leave_requests lr WHERE lr.organization_id = s.organization_id AND lr.staff_id = s.id AND lr.status = 'approved' AND lr.start_date BETWEEN $2::date AND $3::date), 0.0)::text AS leave_days_taken,
          COALESCE((SELECT SUM(py.net_payable) FROM public.staff_payroll py WHERE py.organization_id = s.organization_id AND py.staff_id = s.id AND py.status <> 'cancelled' AND py.payroll_period_key BETWEEN $4 AND $5), 0.00)::text AS payroll_net,
          COALESCE((SELECT SUM(py.paid_amount) FROM public.staff_payroll py WHERE py.organization_id = s.organization_id AND py.staff_id = s.id AND py.status <> 'cancelled' AND py.payroll_period_key BETWEEN $4 AND $5), 0.00)::text AS payroll_paid
        FROM public.staff s
        WHERE s.organization_id = $1::uuid
          AND s.is_deleted = false
          AND (
            $6::uuid[] IS NULL OR EXISTS (
              SELECT 1 FROM public.staff_property_assignments spa
              WHERE spa.organization_id = s.organization_id AND spa.staff_id = s.id
                AND spa.is_active = true AND spa.property_id = ANY($6::uuid[])
            )
          )
          AND ($7::text IS NULL OR LOWER(s.full_name) LIKE $7 OR LOWER(s.staff_code) LIKE $7 OR LOWER(s.designation) LIKE $7)
        ORDER BY s.full_name ASC
        LIMIT $8 OFFSET $9
        `,
        organizationId,
        window.fromDate,
        window.toDate,
        fromMonth,
        toMonth,
        propListParam,
        searchLike,
        limit,
        offset,
      ),
    ]);

    let presentTotal = 0;
    let absentTotal = 0;
    let halfTotal = 0;
    let lateTotal = 0;
    let leaveAttTotal = 0;
    for (const m of attMonthlyRows) {
      presentTotal += m.present_cnt;
      absentTotal += m.absent_cnt;
      halfTotal += m.half_cnt;
      lateTotal += m.late_cnt;
      leaveAttTotal += m.leave_cnt;
    }

    const hc = staffHeadcountRows[0];
    const lv = leaveAggRows[0];
    const py = payrollAggRows[0];
    const sp = salPayAggRows[0];
    const total = empCountRows[0]?.cnt ?? 0;

    return {
      currency: 'INR',
      fromDate: window.fromDate,
      toDate: window.toDate,
      payrollPermitted,
      totalEmployees: hc?.total_cnt ?? 0,
      activeEmployees: hc?.active_cnt ?? 0,
      onLeaveEmployees: hc?.on_leave_cnt ?? 0,
      attendanceSummary: {
        totalRecords: presentTotal + absentTotal + halfTotal + lateTotal + leaveAttTotal,
        present: presentTotal,
        absent: absentTotal,
        halfDay: halfTotal,
        late: lateTotal,
        onLeave: leaveAttTotal,
      },
      monthlyAttendanceTrend: attMonthlyRows.map((m) => ({
        monthKey: m.month_key,
        present: m.present_cnt,
        absent: m.absent_cnt,
        halfDay: m.half_cnt,
        late: m.late_cnt,
      })),
      leaveSummary: {
        totalRequests: lv?.total_cnt ?? 0,
        approved: lv?.approved_cnt ?? 0,
        pending: lv?.pending_cnt ?? 0,
        rejected: lv?.rejected_cnt ?? 0,
        totalApprovedDays: Number(lv?.approved_days ?? 0).toFixed(1),
      },
      payrollSummary: {
        totalPayrolls: py?.cnt ?? 0,
        grossEarningsTotal: payrollPermitted ? fromPaise(parseNumToPaise(py?.gross)) : null,
        netPayableTotal: payrollPermitted ? fromPaise(parseNumToPaise(py?.net)) : null,
        paidTotal: payrollPermitted ? fromPaise(parseNumToPaise(py?.paid)) : null,
        pendingTotal: payrollPermitted ? fromPaise(parseNumToPaise(py?.pending)) : null,
      },
      salaryPaymentSummary: {
        paymentsCount: sp?.cnt ?? 0,
        totalDisbursed: payrollPermitted ? fromPaise(parseNumToPaise(sp?.total)) : null,
      },
      byProperty: propViewRows.map((p) => ({
        propertyId: p.property_id,
        propertyName: p.property_name,
        propertyCode: p.property_code,
        assignedStaffCount: p.assigned_staff_count,
        activeStaffCount: p.active_staff_count,
        onLeaveStaffCount: p.on_leave_staff_count,
      })),
      employees: empRows.map((e) => ({
        staffId: e.id,
        staffCode: e.staff_code,
        fullName: e.full_name,
        designation: e.designation,
        propertyName: e.property_name,
        employmentStatus: e.employment_status as StaffEmploymentStatus,
        presentDays: e.present_days,
        absentDays: e.absent_days,
        halfDays: e.half_days,
        lateDays: e.late_days,
        leaveDaysTaken: Number(e.leave_days_taken ?? 0),
        payrollNetPayable: payrollPermitted ? fromPaise(parseNumToPaise(e.payroll_net)) : null,
        payrollPaidAmount: payrollPermitted ? fromPaise(parseNumToPaise(e.payroll_paid)) : null,
      })),
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async getStaffReports(
    actorUserId: string,
    organizationId: string,
    input: BiPaginatedFilterInput,
  ): Promise<{ staff: BiStaffReportsData }> {
    const window = resolveBiDateWindow(input);
    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, ['reports.staff.view', 'staff.view', 'reports.view']);
        const scoped = await this.resolveScopedPropertiesInTx(
          tx,
          actorUserId,
          organizationId,
          ctx.roleName,
          input.propertyId,
        );
        const staff = await this.queryStaffReportsInTx(
          tx,
          organizationId,
          ctx.permissions,
          scoped.propertyIds,
          window,
          {
            search: input.search,
            page: input.page,
            limit: input.limit,
          },
        );
        return { staff };
      },
    );
  }

  // ===========================================================================
  // Module 9 & 12: Multi-Format Report Exports (PDF / XLSX / CSV) + Audit Logs
  // ===========================================================================

  async exportReport(
    actorUserId: string,
    organizationId: string,
    input: BiRevenueFilterInput & { reportType: BiReportSection; format: BiExportFormat },
    meta: RequestMetadata,
  ): Promise<{ buffer: Buffer; mimeType: string; filename: string }> {
    const window = resolveBiDateWindow(input);
    const reportType = input.reportType;
    const format = input.format;

    return withTenantContext(
      this.prisma,
      this.env.DB_APP_ROLE,
      { userId: actorUserId, organizationId },
      async (tx) => {
        const ctx = await loadActiveMembershipContext(tx, actorUserId, organizationId);
        assertAnyPermission(ctx.permissions, [
          'reports.export',
          'accounting.reports.export',
          'payments.reports.export',
          'billing.reports.export',
        ]);

        // Also verify module-level view authorization before exporting sensitive slices
        if (['revenue', 'payments', 'expenses', 'financial'].includes(reportType)) {
          assertAnyPermission(ctx.permissions, [
            'reports.financial.view',
            'accounting.reports.view',
            'payments.reports.view',
          ]);
        } else if (reportType === 'occupancy') {
          assertAnyPermission(ctx.permissions, [
            'reports.occupancy.view',
            'occupancy.view',
            'rooms.view',
          ]);
        } else if (reportType === 'tenants') {
          assertAnyPermission(ctx.permissions, ['reports.tenants.view', 'tenants.view']);
        } else if (reportType === 'staff') {
          assertAnyPermission(ctx.permissions, ['reports.staff.view', 'staff.view']);
        }

        const scoped = await this.resolveScopedPropertiesInTx(
          tx,
          actorUserId,
          organizationId,
          ctx.roleName,
          input.propertyId,
        );

        const orgName = ctx.activeWorkspace.organization.name;
        let table: BiExportTableInput;

        if (reportType === 'revenue') {
          const rev = await this.queryRevenueInTx(
            tx,
            organizationId,
            scoped.propertyIds,
            window,
            input.granularity ?? 'monthly',
          );
          table = {
            reportTitle: 'Revenue Analytics Report',
            organizationName: orgName,
            propertyScopeLabel: scoped.scopeLabel,
            fromDate: rev.fromDate,
            toDate: rev.toDate,
            currency: rev.currency,
            summaryRows: [
              { label: 'Collected Revenue (Net)', value: `INR ${rev.totalCollectedNet}` },
              { label: 'Accrued Billed Income', value: `INR ${rev.totalBilledAccrued}` },
              { label: 'Other Income Confirmed', value: `INR ${rev.totalOtherIncome}` },
              {
                label: 'Previous Period Collected (Net)',
                value: `INR ${rev.previousPeriodCollectedNet}`,
              },
              {
                label: 'Period Change',
                value: `${rev.periodChangePercentage}% (INR ${rev.periodChangeAmount})`,
              },
            ],
            columns: [
              { header: 'Period' },
              { header: 'Collected Net (INR)' },
              { header: 'Billed Accrued (INR)' },
              { header: 'Expenses Paid (INR)' },
              { header: 'Refunds (INR)' },
            ],
            rows: rev.trend.map((t) => [
              t.label,
              t.collectedNet,
              t.billedAccrued,
              t.expensesPaid,
              t.refundsTotal,
            ]),
          };
        } else if (reportType === 'payments') {
          const pay = await this.queryPaymentAnalyticsInTx(
            tx,
            organizationId,
            scoped.propertyIds,
            window,
            undefined,
            1,
            100,
          );
          table = {
            reportTitle: 'Payment Collection Analytics Report',
            organizationName: orgName,
            propertyScopeLabel: scoped.scopeLabel,
            fromDate: pay.fromDate,
            toDate: pay.toDate,
            currency: pay.currency,
            summaryRows: [
              { label: 'Total Collected (Net)', value: `INR ${pay.totalCollected}` },
              { label: 'Pending Payments', value: `INR ${pay.pendingPaymentsAmount}` },
              { label: 'Overdue Payments', value: `INR ${pay.overduePaymentsAmount}` },
              { label: 'Partial Payments', value: `INR ${pay.partialPaymentsAmount}` },
              { label: 'Advance Credits', value: `INR ${pay.advancePaymentsAmount}` },
              { label: 'Refunds Deducted', value: `INR ${pay.refundsTotal}` },
              { label: 'Collection Percentage', value: `${pay.collectionPercentage}%` },
            ],
            columns: [
              { header: 'Tenant Code' },
              { header: 'Tenant Name' },
              { header: 'Property' },
              { header: 'Billed (INR)' },
              { header: 'Paid (INR)' },
              { header: 'Pending (INR)' },
            ],
            rows: pay.tenantReports.map((t) => [
              t.tenantCode,
              t.fullName,
              t.propertyName ?? '—',
              t.billedAmount,
              t.paidAmount,
              t.pendingAmount,
            ]),
          };
        } else if (reportType === 'occupancy') {
          const occ = await this.queryOccupancyInTx(
            tx,
            organizationId,
            scoped.propertyIds,
            window,
            undefined,
            1,
            100,
          );
          table = {
            reportTitle: 'Occupancy Analytics Report',
            organizationName: orgName,
            propertyScopeLabel: scoped.scopeLabel,
            fromDate: occ.fromDate,
            toDate: occ.toDate,
            currency: 'INR',
            summaryRows: [
              { label: 'Total Rooms', value: String(occ.totalRooms) },
              { label: 'Total Beds', value: String(occ.totalBeds) },
              { label: 'Occupied Beds', value: String(occ.occupiedBeds) },
              { label: 'Vacant / Available Beds', value: String(occ.vacantBeds) },
              { label: 'Reserved Beds', value: String(occ.reservedBeds) },
              { label: 'Occupancy Rate', value: `${occ.occupancyPercentage}%` },
            ],
            columns: [
              { header: 'Property' },
              { header: 'Building / Floor' },
              { header: 'Room' },
              { header: 'Type' },
              { header: 'Occupied / Total' },
              { header: 'Occupancy %' },
            ],
            rows: occ.byRoom.map((r) => [
              r.propertyName,
              `${r.buildingName} / ${r.floorName}`,
              r.roomNumber,
              r.roomType,
              `${r.occupiedBeds} / ${r.totalBeds}`,
              `${r.occupancyPercentage}%`,
            ]),
          };
        } else if (reportType === 'expenses') {
          const exp = await this.queryExpenseAnalyticsInTx(
            tx,
            organizationId,
            scoped.propertyIds,
            window,
          );
          table = {
            reportTitle: 'Expense Analytics Report',
            organizationName: orgName,
            propertyScopeLabel: scoped.scopeLabel,
            fromDate: exp.fromDate,
            toDate: exp.toDate,
            currency: exp.currency,
            summaryRows: [
              { label: 'Total Approved Expenses', value: `INR ${exp.totalExpensesApproved}` },
              { label: 'Total Expenses Paid', value: `INR ${exp.totalExpensesPaid}` },
              { label: 'Electricity Expenses', value: `INR ${exp.electricityExpenses}` },
              { label: 'Water Expenses', value: `INR ${exp.waterExpenses}` },
              { label: 'Maintenance Expenses', value: `INR ${exp.maintenanceExpenses}` },
              { label: 'Food Expenses', value: `INR ${exp.foodExpenses}` },
              { label: 'Staff Expenses', value: `INR ${exp.staffExpenses}` },
            ],
            columns: [
              { header: 'Category' },
              { header: 'Group' },
              { header: 'Approved (INR)' },
              { header: 'Paid (INR)' },
              { header: 'Balance Due (INR)' },
              { header: 'Share %' },
            ],
            rows: exp.byCategory.map((c) => [
              c.categoryName,
              c.expenseGroup,
              c.approvedAmount,
              c.paidAmount,
              c.balanceDue,
              `${c.percentage}%`,
            ]),
          };
        } else if (reportType === 'financial') {
          const fin = await this.queryFinancialReportsInTx(
            tx,
            organizationId,
            scoped.propertyIds,
            window,
            undefined,
            1,
            100,
          );
          table = {
            reportTitle: 'Financial Profitability & Income Report',
            organizationName: orgName,
            propertyScopeLabel: scoped.scopeLabel,
            fromDate: fin.fromDate,
            toDate: fin.toDate,
            currency: fin.currency,
            summaryRows: [
              {
                label: 'Collected Revenue (Net)',
                value: `INR ${fin.incomeSummary.totalCollectedIncome}`,
              },
              {
                label: 'Accrued Income (Billed)',
                value: `INR ${fin.incomeSummary.totalAccruedIncome}`,
              },
              {
                label: 'Pending Rent Receivables',
                value: `INR ${fin.incomeSummary.pendingOutstandingRent}`,
              },
              {
                label: 'Approved Operating Expenses',
                value: `INR ${fin.expenseSummary.approvedExpensesTotal}`,
              },
              { label: 'Net Operating Income (Accrual)', value: `INR ${fin.netOperatingIncome}` },
              { label: 'Cash Operating Surplus', value: `INR ${fin.cashOperatingSurplus}` },
            ],
            columns: [
              { header: 'Property' },
              { header: 'Collected (INR)' },
              { header: 'Accrued (INR)' },
              { header: 'Expenses (INR)' },
              { header: 'Net Profit (INR)' },
              { header: 'Pending Rent (INR)' },
            ],
            rows: fin.propertyProfitability.map((p) => [
              p.propertyName,
              p.collectedRevenue,
              p.accruedIncome,
              p.approvedExpenses,
              p.netOperatingIncome,
              p.outstandingRent,
            ]),
          };
        } else if (reportType === 'tenants') {
          const ten = await this.queryTenantReportsInTx(
            tx,
            organizationId,
            ctx.permissions,
            scoped.propertyIds,
            window,
            { page: 1, limit: 100 },
          );
          table = {
            reportTitle: 'Tenant Directory & Movement Report',
            organizationName: orgName,
            propertyScopeLabel: scoped.scopeLabel,
            fromDate: ten.fromDate,
            toDate: ten.toDate,
            currency: ten.currency,
            summaryRows: [
              { label: 'Total Tenants', value: String(ten.totalTenants) },
              { label: 'Active Tenants', value: String(ten.activeTenants) },
              { label: 'New Registrations', value: String(ten.newRegistrationsCount) },
              { label: 'Check-Ins in Period', value: String(ten.checkInsCount) },
              { label: 'Check-Outs in Period', value: String(ten.checkOutsCount) },
              {
                label: 'Outstanding Balance Total',
                value: ten.totalOutstandingBalance
                  ? `INR ${ten.totalOutstandingBalance}`
                  : 'Protected',
              },
            ],
            columns: [
              { header: 'Code' },
              { header: 'Tenant Name' },
              { header: 'Property' },
              { header: 'Status' },
              { header: 'Registered' },
              { header: 'Outstanding (INR)' },
            ],
            rows: ten.tenants.map((t) => [
              t.tenantCode,
              t.fullName,
              t.propertyName ?? '—',
              t.status,
              t.registeredAt,
              t.outstandingBalance,
            ]),
          };
        } else if (reportType === 'staff') {
          const stf = await this.queryStaffReportsInTx(
            tx,
            organizationId,
            ctx.permissions,
            scoped.propertyIds,
            window,
            { page: 1, limit: 100 },
          );
          table = {
            reportTitle: 'Staff Attendance, Leave & Payroll Report',
            organizationName: orgName,
            propertyScopeLabel: scoped.scopeLabel,
            fromDate: stf.fromDate,
            toDate: stf.toDate,
            currency: stf.currency,
            summaryRows: [
              { label: 'Total Employees', value: String(stf.totalEmployees) },
              { label: 'Active Employees', value: String(stf.activeEmployees) },
              { label: 'Attendance Present', value: String(stf.attendanceSummary.present) },
              { label: 'Attendance Absent', value: String(stf.attendanceSummary.absent) },
              { label: 'Approved Leave Days', value: stf.leaveSummary.totalApprovedDays },
              {
                label: 'Payroll Net Payable',
                value: stf.payrollSummary.netPayableTotal
                  ? `INR ${stf.payrollSummary.netPayableTotal}`
                  : 'Protected',
              },
            ],
            columns: [
              { header: 'Code' },
              { header: 'Employee Name' },
              { header: 'Designation' },
              { header: 'Property' },
              { header: 'Present Days' },
              { header: 'Payroll Net (INR)' },
            ],
            rows: stf.employees.map((e) => [
              e.staffCode,
              e.fullName,
              e.designation,
              e.propertyName ?? '—',
              e.presentDays,
              e.payrollNetPayable ?? 'Protected',
            ]),
          };
        } else {
          const ov = await this.queryOverviewInTx(
            tx,
            organizationId,
            ctx.permissions,
            scoped.propertyIds,
            window,
            input.propertyId,
          );
          table = {
            reportTitle: 'Business Overview Summary Report',
            organizationName: orgName,
            propertyScopeLabel: scoped.scopeLabel,
            fromDate: ov.fromDate,
            toDate: ov.toDate,
            currency: ov.currency,
            summaryRows: [
              { label: 'Total Properties', value: String(ov.totalProperties) },
              { label: 'Total Rooms', value: String(ov.totalRooms) },
              {
                label: 'Total Beds / Occupied / Vacant',
                value: `${ov.totalBeds} / ${ov.occupiedBeds} / ${ov.vacantBeds}`,
              },
              { label: 'Occupancy Percentage', value: `${ov.occupancyPercentage}%` },
              { label: 'Active Tenants', value: String(ov.totalActiveTenants) },
              {
                label: 'Collected Revenue (Net)',
                value: ov.collectedRevenue ? `INR ${ov.collectedRevenue}` : 'Restricted',
              },
              {
                label: 'Pending Rent',
                value: ov.pendingRent ? `INR ${ov.pendingRent}` : 'Restricted',
              },
              {
                label: 'Total Expenses',
                value: ov.totalExpenses ? `INR ${ov.totalExpenses}` : 'Restricted',
              },
              {
                label: 'Net Operating Profit',
                value: ov.netProfit ? `INR ${ov.netProfit}` : 'Restricted',
              },
            ],
            columns: [{ header: 'Metric' }, { header: 'Value' }],
            rows: [
              ['Total Properties', ov.totalProperties],
              ['Total Rooms', ov.totalRooms],
              ['Total Beds', ov.totalBeds],
              ['Occupied Beds', ov.occupiedBeds],
              ['Vacant Beds', ov.vacantBeds],
              ['Occupancy %', `${ov.occupancyPercentage}%`],
              ['Active Tenants', ov.totalActiveTenants],
              ['Collected Revenue', ov.collectedRevenue ?? 'Restricted'],
              ['Pending Rent', ov.pendingRent ?? 'Restricted'],
              ['Total Expenses', ov.totalExpenses ?? 'Restricted'],
              ['Net Operating Profit', ov.netProfit ?? 'Restricted'],
            ],
          };
        }

        await writeAuditLog(tx, {
          actorUserId,
          organizationId,
          action: 'REPORT_EXPORTED',
          targetType: 'bi_report',
          metadata: {
            reportType,
            format,
            propertyId: input.propertyId ?? null,
            fromDate: window.fromDate,
            toDate: window.toDate,
          },
          ipAddress: meta.ipAddress,
        });

        const baseName = `roomorah-${reportType}-${window.fromDate}-to-${window.toDate}`;
        if (format === 'xlsx') {
          return {
            buffer: buildBiXlsx(table),
            mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
            filename: `${baseName}.xlsx`,
          };
        }
        if (format === 'csv') {
          return {
            buffer: Buffer.from(buildBiCsv(table), 'utf8'),
            mimeType: 'text/csv; charset=utf-8',
            filename: `${baseName}.csv`,
          };
        }
        return {
          buffer: buildBiPdf(table),
          mimeType: 'application/pdf',
          filename: `${baseName}.pdf`,
        };
      },
    );
  }
}
