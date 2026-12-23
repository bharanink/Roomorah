import { expect, test, type Page } from '@playwright/test';

const ALL_PERMS = [
  'dashboard.view',
  'organization.view',
  'organization.update',
  'users.view',
  'users.manage',
  'business_profile.view',
  'business_profile.manage',
  'properties.view',
  'properties.create',
  'properties.update',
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
  'rooms.manage',
  'tenants.view',
  'tenants.create',
  'tenants.manage',
  'allocations.view',
  'allocations.manage',
  'billing.view',
  'payments.view',
  'payments.collect',
  'expenses.view',
  'expenses.create',
  'reports.view',
  'complaints.view',
  'complaints.create',
  'complaints.manage',
];

async function installPhase16Routes(page: Page) {
  let savedLang = 'en';
  let savedTheme = 'light';
  const complaints: Array<Record<string, unknown>> = [
    {
      id: 'cmp-e2e-1',
      organizationId: 'org-e2e-1',
      propertyId: 'prop-e2e-1',
      propertyName: 'Lakshmi PG',
      roomId: null,
      bedId: null,
      tenantId: null,
      tenantName: 'Karthik',
      reportedByUserId: 'user-e2e-1',
      reportedByName: 'Priya Sharma',
      complaintCode: 'CMP-1001',
      category: 'water_problems',
      title: 'Geyser slow heating on Floor 2',
      description: 'Hot water heater takes 25 minutes.',
      priority: 'high',
      status: 'submitted',
      ownerResponse: null,
      resolvedAt: null,
      resolvedByUserId: null,
      reopenedCount: 0,
      commentsCount: 0,
      attachmentsCount: 0,
      createdAt: '2026-12-19T10:00:00.000Z',
      updatedAt: '2026-12-19T10:00:00.000Z',
      comments: [],
      attachments: [],
      statusHistory: [
        {
          id: 'hist-1',
          complaintId: 'cmp-e2e-1',
          previousStatus: null,
          newStatus: 'submitted',
          changedByUserId: 'user-e2e-1',
          changedByName: 'Priya Sharma',
          note: 'Initial submission',
          createdAt: '2026-12-19T10:00:00.000Z',
        },
      ],
    },
  ];

  const makeSession = () => ({
    user: {
      id: 'user-e2e-1',
      fullName: 'Priya Sharma',
      email: 'priya.pgowner@gmail.com',
      phoneNumber: '+919840012345',
      status: 'active',
      emailVerifiedAt: '2026-12-19T00:00:00.000Z',
      preferredLanguage: savedLang,
      preferredTheme: savedTheme,
      createdAt: '2026-12-19T00:00:00.000Z',
      lastLoginAt: '2026-12-19T10:00:00.000Z',
    },
    organizations: [
      {
        id: 'org-e2e-1',
        name: 'Lakshmi PG Homes',
        slug: 'lakshmi-pg-homes',
        businessType: 'pg',
        ownerId: 'user-e2e-1',
        status: 'active',
        createdAt: '2026-12-19T00:00:00.000Z',
        roleName: 'BUSINESS_OWNER',
        roleDisplayName: 'Business Owner',
        membershipId: 'mem-e2e-1',
      },
    ],
    activeWorkspace: {
      organization: {
        id: 'org-e2e-1',
        name: 'Lakshmi PG Homes',
        slug: 'lakshmi-pg-homes',
        businessType: 'pg',
        ownerId: 'user-e2e-1',
        status: 'active',
        createdAt: '2026-12-19T00:00:00.000Z',
        roleName: 'BUSINESS_OWNER',
        roleDisplayName: 'Business Owner',
        membershipId: 'mem-e2e-1',
      },
      role: {
        id: 'role-e2e-owner',
        name: 'BUSINESS_OWNER',
        displayName: 'Business Owner',
        isSystemRole: true,
      },
      permissions: ALL_PERMS,
    },
    csrfToken: 'csrf-e2e-p16',
  });

  await page.route('**/api/v1/**', async (route) => {
    const req = route.request();
    const url = new URL(req.url());
    const pathname = url.pathname;
    const method = req.method();
    const ok = (data: unknown, status = 200) =>
      route.fulfill({
        status,
        contentType: 'application/json',
        body: JSON.stringify({
          success: true,
          data,
          meta: { requestId: 'e2e-p16', timestamp: '2026-12-19T12:00:00.000Z', version: '0.1.0' },
        }),
      });

    if (pathname === '/api/v1/auth/login' && method === 'POST') {
      return ok(makeSession());
    }
    if (pathname === '/api/v1/auth/me' && method === 'PATCH') {
      const body = JSON.parse(req.postData() ?? '{}') as {
        preferredLanguage?: string;
        preferredTheme?: string;
      };
      if (body.preferredLanguage) savedLang = body.preferredLanguage;
      if (body.preferredTheme) savedTheme = body.preferredTheme;
      return ok(makeSession());
    }
    if (pathname === '/api/v1/auth/me') {
      return ok(makeSession());
    }
    if (pathname === '/api/v1/dashboard/overview') {
      return ok({
        organization: makeSession().activeWorkspace.organization,
        businessProfile: null,
        onboardingProgress: {
          currentStep: 1,
          completedSteps: [],
          isCompleted: false,
          completedAt: null,
          updatedAt: '2026-12-19T10:00:00.000Z',
        },
        selectedPropertyId: null,
        selectedProperty: null,
        period: '30d',
        fromDate: '2026-11-20',
        toDate: '2026-12-19',
        kpis: [
          {
            key: 'total_properties',
            value: 1,
            unit: 'count',
            availability: 'available',
            availableAfterPhase: null,
          },
          {
            key: 'vacant_beds',
            value: 4,
            unit: 'count',
            availability: 'available',
            availableAfterPhase: null,
          },
        ],
        properties: [],
        allPropertiesSummary: [
          {
            id: 'prop-e2e-1',
            propertyName: 'Lakshmi PG',
            propertyCode: 'LPG01',
            status: 'active',
            city: 'Chennai',
          },
        ],
        financialOverview: {
          currency: 'INR',
          permitted: true,
          expectedMonthlyRent: 24000,
          collectedRent: 16000,
          outstandingRent: 8000,
          partialPaymentsAmount: 0,
          overdueRent: 0,
          collectionPercentage: 66.7,
          monthlyExpenseTotal: 5000,
          netOperatingBalance: 11000,
          availableFromBillingPhase: 8,
          availableFromPaymentsPhase: 9,
          availableFromExpensesPhase: 10,
        },
        propertyDistribution: {
          totalProperties: 1,
          byStatus: [{ key: 'active', count: 1, percentage: 100 }],
          byAccommodationType: [{ key: 'co_ed', count: 1, percentage: 100 }],
          byCity: [{ city: 'Chennai', count: 1, percentage: 100 }],
        },
        recentActivities: [],
        notifications: { items: [], unreadCount: 0 },
        availableQuickActions: ['complete_onboarding', 'add_property', 'view_properties'],
        complaintSummary: {
          totalComplaints: complaints.length,
          submittedCount: complaints.filter((c) => c.status === 'submitted').length,
          acknowledgedCount: 0,
          inProgressCount: 0,
          resolvedCount: complaints.filter((c) => c.status === 'resolved').length,
          reopenedCount: complaints.filter((c) => c.status === 'reopened').length,
          openComplaintsCount: complaints.filter((c) => c.status !== 'resolved').length,
          urgentOpenCount: 0,
        },
      });
    }
    if (pathname === '/api/v1/dashboard/notifications') {
      return ok({ items: [], unreadCount: 0 });
    }
    if (pathname === '/api/v1/dashboard/activity') {
      return ok({ items: [], page: 1, limit: 10, total: 0, totalPages: 1 });
    }
    if (pathname === '/api/v1/properties') {
      return ok({
        properties: [
          {
            id: 'prop-e2e-1',
            propertyName: 'Lakshmi PG',
            propertyCode: 'LPG01',
            status: 'active',
            city: 'Chennai',
          },
        ],
      });
    }
    if (pathname === '/api/v1/onboarding') {
      return ok({
        businessProfile: null,
        progress: {
          currentStep: 1,
          completedSteps: [],
          isCompleted: false,
          completedAt: null,
          updatedAt: '2026-12-19T10:00:00.000Z',
        },
      });
    }
    if (pathname === '/api/v1/onboarding/complete' && method === 'POST') {
      return ok({
        progress: {
          currentStep: 8,
          completedSteps: [1, 2, 3, 4, 5, 6, 7, 8],
          isCompleted: true,
          completedAt: '2026-12-19T12:00:00.000Z',
          updatedAt: '2026-12-19T12:00:00.000Z',
        },
      });
    }
    if (pathname === '/api/v1/complaints' && method === 'POST') {
      const body = JSON.parse(req.postData() ?? '{}') as Record<string, unknown>;
      const created = {
        ...complaints[0],
        id: 'cmp-e2e-2',
        complaintCode: 'CMP-1002',
        category: body.category ?? 'wifi_internet',
        priority: body.priority ?? 'urgent',
        title: body.title ?? 'Wi-Fi offline',
        description: body.description ?? 'Router down',
        status: 'submitted',
      };
      complaints.unshift(created);
      return ok({ complaint: created }, 201);
    }
    if (pathname === '/api/v1/complaints') {
      return ok({
        summary: {
          totalComplaints: complaints.length,
          submittedCount: complaints.filter((c) => c.status === 'submitted').length,
          acknowledgedCount: 0,
          inProgressCount: 0,
          resolvedCount: complaints.filter((c) => c.status === 'resolved').length,
          reopenedCount: complaints.filter((c) => c.status === 'reopened').length,
          openComplaintsCount: complaints.filter((c) => c.status !== 'resolved').length,
          urgentOpenCount: 0,
        },
        items: complaints,
        page: 1,
        limit: 12,
        total: complaints.length,
        totalPages: 1,
      });
    }
    if (
      pathname.startsWith('/api/v1/complaints/') &&
      pathname.endsWith('/reopen') &&
      method === 'POST'
    ) {
      const id = pathname.split('/')[4];
      const item = complaints.find((c) => c.id === id) ?? complaints[0]!;
      item.status = 'reopened';
      item.reopenedCount = Number(item.reopenedCount ?? 0) + 1;
      return ok({ complaint: item });
    }
    if (pathname.startsWith('/api/v1/complaints/') && method === 'PATCH') {
      const id = pathname.split('/')[4];
      const body = JSON.parse(req.postData() ?? '{}') as Record<string, unknown>;
      const item = complaints.find((c) => c.id === id) ?? complaints[0]!;
      if (body.status) item.status = body.status;
      if (body.ownerResponse !== undefined) item.ownerResponse = body.ownerResponse;
      return ok({ complaint: item });
    }
    if (pathname.startsWith('/api/v1/complaints/')) {
      const id = pathname.split('/')[4];
      const item = complaints.find((c) => c.id === id) ?? complaints[0]!;
      return ok({ complaint: item });
    }
    return ok({});
  });
}

test.describe('Phase 16 E2E: Personal Email Auth, Show Password, 20-Language RTL, Complaints & Mobile', () => {
  test('signs in with personal gmail, toggles password visibility, switches to Arabic RTL & Dark mode, and runs Complaints resolve -> reopen', async ({
    page,
  }) => {
    await installPhase16Routes(page);

    await page.goto('/login');
    const passwordInput = page.locator('input[type="password"]').first();
    await expect(passwordInput).toBeVisible();

    const toggleBtn = page.locator('[data-testid^="toggle-password-"]').first();
    await toggleBtn.click();
    await expect(page.locator('input[name="password"]')).toHaveAttribute('type', 'text');

    await page.getByLabel(/email/i).fill('priya.pgowner@gmail.com');
    await page.locator('input[name="password"]').fill('StrongPass123');
    await page.getByRole('button', { name: /sign in/i }).click();

    await expect(page).toHaveURL(/\/app/);
    await expect(page.getByRole('heading', { name: /Priya Sharma/i })).toBeVisible();

    // Navigate to Complaints Hub
    await page.goto('/app/complaints');
    await expect(page.getByText('Geyser slow heating on Floor 2').first()).toBeVisible();

    // Open complaint detail -> Resolve -> Reopen
    await page.getByRole('link', { name: 'Geyser slow heating on Floor 2' }).first().click();
    await expect(page).toHaveURL(/\/app\/complaints\/cmp-e2e-1/);

    await page.getByLabel(/status/i).selectOption('resolved');
    await page.getByLabel(/response message/i).fill('Thermostat replaced cleanly.');
    await page.getByRole('button', { name: /update complaint/i }).click();
    await expect(page.getByText('Thermostat replaced cleanly.').first()).toBeVisible();

    await page.getByTestId('open-reopen-btn').click();
    await page.getByPlaceholder(/explain why/i).fill('Still lukewarm after 10 minutes');
    await page.getByRole('button', { name: /confirm reopen/i }).click();
    await expect(page.getByText(/reopened/i).first()).toBeVisible();

    // Dark mode toggle + Arabic RTL switch via URL
    await page.getByTestId('workspace-theme-toggle').click();
    await expect(page.locator('html')).toHaveClass(/dark/);

    await page.goto('/ar/app/complaints');
    await expect(page.locator('html')).toHaveAttribute('dir', 'rtl');
  });

  test('verifies zero horizontal overflow on Desktop, Tablet, and Mobile viewports', async ({
    page,
  }) => {
    await installPhase16Routes(page);

    for (const vp of [
      { width: 1280, height: 800 },
      { width: 768, height: 1024 },
      { width: 375, height: 812 },
    ]) {
      await page.setViewportSize(vp);
      await page.goto('/app/complaints');
      await expect(
        page.locator('a:visible', { hasText: 'Geyser slow heating on Floor 2' }).first(),
      ).toBeVisible();
      const overflowPx = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflowPx, `Horizontal overflow on ${vp.width}x${vp.height}`).toBeLessThanOrEqual(2);
    }
  });
});
