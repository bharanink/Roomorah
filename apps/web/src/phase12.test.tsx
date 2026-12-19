import {
  ALL_PERMISSION_KEYS,
  type AuthSessionData,
  type BiBusinessOverviewData,
  type BiExpenseAnalyticsData,
  type BiFinancialReportsData,
  type BiOccupancyAnalyticsData,
  type BiPaymentAnalyticsData,
  type BiRevenueAnalyticsData,
  type BiStaffReportsData,
  type BiTenantReportsData,
  type PropertyData,
} from '@roomorah/shared-types';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AppProviders, AppRoutes } from './App';

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(
    JSON.stringify({
      success: status < 400,
      ...(status < 400 ? { data } : { error: data }),
      meta: {
        requestId: 'web-phase12-test',
        timestamp: new Date().toISOString(),
        version: '0.1.0',
      },
    }),
    { status, headers: { 'Content-Type': 'application/json' } },
  );
}

const orgId = '00000000-0000-0000-0000-000000000101';
const propId = '00000000-0000-0000-0000-000000000601';

const ownerSession: AuthSessionData = {
  user: {
    id: '00000000-0000-0000-0000-000000000001',
    fullName: 'Karthik Owner',
    email: 'karthik@roomorah.in',
    phoneNumber: '+919840012345',
    status: 'active',
    emailVerifiedAt: '2026-12-12T00:00:00.000Z',
    preferredLanguage: 'en',
    preferredTheme: 'light',
    createdAt: '2026-12-12T00:00:00.000Z',
    lastLoginAt: '2026-12-12T00:00:00.000Z',
  },
  organizations: [
    {
      id: orgId,
      name: 'Velachery Stay PG',
      slug: 'velachery-stay-pg',
      businessType: 'pg',
      ownerId: '00000000-0000-0000-0000-000000000001',
      status: 'active',
      createdAt: '2026-12-12T00:00:00.000Z',
      roleName: 'BUSINESS_OWNER',
      roleDisplayName: 'Business Owner',
      membershipId: '00000000-0000-0000-0000-000000000201',
    },
  ],
  activeWorkspace: {
    organization: {
      id: orgId,
      name: 'Velachery Stay PG',
      slug: 'velachery-stay-pg',
      businessType: 'pg',
      ownerId: '00000000-0000-0000-0000-000000000001',
      status: 'active',
      createdAt: '2026-12-12T00:00:00.000Z',
      roleName: 'BUSINESS_OWNER',
      roleDisplayName: 'Business Owner',
      membershipId: '00000000-0000-0000-0000-000000000201',
    },
    role: {
      id: 'role-owner',
      name: 'BUSINESS_OWNER',
      displayName: 'Business Owner',
      isSystemRole: true,
    },
    permissions: ALL_PERMISSION_KEYS,
  },
};

const sampleProp: PropertyData = {
  id: propId,
  organizationId: orgId,
  propertyName: 'Velachery Flagship PG',
  propertyCode: 'VEL01',
  propertyType: 'pg_accommodation',
  description: null,
  contactPerson: 'Karthik',
  contactPhone: '+919840012345',
  email: null,
  addressLine1: '18 Bypass Rd',
  addressLine2: null,
  city: 'Chennai',
  district: 'Chennai',
  state: 'Tamil Nadu',
  postalCode: '600042',
  country: 'India',
  accommodationType: 'male',
  status: 'active',
  createdAt: '2026-12-12T00:00:00.000Z',
  updatedAt: '2026-12-12T00:00:00.000Z',
};

const sampleOverview: BiBusinessOverviewData = {
  currency: 'INR',
  preset: 'this_month',
  fromDate: '2026-12-01',
  toDate: '2026-12-31',
  propertyId: null,
  financialPermitted: true,
  occupancyPermitted: true,
  tenantsPermitted: true,
  staffPermitted: true,
  totalProperties: 2,
  totalRooms: 6,
  totalBeds: 12,
  occupiedBeds: 9,
  vacantBeds: 2,
  reservedBeds: 1,
  occupancyPercentage: '75.0',
  totalActiveTenants: 9,
  monthlyRevenue: '84000.00',
  collectedRevenue: '84000.00',
  accruedIncome: '96000.00',
  pendingRent: '12000.00',
  totalExpenses: '32000.00',
  paidExpenses: '28000.00',
  netProfit: '64000.00',
  netCashBalance: '56000.00',
};

const sampleRevenue: BiRevenueAnalyticsData = {
  currency: 'INR',
  fromDate: '2026-12-01',
  toDate: '2026-12-31',
  granularity: 'monthly',
  totalCollectedNet: '84000.00',
  totalBilledAccrued: '96000.00',
  totalOtherIncome: '2500.00',
  previousPeriodFromDate: '2026-11-01',
  previousPeriodToDate: '2026-11-30',
  previousPeriodCollectedNet: '70000.00',
  periodChangeAmount: '14000.00',
  periodChangePercentage: '20.0',
  trend: [
    {
      periodKey: '2026-12',
      label: '2026-12',
      collectedNet: '84000.00',
      billedAccrued: '96000.00',
      expensesPaid: '28000.00',
      refundsTotal: '1000.00',
    },
  ],
  byProperty: [
    {
      propertyId: propId,
      propertyName: 'Velachery Flagship PG',
      propertyCode: 'VEL01',
      collectedNet: '84000.00',
      billedAccrued: '96000.00',
      sharePercentage: '100.0',
    },
  ],
  byPaymentMethod: [
    { method: 'upi', collectedAmount: '64000.00', transactionCount: 7, percentage: '76.2' },
    { method: 'cash', collectedAmount: '20000.00', transactionCount: 2, percentage: '23.8' },
  ],
};

const sampleOccupancy: BiOccupancyAnalyticsData = {
  fromDate: '2026-12-01',
  toDate: '2026-12-31',
  totalRooms: 6,
  totalAvailableBeds: 2,
  totalBeds: 12,
  occupiedBeds: 9,
  vacantBeds: 2,
  reservedBeds: 1,
  maintenanceBeds: 0,
  inactiveBeds: 0,
  occupancyPercentage: '75.0',
  byProperty: [
    {
      propertyId: propId,
      propertyName: 'Velachery Flagship PG',
      propertyCode: 'VEL01',
      city: 'Chennai',
      totalRooms: 6,
      activeRooms: 6,
      totalBeds: 12,
      availableBeds: 2,
      occupiedBeds: 9,
      vacantBeds: 2,
      reservedBeds: 1,
      maintenanceBeds: 0,
      inactiveBeds: 0,
      occupancyPercentage: '75.0',
    },
  ],
  byRoom: [
    {
      roomId: 'room-101',
      propertyId: propId,
      propertyName: 'Velachery Flagship PG',
      buildingName: 'Block A',
      floorName: 'Floor 1',
      roomNumber: '101',
      roomType: 'double',
      maxCapacity: 2,
      totalBeds: 2,
      occupiedBeds: 2,
      vacantBeds: 0,
      reservedBeds: 0,
      maintenanceBeds: 0,
      occupancyPercentage: '100.0',
    },
  ],
  historicalTrends: [],
  page: 1,
  limit: 15,
  total: 1,
  totalPages: 1,
};

const samplePayments: BiPaymentAnalyticsData = {
  currency: 'INR',
  fromDate: '2026-12-01',
  toDate: '2026-12-31',
  totalCollected: '84000.00',
  pendingPaymentsAmount: '12000.00',
  overduePaymentsAmount: '4000.00',
  partialPaymentsAmount: '5000.00',
  advancePaymentsAmount: '2000.00',
  refundsTotal: '1000.00',
  collectionPercentage: '87.5',
  statusBreakdown: [{ status: 'successful', amount: '84000.00', count: 9 }],
  byProperty: [],
  tenantReports: [],
  page: 1,
  limit: 15,
  total: 0,
  totalPages: 1,
};

const sampleExpenses: BiExpenseAnalyticsData = {
  currency: 'INR',
  fromDate: '2026-12-01',
  toDate: '2026-12-31',
  totalExpensesApproved: '32000.00',
  totalExpensesPaid: '28000.00',
  totalExpensesPayable: '4000.00',
  electricityExpenses: '8500.00',
  waterExpenses: '2500.00',
  maintenanceExpenses: '5000.00',
  foodExpenses: '12000.00',
  staffExpenses: '4000.00',
  otherExpenses: '0.00',
  byCategory: [],
  byProperty: [],
  monthlyTrend: [],
};

const sampleFinancial: BiFinancialReportsData = {
  currency: 'INR',
  fromDate: '2026-12-01',
  toDate: '2026-12-31',
  incomeSummary: {
    collectedRentNet: '81500.00',
    otherIncomeConfirmed: '2500.00',
    totalCollectedIncome: '84000.00',
    accruedRentBilled: '93500.00',
    totalAccruedIncome: '96000.00',
    pendingOutstandingRent: '12000.00',
  },
  expenseSummary: {
    approvedExpensesTotal: '32000.00',
    paidExpensesCash: '28000.00',
    unpaidExpensesPayable: '4000.00',
  },
  netOperatingIncome: '64000.00',
  cashOperatingSurplus: '56000.00',
  methodologyNote: 'Pending payments excluded from cash basis.',
  monthlySummaries: [],
  propertyProfitability: [
    {
      propertyId: propId,
      propertyName: 'Velachery Flagship PG',
      propertyCode: 'VEL01',
      collectedRevenue: '84000.00',
      accruedIncome: '96000.00',
      approvedExpenses: '32000.00',
      paidExpenses: '28000.00',
      netOperatingIncome: '64000.00',
      outstandingRent: '12000.00',
    },
  ],
  outstandingRentItems: [],
  page: 1,
  limit: 15,
  total: 0,
  totalPages: 1,
};

const sampleTenants: BiTenantReportsData = {
  currency: 'INR',
  fromDate: '2026-12-01',
  toDate: '2026-12-31',
  totalTenants: 10,
  activeTenants: 9,
  inactiveTenants: 1,
  pendingTenants: 0,
  newRegistrationsCount: 3,
  checkInsCount: 3,
  checkOutsCount: 1,
  totalOutstandingBalance: '12000.00',
  byProperty: [],
  tenants: [],
  checkInOutHistory: [],
  page: 1,
  limit: 15,
  total: 0,
  totalPages: 1,
};

const sampleStaff: BiStaffReportsData = {
  currency: 'INR',
  fromDate: '2026-12-01',
  toDate: '2026-12-31',
  payrollPermitted: true,
  totalEmployees: 4,
  activeEmployees: 4,
  onLeaveEmployees: 0,
  attendanceSummary: {
    totalRecords: 20,
    present: 18,
    absent: 1,
    halfDay: 1,
    late: 0,
    onLeave: 0,
  },
  monthlyAttendanceTrend: [],
  leaveSummary: {
    totalRequests: 2,
    approved: 1,
    pending: 1,
    rejected: 0,
    totalApprovedDays: '1.0',
  },
  payrollSummary: {
    totalPayrolls: 4,
    grossEarningsTotal: '60000.00',
    netPayableTotal: '58000.00',
    paidTotal: '58000.00',
    pendingTotal: '0.00',
  },
  salaryPaymentSummary: {
    paymentsCount: 4,
    totalDisbursed: '58000.00',
  },
  byProperty: [],
  employees: [],
  page: 1,
  limit: 15,
  total: 0,
  totalPages: 1,
};

describe('Phase 12 Web BI Reports Hub', () => {
  it('renders live BI overview charts & KPIs, switches across BI tabs, triggers CSV export, and enforces RBAC tab visibility', async () => {
    const user = userEvent.setup();
    const createObjectUrlSpy = vi.fn(() => 'blob:roomorah-csv');
    const revokeObjectUrlSpy = vi.fn();
    Object.defineProperty(URL, 'createObjectURL', { value: createObjectUrlSpy, writable: true });
    Object.defineProperty(URL, 'revokeObjectURL', { value: revokeObjectUrlSpy, writable: true });

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/v1/auth/me')) return jsonResponse(ownerSession);
      if (url.includes('/api/v1/properties')) return jsonResponse({ properties: [sampleProp] });
      if (url.includes('/api/v1/reports/overview'))
        return jsonResponse({ overview: sampleOverview });
      if (url.includes('/api/v1/reports/revenue')) return jsonResponse({ revenue: sampleRevenue });
      if (url.includes('/api/v1/reports/payments'))
        return jsonResponse({ payments: samplePayments });
      if (url.includes('/api/v1/reports/occupancy'))
        return jsonResponse({ occupancy: sampleOccupancy });
      if (url.includes('/api/v1/reports/expenses'))
        return jsonResponse({ expenses: sampleExpenses });
      if (url.includes('/api/v1/reports/financial'))
        return jsonResponse({ financial: sampleFinancial });
      if (url.includes('/api/v1/reports/tenants')) return jsonResponse({ tenants: sampleTenants });
      if (url.includes('/api/v1/reports/staff')) return jsonResponse({ staff: sampleStaff });
      if (url.includes('/api/v1/reports/export')) {
        return new Response('Metric,Value\nTotal Beds,12', {
          status: 200,
          headers: { 'Content-Type': 'text/csv; charset=utf-8' },
        });
      }
      return jsonResponse({});
    });

    const view = render(
      <MemoryRouter initialEntries={['/app/reports']}>
        <AppProviders>
          <AppRoutes />
        </AppProviders>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('reports-hub-page')).toBeTruthy();
      expect(screen.getByTestId('bi-revenue-line-chart')).toBeTruthy();
      expect(screen.getByTestId('bi-occupancy-donut')).toBeTruthy();
      expect(screen.getAllByText('75.0%').length).toBeGreaterThanOrEqual(1);
    });

    // Switch to Revenue Analytics tab & trigger granularity filter
    await user.click(screen.getByTestId('bi-tab-revenue'));
    await waitFor(() => {
      expect(screen.getByTestId('bi-revenue-section')).toBeTruthy();
      expect(screen.getAllByText('Velachery Flagship PG (VEL01)').length).toBeGreaterThanOrEqual(2);
    });

    // Switch to Financial Reports tab
    await user.click(screen.getByTestId('bi-tab-financial'));
    await waitFor(() => {
      expect(screen.getByTestId('bi-financial-section')).toBeTruthy();
      expect(screen.getByText('Net Operating Income (Accrual)')).toBeTruthy();
    });

    // Export CSV calls backend /api/v1/reports/export
    await user.click(screen.getByTestId('bi-export-csv-btn'));
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/reports/export?reportType=financial&format=csv'),
        expect.objectContaining({ credentials: 'include' }),
      );
    });
    view.unmount();

    // Non-financial Warden permissions: financial tabs hidden, redaction notice visible
    fetchSpy.mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/v1/auth/me')) {
        return jsonResponse({
          ...ownerSession,
          activeWorkspace: {
            ...ownerSession.activeWorkspace!,
            role: { id: 'role-war', name: 'WARDEN', displayName: 'Warden', isSystemRole: true },
            permissions: ['reports.view', 'reports.occupancy.view', 'reports.tenants.view'],
          },
        });
      }
      if (url.includes('/api/v1/properties')) return jsonResponse({ properties: [sampleProp] });
      if (url.includes('/api/v1/reports/overview')) {
        return jsonResponse({
          overview: {
            ...sampleOverview,
            financialPermitted: false,
            collectedRevenue: null,
            accruedIncome: null,
            pendingRent: null,
            totalExpenses: null,
            paidExpenses: null,
            netProfit: null,
            netCashBalance: null,
          },
        });
      }
      if (url.includes('/api/v1/reports/occupancy'))
        return jsonResponse({ occupancy: sampleOccupancy });
      return jsonResponse({});
    });

    render(
      <MemoryRouter initialEntries={['/app/reports']}>
        <AppProviders>
          <AppRoutes />
        </AppProviders>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getAllByText('Financial & profitability metrics are protected by RBAC.').length,
      ).toBeGreaterThanOrEqual(1);
      expect(screen.queryByTestId('bi-tab-financial')).toBeNull();
      expect(screen.queryByTestId('bi-export-csv-btn')).toBeNull();
    });

    fetchSpy.mockRestore();
  });
});
