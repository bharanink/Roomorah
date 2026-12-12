import {
  ALL_PERMISSION_KEYS,
  type AuthSessionData,
  type DashboardActivityPayload,
  type DashboardOverviewPayload,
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
      meta: { requestId: 'web-phase4-test', timestamp: new Date().toISOString(), version: '0.1.0' },
    }),
    { status, headers: { 'Content-Type': 'application/json' } },
  );
}

function makeOwnerSession(
  overrides?: Partial<{
    roleName: string;
    permissions: readonly string[];
    activeOrgIndex: number;
  }>,
): AuthSessionData {
  const orgs = [
    {
      id: '00000000-0000-0000-0000-000000000101',
      name: 'MetroStay PG',
      slug: 'metrostay-pg',
      businessType: 'pg' as const,
      ownerId: '00000000-0000-0000-0000-000000000001',
      status: 'active' as const,
      createdAt: '2026-12-11T00:00:00.000Z',
      roleName: overrides?.roleName ?? 'BUSINESS_OWNER',
      roleDisplayName: overrides?.roleName === 'TENANT' ? 'Tenant' : 'Business Owner',
      membershipId: '00000000-0000-0000-0000-000000000201',
    },
    {
      id: '00000000-0000-0000-0000-000000000102',
      name: 'CityNest Hostel',
      slug: 'citynest-hostel',
      businessType: 'hostel' as const,
      ownerId: '00000000-0000-0000-0000-000000000001',
      status: 'active' as const,
      createdAt: '2026-12-11T00:00:00.000Z',
      roleName: 'BUSINESS_OWNER',
      roleDisplayName: 'Business Owner',
      membershipId: '00000000-0000-0000-0000-000000000202',
    },
  ];
  const activeOrg = orgs[overrides?.activeOrgIndex ?? 0]!;

  return {
    user: {
      id: '00000000-0000-0000-0000-000000000001',
      fullName: 'Arjun Subramanian',
      email: 'arjun@roomorah.in',
      phoneNumber: '+919840012345',
      status: 'active',
      emailVerifiedAt: '2026-12-11T00:00:00.000Z',
      preferredLanguage: 'en',
      preferredTheme: 'light',
      createdAt: '2026-12-11T00:00:00.000Z',
      lastLoginAt: '2026-12-11T00:00:00.000Z',
    },
    organizations: orgs,
    activeWorkspace: {
      organization: activeOrg,
      role: {
        id: '00000000-0000-0000-0000-000000000301',
        name: overrides?.roleName ?? 'BUSINESS_OWNER',
        displayName: overrides?.roleName === 'TENANT' ? 'Tenant' : 'Business Owner',
        isSystemRole: true,
      },
      permissions: (overrides?.permissions ??
        ALL_PERMISSION_KEYS) as AuthSessionData['activeWorkspace'] extends infer W
        ? W extends { permissions: infer P }
          ? P
          : never
        : never,
    },
    csrfToken: 'csrf-phase4-token',
  };
}

const prop1Id = '00000000-0000-0000-0000-000000000601';
const prop2Id = '00000000-0000-0000-0000-000000000602';

function makeOverview(options?: {
  selectedPropertyId?: string | null;
  orgIndex?: number;
  financialPermitted?: boolean;
}): DashboardOverviewPayload {
  const session = makeOwnerSession({ activeOrgIndex: options?.orgIndex ?? 0 });
  const props = [
    {
      id: prop1Id,
      organizationId: session.activeWorkspace!.organization.id,
      propertyName: 'Beta Residency',
      propertyCode: 'BETA-01',
      propertyType: 'pg_accommodation' as const,
      description: 'Mens PG',
      contactPerson: 'Arjun',
      contactPhone: '+919840012345',
      email: null,
      addressLine1: '10 Guindy Rd',
      addressLine2: null,
      city: 'Chennai',
      district: 'Chennai',
      state: 'Tamil Nadu',
      postalCode: '600032',
      country: 'India',
      accommodationType: 'male' as const,
      status: 'active' as const,
      createdAt: '2026-12-11T00:00:00.000Z',
      updatedAt: '2026-12-11T00:00:00.000Z',
      settings: {
        id: 'ps-1',
        organizationId: session.activeWorkspace!.organization.id,
        propertyId: prop1Id,
        checkInPolicy: '10:00 AM',
        checkOutPolicy: '11:00 AM',
        receptionPhone: '+919840012345',
        emergencyContact: null,
        visitorPolicy: null,
        foodAvailable: 'available' as const,
        wifiAvailable: true,
        laundryAvailable: true,
        parkingAvailable: false,
        houseRules: null,
        extraSettings: {},
        createdAt: '2026-12-11T00:00:00.000Z',
        updatedAt: '2026-12-11T00:00:00.000Z',
      },
    },
    {
      id: prop2Id,
      organizationId: session.activeWorkspace!.organization.id,
      propertyName: 'Alpha Annex PG',
      propertyCode: 'ALPHA-02',
      propertyType: 'pg_accommodation' as const,
      description: 'Womens PG',
      contactPerson: 'Priya',
      contactPhone: '+919840099887',
      email: null,
      addressLine1: '20 Whitefield Rd',
      addressLine2: null,
      city: 'Bengaluru',
      district: 'Bengaluru',
      state: 'Karnataka',
      postalCode: '560066',
      country: 'India',
      accommodationType: 'female' as const,
      status: 'under_maintenance' as const,
      createdAt: '2026-12-10T00:00:00.000Z',
      updatedAt: '2026-12-10T00:00:00.000Z',
      settings: null,
    },
  ];

  const scopedProps = options?.selectedPropertyId
    ? props.filter((p) => p.id === options.selectedPropertyId)
    : props;

  const activeCount = scopedProps.filter((p) => p.status === 'active').length;
  const inactiveCount = scopedProps.filter((p) => p.status !== 'active').length;
  const finOk = options?.financialPermitted ?? true;

  return {
    organization: session.activeWorkspace!.organization,
    businessProfile: null,
    onboardingProgress: {
      id: 'onb-1',
      organizationId: session.activeWorkspace!.organization.id,
      currentStep: 4,
      completedSteps: [1, 2, 3],
      isCompleted: false,
      completedAt: null,
      createdAt: '2026-12-11T00:00:00.000Z',
      updatedAt: '2026-12-11T00:00:00.000Z',
    },
    selectedPropertyId: options?.selectedPropertyId ?? null,
    selectedProperty: options?.selectedPropertyId ? (scopedProps[0] ?? null) : null,
    period: '30d',
    fromDate: '2026-11-11T00:00:00.000Z',
    toDate: '2026-12-11T00:00:00.000Z',
    kpis: [
      {
        key: 'total_properties',
        availability: 'available',
        value: scopedProps.length,
        unit: 'count',
      },
      { key: 'active_properties', availability: 'available', value: activeCount, unit: 'count' },
      {
        key: 'inactive_properties',
        availability: 'available',
        value: inactiveCount,
        unit: 'count',
      },
      { key: 'total_rooms', availability: 'available', value: 4, unit: 'count' },
      { key: 'total_beds', availability: 'available', value: 8, unit: 'count' },
      { key: 'occupied_beds', availability: 'available', value: 2, unit: 'count' },
      { key: 'vacant_beds', availability: 'available', value: 6, unit: 'count' },
      {
        key: 'occupancy_percentage',
        availability: 'pending_phase',
        value: null,
        unit: 'percent',
        availableAfterPhase: 7,
      },
      {
        key: 'monthly_expected_rent',
        availability: finOk ? 'pending_phase' : 'restricted',
        value: null,
        unit: 'INR',
        availableAfterPhase: 8,
      },
      {
        key: 'rent_collected',
        availability: finOk ? 'pending_phase' : 'restricted',
        value: null,
        unit: 'INR',
        availableAfterPhase: 9,
      },
      {
        key: 'pending_rent',
        availability: finOk ? 'pending_phase' : 'restricted',
        value: null,
        unit: 'INR',
        availableAfterPhase: 9,
      },
      {
        key: 'collection_percentage',
        availability: finOk ? 'pending_phase' : 'restricted',
        value: null,
        unit: 'percent',
        availableAfterPhase: 9,
      },
    ],
    properties: scopedProps,
    allPropertiesSummary: props.map((p) => ({
      id: p.id,
      propertyName: p.propertyName,
      propertyCode: p.propertyCode,
      status: p.status,
      city: p.city,
    })),
    financialOverview: finOk
      ? {
          permitted: true,
          currency: 'INR',
          billingFrequency: 'monthly',
          rentDueDay: 5,
          gracePeriodDays: 3,
          lateFeeType: 'fixed',
          lateFeeValue: '250.00',
          defaultSecurityDeposit: '10000.00',
          rentModuleAvailable: false,
          expenseModuleAvailable: false,
          expectedMonthlyRent: null,
          totalCollectedRent: null,
          outstandingRent: null,
          partialPayments: null,
          overdueRent: null,
          collectionPercentage: null,
          monthlyExpenseTotal: null,
          netOperatingBalance: null,
        }
      : {
          permitted: false,
          currency: 'INR',
          billingFrequency: null,
          rentDueDay: null,
          gracePeriodDays: null,
          lateFeeType: null,
          lateFeeValue: null,
          defaultSecurityDeposit: null,
          rentModuleAvailable: false,
          expenseModuleAvailable: false,
          expectedMonthlyRent: null,
          totalCollectedRent: null,
          outstandingRent: null,
          partialPayments: null,
          overdueRent: null,
          collectionPercentage: null,
          monthlyExpenseTotal: null,
          netOperatingBalance: null,
        },
    propertyDistribution: {
      totalProperties: scopedProps.length,
      byStatus: [{ key: 'active', count: activeCount, percentage: 50 }],
      byAccommodationType: [{ key: 'male', count: 1, percentage: 50 }],
      byCity: [{ city: 'Chennai', count: 1, percentage: 50 }],
      byPropertyType: [{ key: 'pg_accommodation', count: scopedProps.length, percentage: 100 }],
    },
    recentActivities: [],
    notifications: {
      items: [
        {
          id: '00000000-0000-0000-0000-000000000951',
          category: 'onboarding',
          severity: 'warning',
          notificationKey: 'ONBOARDING_INCOMPLETE',
          title: 'Finish organization onboarding',
          message: 'Complete all onboarding steps.',
          actionPath: '/app/onboarding',
          propertyId: null,
          metadata: {},
          isRead: false,
          readAt: null,
          createdAt: '2026-12-11T00:00:00.000Z',
        },
      ],
      unreadCount: 1,
    },
    availableQuickActions: [
      'complete_onboarding',
      'add_property',
      'view_properties',
      'edit_business_profile',
      'edit_preferences',
      'view_activity',
    ],
  };
}

function renderAt(initialPath: string) {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <AppProviders>
        <AppRoutes />
      </AppProviders>
    </MemoryRouter>,
  );
}

describe('Phase 4 Web Owner Dashboard, Analytics, Activity & Alerts', () => {
  it('renders live KPIs, INR financial defaults, property overview, activity pagination, notifications & property filter', async () => {
    const user = userEvent.setup();
    let currentSession = makeOwnerSession();
    let activeOrgIdx = 0;

    const activityPage1: DashboardActivityPayload = {
      items: [
        {
          id: 'act-1',
          action: 'PROPERTY_CREATED',
          targetType: 'property',
          targetId: prop1Id,
          actorName: 'Arjun Subramanian',
          propertyName: 'Beta Residency',
          metadata: {},
          createdAt: '2026-12-11T09:00:00.000Z',
        },
      ],
      page: 1,
      limit: 6,
      total: 2,
      totalPages: 2,
    };
    const activityPage2: DashboardActivityPayload = {
      items: [
        {
          id: 'act-2',
          action: 'BUSINESS_PROFILE_CREATED',
          targetType: 'business_profile',
          targetId: 'bp-1',
          actorName: 'Arjun Subramanian',
          propertyName: null,
          metadata: {},
          createdAt: '2026-12-10T09:00:00.000Z',
        },
      ],
      page: 2,
      limit: 6,
      total: 2,
      totalPages: 2,
    };

    const fetchMock = vi
      .fn()
      .mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? 'GET').toUpperCase();

        if (url.endsWith('/auth/me')) return jsonResponse(currentSession);
        if (url.includes('/dashboard/overview')) {
          const parsedUrl = new URL(url, 'http://localhost');
          const propId = parsedUrl.searchParams.get('propertyId');
          return jsonResponse(makeOverview({ selectedPropertyId: propId, orgIndex: activeOrgIdx }));
        }
        if (url.includes('/dashboard/activity')) {
          const parsedUrl = new URL(url, 'http://localhost');
          const page = Number(parsedUrl.searchParams.get('page') ?? '1');
          return jsonResponse(page === 2 ? activityPage2 : activityPage1);
        }
        if (url.endsWith('/dashboard/preferences') && method === 'PUT') {
          return jsonResponse({
            preference: {
              selectedPropertyId: prop1Id,
              defaultPeriod: '30d',
              updatedAt: '2026-12-11T10:00:00.000Z',
            },
          });
        }
        if (url.includes('/dashboard/notifications/') && url.endsWith('/read')) {
          return jsonResponse({ unreadCount: 0 });
        }
        if (url.includes('/organizations/00000000-0000-0000-0000-000000000102/switch')) {
          activeOrgIdx = 1;
          currentSession = makeOwnerSession({ activeOrgIndex: 1 });
          return jsonResponse(currentSession);
        }
        return jsonResponse({ code: 'NOT_FOUND', message: 'Not found' }, 404);
      });
    vi.stubGlobal('fetch', fetchMock);

    renderAt('/app');

    // KPIs: 2 total, 1 active, 1 inactive, live 4 rooms, + future Phase 8 badge
    expect(await screen.findByTestId('kpi-value-total_properties')).toHaveTextContent('2');
    expect(screen.getByTestId('kpi-value-active_properties')).toHaveTextContent('1');
    expect(screen.getByTestId('kpi-value-inactive_properties')).toHaveTextContent('1');
    expect(screen.getByTestId('kpi-value-total_rooms')).toHaveTextContent('4');
    expect(screen.getAllByText(/Available after Phase 8/i).length).toBeGreaterThanOrEqual(1);

    // Quick actions & INR financial defaults
    expect(screen.getByRole('link', { name: /Add Property/i })).toBeInTheDocument();
    expect(screen.getByText(/₹10,000/i)).toBeInTheDocument();

    // Unread notification badge visible & Mark read clears it
    expect(screen.getByTestId('navbar-unread-badge')).toHaveTextContent('1');
    await user.click(screen.getByRole('button', { name: /Mark read/i }));
    await waitFor(() => {
      expect(screen.queryByTestId('navbar-unread-badge')).not.toBeInTheDocument();
    });

    // Recent activity pagination works
    expect(await screen.findByText('PROPERTY CREATED', { selector: 'span' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Next/i }));
    expect(
      await screen.findByText('BUSINESS PROFILE CREATED', { selector: 'span' }),
    ).toBeInTheDocument();

    // Select single property in dashboard Property Scope filter updates KPI to 1
    const selects = screen.getAllByLabelText(/Property Scope/i);
    await user.selectOptions(selects[0]!, prop1Id);
    await waitFor(() => {
      expect(screen.getByTestId('kpi-value-total_properties')).toHaveTextContent('1');
    });

    // Switch organization in header reloads overview for CityNest Hostel
    await user.click(screen.getByRole('button', { name: /Switch Organization/i }));
    await user.click(await screen.findByRole('menuitemradio', { name: /CityNest Hostel/i }));
    expect(
      await screen.findByText(/Live operations overview for CityNest Hostel/i),
    ).toBeInTheDocument();
  });

  it('blocks TENANT from owner dashboard and hides financial overview from WARDEN', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/auth/me')) {
          return jsonResponse(
            makeOwnerSession({
              roleName: 'TENANT',
              permissions: ['dashboard.view', 'rent.view', 'complaints.view'],
            }),
          );
        }
        return jsonResponse({});
      }),
    );

    const { unmount } = renderAt('/app');
    expect(await screen.findByText(/Owner Dashboard Restricted/i)).toBeInTheDocument();
    unmount();

    // Warden sees overview without financial data, plus Tamil + Dark mode
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/auth/me')) {
          return jsonResponse(
            makeOwnerSession({
              roleName: 'WARDEN',
              permissions: ['dashboard.view', 'owner_dashboard.view', 'properties.view'],
            }),
          );
        }
        if (url.includes('/dashboard/overview')) {
          return jsonResponse(makeOverview({ financialPermitted: false }));
        }
        if (url.includes('/dashboard/activity')) {
          return jsonResponse({ items: [], page: 1, limit: 6, total: 0, totalPages: 1 });
        }
        return jsonResponse({});
      }),
    );

    renderAt('/app');
    expect(await screen.findByText(/Financial Overview Restricted/i)).toBeInTheDocument();
    expect(screen.getByText(/No recent activity yet/i)).toBeInTheDocument();

    // Tamil & Dark mode checks
    await user.click(screen.getByLabelText(/Select language/i));
    await user.click(await screen.findByRole('menuitemradio', { name: /தமிழ்/i }));
    expect(await screen.findByText(/நிதித் தகவல் கட்டுப்படுத்தப்பட்டது/i)).toBeInTheDocument();

    await user.click(screen.getByTestId('workspace-theme-toggle'));
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });
});
