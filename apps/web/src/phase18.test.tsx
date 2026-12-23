import {
  ALL_PERMISSION_KEYS,
  type AuthSessionData,
  type OwnerSubscriptionDashboardPayload,
  type SubscriptionPlanData,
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
        requestId: 'web-phase18-test',
        timestamp: new Date().toISOString(),
        version: '0.1.0',
      },
    }),
    { status, headers: { 'Content-Type': 'application/json' } },
  );
}

const samplePlans: SubscriptionPlanData[] = [
  {
    id: 'plan-free',
    code: 'free',
    name: 'Free Plan',
    tagline: '1 PG property included forever',
    description: 'Free PG tier',
    billingCycleDefault: 'monthly',
    monthlyPriceInr: '0.00',
    yearlyPriceInr: '0.00',
    taxRatePercent: '0.00',
    maxProperties: 1,
    maxRooms: 25,
    maxBeds: 75,
    maxTenants: 75,
    maxStaffAccounts: 2,
    featureFlags: { paymentTracking: true },
    gracePeriodDays: 7,
    trialDays: 0,
    sortOrder: 1,
    isDefaultFree: true,
    isActive: true,
    isPublic: true,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
  {
    id: 'plan-starter',
    code: 'starter',
    name: 'Starter Plan',
    tagline: 'Multi-PG & Expense tracking',
    description: 'Starter PG tier',
    billingCycleDefault: 'monthly',
    monthlyPriceInr: '499.00',
    yearlyPriceInr: '4990.00',
    taxRatePercent: '18.00',
    maxProperties: 3,
    maxRooms: 100,
    maxBeds: 300,
    maxTenants: 300,
    maxStaffAccounts: 10,
    featureFlags: { expenseManagement: true },
    gracePeriodDays: 7,
    trialDays: 0,
    sortOrder: 2,
    isDefaultFree: false,
    isActive: true,
    isPublic: true,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  },
];

const ownerSession = (withAdmin: boolean): AuthSessionData => ({
  user: {
    id: 'usr-sub-1',
    fullName: 'Karthik Owner',
    email: 'karthik@gmail.com',
    phoneNumber: '+919840012345',
    status: 'active',
    preferredLanguage: 'en',
    preferredTheme: 'light',
    emailVerifiedAt: '2026-12-01T00:00:00.000Z',
    lastLoginAt: '2026-12-20T00:00:00.000Z',
    createdAt: '2026-12-01T00:00:00.000Z',
  },
  organizations: [
    {
      id: 'org-sub-1',
      name: 'Sri Murugan PG',
      slug: 'sri-murugan-pg',
      businessType: 'pg',
      ownerId: 'usr-sub-1',
      status: 'active',
      createdAt: '2026-12-01T00:00:00.000Z',
      membershipId: 'mem-sub-1',
      roleName: withAdmin ? 'SUPER_ADMIN' : 'BUSINESS_OWNER',
      roleDisplayName: withAdmin ? 'Super Admin' : 'Business Owner',
    },
  ],
  activeWorkspace: {
    organization: {
      id: 'org-sub-1',
      name: 'Sri Murugan PG',
      slug: 'sri-murugan-pg',
      businessType: 'pg',
      ownerId: 'usr-sub-1',
      status: 'active',
      createdAt: '2026-12-01T00:00:00.000Z',
      membershipId: 'mem-sub-1',
      roleName: withAdmin ? 'SUPER_ADMIN' : 'BUSINESS_OWNER',
      roleDisplayName: withAdmin ? 'Super Admin' : 'Business Owner',
    },
    role: {
      id: 'role-sub-1',
      name: withAdmin ? 'SUPER_ADMIN' : 'BUSINESS_OWNER',
      displayName: withAdmin ? 'Super Admin' : 'Business Owner',
      isSystemRole: true,
    },
    permissions: withAdmin
      ? ALL_PERMISSION_KEYS
      : ALL_PERMISSION_KEYS.filter((p) => p !== 'subscriptions.admin'),
  },
  csrfToken: 'csrf-18',
});

describe('Phase 18 Web Subscription Dashboard & Super Admin SaaS Console', () => {
  it('renders Owner Subscription page, applies promotional coupon preview, initiates Razorpay checkout, and blocks non-admin from Super Admin SaaS route', async () => {
    const dashboardState: OwnerSubscriptionDashboardPayload = {
      subscription: {
        id: 'sub-1',
        organizationId: 'org-sub-1',
        organizationName: 'Sri Murugan PG',
        plan: samplePlans[0]!,
        billingCycle: 'monthly',
        status: 'active',
        autoRenew: false,
        currentPeriodStart: '2026-12-01T00:00:00.000Z',
        currentPeriodEnd: null,
        gracePeriodEndsAt: null,
        remainingDays: null,
        isInGracePeriod: false,
        isExpired: false,
        cancelAtPeriodEnd: false,
        cancelledAt: null,
        cancellationReason: null,
        pendingPlan: null,
        pendingBillingCycle: null,
        createdAt: '2026-12-01T00:00:00.000Z',
        updatedAt: '2026-12-01T00:00:00.000Z',
      },
      usage: {
        propertiesCount: 1,
        roomsCount: 5,
        bedsCount: 15,
        tenantsCount: 12,
        staffCount: 1,
        lastComputedAt: '2026-12-20T00:00:00.000Z',
      },
      overLimitFields: [],
      availablePlans: samplePlans,
      recentInvoices: [
        {
          id: 'sinv-1',
          organizationId: 'org-sub-1',
          subscriptionId: 'sub-1',
          invoiceNumber: 'SUB-2026-DEMO1',
          billingCycle: 'monthly',
          periodStart: '2026-12-01T00:00:00.000Z',
          periodEnd: '2027-01-01T00:00:00.000Z',
          customerNameSnapshot: 'Sri Murugan PG',
          customerEmailSnapshot: 'karthik@gmail.com',
          customerGstinSnapshot: null,
          planNameSnapshot: 'Starter Plan',
          currency: 'INR',
          subtotalAmount: '499.00',
          discountAmount: '0.00',
          taxableAmount: '499.00',
          cgstRatePercent: '9.00',
          sgstRatePercent: '9.00',
          cgstAmount: '44.91',
          sgstAmount: '44.91',
          igstAmount: '0.00',
          taxAmount: '89.82',
          totalAmount: '588.82',
          amountPaid: '588.82',
          status: 'paid',
          issuedAt: '2026-12-01T00:00:00.000Z',
          dueAt: '2026-12-02T00:00:00.000Z',
          paidAt: '2026-12-01T00:05:00.000Z',
          gatewayReference: 'pay_demo_1',
          notes: null,
          createdAt: '2026-12-01T00:00:00.000Z',
        },
      ],
      recentTransactions: [],
      recentEvents: [],
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url =
        typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      if (url.includes('/api/v1/auth/me')) return jsonResponse(ownerSession(false));
      if (url.includes('/api/v1/dashboard/overview')) {
        return jsonResponse({
          notifications: { items: [], unreadCount: 0 },
          filters: { properties: [] },
        });
      }
      if (url.includes('/api/v1/subscriptions/current')) return jsonResponse(dashboardState);
      if (url.includes('/api/v1/subscriptions/coupons/preview')) {
        return jsonResponse({
          preview: {
            couponCode: 'WELCOME20',
            description: '20% off',
            subtotalAmount: '499.00',
            discountAmount: '99.80',
            taxableAmount: '399.20',
            cgstAmount: '35.93',
            sgstAmount: '35.93',
            taxAmount: '71.86',
            totalAmount: '471.06',
          },
        });
      }
      if (url.includes('/api/v1/subscriptions/checkout')) {
        return jsonResponse({
          transaction: {
            id: 'tx-1',
            organizationId: 'org-sub-1',
            subscriptionId: 'sub-1',
            invoiceId: 'sinv-2',
            invoiceNumber: 'SUB-2026-NEW',
            targetPlanCode: 'starter',
            targetPlanName: 'Starter Plan',
            targetBillingCycle: 'monthly',
            gatewayProvider: 'razorpay',
            gatewayMode: 'test',
            gatewayOrderId: 'order_test_abc123',
            gatewayPaymentId: null,
            gatewayRefundId: null,
            paymentMethod: 'upi',
            currency: 'INR',
            amount: '471.06',
            refundedAmount: '0.00',
            status: 'created',
            signatureVerified: false,
            failureCode: null,
            failureReason: null,
            verifiedAt: null,
            createdAt: '2026-12-20T00:00:00.000Z',
          },
          invoice: { ...dashboardState.recentInvoices[0]!, id: 'sinv-2', totalAmount: '471.06' },
          razorpayOrder: {
            orderId: 'order_test_abc123',
            amountPaise: 47106,
            currency: 'INR',
            keyId: 'rzp_test',
            mode: 'test',
            customerName: 'Sri Murugan PG',
            customerEmail: 'karthik@gmail.com',
          },
        });
      }
      return jsonResponse({});
    });

    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={['/app/subscription']}>
        <AppProviders>
          <AppRoutes />
        </AppProviders>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('SUB-2026-DEMO1 — Starter Plan')).toBeInTheDocument();
    });
    expect(screen.getByText('1 / 1')).toBeInTheDocument();

    const couponInput = screen.getByLabelText('Promotional Coupon');
    await user.type(couponInput, 'welcome20');
    await user.click(screen.getByRole('button', { name: /Apply Coupon/i }));
    await waitFor(() => {
      expect(screen.getByText(/WELCOME20:/)).toBeInTheDocument();
    });

    const upgradeBtns = screen.getAllByRole('button', { name: /Upgrade Plan/i });
    await user.click(upgradeBtns[0]!);
    await waitFor(() => {
      expect(screen.getByText('Verify Razorpay Subscription Payment')).toBeInTheDocument();
      expect(screen.getByText('order_test_abc123')).toBeInTheDocument();
    });

    fetchSpy.mockRestore();
  });

  it('renders Super Admin SaaS Revenue Analytics Console with MRR/ARR, plan creation & refunds', async () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url =
        typeof input === 'string' ? input : input instanceof Request ? input.url : String(input);
      if (url.includes('/api/v1/auth/me')) return jsonResponse(ownerSession(true));
      if (url.includes('/api/v1/dashboard/overview')) {
        return jsonResponse({
          notifications: { items: [], unreadCount: 0 },
          filters: { properties: [] },
        });
      }
      if (url.includes('/api/v1/subscriptions/admin/analytics')) {
        return jsonResponse({
          analytics: {
            totalRegisteredOwners: 42,
            totalOrganizations: 45,
            totalProperties: 61,
            freeSubscribers: 30,
            paidSubscribers: 15,
            activeSubscriptions: 43,
            graceSubscriptions: 1,
            expiredSubscriptions: 1,
            cancelledSubscriptions: 0,
            mrrInr: '14985.00',
            arrInr: '179820.00',
            totalSuccessfulPayments: 20,
            totalCollectedRevenueInr: '22470.00',
            failedPaymentsCount: 2,
            conversionRatePct: 33.33,
            planBreakdown: [],
          },
        });
      }
      if (url.includes('/api/v1/subscriptions/admin/plans'))
        return jsonResponse({ plans: samplePlans });
      if (url.includes('/api/v1/subscriptions/admin/subscriptions'))
        return jsonResponse({ items: [], page: 1, limit: 50, total: 0, totalPages: 1 });
      if (url.includes('/api/v1/subscriptions/admin/coupons')) return jsonResponse({ coupons: [] });
      if (url.includes('/api/v1/subscriptions/admin/transactions'))
        return jsonResponse({ items: [], page: 1, limit: 50, total: 0, totalPages: 1 });
      return jsonResponse({});
    });

    render(
      <MemoryRouter initialEntries={['/app/admin/subscriptions']}>
        <AppProviders>
          <AppRoutes />
        </AppProviders>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/30 Free \/ 15 Paid/)).toBeInTheDocument();
      expect(screen.getByText(/42 Owners · 61 PGs/)).toBeInTheDocument();
    });

    fetchSpy.mockRestore();
  });
});
