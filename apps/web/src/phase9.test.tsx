import {
  ALL_PERMISSION_KEYS,
  type AuthSessionData,
  type InvoiceData,
  type PaymentDetailData,
  type PaymentReceiptData,
  type PaymentRefundData,
  type PaymentReportsSummaryData,
  type PropertyData,
  type TenantData,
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
      meta: { requestId: 'web-phase9-test', timestamp: new Date().toISOString(), version: '0.1.0' },
    }),
    { status, headers: { 'Content-Type': 'application/json' } },
  );
}

const orgId = '00000000-0000-0000-0000-000000000101';
const propId = '00000000-0000-0000-0000-000000000601';
const tenantId = '00000000-0000-0000-0000-000000002001';
const allocId = '00000000-0000-0000-0000-000000004001';
const invoiceId = '00000000-0000-0000-0000-000000007001';
const paymentId = '00000000-0000-0000-0000-000000009001';
const receiptId = '00000000-0000-0000-0000-000000009101';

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
  description: null,
  contactPerson: 'Suresh',
  contactPhone: '+919840099999',
  email: null,
  addressLine1: '100 Velachery Main Rd',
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

const sampleTenant: TenantData = {
  id: tenantId,
  organizationId: orgId,
  propertyId: propId,
  propertyName: 'MetroStay Velachery',
  tenantCode: 'TEN-0001',
  fullName: 'Karthik Sundaram',
  hasPhoto: false,
  photoMimeType: null,
  dateOfBirth: null,
  gender: 'male',
  phoneNumber: '+919840011223',
  alternatePhone: null,
  email: 'karthik@roomorah.in',
  currentAddress: null,
  permanentAddress: null,
  occupation: null,
  organizationOrCollege: null,
  designationOrCourse: null,
  status: 'active',
  statusReason: null,
  customFields: {},
  verifiedDocumentsCount: 1,
  currentAllocation: null,
  registeredAt: '2026-12-01T00:00:00.000Z',
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

const sampleInvoice: InvoiceData = {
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
  propertyAddressSnapshot: 'Chennai',
  tenantCodeSnapshot: 'TEN-0001',
  tenantNameSnapshot: 'Karthik Sundaram',
  roomNumberSnapshot: '101',
  bedLabelSnapshot: 'Bed A',
  periodStart: '2026-12-01',
  periodEnd: '2026-12-31',
  invoiceDate: '2026-12-01',
  dueDate: '2026-12-05',
  baseMonthlyRent: '8000.00',
  proratedRent: '8000.00',
  additionalChargesTotal: '0.00',
  discountTotal: '0.00',
  lateFeeTotal: '0.00',
  adjustmentsTotal: '0.00',
  taxRatePercent: '0.00',
  taxLabel: null,
  taxAmount: '0.00',
  totalAmount: '8000.00',
  amountPaid: '3000.00',
  balanceDue: '5000.00',
  previousOutstandingReference: '0.00',
  prorationDetails: {
    isProrated: false,
    method: 'actual_days',
    totalDaysInPeriod: 31,
    eligibleDays: 31,
    segments: [],
  },
  status: 'partially_paid',
  notes: null,
  cancellationReason: null,
  issuedAt: '2026-12-01T00:00:00.000Z',
  cancelledAt: null,
  createdAt: '2026-12-01T00:00:00.000Z',
  updatedAt: '2026-12-01T00:00:00.000Z',
};

const sampleReceipt: PaymentReceiptData = {
  id: receiptId,
  organizationId: orgId,
  paymentId,
  invoiceId,
  tenantId,
  receiptNumber: 'RCPT-202612-0001',
  organizationNameSnapshot: 'MetroStay PG',
  propertyDetailsSnapshot: 'MetroStay Velachery - Chennai',
  tenantNameSnapshot: 'Karthik Sundaram',
  tenantCodeSnapshot: 'TEN-0001',
  invoiceNumberSnapshot: 'INV-202612-0001',
  paymentMethod: 'cash',
  transactionReference: null,
  paymentDate: '2026-12-12T08:00:00.000Z',
  amountReceived: '3000.00',
  previousOutstanding: '8000.00',
  remainingBalance: '5000.00',
  receivedByName: 'Arjun Subramanian',
  paymentStatusSnapshot: 'successful',
  isCorrection: false,
  supersededByReceiptId: null,
  createdAt: '2026-12-12T08:00:00.000Z',
};

const samplePaymentDetail: PaymentDetailData = {
  id: paymentId,
  organizationId: orgId,
  propertyId: propId,
  propertyName: 'MetroStay Velachery',
  tenantId,
  tenantCode: 'TEN-0001',
  tenantName: 'Karthik Sundaram',
  invoiceId,
  invoiceNumber: 'INV-202612-0001',
  invoiceTotalAmount: '8000.00',
  invoiceBalanceDue: '5000.00',
  paymentCode: 'PAY-202612-0001',
  paymentMethod: 'cash',
  customMethodLabel: null,
  currency: 'INR',
  amount: '3000.00',
  refundedAmount: '0.00',
  creditAppliedAmount: '0.00',
  transactionReference: null,
  gatewayProvider: null,
  gatewayOrderId: null,
  gatewayPaymentId: null,
  paymentDate: '2026-12-12T08:00:00.000Z',
  status: 'successful',
  isOffline: true,
  hasProof: false,
  proofMimeType: null,
  notes: 'Initial cash partial collection',
  collectedByName: 'Arjun Subramanian',
  receiptId,
  receiptNumber: 'RCPT-202612-0001',
  createdAt: '2026-12-12T08:00:00.000Z',
  updatedAt: '2026-12-12T08:00:00.000Z',
  allocations: [],
  receipt: sampleReceipt,
  refunds: [] as PaymentRefundData[],
  reversal: null,
  reconciliations: [],
};

const sampleSummary: PaymentReportsSummaryData = {
  currency: 'INR',
  todaysCollections: '3000.00',
  thisMonthGrossCollections: '3000.00',
  thisMonthRefunds: '0.00',
  thisMonthNetCollections: '3000.00',
  totalGrossCollected: '3000.00',
  totalRefunds: '0.00',
  totalNetCollected: '3000.00',
  totalOutstanding: '5000.00',
  totalOverdue: '5000.00',
  partialPaymentsTotal: '3000.00',
  partialPaymentsCount: 1,
  successfulOnlineTotal: '0.00',
  successfulOnlineCount: 0,
  cashCollectionsTotal: '3000.00',
  cashCollectionsCount: 1,
  pendingTransactionsCount: 0,
  failedTransactionsCount: 0,
  methodBreakdown: [{ method: 'cash', totalAmount: '3000.00', count: 1 }],
  byProperty: [
    {
      propertyId: propId,
      propertyName: 'MetroStay Velachery',
      grossCollected: '3000.00',
      refundedAmount: '0.00',
      netCollected: '3000.00',
      outstandingAmount: '5000.00',
      count: 1,
    },
  ],
  dailyTrend: [
    {
      date: '2026-12-12',
      grossCollected: '3000.00',
      refundedAmount: '0.00',
      netCollected: '3000.00',
      count: 1,
    },
  ],
  monthlyTrend: [
    {
      monthKey: '2026-12',
      grossCollected: '3000.00',
      refundedAmount: '0.00',
      netCollected: '3000.00',
      count: 1,
    },
  ],
};

describe('Phase 9 Web Frontend: Payments Dashboard, Collection, Receipts, Refunds, Reconciliation & Reminders', () => {
  function mockFetch() {
    let paymentsList = [samplePaymentDetail];

    return vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url.includes('/api/v1/auth/me') || url.includes('/api/v1/auth/refresh')) {
        return jsonResponse(ownerSession);
      }
      if (url.includes('/api/v1/dashboard/notifications')) {
        return jsonResponse({ items: [], unreadCount: 0 });
      }
      if (url.includes('/api/v1/properties')) {
        return jsonResponse({ properties: [sampleProperty] });
      }
      if (url.includes('/api/v1/tenants')) {
        const limitParam = new URL(url, 'http://localhost').searchParams.get('limit');
        if (limitParam && Number(limitParam) > 50) {
          return jsonResponse({ code: 'BAD_REQUEST', message: 'Tenant list query invalid' }, 400);
        }
        return jsonResponse({
          items: [sampleTenant],
          page: 1,
          limit: 50,
          total: 1,
          totalPages: 1,
        });
      }
      if (url.includes('/api/v1/billing/invoices')) {
        return jsonResponse({
          items: [sampleInvoice],
          page: 1,
          limit: 50,
          total: 1,
          totalPages: 1,
        });
      }
      if (url.includes('/api/v1/payments/reports/summary')) {
        return jsonResponse(sampleSummary);
      }
      if (url.includes('/api/v1/payments/reconciliation')) {
        return jsonResponse({ records: [] });
      }
      if (url.includes('/api/v1/payments/unmatched')) {
        return jsonResponse({ payments: [samplePaymentDetail], records: [] });
      }
      if (url.includes('/api/v1/receipts')) {
        return jsonResponse({
          items: [sampleReceipt],
          page: 1,
          limit: 30,
          total: 1,
          totalPages: 1,
        });
      }
      if (url.includes('/api/v1/refunds')) {
        return jsonResponse({ items: [], page: 1, limit: 30, total: 0, totalPages: 1 });
      }
      if (url.includes('/api/v1/payment-reminders/history')) {
        return jsonResponse({ logs: [], items: [], total: 0, page: 1, limit: 20, totalPages: 1 });
      }
      if (url.includes('/api/v1/payment-reminders/dispatch') && method === 'POST') {
        return jsonResponse({ sentCount: 1, skippedCount: 0, failedCount: 0 });
      }
      if (url.includes('/api/v1/payment-reminders')) {
        return jsonResponse({ reminders: [], history: [] });
      }
      if (url.includes(`/api/v1/payments/${paymentId}/refunds`) && method === 'POST') {
        const refund: PaymentRefundData = {
          id: '00000000-0000-0000-0000-000000009501',
          organizationId: orgId,
          paymentId,
          paymentCode: 'PAY-202612-0001',
          invoiceId,
          invoiceNumber: 'INV-202612-0001',
          tenantId,
          tenantName: 'Karthik Sundaram',
          refundNumber: 'RFND-202612-0001',
          refundType: 'partial',
          refundChannel: 'offline_bank',
          amount: '1000.00',
          reason: 'Courtesy refund',
          refundReference: null,
          gatewayRefundId: null,
          refundDate: '2026-12-12T09:00:00.000Z',
          status: 'completed',
          approvedByName: 'Arjun Subramanian',
          createdAt: '2026-12-12T09:00:00.000Z',
        };
        return jsonResponse(
          {
            refund,
            payment: {
              ...samplePaymentDetail,
              status: 'partially_refunded',
              refundedAmount: '1000.00',
              refunds: [refund],
            },
          },
          201,
        );
      }
      if (url.includes(`/api/v1/payments/${paymentId}`)) {
        return jsonResponse({ payment: samplePaymentDetail });
      }
      if (url.includes('/api/v1/payments') && method === 'POST') {
        const created: PaymentDetailData = {
          ...samplePaymentDetail,
          id: '00000000-0000-0000-0000-000000009002',
          paymentCode: 'PAY-202612-0002',
          amount: '2000.00',
        };
        paymentsList = [created, ...paymentsList];
        return jsonResponse({ payment: created, created: true }, 201);
      }
      if (url.includes('/api/v1/payments')) {
        return jsonResponse({
          items: paymentsList,
          page: 1,
          limit: 15,
          total: paymentsList.length,
          totalPages: 1,
        });
      }
      return jsonResponse({});
    });
  }

  it('renders Payments Hub overview, collects offline payment cleanly, switches tabs, and displays Payment Detail receipt', async () => {
    const fetchSpy = mockFetch();
    const user = userEvent.setup();

    const hub = render(
      <MemoryRouter initialEntries={['/app/payments']}>
        <AppProviders>
          <AppRoutes />
        </AppProviders>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Payments & Collections')).toBeTruthy();
      expect(screen.getByText("Today's Collections")).toBeTruthy();
    });

    await user.click(screen.getByRole('tab', { name: /Collect Payment/i }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: /Record Offline Payment/i })).toBeTruthy();
    });
    await user.click(screen.getByRole('button', { name: /Record Offline Payment/i }));

    await waitFor(() => {
      expect(screen.getAllByText('PAY-202612-0002').length).toBeGreaterThan(0);
    });

    await user.click(screen.getByRole('tab', { name: /Receipts/i }));
    await waitFor(() => {
      expect(screen.getByText('RCPT-202612-0001')).toBeTruthy();
    });

    hub.unmount();

    render(
      <MemoryRouter initialEntries={[`/app/payments/${paymentId}`]}>
        <AppProviders>
          <AppRoutes />
        </AppProviders>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('PAY-202612-0001')).toBeTruthy();
      expect(screen.getByText('RCPT-202612-0001')).toBeTruthy();
      expect(screen.getByRole('button', { name: /Issue Refund/i })).toBeTruthy();
    });

    fetchSpy.mockRestore();
  });
});
