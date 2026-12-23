import { expect, test } from '@playwright/test';

const ALL_PERMS = [
  'dashboard.view',
  'organization.view',
  'properties.view',
  'subscriptions.view',
  'subscriptions.manage',
  'subscriptions.admin',
];

const PLANS = [
  {
    id: 'e2e-free',
    code: 'free',
    name: 'Free Plan',
    tagline: 'One PG forever free',
    description: 'Starter free tier',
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
    id: 'e2e-starter',
    code: 'starter',
    name: 'Starter Plan',
    tagline: 'Multi-PG & Expense tracking',
    description: 'Starter paid tier',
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

test.describe('Phase 18 E2E: SaaS Subscription Dashboard, Razorpay Checkout & Responsive Layout', () => {
  test('owner views Free Plan & usage, opens Razorpay upgrade checkout, and page renders with zero horizontal overflow on mobile (375px)', async ({
    page,
  }) => {
    await page.route('**/api/v1/**', async (route) => {
      const url = route.request().url();
      const ok = (data: unknown) =>
        route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            data,
            meta: { requestId: 'e2e-p18', timestamp: '2026-12-23T12:00:00.000Z', version: '0.1.0' },
          }),
        });

      if (url.includes('/api/v1/auth/me')) {
        return ok({
          user: {
            id: 'usr-e2e-18',
            fullName: 'Karthik Admin',
            email: 'karthik@gmail.com',
            phoneNumber: '+919840012345',
            status: 'active',
            preferredLanguage: 'en',
            preferredTheme: 'light',
            emailVerifiedAt: '2026-12-01T00:00:00.000Z',
            lastLoginAt: '2026-12-23T00:00:00.000Z',
          },
          organizations: [
            {
              id: 'org-e2e-18',
              name: 'Chennai Boys PG',
              slug: 'chennai-boys-pg',
              businessType: 'pg',
              status: 'active',
              roleName: 'SUPER_ADMIN',
              roleDisplayName: 'Super Admin',
            },
          ],
          activeWorkspace: {
            organization: {
              id: 'org-e2e-18',
              name: 'Chennai Boys PG',
              slug: 'chennai-boys-pg',
              businessType: 'pg',
              status: 'active',
              roleName: 'SUPER_ADMIN',
              roleDisplayName: 'Super Admin',
            },
            role: { id: 'r1', name: 'SUPER_ADMIN', displayName: 'Super Admin', isSystemRole: true },
            permissions: ALL_PERMS,
          },
          csrfToken: 'csrf-e2e-18',
        });
      }

      if (url.includes('/api/v1/subscriptions/current')) {
        return ok({
          subscription: {
            id: 'sub-e2e-18',
            organizationId: 'org-e2e-18',
            organizationName: 'Chennai Boys PG',
            plan: PLANS[0],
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
            roomsCount: 6,
            bedsCount: 18,
            tenantsCount: 14,
            staffCount: 1,
            lastComputedAt: '2026-12-23T00:00:00.000Z',
          },
          overLimitFields: [],
          availablePlans: PLANS,
          recentInvoices: [],
          recentTransactions: [],
          recentEvents: [],
        });
      }

      if (url.includes('/api/v1/subscriptions/checkout')) {
        return ok({
          transaction: {
            id: 'tx-e2e-1',
            organizationId: 'org-e2e-18',
            subscriptionId: 'sub-e2e-18',
            invoiceId: 'inv-e2e-1',
            invoiceNumber: 'SUB-2026-E2E',
            targetPlanCode: 'starter',
            targetPlanName: 'Starter Plan',
            targetBillingCycle: 'monthly',
            gatewayProvider: 'razorpay',
            gatewayMode: 'test',
            gatewayOrderId: 'order_e2e_18',
            gatewayPaymentId: null,
            gatewayRefundId: null,
            paymentMethod: 'upi',
            currency: 'INR',
            amount: '588.82',
            refundedAmount: '0.00',
            status: 'created',
            signatureVerified: false,
            failureCode: null,
            failureReason: null,
            verifiedAt: null,
            createdAt: '2026-12-23T00:00:00.000Z',
          },
          invoice: {
            id: 'inv-e2e-1',
            organizationId: 'org-e2e-18',
            subscriptionId: 'sub-e2e-18',
            invoiceNumber: 'SUB-2026-E2E',
            billingCycle: 'monthly',
            periodStart: '2026-12-23T00:00:00.000Z',
            periodEnd: '2027-01-23T00:00:00.000Z',
            customerNameSnapshot: 'Chennai Boys PG',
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
            amountPaid: '0.00',
            status: 'issued',
            issuedAt: '2026-12-23T00:00:00.000Z',
            dueAt: '2026-12-24T00:00:00.000Z',
            paidAt: null,
            gatewayReference: 'order_e2e_18',
            notes: null,
            createdAt: '2026-12-23T00:00:00.000Z',
          },
          razorpayOrder: {
            orderId: 'order_e2e_18',
            amountPaise: 58882,
            currency: 'INR',
            keyId: 'rzp_test',
            mode: 'test',
            customerName: 'Chennai Boys PG',
            customerEmail: 'karthik@gmail.com',
          },
        });
      }

      return ok({ notifications: { items: [], unreadCount: 0 }, filters: { properties: [] } });
    });

    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/app/subscription');
    await expect(
      page.getByRole('heading', { name: /Subscription & Plan Management/i }),
    ).toBeVisible();
    await expect(page.getByText('1 / 1')).toBeVisible();

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    expect(overflow).toBe(false);

    await page
      .getByRole('button', { name: /Upgrade Plan/i })
      .first()
      .click();
    await expect(page.getByText('Verify Razorpay Subscription Payment')).toBeVisible();
    await expect(page.getByText('Order ID: order_e2e_18')).toBeVisible();
  });
});
