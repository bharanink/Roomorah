import {
  ALL_PERMISSION_KEYS,
  type AccountingSummaryReportData,
  type AuthSessionData,
  type CashFlowAccountData,
  type CashFlowReportData,
  type DashboardFinancialSummary,
  type ExpenseApprovalRuleData,
  type ExpenseCategoryData,
  type ExpenseData,
  type ExpenseDetailData,
  type MaintenanceRequestData,
  type OtherIncomeData,
  type ProfitLossReportData,
  type PropertyData,
  type RecurringExpenseData,
  type StaffSalaryExpenseData,
  type VendorData,
} from '@roomorah/shared-types';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AppProviders, AppRoutes } from './App';
import { FinancialOverviewCard } from './components/dashboard/FinancialOverviewCard';

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(
    JSON.stringify({
      success: status < 400,
      ...(status < 400 ? { data } : { error: data }),
      meta: {
        requestId: 'web-phase10-test',
        timestamp: new Date().toISOString(),
        version: '0.1.0',
      },
    }),
    { status, headers: { 'Content-Type': 'application/json' } },
  );
}

const orgId = '00000000-0000-0000-0000-000000000101';
const propId = '00000000-0000-0000-0000-000000000601';
const catId = '00000000-0000-0000-0000-000000001101';
const vendorId = '00000000-0000-0000-0000-000000001201';
const expenseId = '00000000-0000-0000-0000-000000001301';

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
  propertyName: 'Velachery Block A',
  propertyCode: 'VEL01',
  propertyType: 'pg_accommodation',
  description: null,
  contactPerson: 'Suresh',
  contactPhone: '+919840099999',
  email: null,
  addressLine1: '10 Bypass Road',
  addressLine2: null,
  city: 'Chennai',
  district: 'Chennai',
  state: 'Tamil Nadu',
  postalCode: '600042',
  country: 'India',
  accommodationType: 'co_ed',
  status: 'active',
  createdAt: '2026-12-12T00:00:00.000Z',
  updatedAt: '2026-12-12T00:00:00.000Z',
};

const sampleCat: ExpenseCategoryData = {
  id: catId,
  organizationId: null,
  parentCategoryId: null,
  parentCategoryName: null,
  categoryKey: 'electricity',
  displayName: 'Electricity',
  description: 'EB Utility Bills',
  expenseDomain: 'utility',
  isSystem: true,
  isActive: true,
  allowedRoleNames: [],
  createdAt: '2026-12-12T00:00:00.000Z',
  updatedAt: '2026-12-12T00:00:00.000Z',
};

const sampleVendor: VendorData = {
  id: vendorId,
  organizationId: orgId,
  vendorCode: 'VND-202612-0001',
  vendorName: 'TANGEDCO Adyar EB',
  businessName: 'TANGEDCO',
  contactPerson: 'Senthil',
  phoneNumber: '+919444012345',
  email: 'eb@tangedco.in',
  address: null,
  gstin: '33AAACT1234A1Z5',
  vendorCategory: 'utility',
  paymentDetails: null,
  paymentDetailsMasked: true,
  notes: null,
  status: 'active',
  totalBilled: '5000.00',
  totalPaid: '3000.00',
  outstandingPayable: '2000.00',
  expenseCount: 1,
  createdAt: '2026-12-12T00:00:00.000Z',
  updatedAt: '2026-12-12T00:00:00.000Z',
};

const sampleExpense: ExpenseData = {
  id: expenseId,
  organizationId: orgId,
  propertyId: propId,
  propertyName: 'Velachery Block A',
  categoryId: catId,
  categoryKey: 'electricity',
  categoryName: 'Electricity',
  subcategoryId: null,
  subcategoryName: null,
  vendorId,
  vendorName: 'TANGEDCO Adyar EB',
  expenseCode: 'EXP-202612-0001',
  recurringExpenseId: null,
  title: 'EB Commercial Power Bill',
  description: 'December EB meter reading',
  expenseType: 'utility',
  currency: 'INR',
  amount: '5000.00',
  paidAmount: '0.00',
  balanceDue: '5000.00',
  paymentMethod: null,
  expenseDate: '2026-12-12',
  dueDate: '2026-12-20',
  status: 'pending_approval',
  approvalStage: 'pending_l1',
  referenceNumber: 'EB-INV-8899',
  billingPeriodKey: '2026-12',
  utilityProvider: 'TANGEDCO',
  utilityMeterId: null,
  notes: null,
  isArchived: false,
  createdByUserId: '00000000-0000-0000-0000-000000000099',
  createdByName: 'Warden Ravi',
  approvedByName: null,
  approvedAt: null,
  rejectedByName: null,
  rejectedAt: null,
  rejectionReason: null,
  createdAt: '2026-12-12T00:00:00.000Z',
  updatedAt: '2026-12-12T00:00:00.000Z',
};

const sampleRule: ExpenseApprovalRuleData = {
  id: '00000000-0000-0000-0000-000000001401',
  organizationId: orgId,
  propertyId: null,
  ruleName: 'PG Standard Policy',
  singleLevelMaxAmount: '5000.00',
  multiLevelThresholdAmount: '15000.00',
  enforceSegregationOfDuties: true,
  managerApprovalEnabled: true,
  isActive: true,
  updatedAt: '2026-12-12T00:00:00.000Z',
};

const sampleSummary: AccountingSummaryReportData = {
  currency: 'INR',
  fromDate: '2026-12-01',
  toDate: '2026-12-12',
  totalExpensesApproved: '12500.00',
  thisMonthExpenses: '12500.00',
  totalExpensesPaid: '9500.00',
  totalExpensesPayable: '3000.00',
  pendingApprovalCount: 1,
  overdueExpensesCount: 0,
  operatingExpensesTotal: '4500.00',
  utilityExpensesTotal: '5000.00',
  maintenanceExpensesTotal: '3000.00',
  salaryExpensesTotal: '0.00',
  assetExpensesTotal: '0.00',
  rentBilledTotal: '24000.00',
  rentCollectedNetTotal: '20000.00',
  lateFeesCollectedRef: '0.00',
  utilityRecoveriesBilled: '1200.00',
  otherIncomeTotal: '1500.00',
  refundsTotal: '0.00',
  netCashOperatingBalance: '12000.00',
  byCategory: [
    {
      categoryId: catId,
      categoryKey: 'electricity',
      categoryName: 'Electricity',
      totalAmount: '5000.00',
      paidAmount: '3000.00',
      count: 1,
    },
  ],
  monthlyTrend: [
    {
      monthKey: '2026-12',
      cashInflows: '21500.00',
      expenseOutflows: '9500.00',
      approvedExpenses: '12500.00',
      netCashMovement: '12000.00',
    },
  ],
};

describe('Phase 10 Web UI: Expenses Hub, Add Expense, Vendors, Maintenance, Salaries, P&L & Cash Flow Reports, Expense Detail & Live Dashboard Integration', () => {
  function mockFetch() {
    let items: ExpenseData[] = [sampleExpense];
    let currentDetail: ExpenseDetailData = {
      ...sampleExpense,
      approvals: [],
      payments: [],
      attachments: [],
      auditHistory: [
        {
          id: 'aud-1',
          organizationId: orgId,
          expenseId,
          entityType: 'expense',
          entityId: expenseId,
          action: 'EXPENSE_CREATED',
          actorName: 'Warden Ravi',
          previousState: {},
          newState: { amount: '5000.00' },
          createdAt: '2026-12-12T00:00:00.000Z',
        },
      ],
    };

    const pnl: ProfitLossReportData = {
      currency: 'INR',
      fromDate: '2026-12-01',
      toDate: '2026-12-12',
      methodologyNote: 'Transparent Accrual vs Cash P&L',
      accrualBasis: {
        rentRevenueBilled: '24000.00',
        otherIncomeConfirmed: '1500.00',
        totalAccrualRevenue: '25500.00',
        operatingExpensesApproved: '4500.00',
        utilityExpensesApproved: '5000.00',
        maintenanceExpensesApproved: '3000.00',
        salaryExpensesApproved: '0.00',
        assetExpensesApproved: '0.00',
        totalApprovedExpenses: '12500.00',
        accrualOperatingSurplusDeficit: '13000.00',
      },
      cashBasis: {
        rentCollectionsGross: '20000.00',
        refundsDeducted: '0.00',
        rentCollectionsNet: '20000.00',
        otherIncomeReceived: '1500.00',
        totalCashInflows: '21500.00',
        expensePaymentsMade: '9500.00',
        netCashFlow: '12000.00',
      },
      byProperty: [],
    };

    const cashFlow: CashFlowReportData = {
      currency: 'INR',
      fromDate: '2026-12-01',
      toDate: '2026-12-12',
      openingBalanceConfigured: true,
      openingCashBalance: '50000.00',
      openingBalanceDate: '2026-12-01',
      moneyReceivedRentNet: '20000.00',
      moneyReceivedOtherIncome: '1500.00',
      totalMoneyReceived: '21500.00',
      refundsOutflow: '0.00',
      moneySpentExpenses: '9500.00',
      netCashMovement: '12000.00',
      closingCashBalance: '62000.00',
      dailyBuckets: [],
    };

    return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url.includes('/api/v1/auth/me')) return jsonResponse(ownerSession);
      if (url.includes('/api/v1/dashboard/notifications')) {
        return jsonResponse({ items: [], unreadCount: 0 });
      }
      if (url.includes('/api/v1/properties')) {
        return jsonResponse({
          properties: [sampleProp],
          total: 1,
          page: 1,
          limit: 50,
          totalPages: 1,
        });
      }
      if (url.includes('/api/v1/expense-categories')) {
        return jsonResponse({ categories: [sampleCat] });
      }
      if (url.includes('/api/v1/vendors')) {
        return jsonResponse({ vendors: [sampleVendor] });
      }
      if (url.includes('/api/v1/expenses/approval-rules')) {
        return jsonResponse({ rule: sampleRule });
      }
      if (url.includes(`/api/v1/expenses/${expenseId}/approve`) && method === 'POST') {
        currentDetail = { ...currentDetail, status: 'approved', approvalStage: 'approved' };
        return jsonResponse({ expense: currentDetail });
      }
      if (url.includes(`/api/v1/expenses/${expenseId}`) && method === 'GET') {
        return jsonResponse({ expense: currentDetail });
      }
      if (url.includes('/api/v1/expenses') && method === 'POST') {
        const created: ExpenseDetailData = {
          ...currentDetail,
          id: '00000000-0000-0000-0000-000000001302',
          expenseCode: 'EXP-202612-0002',
          title: 'RO Water Filter Service',
        };
        items = [created, ...items];
        return jsonResponse({ expense: created }, 201);
      }
      if (url.includes('/api/v1/expenses')) {
        return jsonResponse({ items, page: 1, limit: 15, total: items.length, totalPages: 1 });
      }
      if (url.includes('/api/v1/recurring-expenses')) {
        return jsonResponse({ recurringExpenses: [] as RecurringExpenseData[] });
      }
      if (url.includes('/api/v1/maintenance')) {
        return jsonResponse({ requests: [] as MaintenanceRequestData[] });
      }
      if (url.includes('/api/v1/salary-expenses')) {
        return jsonResponse({ salaries: [] as StaffSalaryExpenseData[] });
      }
      if (url.includes('/api/v1/accounting/reports/summary')) {
        return jsonResponse(sampleSummary);
      }
      if (url.includes('/api/v1/accounting/reports/profit-loss')) {
        return jsonResponse(pnl);
      }
      if (url.includes('/api/v1/accounting/reports/cash-flow')) {
        return jsonResponse(cashFlow);
      }
      if (url.includes('/api/v1/accounting/cash-flow/account')) {
        return jsonResponse({ account: null as CashFlowAccountData | null });
      }
      if (url.includes('/api/v1/accounting/other-income')) {
        return jsonResponse({ records: [] as OtherIncomeData[] });
      }
      return jsonResponse({});
    });
  }

  it('renders Expenses Hub Overview, switches tabs (Vendors with RBAC mask, P&L & Cash Flow Reports), creates an expense, and approves on Expense Detail', async () => {
    const fetchSpy = mockFetch();
    const user = userEvent.setup();

    const hub = render(
      <MemoryRouter initialEntries={['/app/expenses']}>
        <AppProviders>
          <AppRoutes />
        </AppProviders>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getAllByText('Expenses & Accounting').length).toBeGreaterThan(0);
      expect(screen.getByText('Approved Expenses')).toBeTruthy();
      expect(screen.getByText('Net Operating Cash Flow')).toBeTruthy();
    });

    // Switch to Add Expense and create one
    await user.click(screen.getByRole('button', { name: 'Add Expense' }));
    await user.type(screen.getByLabelText(/Expense Title/i), 'RO Water Filter Service');
    await user.type(screen.getByLabelText(/Amount \(INR\)/i), '1250.00');
    await user.click(screen.getByRole('button', { name: 'Save Expense' }));

    await waitFor(() => {
      expect(screen.getAllByText('EXP-202612-0002').length).toBeGreaterThan(0);
    });

    // Switch to Vendors and check masked payment notice
    await user.click(screen.getByRole('button', { name: 'Vendors' }));
    await waitFor(() => {
      expect(screen.getByText('TANGEDCO Adyar EB')).toBeTruthy();
      expect(screen.getByText(/Restricted bank \/ UPI payment details protected/i)).toBeTruthy();
    });

    // Switch to Reports and verify Accrual vs Cash P&L + Cash Flow Opening/Closing Balances
    await user.click(screen.getByRole('button', { name: /P&L & Cash Flow/i }));
    await waitFor(() => {
      expect(screen.getByText('Accrual-Basis Operating Summary')).toBeTruthy();
      expect(screen.getByText('Cash Flow Statement')).toBeTruthy();
    });

    hub.unmount();

    // Render Expense Detail page & test Approve action
    render(
      <MemoryRouter initialEntries={[`/app/expenses/${expenseId}`]}>
        <AppProviders>
          <AppRoutes />
        </AppProviders>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('EXP-202612-0001')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Approve' })).toBeTruthy();
    });

    await user.click(screen.getByRole('button', { name: 'Approve' }));
    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining(`/api/v1/expenses/${expenseId}/approve`),
        expect.objectContaining({ method: 'POST' }),
      );
    });

    fetchSpy.mockRestore();
  });

  it('renders live Monthly Expenses and Net Operating Cash on FinancialOverviewCard when Phase 10 is active', async () => {
    const liveFinancial: DashboardFinancialSummary = {
      permitted: true,
      currency: 'INR',
      billingFrequency: 'monthly',
      rentDueDay: 5,
      gracePeriodDays: 3,
      lateFeeType: 'none',
      lateFeeValue: '0.00',
      defaultSecurityDeposit: '10000.00',
      rentModuleAvailable: true,
      expenseModuleAvailable: true,
      expectedMonthlyRent: '24000.00',
      totalCollectedRent: '20000.00',
      outstandingRent: '4000.00',
      partialPayments: '0.00',
      overdueRent: '0.00',
      collectionPercentage: '83.3',
      monthlyExpenseTotal: '12500.00',
      netOperatingBalance: '7500.00',
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse(ownerSession));

    render(
      <MemoryRouter initialEntries={['/app']}>
        <AppProviders>
          <FinancialOverviewCard summary={liveFinancial} />
        </AppProviders>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Monthly Expenses')).toBeTruthy();
      expect(screen.getByText('Net Operating Balance')).toBeTruthy();
      expect(screen.getByText(/12,500/)).toBeTruthy();
      expect(screen.queryByText(/Available after Phase 10/i)).toBeNull();
    });
    fetchSpy.mockRestore();
  });
});
