import {
  ALL_PERMISSION_KEYS,
  type AuthSessionData,
  type BusinessProfileData,
  type OnboardingStatePayload,
  type OrganizationPreferencesData,
  type PropertyData,
  type PropertySettingsData,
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
      meta: { requestId: 'web-phase3-test', timestamp: new Date().toISOString(), version: '0.1.0' },
    }),
    { status, headers: { 'Content-Type': 'application/json' } },
  );
}

function makeSession(permissions: readonly string[] = ALL_PERMISSION_KEYS): AuthSessionData {
  return {
    user: {
      id: '00000000-0000-0000-0000-000000000001',
      fullName: 'Meera Nair',
      email: 'meera@roomorah.in',
      phoneNumber: '9840012345',
      status: 'active',
      emailVerifiedAt: '2026-12-11T00:00:00.000Z',
      preferredLanguage: 'en',
      preferredTheme: 'light',
      createdAt: '2026-12-11T00:00:00.000Z',
      lastLoginAt: '2026-12-11T00:00:00.000Z',
    },
    organizations: [
      {
        id: '00000000-0000-0000-0000-000000000101',
        name: 'Sri Lakshmi PG',
        slug: 'sri-lakshmi-pg',
        businessType: 'pg',
        ownerId: '00000000-0000-0000-0000-000000000001',
        status: 'active',
        createdAt: '2026-12-11T00:00:00.000Z',
        roleName: 'BUSINESS_OWNER',
        roleDisplayName: 'Business Owner',
        membershipId: '00000000-0000-0000-0000-000000000201',
      },
    ],
    activeWorkspace: {
      organization: {
        id: '00000000-0000-0000-0000-000000000101',
        name: 'Sri Lakshmi PG',
        slug: 'sri-lakshmi-pg',
        businessType: 'pg',
        ownerId: '00000000-0000-0000-0000-000000000001',
        status: 'active',
        createdAt: '2026-12-11T00:00:00.000Z',
        roleName: 'BUSINESS_OWNER',
        roleDisplayName: 'Business Owner',
        membershipId: '00000000-0000-0000-0000-000000000201',
      },
      role: {
        id: '00000000-0000-0000-0000-000000000301',
        name: 'BUSINESS_OWNER',
        displayName: 'Business Owner',
        isSystemRole: true,
      },
      permissions: permissions as AuthSessionData['activeWorkspace'] extends infer W
        ? W extends { permissions: infer P }
          ? P
          : never
        : never,
    },
    csrfToken: 'csrf-web-phase3',
  };
}

const sampleProfile: BusinessProfileData = {
  id: '00000000-0000-0000-0000-000000000501',
  organizationId: '00000000-0000-0000-0000-000000000101',
  businessName: 'Sri Lakshmi Accommodations Pvt Ltd',
  displayName: 'Sri Lakshmi PG',
  businessType: 'pg_accommodation',
  logoPath: null,
  logoMimeType: null,
  logoSizeBytes: null,
  hasLogo: false,
  primaryContactName: 'Meera Nair',
  contactEmail: 'meera@roomorah.in',
  contactPhone: '+919840012345',
  alternatePhone: null,
  website: 'https://srilakshmipg.in',
  addressLine1: '14 Velachery Main Rd',
  addressLine2: null,
  city: 'Chennai',
  district: 'Chennai',
  state: 'Tamil Nadu',
  postalCode: '600042',
  country: 'India',
  description: 'Clean women and men PG accommodations in Chennai.',
  createdAt: '2026-12-11T00:00:00.000Z',
  updatedAt: '2026-12-11T00:00:00.000Z',
};

const sampleProperty: PropertyData = {
  id: '00000000-0000-0000-0000-000000000601',
  organizationId: '00000000-0000-0000-0000-000000000101',
  propertyName: 'Sri Lakshmi Mens Block',
  propertyCode: 'SLPG-01',
  propertyType: 'pg_accommodation',
  description: 'Near metro station',
  contactPerson: 'Meera Nair',
  contactPhone: '+919840012345',
  email: 'block1@srilakshmipg.in',
  addressLine1: '14 Velachery Main Rd',
  addressLine2: null,
  city: 'Chennai',
  district: 'Chennai',
  state: 'Tamil Nadu',
  postalCode: '600042',
  country: 'India',
  accommodationType: 'male',
  status: 'active',
  createdAt: '2026-12-11T00:00:00.000Z',
  updatedAt: '2026-12-11T00:00:00.000Z',
};

const sampleSettings: PropertySettingsData = {
  id: '00000000-0000-0000-0000-000000000701',
  organizationId: '00000000-0000-0000-0000-000000000101',
  propertyId: sampleProperty.id,
  checkInPolicy: '10:00 AM',
  checkOutPolicy: '11:00 AM',
  receptionPhone: '+919840012345',
  emergencyContact: '+919840099999',
  visitorPolicy: 'Visitors allowed until 7 PM.',
  foodAvailable: 'available',
  wifiAvailable: true,
  laundryAvailable: true,
  parkingAvailable: false,
  houseRules: 'Gate closes at 10:30 PM.',
  extraSettings: {},
  createdAt: '2026-12-11T00:00:00.000Z',
  updatedAt: '2026-12-11T00:00:00.000Z',
};

const samplePreferences: OrganizationPreferencesData = {
  id: '00000000-0000-0000-0000-000000000801',
  organizationId: '00000000-0000-0000-0000-000000000101',
  defaultCurrency: 'INR',
  billingFrequency: 'monthly',
  rentDueDay: 5,
  gracePeriodDays: 3,
  lateFeeType: 'fixed',
  lateFeeValue: '250.00',
  defaultSecurityDeposit: '10000.00',
  paymentRemindersEnabled: true,
  receiptDisplayName: 'Sri Lakshmi PG',
  createdAt: '2026-12-11T00:00:00.000Z',
  updatedAt: '2026-12-11T00:00:00.000Z',
};

function renderAt(initialPath: string) {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <AppProviders>
        <AppRoutes />
      </AppProviders>
    </MemoryRouter>,
  );
}

describe('Phase 3 Web Workspace — Onboarding, Business Profile, Properties & Preferences', () => {
  it('completes the full 6-step onboarding wizard and redirects to the dashboard', async () => {
    const user = userEvent.setup();
    let onboardingState: OnboardingStatePayload = {
      progress: {
        id: '00000000-0000-0000-0000-000000000901',
        organizationId: '00000000-0000-0000-0000-000000000101',
        currentStep: 1,
        completedSteps: [],
        isCompleted: false,
        completedAt: null,
        createdAt: '2026-12-11T00:00:00.000Z',
        updatedAt: '2026-12-11T00:00:00.000Z',
      },
      businessProfile: null,
      properties: [],
      firstPropertySettings: null,
      organizationPreferences: null,
    };

    const fetchMock = vi
      .fn()
      .mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? 'GET').toUpperCase();

        if (url.endsWith('/auth/me')) return jsonResponse(makeSession());
        if (url.endsWith('/onboarding')) return jsonResponse(onboardingState);
        if (url.endsWith('/onboarding/progress') && method === 'PUT') {
          const body = JSON.parse(String(init?.body ?? '{}'));
          onboardingState = {
            ...onboardingState,
            progress: { ...onboardingState.progress, ...body },
          };
          return jsonResponse({ progress: onboardingState.progress });
        }
        if (url.endsWith('/business-profile') && method === 'POST') {
          onboardingState = { ...onboardingState, businessProfile: sampleProfile };
          return jsonResponse({ businessProfile: sampleProfile }, 201);
        }
        if (url.endsWith('/properties') && method === 'POST') {
          onboardingState = { ...onboardingState, properties: [sampleProperty] };
          return jsonResponse({ property: sampleProperty }, 201);
        }
        if (url.includes('/settings') && method === 'PUT') {
          onboardingState = { ...onboardingState, firstPropertySettings: sampleSettings };
          return jsonResponse({ settings: sampleSettings });
        }
        if (url.endsWith('/organization-preferences') && method === 'PUT') {
          onboardingState = { ...onboardingState, organizationPreferences: samplePreferences };
          return jsonResponse({ preferences: samplePreferences });
        }
        if (url.endsWith('/onboarding/complete') && method === 'POST') {
          onboardingState = {
            ...onboardingState,
            progress: {
              ...onboardingState.progress,
              isCompleted: true,
              completedAt: '2026-12-11T05:00:00.000Z',
            },
          };
          return jsonResponse({ progress: onboardingState.progress });
        }
        if (url.includes('/dashboard/overview')) {
          return jsonResponse({
            organization: makeSession().activeWorkspace!.organization,
            businessProfile: onboardingState.businessProfile,
            onboardingProgress: onboardingState.progress,
            selectedPropertyId: null,
            selectedProperty: null,
            period: '30d',
            fromDate: '2026-11-11T00:00:00.000Z',
            toDate: '2026-12-11T00:00:00.000Z',
            kpis: [],
            properties: onboardingState.properties.map((p) => ({ ...p, settings: null })),
            allPropertiesSummary: onboardingState.properties.map((p) => ({
              id: p.id,
              propertyName: p.propertyName,
              propertyCode: p.propertyCode,
              status: p.status,
              city: p.city,
            })),
            financialOverview: {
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
              totalProperties: onboardingState.properties.length,
              byStatus: [],
              byAccommodationType: [],
              byCity: [],
              byPropertyType: [],
            },
            recentActivities: [],
            notifications: { items: [], unreadCount: 0 },
            availableQuickActions: [],
          });
        }
        if (url.includes('/dashboard/activity')) {
          return jsonResponse({ items: [], page: 1, limit: 6, total: 0, totalPages: 1 });
        }
        return jsonResponse({ code: 'NOT_FOUND', message: `Unhandled ${url}` }, 404);
      });
    vi.stubGlobal('fetch', fetchMock);

    renderAt('/app/onboarding');

    // Step 1: Welcome
    expect(
      await screen.findByRole('heading', { name: /Welcome to Roomorah/i }),
    ).toBeInTheDocument();
    await user.click(await screen.findByRole('button', { name: /Save & Continue/i }));

    // Step 2: Business Profile — inline validation check first
    expect(await screen.findByLabelText(/Business Legal Name/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Save & Continue/i }));
    expect(await screen.findAllByRole('alert')).not.toHaveLength(0);

    await user.type(screen.getByLabelText(/Business Legal Name/i), sampleProfile.businessName);
    await user.type(screen.getByLabelText(/Business Display Name/i), sampleProfile.displayName);
    await user.type(
      screen.getByLabelText(/Primary Contact Name/i),
      sampleProfile.primaryContactName,
    );
    await user.type(screen.getByLabelText(/Contact Email/i), sampleProfile.contactEmail);
    await user.type(screen.getByLabelText(/Contact Phone/i), sampleProfile.contactPhone);
    await user.type(screen.getByLabelText(/Address Line 1/i), sampleProfile.addressLine1);
    await user.type(screen.getByLabelText(/^City$/i), sampleProfile.city);
    await user.type(screen.getByLabelText(/^District$/i), sampleProfile.district);
    await user.type(screen.getByLabelText(/^State$/i), sampleProfile.state);
    await user.type(screen.getByLabelText(/Postal \/ PIN Code/i), sampleProfile.postalCode);
    await user.click(screen.getByRole('button', { name: /Save & Continue/i }));

    // Step 3: First PG Property
    expect(await screen.findByLabelText(/Property Name/i)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Property Name/i), sampleProperty.propertyName);
    await user.type(screen.getByLabelText(/Property Code/i), sampleProperty.propertyCode);
    await user.type(screen.getByLabelText(/Contact Person/i), sampleProperty.contactPerson);
    await user.type(screen.getByLabelText(/Contact Phone/i), sampleProperty.contactPhone);
    await user.type(screen.getByLabelText(/Address Line 1/i), sampleProperty.addressLine1);
    await user.type(screen.getByLabelText(/^City$/i), sampleProperty.city);
    await user.type(screen.getByLabelText(/^District$/i), sampleProperty.district);
    await user.type(screen.getByLabelText(/^State$/i), sampleProperty.state);
    await user.type(screen.getByLabelText(/Postal \/ PIN Code/i), sampleProperty.postalCode);
    await user.click(screen.getByRole('button', { name: /Save & Continue/i }));

    // Step 4: Operational Settings
    expect(await screen.findByLabelText(/Check-In Policy/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Save & Continue/i }));

    // Step 5: Financial Defaults
    expect(
      await screen.findByLabelText(/Invoice \/ Receipt Business Display Name/i),
    ).toBeInTheDocument();
    const receiptInput = screen.getByLabelText(/Invoice \/ Receipt Business Display Name/i);
    await user.clear(receiptInput);
    await user.type(receiptInput, 'Sri Lakshmi PG');
    await user.click(screen.getByRole('button', { name: /Save & Continue/i }));

    // Step 6: Review & Complete
    expect(await screen.findByRole('button', { name: /Complete Onboarding/i })).toBeEnabled();
    await user.click(screen.getByRole('button', { name: /Complete Onboarding/i }));

    await waitFor(() => {
      expect(screen.getByText(/^Onboarding Complete$/i)).toBeInTheDocument();
    });
  }, 15_000);

  it('resumes onboarding from persisted step, uploads/removes business logo, and manages properties', async () => {
    const user = userEvent.setup();
    let profile: BusinessProfileData = { ...sampleProfile };
    let properties: PropertyData[] = [];

    const fetchMock = vi
      .fn()
      .mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? 'GET').toUpperCase();

        if (url.endsWith('/auth/me')) return jsonResponse(makeSession());
        if (url.endsWith('/onboarding')) {
          return jsonResponse({
            progress: {
              id: 'prog-1',
              organizationId: sampleProfile.organizationId,
              currentStep: 3,
              completedSteps: [1, 2],
              isCompleted: false,
              completedAt: null,
              createdAt: '2026-12-11T00:00:00.000Z',
              updatedAt: '2026-12-11T00:00:00.000Z',
            },
            businessProfile: profile,
            properties: [],
            firstPropertySettings: null,
            organizationPreferences: null,
          });
        }
        if (url.endsWith('/business-profile') && method === 'GET') {
          return jsonResponse({ businessProfile: profile });
        }
        if (url.endsWith('/business-profile/logo') && method === 'POST') {
          profile = {
            ...profile,
            hasLogo: true,
            logoPath: 'organizations/org-1/logo/test.png',
            logoMimeType: 'image/png',
          };
          return jsonResponse({ businessProfile: profile });
        }
        if (url.endsWith('/business-profile/logo') && method === 'DELETE') {
          profile = {
            ...profile,
            hasLogo: false,
            logoPath: null,
            logoMimeType: null,
          };
          return jsonResponse({ businessProfile: profile });
        }
        if (url.includes('/business-profile/logo') && method === 'GET') {
          return new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47]), {
            status: 200,
            headers: { 'Content-Type': 'image/png' },
          });
        }
        if (url.includes('/api/v1/properties') && method === 'GET') {
          return jsonResponse({ properties });
        }
        if (url.endsWith('/status') && method === 'PATCH') {
          properties = [{ ...sampleProperty, status: 'inactive' }];
          return jsonResponse({ property: properties[0] });
        }
        return jsonResponse({ code: 'NOT_FOUND', message: 'Not found' }, 404);
      });
    vi.stubGlobal('fetch', fetchMock);

    // Resumes at step 3 (First PG Property)
    renderAt('/app/onboarding');
    expect(await screen.findByText(/Step 3 of 6/i)).toBeInTheDocument();

    // Navigate to Business Profile via sidebar & upload/remove logo
    await user.click(screen.getByRole('link', { name: /Business Profile/i }));
    expect(await screen.findByText(/Business Logo/i)).toBeInTheDocument();

    const fileInput = screen.getByLabelText(/Upload Logo/i);
    const pngFile = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'logo.png', {
      type: 'image/png',
    });
    await user.upload(fileInput, pngFile);
    expect(await screen.findByRole('button', { name: /Remove Logo/i })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Remove Logo/i }));
    expect(await screen.findByText(/Remove business logo\?/i)).toBeInTheDocument();
    const confirmRemoveBtns = screen.getAllByRole('button', { name: /Remove Logo/i });
    await user.click(confirmRemoveBtns[confirmRemoveBtns.length - 1]!);
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    // Navigate to Properties List -> shows EmptyState initially
    await user.click(screen.getByRole('link', { name: /PG Properties/i }));
    expect(await screen.findByText(/No PG properties registered yet/i)).toBeInTheDocument();

    // Populate property and trigger search + deactivate modal
    properties = [sampleProperty];
    await user.type(screen.getByLabelText(/Search by property name/i), 'SLPG');
    expect(await screen.findByText('Sri Lakshmi Mens Block')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /^Deactivate$/i }));
    expect(await screen.findByText(/Update property status\?/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /^Inactive$/i }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('enforces RBAC permissions, Tamil localization, and Dark mode across workspace routes', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/auth/me')) {
          return jsonResponse(
            makeSession(['dashboard.view', 'business_profile.view', 'properties.view']),
          );
        }
        if (url.endsWith('/business-profile')) {
          return jsonResponse({ businessProfile: sampleProfile });
        }
        return jsonResponse({ properties: [] });
      }),
    );

    // User without organization_preferences.view hits UnauthorizedPage
    renderAt('/app/preferences');
    expect(await screen.findByText(/Access Restricted/i)).toBeInTheDocument();

    // Tamil route renders Tamil workspace labels and toggles Dark mode cleanly
    await user.click(screen.getByRole('link', { name: /Business Profile/i }));
    expect(await screen.findByDisplayValue('Sri Lakshmi PG')).toBeInTheDocument();
    // Save button must not exist when business_profile.manage is absent
    expect(
      screen.queryByRole('button', { name: /Save Business Profile/i }),
    ).not.toBeInTheDocument();

    // Switch to Tamil via Dropdown menu
    await user.click(screen.getByLabelText(/Select language/i));
    await user.click(await screen.findByRole('menuitemradio', { name: /தமிழ்/i }));
    expect(await screen.findByRole('heading', { name: 'வணிகச் சுயவிவரம்' })).toBeInTheDocument();

    // Switch to Dark mode
    await user.click(screen.getByTestId('workspace-theme-toggle'));
    expect(document.documentElement.classList.contains('dark')).toBe(true);
  });
});
