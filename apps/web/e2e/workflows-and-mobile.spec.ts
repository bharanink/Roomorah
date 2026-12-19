import { expect, test, type Page } from '@playwright/test';

const ALL_PERMS = [
  'dashboard.view',
  'organization.view',
  'organization.update',
  'users.view',
  'users.invite',
  'users.manage',
  'business_profile.view',
  'business_profile.manage',
  'properties.view',
  'properties.create',
  'properties.update',
  'properties.deactivate',
  'property_settings.view',
  'property_settings.manage',
  'organization_preferences.view',
  'organization_preferences.manage',
  'onboarding.view',
  'onboarding.manage',
  'owner_dashboard.view',
  'buildings.view',
  'buildings.manage',
  'rooms.view',
  'rooms.create',
  'rooms.update',
  'rooms.archive',
  'rooms.manage',
  'beds.manage',
  'pricing.manage',
  'occupancy.view',
  'tenants.view',
  'tenants.create',
  'tenants.update',
  'allocations.view',
  'allocations.manage',
  'billing.view',
  'billing.manage',
  'payments.view',
  'payments.manage',
  'expenses.view',
  'expenses.manage',
  'staff.view',
  'staff.manage',
  'reports.view',
];

async function installWorkspaceApiRoutes(page: Page, role: 'BUSINESS_OWNER' | 'TENANT') {
  let notifications = [
    {
      id: role === 'TENANT' ? 'notif-ten-1' : 'notif-own-1',
      category: role === 'TENANT' ? 'security' : 'rent',
      severity: 'warning',
      notificationKey: role === 'TENANT' ? 'EMAIL_UNVERIFIED:u-1' : 'OVERDUE_RENT_INVOICES',
      title:
        role === 'TENANT' ? 'Verify your account email address' : '1 overdue rent invoice pending',
      message:
        role === 'TENANT'
          ? 'Confirm your email address to keep your Roomorah account secure.'
          : 'Collect pending monthly rent from Room 101.',
      actionPath: role === 'TENANT' ? '/verify-email' : '/app/billing',
      propertyId: null,
      metadata: {},
      isRead: false,
      readAt: null,
      createdAt: '2026-12-19T10:00:00.000Z',
    },
  ];

  const properties: Array<{
    id: string;
    organizationId: string;
    propertyName: string;
    propertyCode: string;
    propertyType: string;
    description: string | null;
    contactPerson: string;
    contactPhone: string;
    email: string | null;
    addressLine1: string;
    addressLine2: string | null;
    city: string;
    district: string;
    state: string;
    postalCode: string;
    country: string;
    accommodationType: string;
    status: string;
    createdAt: string;
    updatedAt: string;
  }> = [
    {
      id: 'prop-e2e-1',
      organizationId: 'org-e2e-1',
      propertyName: 'Lakshmi Boys PG',
      propertyCode: 'LAK-01',
      propertyType: 'pg',
      description: 'Main Chennai PG branch',
      contactPerson: 'Karthik',
      contactPhone: '+919840012345',
      email: 'lakshmi@roomorah.in',
      addressLine1: '42 Velachery Main Road',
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
    },
  ];

  const session = {
    user: {
      id: role === 'TENANT' ? 'u-tenant-e2e' : 'u-owner-e2e',
      fullName: role === 'TENANT' ? 'Meera Resident' : 'Karthik Owner',
      email: role === 'TENANT' ? 'meera@roomorah.in' : 'owner@roomorah.in',
      phoneNumber: '+919840012345',
      status: 'active',
      emailVerifiedAt: role === 'TENANT' ? null : '2026-12-12T00:00:00.000Z',
      preferredLanguage: 'en',
      preferredTheme: 'light',
      createdAt: '2026-12-12T00:00:00.000Z',
      lastLoginAt: '2026-12-19T10:00:00.000Z',
    },
    organizations: [
      {
        id: 'org-e2e-1',
        name: 'Chennai Stay Group',
        slug: 'chennai-stay-group',
        businessType: 'pg',
        ownerId: 'u-owner-e2e',
        status: 'active',
        createdAt: '2026-12-12T00:00:00.000Z',
        roleName: role,
        roleDisplayName: role === 'TENANT' ? 'Tenant' : 'Business Owner',
        membershipId: 'mem-e2e-1',
      },
    ],
    activeWorkspace: {
      organization: {
        id: 'org-e2e-1',
        name: 'Chennai Stay Group',
        slug: 'chennai-stay-group',
        businessType: 'pg',
        ownerId: 'u-owner-e2e',
        status: 'active',
        createdAt: '2026-12-12T00:00:00.000Z',
        roleName: role,
        roleDisplayName: role === 'TENANT' ? 'Tenant' : 'Business Owner',
        membershipId: 'mem-e2e-1',
      },
      role: {
        id: `role-${role.toLowerCase()}`,
        name: role,
        displayName: role === 'TENANT' ? 'Tenant' : 'Business Owner',
        isSystemRole: true,
      },
      permissions: role === 'TENANT' ? ['dashboard.view', 'organization.view'] : ALL_PERMS,
    },
  };

  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const pathname = url.pathname;
    const method = req.method().toUpperCase();

    const respond = (data: unknown, status = 200) =>
      route.fulfill({
        status,
        contentType: 'application/json',
        body: JSON.stringify({
          success: status < 400,
          ...(status < 400 ? { data } : { error: data }),
          meta: {
            requestId: 'e2e-req-1',
            timestamp: '2026-12-19T10:00:00.000Z',
            version: '0.1.0',
          },
        }),
      });

    if (pathname.endsWith('/auth/login') || pathname.endsWith('/auth/me')) {
      return respond(session);
    }

    if (pathname.endsWith('/notifications') && method === 'GET') {
      return respond({
        items: notifications,
        unreadCount: notifications.filter((n) => !n.isRead).length,
      });
    }

    if (pathname.endsWith('/notifications/read-all') && method === 'POST') {
      notifications = notifications.map((n) => ({ ...n, isRead: true }));
      return respond({ unreadCount: 0 });
    }

    if (pathname.includes('/notifications/') && pathname.endsWith('/read')) {
      notifications = notifications.map((n) => ({ ...n, isRead: true }));
      return respond({ unreadCount: 0 });
    }

    if (pathname.endsWith('/dashboard/activity')) {
      return respond({ items: [], total: 0, page: 1, limit: 8, totalPages: 1 });
    }

    if (pathname.endsWith('/dashboard/overview')) {
      return respond({
        organization: session.activeWorkspace.organization,
        businessProfile: {
          id: 'bp-e2e-1',
          organizationId: 'org-e2e-1',
          businessName: 'Chennai Stay Group',
          displayName: 'Chennai Stay Group',
          businessType: 'pg_accommodation',
          logoPath: null,
          primaryContactName: 'Karthik Owner',
          contactEmail: 'owner@roomorah.in',
          contactPhone: '+919840012345',
          alternatePhone: null,
          website: null,
          addressLine1: '42 Velachery Main Road',
          addressLine2: null,
          city: 'Chennai',
          district: 'Chennai',
          state: 'Tamil Nadu',
          postalCode: '600042',
          country: 'India',
          description: null,
          createdAt: '2026-12-12T00:00:00.000Z',
          updatedAt: '2026-12-12T00:00:00.000Z',
        },
        onboardingProgress: {
          id: 'onb-e2e-1',
          organizationId: 'org-e2e-1',
          currentStep: 6,
          completedSteps: [1, 2, 3, 4, 5, 6],
          isCompleted: true,
          completedAt: '2026-12-12T00:00:00.000Z',
          createdAt: '2026-12-12T00:00:00.000Z',
          updatedAt: '2026-12-12T00:00:00.000Z',
        },
        selectedPropertyId: null,
        selectedProperty: null,
        period: '30d',
        fromDate: '2026-11-19T00:00:00.000Z',
        toDate: '2026-12-19T00:00:00.000Z',
        allPropertiesSummary: properties.map((p) => ({
          id: p.id,
          propertyName: p.propertyName,
          propertyCode: p.propertyCode,
          status: p.status,
          city: p.city,
        })),
        kpis: [
          {
            key: 'total_properties',
            availability: 'available',
            value: properties.length,
            unit: 'count',
          },
          {
            key: 'active_properties',
            availability: 'available',
            value: properties.length,
            unit: 'count',
          },
          { key: 'inactive_properties', availability: 'available', value: 0, unit: 'count' },
          { key: 'total_rooms', availability: 'available', value: 6, unit: 'count' },
          { key: 'total_beds', availability: 'available', value: 12, unit: 'count' },
          { key: 'occupied_beds', availability: 'available', value: 9, unit: 'count' },
          { key: 'vacant_beds', availability: 'available', value: 3, unit: 'count' },
          { key: 'occupancy_percentage', availability: 'available', value: 75, unit: 'percent' },
          {
            key: 'monthly_expected_rent',
            availability: 'available',
            value: '85000.00',
            unit: 'INR',
          },
          { key: 'rent_collected', availability: 'available', value: '75500.00', unit: 'INR' },
          { key: 'pending_rent', availability: 'available', value: '9500.00', unit: 'INR' },
          {
            key: 'collection_percentage',
            availability: 'available',
            value: '88.8',
            unit: 'percent',
          },
        ],
        properties: properties.map((p) => ({
          ...p,
          operationalSummary: { hasSettings: true, foodAvailability: 'optional' },
        })),
        financialOverview: {
          permitted: true,
          currency: 'INR',
          billingFrequency: 'monthly',
          rentDueDay: 5,
          gracePeriodDays: 3,
          lateFeeType: 'fixed',
          lateFeeValue: '200.00',
          defaultSecurityDeposit: '15000.00',
          rentModuleAvailable: true,
          expenseModuleAvailable: true,
          expectedMonthlyRent: '85000.00',
          totalCollectedRent: '75500.00',
          outstandingRent: '9500.00',
          partialPayments: '0.00',
          overdueRent: '9500.00',
          collectionPercentage: '88.8',
          monthlyExpenseTotal: '21000.00',
          netOperatingBalance: '54500.00',
        },
        propertyDistribution: {
          totalProperties: properties.length,
          byStatus: [{ key: 'active', count: properties.length, percentage: 100 }],
          byAccommodationType: [{ key: 'male', count: properties.length, percentage: 100 }],
          byCity: [{ city: 'Chennai', count: properties.length, percentage: 100 }],
          byPropertyType: [{ key: 'pg', count: properties.length, percentage: 100 }],
        },
        recentActivities: [],
        notifications: {
          items: notifications,
          unreadCount: notifications.filter((n) => !n.isRead).length,
        },
        availableQuickActions: ['add_property', 'view_properties'],
      });
    }

    if (pathname.endsWith('/properties') && method === 'GET') {
      return respond({ properties, total: properties.length });
    }

    if (pathname.endsWith('/properties') && method === 'POST') {
      const body = req.postDataJSON() as Record<string, string>;
      properties.push({
        id: `prop-e2e-${properties.length + 1}`,
        organizationId: 'org-e2e-1',
        propertyName: body.propertyName || 'New PG',
        propertyCode: body.propertyCode || 'NEW-01',
        propertyType: body.propertyType || 'pg',
        description: null,
        contactPerson: body.contactPerson || 'Karthik',
        contactPhone: body.contactPhone || '+919840012345',
        email: null,
        addressLine1: body.addressLine1 || '10 OMR Road',
        addressLine2: null,
        city: body.city || 'Chennai',
        district: body.district || 'Chennai',
        state: body.state || 'Tamil Nadu',
        postalCode: body.postalCode || '600097',
        country: 'India',
        accommodationType: body.accommodationType || 'coed',
        status: 'active',
        createdAt: '2026-12-19T10:00:00.000Z',
        updatedAt: '2026-12-19T10:00:00.000Z',
      });
      return respond({ property: properties[properties.length - 1] }, 201);
    }

    return respond({});
  });
}

test.describe('Phase 15: PG Owner, Tenant & Mobile Responsive E2E Workflows', () => {
  test('completes PG Owner workspace workflow: sign in, inspect KPIs, manage notifications, view properties', async ({
    page,
  }) => {
    await installWorkspaceApiRoutes(page, 'BUSINESS_OWNER');

    await page.goto('/login');
    await page.locator('input[type="email"]').fill('owner@roomorah.in');
    await page.locator('input[type="password"]').fill('Password@15');
    await page.getByRole('button', { name: /Sign In/i }).click();

    await expect(page).toHaveURL(/\/app$/);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Lakshmi Boys PG' }).first()).toBeVisible();

    // Verify notification badge is visible and mark all read clears unread count
    await expect(page.getByTestId('navbar-unread-badge')).toHaveText('1');
    await page.getByTestId('navbar-notifications-btn').click();
    await expect(page.getByTestId('navbar-notifications-drawer')).toBeVisible();
    await page
      .getByTestId('navbar-notifications-drawer')
      .getByRole('button', { name: /Mark all read/i })
      .click();
    await expect(page.getByTestId('navbar-unread-badge')).toHaveCount(0);

    // Navigate to properties directory via sidebar link
    await page
      .getByRole('link', { name: /Properties/i })
      .first()
      .click();
    await expect(page).toHaveURL(/\/app\/properties$/);
    await expect(page.getByText('Lakshmi Boys PG', { exact: true }).first()).toBeVisible();
  });

  test('enforces Tenant RBAC workspace boundaries and shows personal notifications', async ({
    page,
  }) => {
    await installWorkspaceApiRoutes(page, 'TENANT');

    await page.goto('/app');
    await expect(page.getByRole('heading', { name: /Owner Dashboard Restricted/i })).toBeVisible();
    await expect(page.getByTestId('navbar-unread-badge')).toHaveText('1');
    await page.getByTestId('navbar-notifications-btn').click();
    await expect(
      page
        .getByTestId('navbar-notifications-drawer')
        .getByText('Verify your account email address'),
    ).toBeVisible();

    // Admin/Finance links should not appear for TENANT
    await expect(page.getByRole('link', { name: /Expenses/i })).toHaveCount(0);

    // Direct navigation to protected owner route displays Access Restricted cleanly
    await page.goto('/app/reports');
    await expect(page.getByRole('heading', { name: /Access Restricted/i })).toBeVisible();
  });

  test('verifies mobile (375px) & tablet (768px) layout responsiveness without horizontal overflow', async ({
    page,
  }) => {
    await installWorkspaceApiRoutes(page, 'BUSINESS_OWNER');

    for (const vp of [
      { width: 375, height: 812 },
      { width: 768, height: 1024 },
    ]) {
      await page.setViewportSize(vp);
      await page.goto('/');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

      const publicOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(publicOverflow).toBe(false);

      await page.goto('/app');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      const workspaceOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth,
      );
      expect(workspaceOverflow).toBe(false);
    }

    // Verify mobile hamburger menu toggles nav links cleanly at 375px
    await page.setViewportSize({ width: 375, height: 812 });
    await page.getByRole('button', { name: /Open navigation menu/i }).click();
    await expect(
      page.getByRole('navigation', { name: /Workspace Mobile Navigation/i }),
    ).toBeVisible();
  });
});
