import {
  ALL_PERMISSION_KEYS,
  type AdditionalChargeData,
  type AuthSessionData,
  type BedAllocationData,
  type BillingReportsSummaryData,
  type InvoiceDetailData,
  type LateFeeRecordData,
  type PropertyData,
  type RentSettingData,
  type RoomData,
  type TenantBillingLedgerPayload,
  type TenantData,
  type UtilityMeterData,
  type UtilityReadingData,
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
      meta: { requestId: 'web-phase8-test', timestamp: new Date().toISOString(), version: '0.1.0' },
    }),
    { status, headers: { 'Content-Type': 'application/json' } },
  );
}

const orgId = '00000000-0000-0000-0000-000000000101';
const propId = '00000000-0000-0000-0000-000000000601';
const tenantId = '00000000-0000-0000-0000-000000002001';
const allocId = '00000000-0000-0000-0000-000000004001';
const invoiceId = '00000000-0000-0000-0000-000000007001';

const ownerSession: AuthSessionData = {
  user: {
    id: '00000000-0000-0000-0000-000000000001',
    fullName: 'Arjun Subramanian',
    email: 'arjun@roomorah.in',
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
      name: 'MetroStay PG',
      slug: 'metrostay-pg',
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
      name: 'MetroStay PG',
      slug: 'metrostay-pg',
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

const sampleProperty: PropertyData = {
  id: propId,
  organizationId: orgId,
  propertyName: 'MetroStay Velachery',
  propertyCode: 'MSV01',
  propertyType: 'pg_accommodation',
  description: 'Premium PG',
  contactPerson: 'Arjun',
  contactPhone: '+919840012345',
  email: 'velachery@roomorah.in',
  addressLine1: '100 Feet Road',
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

const sampleInvoice: InvoiceDetailData = {
  id: invoiceId,
  organizationId: orgId,
  propertyId: propId,
  tenantId,
  allocationId: allocId,
  billingCycleId: null,
  invoiceNumber: 'INV-202612-0001',
  billingPeriodKey: '2026-12',
  currency: 'INR',
  organizationNameSnapshot: 'MetroStay PG',
  propertyNameSnapshot: 'MetroStay Velachery',
  propertyAddressSnapshot: '100 Feet Road, Chennai, Tamil Nadu',
  tenantCodeSnapshot: 'TEN-2026-0001',
  tenantNameSnapshot: 'Karthik Sundaram',
  roomNumberSnapshot: '101',
  bedLabelSnapshot: 'Bed A',
  periodStart: '2026-12-01',
  periodEnd: '2026-12-31',
  invoiceDate: '2026-12-01',
  dueDate: '2026-12-05',
  baseMonthlyRent: '9000.00',
  proratedRent: '9000.00',
  additionalChargesTotal: '500.00',
  discountTotal: '0.00',
  lateFeeTotal: '0.00',
  adjustmentsTotal: '0.00',
  taxRatePercent: '0.00',
  taxLabel: null,
  taxAmount: '0.00',
  totalAmount: '9500.00',
  amountPaid: '0.00',
  balanceDue: '9500.00',
  previousOutstandingReference: '0.00',
  prorationDetails: {
    isProrated: false,
    method: 'actual_days',
    totalDaysInPeriod: 31,
    eligibleDays: 31,
    segments: [],
  },
  status: 'draft',
  notes: null,
  cancellationReason: null,
  issuedAt: null,
  cancelledAt: null,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
  items: [
    {
      id: 'item-1',
      itemType: 'rent',
      description: 'Monthly Rent (2026-12) — Room 101 Bed A',
      quantity: '1.00',
      unitPrice: '9000.00',
      amount: '9000.00',
      referenceId: allocId,
      createdAt: '2026-12-01T00:00:00.000Z',
    },
  ],
  adjustments: [],
  lateFees: [],
};

const sampleSummary: BillingReportsSummaryData = {
  currency: 'INR',
  currentPeriodKey: '2026-12',
  totalInvoices: 1,
  draftInvoicesCount: 1,
  issuedInvoicesCount: 0,
  overdueInvoicesCount: 0,
  totalRentBilled: '9500.00',
  currentMonthBilled: '9500.00',
  totalOutstanding: '9500.00',
  overdueAmount: '0.00',
  paidAmount: '0.00',
  lateFeesTotal: '0.00',
  additionalChargesTotal: '500.00',
  upcomingDueCount: 1,
  byProperty: [
    {
      propertyId: propId,
      propertyName: 'MetroStay Velachery',
      totalBilled: '9500.00',
      outstandingAmount: '9500.00',
      overdueAmount: '0.00',
      invoiceCount: 1,
    },
  ],
  chargeBreakdown: [{ categoryKey: 'food', totalAmount: '500.00' }],
  monthlyTrend: [
    {
      billingPeriodKey: '2026-12',
      totalBilled: '9500.00',
      outstandingAmount: '9500.00',
      overdueAmount: '0.00',
      additionalChargesTotal: '500.00',
      lateFeesTotal: '0.00',
      invoiceCount: 1,
    },
  ],
};

describe('Phase 8 Web UI: Rent Dashboard, Invoices, Charges/Utilities & Config', () => {
  it('renders Rent Dashboard, Invoice Directory, Invoice Detail actions, Charges/Utilities & Config cleanly', async () => {
    let currentInvoice = { ...sampleInvoice };

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = init?.method ?? 'GET';

      if (url.includes('/api/v1/auth/me')) {
        return jsonResponse(ownerSession);
      }
      if (url.includes('/api/v1/dashboard/notifications')) {
        return jsonResponse({ items: [], unreadCount: 0 });
      }
      if (url.includes('/api/v1/properties')) {
        return jsonResponse({ properties: [sampleProperty] });
      }
      if (url.includes('/api/v1/rooms')) {
        return jsonResponse({
          items: [] as RoomData[],
          page: 1,
          limit: 100,
          total: 0,
          totalPages: 1,
        });
      }
      if (url.includes('/api/v1/tenants/') && url.endsWith('/ledger')) {
        const ledger: TenantBillingLedgerPayload = {
          summary: {
            tenantId,
            currency: 'INR',
            totalInvoices: 1,
            paidInvoices: 0,
            unpaidInvoices: 1,
            partiallyPaidInvoices: 0,
            overdueInvoices: 0,
            totalBilled: '9500.00',
            totalCredits: '0.00',
            totalLateFees: '0.00',
            totalPaid: '0.00',
            outstandingAmount: '9500.00',
            lastInvoiceAt: '2026-12-01T00:00:00.000Z',
          },
          invoices: [currentInvoice],
          adjustments: [],
          lateFees: [],
        };
        return jsonResponse(ledger);
      }
      if (url.includes('/api/v1/tenants')) {
        return jsonResponse({
          items: [] as TenantData[],
          page: 1,
          limit: 100,
          total: 0,
          totalPages: 1,
        });
      }
      if (url.includes('/api/v1/allocations')) {
        return jsonResponse({
          items: [] as BedAllocationData[],
          summary: {
            totalBeds: 0,
            occupiedBeds: 0,
            availableBeds: 0,
            reservedBeds: 0,
            maintenanceBeds: 0,
            occupancyPercentage: 0,
            activeAllocationsCount: 0,
            pendingConfirmationsCount: 0,
            activeReservationsCount: 0,
            upcomingCheckinsCount: 0,
            upcomingCheckoutsCount: 0,
            recentTransfersCount: 0,
            recentTransfers: [],
          },
          page: 1,
          limit: 50,
          total: 0,
          totalPages: 1,
        });
      }
      if (url.includes('/api/v1/billing/reports/summary')) {
        return jsonResponse(sampleSummary);
      }
      if (url.includes(`/api/v1/billing/invoices/${invoiceId}/issue`) && method === 'POST') {
        currentInvoice = {
          ...currentInvoice,
          status: 'issued',
          issuedAt: new Date().toISOString(),
        };
        return jsonResponse({ invoice: currentInvoice });
      }
      if (url.includes(`/api/v1/billing/invoices/${invoiceId}`)) {
        return jsonResponse({ invoice: currentInvoice });
      }
      if (url.includes('/api/v1/billing/invoices')) {
        return jsonResponse({
          items: [currentInvoice],
          page: 1,
          limit: 12,
          total: 1,
          totalPages: 1,
        });
      }
      if (url.includes('/api/v1/billing/jobs')) {
        return jsonResponse({ jobs: [] });
      }
      if (url.includes('/api/v1/billing/charges')) {
        return jsonResponse({ categories: [], charges: [] as AdditionalChargeData[] });
      }
      if (url.includes('/api/v1/utilities/readings')) {
        return jsonResponse({
          meters: [] as UtilityMeterData[],
          readings: [] as UtilityReadingData[],
        });
      }
      if (url.includes('/api/v1/rent/settings')) {
        const setting: RentSettingData = {
          id: 'rs-1',
          organizationId: orgId,
          scopeType: 'organization',
          propertyId: null,
          roomId: null,
          bedId: null,
          allocationId: null,
          currency: 'INR',
          billingFrequency: 'monthly',
          monthlyRent: '9000.00',
          weeklyRent: null,
          customCycleDays: null,
          billingStartDay: 1,
          invoiceGenerationDay: 1,
          paymentDueDay: 5,
          gracePeriodDays: 3,
          lateFeeType: 'none',
          lateFeeValue: '0.00',
          securityDepositReference: '15000.00',
          prorationMethod: 'actual_days',
          taxRatePercent: '0.00',
          taxLabel: null,
          maxDiscountPercent: '100.00',
          maxDiscountAmount: null,
          autoGenerateEnabled: true,
          billFutureReservations: false,
          autoIncludeRecurringCharges: true,
          effectiveFrom: '2026-12-01',
          notes: null,
          updatedAt: '2026-12-01T00:00:00.000Z',
        };
        return jsonResponse({
          settings: [setting],
          effectiveSetting: setting,
          revisionHistory: [],
        });
      }
      if (url.includes('/api/v1/billing/discounts')) {
        return jsonResponse({ discounts: [] });
      }
      if (url.includes('/api/v1/billing/late-fees')) {
        return jsonResponse({ policies: [], records: [] as LateFeeRecordData[] });
      }
      return jsonResponse({});
    });

    vi.stubGlobal('fetch', fetchMock);
    const user = userEvent.setup();

    // 1. Billing Hub Dashboard + Switch to Invoices tab
    const hubView = render(
      <MemoryRouter initialEntries={['/app/billing']}>
        <AppProviders>
          <AppRoutes />
        </AppProviders>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByText('Rent Management & Billing')).toBeInTheDocument();
      expect(screen.getByText('MetroStay Velachery')).toBeInTheDocument();
    });
    await user.click(screen.getByRole('tab', { name: /Invoices/i }));
    await waitFor(() => {
      expect(screen.getAllByText('INV-202612-0001').length).toBeGreaterThanOrEqual(1);
    });
    hubView.unmount();

    // 2. Invoice Detail page + Issue action
    const detailView = render(
      <MemoryRouter initialEntries={[`/app/billing/invoices/${invoiceId}`]}>
        <AppProviders>
          <AppRoutes />
        </AppProviders>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'INV-202612-0001' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Issue Invoice' })).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: 'Issue Invoice' }));
    await waitFor(() => {
      expect(screen.getByText('Issued')).toBeInTheDocument();
    });
    detailView.unmount();

    // 3. Charges & Utilities page + Billing Config page render cleanly
    const chgView = render(
      <MemoryRouter initialEntries={['/app/billing/charges']}>
        <AppProviders>
          <AppRoutes />
        </AppProviders>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(
        screen.getAllByText('Additional Charges & Recurring Fees').length,
      ).toBeGreaterThanOrEqual(1);
      expect(
        screen.getAllByText('Electricity & Utility Meter Billing').length,
      ).toBeGreaterThanOrEqual(1);
    });
    chgView.unmount();

    render(
      <MemoryRouter initialEntries={['/app/billing/config']}>
        <AppProviders>
          <AppRoutes />
        </AppProviders>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByText('Rent Hierarchy & Tax Settings')).toBeInTheDocument();
      expect(screen.getByText('Billing Cycle Schedules')).toBeInTheDocument();
    });

    vi.unstubAllGlobals();
  });
});
