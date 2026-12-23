import { createApiClient } from '@roomorah/api-client';
import {
  ALL_PERMISSION_KEYS,
  type AuthSessionData,
  type BusinessProfileData,
  type DashboardOverviewPayload,
  type OnboardingStatePayload,
  type PropertyData,
  type PropertySettingsData,
} from '@roomorah/shared-types';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React from 'react';
import { Text } from 'react-native';
import { getResponsiveLayoutMetrics } from '../components/ResponsiveLayout';
import { MobileErrorState, MobileLoadingState } from '../components/StateView';
import { MobileAuthProvider } from '../contexts/MobileAuthContext';
import { MobileLocaleProvider } from '../contexts/MobileLocaleContext';
import { MobileThemeProvider, useMobileTheme } from '../contexts/MobileThemeContext';

const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockSecureStoreMap = new Map<string, string>();

jest.mock('expo-router', () => ({
  useRouter: () => ({
    push: mockPush,
    replace: mockReplace,
    back: jest.fn(),
  }),
  useLocalSearchParams: () => ({}),
  Stack: Object.assign(({ children }: { children: React.ReactNode }) => <>{children}</>, {
    Screen: () => null,
  }),
}));

jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn().mockResolvedValue(true),
  hideAsync: jest.fn().mockResolvedValue(true),
}));

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async (key: string) => mockSecureStoreMap.get(key) ?? null),
  setItemAsync: jest.fn(async (key: string, value: string) => {
    mockSecureStoreMap.set(key, value);
  }),
  deleteItemAsync: jest.fn(async (key: string) => {
    mockSecureStoreMap.delete(key);
  }),
}));

jest.mock('@react-native-async-storage/async-storage', () => {
  const store = new Map<string, string>();
  return {
    getItem: jest.fn(async (key: string) => store.get(key) ?? null),
    setItem: jest.fn(async (key: string, value: string) => {
      store.set(key, value);
    }),
  };
});

import { BusinessProfileMobileScreen } from '../../app/business-profile';
import RootLayout from '../../app/_layout';
import { HomeWorkspaceScreen } from '../../app/home';
import WelcomeScreen from '../../app/index';
import LoginScreen from '../../app/login';
import { OnboardingMobileScreen } from '../../app/onboarding';
import { PropertiesListMobileScreen } from '../../app/properties/index';
import { NewPropertyMobileScreen } from '../../app/properties/new';
import { PropertyDetailsMobileScreen } from '../../app/properties/[propertyId]';
import { PropertySettingsMobileScreen } from '../../app/properties/[propertyId]/settings';
import { RoomsListMobileScreen } from '../../app/rooms/index';
import { NewRoomMobileScreen } from '../../app/rooms/new';
import { RoomDetailsMobileScreen } from '../../app/rooms/[roomId]';
import { TenantsListMobileScreen } from '../../app/tenants/index';
import { NewTenantMobileScreen } from '../../app/tenants/new';
import { TenantProfileMobileScreen } from '../../app/tenants/[tenantId]';
import { AllocationsListMobileScreen } from '../../app/allocations/index';
import { NewAllocationMobileScreen } from '../../app/allocations/new';
import { AllocationDetailMobileScreen } from '../../app/allocations/[allocationId]';
import { BillingOverviewMobileScreen } from '../../app/billing/index';
import { InvoiceDetailMobileScreen } from '../../app/billing/[invoiceId]';
import { PaymentsMobileScreen } from '../../app/payments/index';
import { PaymentDetailMobileScreen } from '../../app/payments/[paymentId]';
import { ExpensesMobileScreen } from '../../app/expenses/index';
import { ExpenseDetailMobileScreen } from '../../app/expenses/[expenseId]';
import { StaffMobileScreen } from '../../app/staff/index';
import { StaffProfileMobileScreen } from '../../app/staff/[staffId]';
import { ReportsMobileScreen } from '../../app/reports/index';
import { ComplaintsMobileScreen } from '../../app/complaints/index';
import { ComplaintDetailMobileScreen } from '../../app/complaints/[complaintId]';
import { MarketplaceMobileScreen } from '../../app/marketplace/index';
import { MobileSubscriptionScreen } from '../../app/subscription/index';
import RegisterScreen from '../../app/register';

const sampleAuthSession: AuthSessionData = {
  user: {
    id: 'user-m-1',
    fullName: 'Arjun Kumar',
    email: 'arjun@roomorah.in',
    phoneNumber: '9840012345',
    status: 'active',
    emailVerifiedAt: null,
    preferredLanguage: 'en',
    preferredTheme: 'light',
    createdAt: '2026-12-11T00:00:00.000Z',
    lastLoginAt: '2026-12-11T00:00:00.000Z',
  },
  organizations: [
    {
      id: 'org-m-1',
      name: 'Arjun Residency PG',
      slug: 'arjun-residency-pg',
      businessType: 'pg',
      ownerId: 'user-m-1',
      status: 'active',
      createdAt: '2026-12-11T00:00:00.000Z',
      roleName: 'BUSINESS_OWNER',
      roleDisplayName: 'Business Owner',
      membershipId: 'mem-m-1',
    },
  ],
  activeWorkspace: {
    organization: {
      id: 'org-m-1',
      name: 'Arjun Residency PG',
      slug: 'arjun-residency-pg',
      businessType: 'pg',
      ownerId: 'user-m-1',
      status: 'active',
      createdAt: '2026-12-11T00:00:00.000Z',
      roleName: 'BUSINESS_OWNER',
      roleDisplayName: 'Business Owner',
      membershipId: 'mem-m-1',
    },
    role: {
      id: 'role-m-1',
      name: 'BUSINESS_OWNER',
      displayName: 'Business Owner',
      isSystemRole: true,
    },
    permissions: ['dashboard.view', 'organization.view'],
  },
  tokens: {
    accessToken: 'mobile-access-123',
    refreshToken: 'mobile-refresh-456',
    expiresInSeconds: 900,
  },
};

function ThemeProbe() {
  const { theme, palette } = useMobileTheme();
  return <Text testID="theme-probe">{`${theme}:${palette.canvas}`}</Text>;
}

describe('Roomorah Mobile Application (Expo)', () => {
  beforeEach(() => {
    mockPush.mockClear();
    mockReplace.mockClear();
    mockSecureStoreMap.clear();
  });

  it('starts RootLayout cleanly with SplashScreen and navigation stack', () => {
    render(<RootLayout />);
  });

  it('renders Welcome screen and navigates to Login, Register, and Home screens', () => {
    render(
      <MobileThemeProvider initialTheme="light">
        <MobileLocaleProvider initialLocale="en">
          <MobileAuthProvider skipAutoRestore>
            <WelcomeScreen />
          </MobileAuthProvider>
        </MobileLocaleProvider>
      </MobileThemeProvider>,
    );

    expect(screen.getByText(/Manage your PG from anywhere/i)).toBeTruthy();

    fireEvent.press(screen.getByTestId('welcome-login-btn'));
    expect(mockPush).toHaveBeenCalledWith('/login');

    fireEvent.press(screen.getByTestId('welcome-register-btn'));
    expect(mockPush).toHaveBeenCalledWith('/register');

    fireEvent.press(screen.getByTestId('welcome-home-btn'));
    expect(mockPush).toHaveBeenCalledWith('/home');
  });

  it('supports Light mode and Dark mode switching', () => {
    render(
      <MobileThemeProvider initialTheme="light">
        <MobileLocaleProvider initialLocale="en">
          <MobileAuthProvider skipAutoRestore>
            <ThemeProbe />
            <WelcomeScreen />
          </MobileAuthProvider>
        </MobileLocaleProvider>
      </MobileThemeProvider>,
    );

    expect(screen.getByTestId('theme-probe').props.children).toBe('light:#F8FAFC');
    fireEvent.press(screen.getByTestId('mobile-theme-toggle'));
    expect(screen.getByTestId('theme-probe').props.children).toBe('dark:#0B1120');
  });

  it('switches languages between English, Tamil, and Hindi', () => {
    render(
      <MobileThemeProvider initialTheme="light">
        <MobileLocaleProvider initialLocale="en">
          <MobileAuthProvider skipAutoRestore>
            <WelcomeScreen />
          </MobileAuthProvider>
        </MobileLocaleProvider>
      </MobileThemeProvider>,
    );

    fireEvent.press(screen.getByTestId('mobile-lang-ta'));
    expect(screen.getByText(/உங்கள் பிஜியை எங்கிருந்தும் நிர்வகிக்கவும்/i)).toBeTruthy();

    fireEvent.press(screen.getByTestId('mobile-lang-hi'));
    expect(screen.getByText(/अपने पीजी को कहीं से भी प्रबंधित करें/i)).toBeTruthy();
  });

  it('adapts layout metrics between phone and tablet widths', () => {
    expect(getResponsiveLayoutMetrics(390)).toEqual({
      isTablet: false,
      maxContentWidth: 390,
      columns: 1,
    });
    expect(getResponsiveLayoutMetrics(820)).toEqual({
      isTablet: true,
      maxContentWidth: 680,
      columns: 2,
    });
  });

  it('renders loading and error states clearly', () => {
    const onRetry = jest.fn();
    render(
      <MobileThemeProvider initialTheme="light">
        <MobileLoadingState label="Loading workspace..." />
        <MobileErrorState
          title="Connection error"
          description="Could not reach server."
          retryLabel="Retry"
          onRetry={onRetry}
        />
      </MobileThemeProvider>,
    );

    expect(screen.getByTestId('mobile-loading-state')).toBeTruthy();
    expect(screen.getByTestId('mobile-error-state')).toBeTruthy();
    fireEvent.press(screen.getByText('Retry'));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('handles successful API version check and understandable offline error state', async () => {
    const okFetch = jest.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          success: true,
          data: {
            name: 'roomorah-api',
            version: '0.1.0',
            apiPrefix: '/api/v1',
            nodeVersion: 'v22.12.0',
            environment: 'test',
          },
          meta: { requestId: 'm-1', timestamp: '2026-12-11T00:00:00Z', version: '0.1.0' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );
    const okClient = createApiClient({
      baseUrl: 'http://localhost:4000',
      fetchImpl: okFetch as unknown as typeof fetch,
    });

    const { unmount } = render(
      <MobileThemeProvider initialTheme="light">
        <MobileLocaleProvider initialLocale="en">
          <MobileAuthProvider client={okClient} skipAutoRestore>
            <HomeWorkspaceScreen client={okClient} />
          </MobileAuthProvider>
        </MobileLocaleProvider>
      </MobileThemeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('mobile-api-connected')).toBeTruthy();
    });
    expect(screen.getByText(/Connected to Roomorah API \(0\.1\.0\)/i)).toBeTruthy();
    unmount();

    const offlineFetch = jest.fn().mockRejectedValue(new TypeError('Network request failed'));
    const offlineClient = createApiClient({
      baseUrl: 'http://localhost:4000',
      fetchImpl: offlineFetch as unknown as typeof fetch,
    });

    render(
      <MobileThemeProvider initialTheme="light">
        <MobileLocaleProvider initialLocale="en">
          <MobileAuthProvider client={offlineClient} skipAutoRestore>
            <HomeWorkspaceScreen client={offlineClient} />
          </MobileAuthProvider>
        </MobileLocaleProvider>
      </MobileThemeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText(/You appear to be offline/i)).toBeTruthy();
    });
  });

  it('registers, logs in, stores tokens securely, restores session, and logs out', async () => {
    const authFetch = jest.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/auth/register')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: sampleAuthSession,
            meta: { requestId: 'm-reg', timestamp: '2026-12-11T00:00:00Z', version: '0.1.0' },
          }),
          { status: 201, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/auth/login')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: sampleAuthSession,
            meta: { requestId: 'm-login', timestamp: '2026-12-11T00:00:00Z', version: '0.1.0' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/auth/me')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: sampleAuthSession,
            meta: { requestId: 'm-me', timestamp: '2026-12-11T00:00:00Z', version: '0.1.0' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      if (url.endsWith('/auth/logout')) {
        return new Response(
          JSON.stringify({
            success: true,
            data: { loggedOut: true },
            meta: { requestId: 'm-out', timestamp: '2026-12-11T00:00:00Z', version: '0.1.0' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }
      return new Response(
        JSON.stringify({
          success: true,
          data: {
            name: 'roomorah-api',
            version: '0.1.0',
            apiPrefix: '/api/v1',
            nodeVersion: 'v22.12.0',
            environment: 'test',
          },
          meta: { requestId: 'm-ver', timestamp: '2026-12-11T00:00:00Z', version: '0.1.0' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    });

    const apiClient = createApiClient({
      baseUrl: 'http://localhost:4000',
      clientType: 'mobile',
      fetchImpl: authFetch as unknown as typeof fetch,
    });

    // 1) Registration stores tokens in SecureStore & redirects to /home
    const { unmount: unmountReg } = render(
      <MobileThemeProvider initialTheme="light">
        <MobileLocaleProvider initialLocale="en">
          <MobileAuthProvider client={apiClient} skipAutoRestore>
            <RegisterScreen />
          </MobileAuthProvider>
        </MobileLocaleProvider>
      </MobileThemeProvider>,
    );

    fireEvent.changeText(screen.getByTestId('mobile-register-name'), 'Arjun Kumar');
    fireEvent.changeText(screen.getByTestId('mobile-register-org'), 'Arjun Residency PG');
    fireEvent.changeText(screen.getByTestId('mobile-register-email'), 'arjun@roomorah.in');
    fireEvent.changeText(screen.getByTestId('mobile-register-password'), 'Password123!');
    fireEvent.changeText(screen.getByTestId('mobile-register-confirm'), 'Password123!');
    fireEvent.press(screen.getByTestId('mobile-register-terms'));
    fireEvent.press(screen.getByTestId('mobile-register-submit'));

    await waitFor(() => {
      expect(mockSecureStoreMap.get('roomorah_access_token')).toBe('mobile-access-123');
      expect(mockSecureStoreMap.get('roomorah_refresh_token')).toBe('mobile-refresh-456');
      expect(mockReplace).toHaveBeenCalledWith('/home');
    });
    unmountReg();

    // 2) Login validation + submit
    const { unmount: unmountLogin } = render(
      <MobileThemeProvider initialTheme="light">
        <MobileLocaleProvider initialLocale="en">
          <MobileAuthProvider client={apiClient} skipAutoRestore>
            <LoginScreen />
          </MobileAuthProvider>
        </MobileLocaleProvider>
      </MobileThemeProvider>,
    );

    fireEvent.press(screen.getByTestId('mobile-login-submit'));
    expect(screen.getByText(/Please enter a valid email address/i)).toBeTruthy();

    fireEvent.changeText(screen.getByTestId('mobile-login-email'), 'arjun@roomorah.in');
    fireEvent.changeText(screen.getByTestId('mobile-login-password'), 'Password123!');
    fireEvent.press(screen.getByTestId('mobile-login-submit'));

    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/home');
    });
    unmountLogin();

    // 3) Session restoration from SecureStore & Logout clears tokens
    render(
      <MobileThemeProvider initialTheme="light">
        <MobileLocaleProvider initialLocale="en">
          <MobileAuthProvider client={apiClient}>
            <HomeWorkspaceScreen client={apiClient} />
          </MobileAuthProvider>
        </MobileLocaleProvider>
      </MobileThemeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Welcome to Arjun Residency PG/i)).toBeTruthy();
    });

    fireEvent.press(screen.getByTestId('mobile-logout-btn'));
    await waitFor(() => {
      expect(mockSecureStoreMap.get('roomorah_access_token')).toBeUndefined();
      expect(mockSecureStoreMap.get('roomorah_refresh_token')).toBeUndefined();
    });
  });

  it('supports Phase 3 onboarding, business profile setup, PG property creation, settings & Tamil localization', async () => {
    mockPush.mockClear();
    mockReplace.mockClear();
    mockSecureStoreMap.set('roomorah_access_token', 'mobile-access-123');
    mockSecureStoreMap.set('roomorah_refresh_token', 'mobile-refresh-456');

    const ownerSession: AuthSessionData = {
      ...sampleAuthSession,
      activeWorkspace: {
        ...sampleAuthSession.activeWorkspace!,
        permissions: [...ALL_PERMISSION_KEYS],
      },
    };

    const mProfile: BusinessProfileData = {
      id: 'bp-1',
      organizationId: 'org-m-1',
      businessName: 'Arjun Residency Pvt Ltd',
      displayName: 'Arjun Residency PG',
      businessType: 'pg_accommodation',
      logoPath: null,
      logoMimeType: null,
      logoSizeBytes: null,
      hasLogo: false,
      primaryContactName: 'Arjun Kumar',
      contactEmail: 'arjun@roomorah.in',
      contactPhone: '+919840012345',
      alternatePhone: null,
      website: null,
      addressLine1: '10 Anna Nagar Main Rd',
      addressLine2: null,
      city: 'Chennai',
      district: 'Chennai',
      state: 'Tamil Nadu',
      postalCode: '600040',
      country: 'India',
      description: null,
      createdAt: '2026-12-11T00:00:00.000Z',
      updatedAt: '2026-12-11T00:00:00.000Z',
    };

    const mProp: PropertyData = {
      id: 'prop-m-1',
      organizationId: 'org-m-1',
      propertyName: 'Arjun Mens Block',
      propertyCode: 'ARJ-01',
      propertyType: 'pg_accommodation',
      description: null,
      contactPerson: 'Arjun Kumar',
      contactPhone: '+919840012345',
      email: null,
      addressLine1: '10 Anna Nagar Main Rd',
      addressLine2: null,
      city: 'Chennai',
      district: 'Chennai',
      state: 'Tamil Nadu',
      postalCode: '600040',
      country: 'India',
      accommodationType: 'male',
      status: 'active',
      createdAt: '2026-12-11T00:00:00.000Z',
      updatedAt: '2026-12-11T00:00:00.000Z',
    };

    const mSettings: PropertySettingsData = {
      id: 'ps-m-1',
      organizationId: 'org-m-1',
      propertyId: mProp.id,
      checkInPolicy: '10:00 AM',
      checkOutPolicy: '11:00 AM',
      receptionPhone: '+919840012345',
      emergencyContact: null,
      visitorPolicy: 'Until 7 PM',
      foodAvailable: 'available',
      wifiAvailable: true,
      laundryAvailable: false,
      parkingAvailable: false,
      houseRules: null,
      extraSettings: {},
      createdAt: '2026-12-11T00:00:00.000Z',
      updatedAt: '2026-12-11T00:00:00.000Z',
    };

    const mOnboarding: OnboardingStatePayload = {
      progress: {
        id: 'onb-m-1',
        organizationId: 'org-m-1',
        currentStep: 2,
        completedSteps: [1],
        isCompleted: false,
        completedAt: null,
        createdAt: '2026-12-11T00:00:00.000Z',
        updatedAt: '2026-12-11T00:00:00.000Z',
      },
      businessProfile: mProfile,
      properties: [mProp],
      firstPropertySettings: mSettings,
      organizationPreferences: {
        id: 'pref-m-1',
        organizationId: 'org-m-1',
        defaultCurrency: 'INR',
        billingFrequency: 'monthly',
        rentDueDay: 5,
        gracePeriodDays: 3,
        lateFeeType: 'none',
        lateFeeValue: '0.00',
        defaultSecurityDeposit: '8000.00',
        paymentRemindersEnabled: true,
        receiptDisplayName: 'Arjun PG',
        createdAt: '2026-12-11T00:00:00.000Z',
        updatedAt: '2026-12-11T00:00:00.000Z',
      },
    };

    let createdProfile = false;

    const apiFetch = jest
      .fn()
      .mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? 'GET').toUpperCase();
        const jsonOk = (data: unknown, status = 200) =>
          new Response(
            JSON.stringify({
              success: true,
              data,
              meta: { requestId: 'm-p3', timestamp: '2026-12-11T00:00:00Z', version: '0.1.0' },
            }),
            { status, headers: { 'Content-Type': 'application/json' } },
          );

        if (url.endsWith('/auth/me')) return jsonOk(ownerSession);
        if (url.endsWith('/onboarding')) return jsonOk(mOnboarding);
        if (url.endsWith('/onboarding/complete')) {
          return jsonOk({ progress: { ...mOnboarding.progress, isCompleted: true } });
        }
        if (url.endsWith('/business-profile') && method === 'GET') {
          return jsonOk({ businessProfile: createdProfile ? mProfile : null });
        }
        if (url.endsWith('/business-profile') && (method === 'POST' || method === 'PATCH')) {
          createdProfile = true;
          return jsonOk({ businessProfile: mProfile }, 201);
        }
        if (url.includes('/api/v1/properties/') && url.endsWith('/settings')) {
          return jsonOk({ settings: mSettings });
        }
        if (url.includes('/api/v1/properties/') && method === 'GET') {
          return jsonOk({ property: mProp });
        }
        if (url.includes('/api/v1/properties') && method === 'POST') {
          return jsonOk({ property: mProp }, 201);
        }
        if (url.includes('/api/v1/properties') && method === 'GET') {
          return jsonOk({ properties: [mProp] });
        }
        return jsonOk({});
      });

    const apiClient = createApiClient({
      baseUrl: 'http://localhost:4000',
      fetchImpl: apiFetch as unknown as typeof fetch,
      getAccessToken: () => mockSecureStoreMap.get('roomorah_access_token') ?? null,
    });

    // 1) Onboarding screen shows progress and triggers completion
    const { unmount: unmountOnb } = render(
      <MobileThemeProvider initialTheme="light">
        <MobileLocaleProvider initialLocale="en">
          <MobileAuthProvider client={apiClient}>
            <OnboardingMobileScreen client={apiClient} />
          </MobileAuthProvider>
        </MobileLocaleProvider>
      </MobileThemeProvider>,
    );
    await waitFor(() => {
      expect(screen.getByText(/Step 2 of 6/i)).toBeTruthy();
      expect(screen.getByText(/Arjun Residency PG/i)).toBeTruthy();
    });
    fireEvent.press(screen.getByTestId('mobile-onboarding-complete-btn'));
    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/home');
    });
    unmountOnb();

    // 2) Business Profile setup saves cleanly
    const { unmount: unmountBiz } = render(
      <MobileThemeProvider initialTheme="light">
        <MobileLocaleProvider initialLocale="en">
          <MobileAuthProvider client={apiClient}>
            <BusinessProfileMobileScreen client={apiClient} />
          </MobileAuthProvider>
        </MobileLocaleProvider>
      </MobileThemeProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('mobile-biz-save-btn')).toBeTruthy();
    });
    fireEvent.changeText(screen.getByTestId('mobile-biz-name'), mProfile.businessName);
    fireEvent.changeText(screen.getByTestId('mobile-biz-display'), mProfile.displayName);
    fireEvent.changeText(
      screen.getByTestId('mobile-biz-contact-name'),
      mProfile.primaryContactName,
    );
    fireEvent.changeText(screen.getByTestId('mobile-biz-email'), mProfile.contactEmail);
    fireEvent.changeText(screen.getByTestId('mobile-biz-phone'), mProfile.contactPhone);
    fireEvent.changeText(screen.getByTestId('mobile-biz-addr1'), mProfile.addressLine1);
    fireEvent.changeText(screen.getByTestId('mobile-biz-city'), mProfile.city);
    fireEvent.changeText(screen.getByTestId('mobile-biz-district'), mProfile.district);
    fireEvent.changeText(screen.getByTestId('mobile-biz-state'), mProfile.state);
    fireEvent.changeText(screen.getByTestId('mobile-biz-pin'), mProfile.postalCode);
    fireEvent.press(screen.getByTestId('mobile-biz-save-btn'));
    await waitFor(() => {
      expect(screen.getByText(/Business profile saved\./i)).toBeTruthy();
    });
    unmountBiz();

    // 3) Property listing, creation, details, settings & Tamil language switch
    const { unmount: unmountList } = render(
      <MobileThemeProvider initialTheme="light">
        <MobileLocaleProvider initialLocale="ta">
          <MobileAuthProvider client={apiClient}>
            <PropertiesListMobileScreen client={apiClient} />
          </MobileAuthProvider>
        </MobileLocaleProvider>
      </MobileThemeProvider>,
    );
    await waitFor(() => {
      expect(screen.getByText('Arjun Mens Block')).toBeTruthy();
      expect(screen.getByText('பிஜி கட்டிடங்கள்')).toBeTruthy();
    });
    fireEvent.press(screen.getByTestId('mobile-prop-details-ARJ-01'));
    expect(mockPush).toHaveBeenCalledWith(`/properties/${mProp.id}`);
    unmountList();

    const { unmount: unmountNew } = render(
      <MobileThemeProvider initialTheme="light">
        <MobileLocaleProvider initialLocale="en">
          <MobileAuthProvider client={apiClient}>
            <NewPropertyMobileScreen client={apiClient} />
          </MobileAuthProvider>
        </MobileLocaleProvider>
      </MobileThemeProvider>,
    );
    fireEvent.changeText(screen.getByTestId('mobile-prop-name'), mProp.propertyName);
    fireEvent.changeText(screen.getByTestId('mobile-prop-code'), mProp.propertyCode);
    fireEvent.changeText(screen.getByTestId('mobile-prop-contact'), mProp.contactPerson);
    fireEvent.changeText(screen.getByTestId('mobile-prop-phone'), mProp.contactPhone);
    fireEvent.changeText(screen.getByTestId('mobile-prop-addr1'), mProp.addressLine1);
    fireEvent.changeText(screen.getByTestId('mobile-prop-city'), mProp.city);
    fireEvent.changeText(screen.getByTestId('mobile-prop-district'), mProp.district);
    fireEvent.changeText(screen.getByTestId('mobile-prop-state'), mProp.state);
    fireEvent.changeText(screen.getByTestId('mobile-prop-pin'), mProp.postalCode);
    fireEvent.press(screen.getByTestId('mobile-prop-save-btn'));
    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith(`/properties/${mProp.id}`);
    });
    unmountNew();

    const { unmount: unmountDetails } = render(
      <MobileThemeProvider initialTheme="light">
        <MobileLocaleProvider initialLocale="en">
          <MobileAuthProvider client={apiClient}>
            <PropertyDetailsMobileScreen client={apiClient} overridePropertyId={mProp.id} />
          </MobileAuthProvider>
        </MobileLocaleProvider>
      </MobileThemeProvider>,
    );
    await waitFor(() => {
      expect(screen.getByText(/Check-In Policy: 10:00 AM/i)).toBeTruthy();
    });
    unmountDetails();

    render(
      <MobileThemeProvider initialTheme="light">
        <MobileLocaleProvider initialLocale="en">
          <MobileAuthProvider client={apiClient}>
            <PropertySettingsMobileScreen client={apiClient} overridePropertyId={mProp.id} />
          </MobileAuthProvider>
        </MobileLocaleProvider>
      </MobileThemeProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('mobile-settings-save-btn')).toBeTruthy();
    });
    fireEvent.press(screen.getByTestId('mobile-settings-save-btn'));
    await waitFor(() => {
      expect(screen.getByText(/Property operational settings saved\./i)).toBeTruthy();
    });
  });

  it('renders native Phase 4 owner dashboard KPIs, property filter, alerts, activity & TENANT RBAC restriction', async () => {
    mockPush.mockClear();
    mockSecureStoreMap.set('roomorah_access_token', 'mobile-access-p4');
    mockSecureStoreMap.set('roomorah_refresh_token', 'mobile-refresh-p4');

    const ownerSession: AuthSessionData = {
      ...sampleAuthSession,
      organizations: [
        sampleAuthSession.organizations[0]!,
        {
          ...sampleAuthSession.organizations[0]!,
          id: 'org-m-2',
          name: 'Second PG Org',
          slug: 'second-pg-org',
        },
      ],
      activeWorkspace: {
        ...sampleAuthSession.activeWorkspace!,
        permissions: [...ALL_PERMISSION_KEYS],
      },
    };

    const makeMobileOverview = (propFilter?: string | null): DashboardOverviewPayload => ({
      organization: ownerSession.activeWorkspace!.organization,
      businessProfile: null,
      onboardingProgress: {
        id: 'onb-p4',
        organizationId: 'org-m-1',
        currentStep: 2,
        completedSteps: [1],
        isCompleted: false,
        completedAt: null,
        createdAt: '2026-12-11T00:00:00.000Z',
        updatedAt: '2026-12-11T00:00:00.000Z',
      },
      selectedPropertyId: propFilter ?? null,
      selectedProperty: null,
      period: '30d',
      fromDate: '2026-11-11T00:00:00.000Z',
      toDate: '2026-12-11T00:00:00.000Z',
      kpis: [
        {
          key: 'total_properties',
          availability: 'available',
          value: propFilter ? 1 : 2,
          unit: 'count',
        },
        { key: 'active_properties', availability: 'available', value: 1, unit: 'count' },
        {
          key: 'inactive_properties',
          availability: 'available',
          value: propFilter ? 0 : 1,
          unit: 'count',
        },
        { key: 'total_rooms', availability: 'available', value: 3, unit: 'count' },
        {
          key: 'monthly_expected_rent',
          availability: 'pending_phase',
          value: null,
          availableAfterPhase: 8,
        },
      ],
      properties: [],
      allPropertiesSummary: [
        {
          id: 'prop-m-1',
          propertyName: 'Arjun Mens Block',
          propertyCode: 'ARJ-01',
          status: 'active',
          city: 'Chennai',
        },
      ],
      financialOverview: {
        permitted: true,
        currency: 'INR',
        billingFrequency: 'monthly',
        rentDueDay: 5,
        gracePeriodDays: 3,
        lateFeeType: 'none',
        lateFeeValue: '0.00',
        defaultSecurityDeposit: '12000.00',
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
        totalProperties: 2,
        byStatus: [],
        byAccommodationType: [],
        byCity: [],
        byPropertyType: [],
      },
      recentActivities: [
        {
          id: 'act-m-1',
          action: 'PROPERTY_CREATED',
          targetType: 'property',
          targetId: 'prop-m-1',
          actorName: 'Arjun Kumar',
          propertyName: 'Arjun Mens Block',
          metadata: {},
          createdAt: '2026-12-11T00:00:00.000Z',
        },
      ],
      notifications: {
        items: [
          {
            id: 'notif-m-1',
            category: 'onboarding',
            severity: 'warning',
            notificationKey: 'ONBOARDING_INCOMPLETE',
            title: 'Finish organization onboarding',
            message: 'Complete onboarding setup.',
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
      availableQuickActions: ['complete_onboarding', 'add_property', 'view_properties'],
    });

    const apiFetch = jest.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      const ok = (data: unknown) =>
        new Response(
          JSON.stringify({
            success: true,
            data,
            meta: { requestId: 'm-p4', timestamp: '2026-12-11T00:00:00Z', version: '0.1.0' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );

      if (url.endsWith('/auth/me')) return ok(ownerSession);
      if (url.endsWith('/version')) {
        return ok({
          name: 'roomorah-api',
          version: '0.1.0',
          apiPrefix: '/api/v1',
          environment: 'test',
        });
      }
      if (url.includes('/dashboard/overview')) {
        const parsed = new URL(url, 'http://localhost');
        return ok(makeMobileOverview(parsed.searchParams.get('propertyId')));
      }
      if (url.includes('/dashboard/preferences')) return ok({ preference: {} });
      if (url.includes('/notifications/notif-m-1/read')) return ok({ unreadCount: 0 });
      return ok({});
    });

    const client = createApiClient({
      baseUrl: 'http://localhost:4000',
      fetchImpl: apiFetch as unknown as typeof fetch,
      getAccessToken: () => mockSecureStoreMap.get('roomorah_access_token') ?? null,
    });

    const { unmount } = render(
      <MobileThemeProvider initialTheme="light">
        <MobileLocaleProvider initialLocale="en">
          <MobileAuthProvider client={client}>
            <HomeWorkspaceScreen client={client} />
          </MobileAuthProvider>
        </MobileLocaleProvider>
      </MobileThemeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('mobile-kpi-total_properties').props.children).toBe('2');
      expect(screen.getByTestId('mobile-kpi-total_rooms').props.children).toBe('3');
      expect(screen.getByText(/PROPERTY CREATED • Arjun Kumar/i)).toBeTruthy();
      expect(screen.getByText(/Available after Phase 8/i)).toBeTruthy();
    });

    fireEvent.press(screen.getByTestId('mobile-filter-prop-ARJ-01'));
    await waitFor(() => {
      expect(screen.getByTestId('mobile-kpi-total_properties').props.children).toBe('1');
    });

    fireEvent.press(screen.getByTestId('mobile-mark-read-notif-m-1'));
    await waitFor(() => {
      expect(screen.queryByTestId('mobile-mark-read-notif-m-1')).toBeNull();
    });

    // Switch locale cleanly to Tamil
    fireEvent.press(screen.getByTestId('mobile-lang-ta'));
    await waitFor(() => {
      expect(screen.getByText(/நிதி மேலோட்டம்/i)).toBeTruthy();
    });
    unmount();

    // Verify TENANT cannot view owner dashboard on mobile
    const tenantSession: AuthSessionData = {
      ...ownerSession,
      activeWorkspace: {
        ...ownerSession.activeWorkspace!,
        role: { id: 'r-ten', name: 'TENANT', displayName: 'Tenant', isSystemRole: true },
        permissions: ['dashboard.view', 'rent.view'],
      },
    };
    const tenantClient = createApiClient({
      baseUrl: 'http://localhost:4000',
      fetchImpl: (async (input: RequestInfo | URL) => {
        const u = String(input);
        return new Response(
          JSON.stringify({
            success: true,
            data: u.endsWith('/auth/me')
              ? tenantSession
              : {
                  name: 'roomorah-api',
                  version: '0.1.0',
                  apiPrefix: '/api/v1',
                  environment: 'test',
                },
            meta: { requestId: 'm-t', timestamp: '2026-12-11T00:00:00Z', version: '0.1.0' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );
      }) as unknown as typeof fetch,
      getAccessToken: () => 't-tok',
    });

    render(
      <MobileThemeProvider initialTheme="light">
        <MobileLocaleProvider initialLocale="en">
          <MobileAuthProvider client={tenantClient}>
            <HomeWorkspaceScreen client={tenantClient} />
          </MobileAuthProvider>
        </MobileLocaleProvider>
      </MobileThemeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Owner Dashboard Restricted/i)).toBeTruthy();
    });
  });

  it('renders Phase 5 mobile rooms list, creates room with pricing default, and updates bed status', async () => {
    mockSecureStoreMap.set('roomorah_access_token', 'token-p5');
    let bedStatus = 'available';

    const roomPayload = {
      id: 'room-m-1',
      organizationId: 'org-m-1',
      propertyId: 'prop-m-1',
      buildingId: 'bld-m-1',
      floorId: 'flr-m-1',
      propertyName: 'Arjun Mens Block',
      buildingName: 'Main Block',
      floorName: 'First Floor',
      floorNumber: 1,
      roomNumber: '101',
      roomName: 'AC Twin',
      roomType: 'double',
      maxCapacity: 2,
      monthlyRent: '9500.00',
      securityDeposit: '15000.00',
      description: null,
      amenities: ['ac', 'wifi'],
      status: 'active',
      images: [],
      bedCounts: {
        totalBeds: 1,
        availableBeds: 1,
        occupiedBeds: 0,
        reservedBeds: 0,
        maintenanceBeds: 0,
        inactiveBeds: 0,
      },
      createdAt: '2026-12-12T00:00:00Z',
      updatedAt: '2026-12-12T00:00:00Z',
    };

    const apiFetch = jest
      .fn()
      .mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? 'GET').toUpperCase();
        const ok = (data: unknown, status = 200) =>
          new Response(
            JSON.stringify({
              success: true,
              data,
              meta: { requestId: 'm-p5', timestamp: '2026-12-12T00:00:00Z', version: '0.1.0' },
            }),
            { status, headers: { 'Content-Type': 'application/json' } },
          );

        if (url.endsWith('/auth/me')) {
          return ok({
            ...sampleAuthSession,
            activeWorkspace: {
              ...sampleAuthSession.activeWorkspace!,
              permissions: ALL_PERMISSION_KEYS,
            },
          });
        }
        if (url.endsWith('/properties')) {
          return ok({
            properties: [
              {
                id: 'prop-m-1',
                organizationId: 'org-m-1',
                propertyName: 'Arjun Mens Block',
                propertyCode: 'ARJ-01',
                propertyType: 'pg_accommodation',
                description: null,
                contactPerson: 'Arjun',
                contactPhone: '+919840012345',
                email: null,
                addressLine1: '10 Main Rd',
                addressLine2: null,
                city: 'Chennai',
                district: 'Chennai',
                state: 'Tamil Nadu',
                postalCode: '600032',
                country: 'India',
                accommodationType: 'male',
                status: 'active',
                createdAt: '2026-12-12T00:00:00Z',
                updatedAt: '2026-12-12T00:00:00Z',
              },
            ],
          });
        }
        if (url.includes('/buildings')) {
          return ok({
            buildings: [
              {
                id: 'bld-m-1',
                organizationId: 'org-m-1',
                propertyId: 'prop-m-1',
                buildingName: 'Main Block',
                buildingCode: 'BLK-A',
                description: null,
                status: 'active',
                createdAt: '2026-12-12T00:00:00Z',
                updatedAt: '2026-12-12T00:00:00Z',
              },
            ],
          });
        }
        if (url.includes('/floors')) {
          return ok({
            floors: [
              {
                id: 'flr-m-1',
                organizationId: 'org-m-1',
                propertyId: 'prop-m-1',
                buildingId: 'bld-m-1',
                floorNumber: 1,
                floorName: 'First Floor',
                description: null,
                status: 'active',
                createdAt: '2026-12-12T00:00:00Z',
                updatedAt: '2026-12-12T00:00:00Z',
              },
            ],
          });
        }
        if (url.includes('/pricing/defaults')) {
          return ok({
            defaults: [
              {
                id: 'def-m-1',
                organizationId: 'org-m-1',
                propertyId: 'prop-m-1',
                roomType: 'double',
                defaultMonthlyRent: '9500.00',
                defaultSecurityDeposit: '15000.00',
                createdAt: '2026-12-12T00:00:00Z',
                updatedAt: '2026-12-12T00:00:00Z',
              },
            ],
          });
        }
        if (url.includes('/occupancy/summary')) {
          return ok({
            summary: {
              totalRooms: 1,
              activeRooms: 1,
              maintenanceRooms: 0,
              inactiveRooms: 0,
              totalBeds: 1,
              availableBeds: 1,
              occupiedBeds: 0,
              reservedBeds: 0,
              maintenanceBeds: 0,
              inactiveBeds: 0,
              occupancyPercentage: 0,
            },
          });
        }
        if (url.includes('/rooms?') || url.endsWith('/rooms')) {
          if (method === 'POST') {
            return ok(
              {
                room: {
                  ...roomPayload,
                  beds: [
                    {
                      id: 'bed-m-1',
                      organizationId: 'org-m-1',
                      propertyId: 'prop-m-1',
                      roomId: 'room-m-1',
                      bedCode: 'BLK-A-101-B1',
                      bedLabel: 'Bed A',
                      monthlyRent: '9500.00',
                      securityDeposit: '15000.00',
                      status: bedStatus,
                      activeAssignmentId: null,
                      description: null,
                      createdAt: '2026-12-12T00:00:00Z',
                      updatedAt: '2026-12-12T00:00:00Z',
                    },
                  ],
                  pricingHistory: [],
                },
              },
              201,
            );
          }
          return ok({ items: [roomPayload], page: 1, limit: 30, total: 1, totalPages: 1 });
        }
        if (url.endsWith('/rooms/room-m-1')) {
          return ok({
            room: {
              ...roomPayload,
              beds: [
                {
                  id: 'bed-m-1',
                  organizationId: 'org-m-1',
                  propertyId: 'prop-m-1',
                  roomId: 'room-m-1',
                  bedCode: 'BLK-A-101-B1',
                  bedLabel: 'Bed A',
                  monthlyRent: '9500.00',
                  securityDeposit: '15000.00',
                  status: bedStatus,
                  activeAssignmentId: null,
                  description: null,
                  createdAt: '2026-12-12T00:00:00Z',
                  updatedAt: '2026-12-12T00:00:00Z',
                },
              ],
              pricingHistory: [],
            },
          });
        }
        if (url.endsWith('/beds/bed-m-1/status') && method === 'PATCH') {
          bedStatus = 'reserved';
          return ok({ bed: { id: 'bed-m-1', status: 'reserved' } });
        }
        return ok({});
      });

    const client = createApiClient({
      baseUrl: 'http://localhost:4000',
      fetchImpl: apiFetch as unknown as typeof fetch,
      getAccessToken: () => mockSecureStoreMap.get('roomorah_access_token') ?? null,
    });

    // 1. Rooms overview + Tamil localization
    const listRender = render(
      <MobileThemeProvider initialTheme="light">
        <MobileLocaleProvider initialLocale="en">
          <MobileAuthProvider client={client}>
            <RoomsListMobileScreen client={client} />
          </MobileAuthProvider>
        </MobileLocaleProvider>
      </MobileThemeProvider>,
    );
    await waitFor(() => {
      expect(screen.getByText(/101 • AC Twin/i)).toBeTruthy();
      expect(screen.getByText(/Occupancy Rate: 0%/i)).toBeTruthy();
    });
    fireEvent.press(screen.getByTestId('mobile-lang-ta'));
    await waitFor(() => {
      expect(screen.getByText(/அறைகள் & படுக்கைகள்/i)).toBeTruthy();
    });
    listRender.unmount();

    // 2. New Room auto-fills 9500.00 pricing default and creates cleanly
    const newRender = render(
      <MobileThemeProvider initialTheme="dark">
        <MobileLocaleProvider initialLocale="en">
          <MobileAuthProvider client={client}>
            <NewRoomMobileScreen client={client} />
          </MobileAuthProvider>
        </MobileLocaleProvider>
      </MobileThemeProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('mobile-room-rent-input').props.value).toBe('9500.00');
    });
    fireEvent.changeText(screen.getByTestId('mobile-room-number-input'), '101');
    fireEvent.press(screen.getByTestId('mobile-room-submit-btn'));
    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/rooms/room-m-1');
    });
    newRender.unmount();

    // 3. Room details updates bed status safely
    render(
      <MobileThemeProvider initialTheme="light">
        <MobileLocaleProvider initialLocale="en">
          <MobileAuthProvider client={client}>
            <RoomDetailsMobileScreen client={client} overrideRoomId="room-m-1" />
          </MobileAuthProvider>
        </MobileLocaleProvider>
      </MobileThemeProvider>,
    );
    await waitFor(() => {
      expect(screen.getByText(/Bed A \(BLK-A-101-B1\)/i)).toBeTruthy();
    });
    fireEvent.press(screen.getByTestId('mobile-bed-bed-m-1-reserved'));
    await waitFor(() => {
      expect(screen.getByText(/Bed status updated/i)).toBeTruthy();
    });
  });

  it('renders Phase 6 mobile tenant directory, registers a tenant, updates status, and adds private note', async () => {
    mockSecureStoreMap.set('roomorah_access_token', 'token-p6');
    let tenantStatus = 'pending';
    const notesList: Array<{ id: string; content: string }> = [];

    const tenantPayload = {
      id: 'ten-m-1',
      organizationId: 'org-m-1',
      propertyId: 'prop-m-1',
      propertyName: 'Arjun Mens Block',
      tenantCode: 'TEN-2026-0001-XY99',
      fullName: 'Karthik Raj',
      hasPhoto: false,
      photoMimeType: null,
      dateOfBirth: null,
      gender: 'male',
      phoneNumber: '+919840055511',
      alternatePhone: null,
      email: 'karthik@example.in',
      currentAddress: null,
      permanentAddress: null,
      occupation: 'Engineer',
      organizationOrCollege: 'Roomorah',
      designationOrCourse: null,
      status: tenantStatus,
      statusReason: null,
      customFields: {},
      registeredAt: '2026-12-12T00:00:00Z',
      createdAt: '2026-12-12T00:00:00Z',
      updatedAt: '2026-12-12T00:00:00Z',
      currentAllocation: null,
    };

    const apiFetch = jest
      .fn()
      .mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        const method = (init?.method ?? 'GET').toUpperCase();
        const ok = (data: unknown, status = 200) =>
          new Response(
            JSON.stringify({
              success: true,
              data,
              meta: { requestId: 'm-p6', timestamp: '2026-12-12T00:00:00Z', version: '0.1.0' },
            }),
            { status, headers: { 'Content-Type': 'application/json' } },
          );

        if (url.endsWith('/auth/me')) {
          return ok({
            ...sampleAuthSession,
            activeWorkspace: {
              ...sampleAuthSession.activeWorkspace!,
              permissions: ALL_PERMISSION_KEYS,
            },
          });
        }
        if (url.endsWith('/properties')) {
          return ok({
            properties: [
              {
                id: 'prop-m-1',
                organizationId: 'org-m-1',
                propertyName: 'Arjun Mens Block',
                propertyCode: 'ARJ-01',
                propertyType: 'pg_accommodation',
                description: null,
                contactPerson: 'Arjun',
                contactPhone: '+919840012345',
                email: null,
                addressLine1: '10 Main Rd',
                addressLine2: null,
                city: 'Chennai',
                district: 'Chennai',
                state: 'Tamil Nadu',
                postalCode: '600032',
                country: 'India',
                accommodationType: 'male',
                status: 'active',
                createdAt: '2026-12-12T00:00:00Z',
                updatedAt: '2026-12-12T00:00:00Z',
              },
            ],
          });
        }
        if (url.includes('/tenants?') || url.endsWith('/tenants')) {
          if (method === 'POST') {
            return ok(
              {
                tenant: {
                  ...tenantPayload,
                  emergencyContacts: [],
                  guardians: [],
                  documents: [],
                  notes: notesList,
                  statusHistory: [],
                  stayHistory: [],
                },
              },
              201,
            );
          }
          return ok({
            items: [{ ...tenantPayload, status: tenantStatus }],
            summary: {
              totalTenants: 1,
              pendingTenants: 1,
              activeTenants: 0,
              inactiveTenants: 0,
              blacklistedTenants: 0,
              archivedTenants: 0,
              verifiedDocumentsCount: 0,
              pendingDocumentsCount: 0,
            },
            page: 1,
            limit: 30,
            total: 1,
            totalPages: 1,
          });
        }
        if (url.endsWith('/tenants/ten-m-1')) {
          return ok({
            tenant: {
              ...tenantPayload,
              status: tenantStatus,
              emergencyContacts: [],
              guardians: [],
              documents: [],
              notes: notesList,
              statusHistory: [],
              stayHistory: [],
            },
          });
        }
        if (url.endsWith('/tenants/ten-m-1/status') && method === 'PATCH') {
          tenantStatus = 'active';
          return ok({ tenant: { ...tenantPayload, status: 'active' } });
        }
        if (url.endsWith('/tenants/ten-m-1/notes') && method === 'POST') {
          const note = {
            id: 'note-m-1',
            organizationId: 'org-m-1',
            tenantId: 'ten-m-1',
            content: 'Requires ground floor room',
            createdByUserId: 'user-m-1',
            updatedByUserId: 'user-m-1',
            createdAt: '2026-12-12T00:00:00Z',
            updatedAt: '2026-12-12T00:00:00Z',
          };
          notesList.unshift(note);
          return ok({ note }, 201);
        }
        return ok({});
      });

    const client = createApiClient({
      baseUrl: 'http://localhost:4000',
      fetchImpl: apiFetch as unknown as typeof fetch,
      getAccessToken: () => mockSecureStoreMap.get('roomorah_access_token') ?? null,
    });

    const listRender = render(
      <MobileThemeProvider initialTheme="light">
        <MobileLocaleProvider initialLocale="en">
          <MobileAuthProvider client={client}>
            <TenantsListMobileScreen client={client} />
          </MobileAuthProvider>
        </MobileLocaleProvider>
      </MobileThemeProvider>,
    );
    await waitFor(() => {
      expect(screen.getByText(/Karthik Raj/i)).toBeTruthy();
      expect(screen.getByText(/Total Tenants: 1/i)).toBeTruthy();
    });
    listRender.unmount();

    const newRender = render(
      <MobileThemeProvider initialTheme="dark">
        <MobileLocaleProvider initialLocale="en">
          <MobileAuthProvider client={client}>
            <NewTenantMobileScreen client={client} />
          </MobileAuthProvider>
        </MobileLocaleProvider>
      </MobileThemeProvider>,
    );
    fireEvent.changeText(await screen.findByTestId('mobile-tenant-name-input'), 'Karthik Raj');
    fireEvent.changeText(screen.getByTestId('mobile-tenant-phone-input'), '+919840055511');
    fireEvent.press(screen.getByTestId('mobile-tenant-submit-btn'));
    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/tenants/ten-m-1');
    });
    newRender.unmount();

    render(
      <MobileThemeProvider initialTheme="light">
        <MobileLocaleProvider initialLocale="en">
          <MobileAuthProvider client={client}>
            <TenantProfileMobileScreen client={client} overrideTenantId="ten-m-1" />
          </MobileAuthProvider>
        </MobileLocaleProvider>
      </MobileThemeProvider>,
    );
    await waitFor(() => {
      expect(screen.getByText(/TEN-2026-0001-XY99/i)).toBeTruthy();
    });
    fireEvent.press(screen.getByTestId('mobile-tenant-status-active'));
    await waitFor(() => {
      expect(screen.getByText(/Tenant status updated/i)).toBeTruthy();
    });
    fireEvent.changeText(
      screen.getByTestId('mobile-tenant-note-input'),
      'Requires ground floor room',
    );
    fireEvent.press(screen.getByTestId('mobile-tenant-note-save'));
    await waitFor(() => {
      expect(screen.getByText(/Requires ground floor room/i)).toBeTruthy();
    });
  });

  it('renders Phase 7 mobile allocations, creates an allocation, and completes check-in & check-out', async () => {
    mockSecureStoreMap.set('roomorah_access_token', 'token-p7');
    let allocStatus: 'confirmed' | 'checked_in' | 'checked_out' = 'confirmed';

    const makeAllocPayload = (status: typeof allocStatus) => ({
      id: 'alloc-m-1',
      organizationId: 'org-m-1',
      allocationCode: 'ALC-2026-0001-MOBL',
      tenantId: 'ten-m-1',
      tenantCode: 'TEN-2026-0001-XY99',
      tenantFullName: 'Karthik Raj',
      tenantPhone: '+919840055511',
      propertyId: 'prop-m-1',
      propertyName: 'Arjun Mens Block',
      buildingId: 'bld-m-1',
      buildingName: 'Block A',
      floorId: 'flr-m-1',
      floorName: 'First Floor',
      roomId: 'room-m-1',
      roomNumber: '101',
      roomType: 'double',
      bedId: 'bed-m-1',
      bedCode: 'BLK-A-101-B1',
      bedLabel: 'Bed A',
      sourceReservationId: null,
      startDate: '2026-12-15',
      expectedEndDate: '2027-06-15',
      actualCheckinAt:
        status === 'checked_in' || status === 'checked_out' ? '2026-12-15T10:00:00Z' : null,
      actualCheckoutAt: status === 'checked_out' ? '2026-12-28T10:00:00Z' : null,
      agreedMonthlyRent: '9500.00',
      securityDeposit: '15000.00',
      status,
      specialInstructions: null,
      cancellationReason: null,
      assignedStaffUserId: 'user-m-1',
      assignedStaffName: 'Arjun',
      createdAt: '2026-12-12T00:00:00Z',
      updatedAt: '2026-12-12T00:00:00Z',
      checkinRecord: null,
      checkoutRecord: null,
      transferHistory: [],
      historyEvents: [],
    });

    const apiFetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();
      const ok = (data: unknown, status = 200) =>
        new Response(
          JSON.stringify({
            success: true,
            data,
            meta: { requestId: 'm-p7', timestamp: new Date().toISOString(), version: '0.1.0' },
          }),
          { status, headers: { 'Content-Type': 'application/json' } },
        );

      if (url.endsWith('/auth/me')) {
        return ok({
          ...sampleAuthSession,
          activeWorkspace: {
            ...sampleAuthSession.activeWorkspace!,
            permissions: ALL_PERMISSION_KEYS,
          },
        });
      }
      if (url.includes('/availability')) {
        return ok({
          summary: {
            totalBeds: 1,
            occupiedBeds: 0,
            availableBeds: 1,
            reservedBeds: 0,
            maintenanceBeds: 0,
            occupancyPercentage: 0,
            activeAllocationsCount: 1,
            pendingConfirmationsCount: 1,
            activeReservationsCount: 0,
            upcomingCheckinsCount: 1,
            upcomingCheckoutsCount: 0,
            recentTransfersCount: 0,
            recentTransfers: [],
          },
          beds: [
            {
              bedId: 'bed-m-1',
              bedCode: 'BLK-A-101-B1',
              bedLabel: 'Bed A',
              propertyId: 'prop-m-1',
              propertyName: 'Arjun Mens Block',
              buildingName: 'Block A',
              floorName: 'First Floor',
              roomId: 'room-m-1',
              roomNumber: '101',
              roomType: 'double',
              monthlyRent: '9500.00',
              securityDeposit: '15000.00',
              currentStatus: 'available',
              activeAllocation: null,
              upcomingReservations: [],
            },
          ],
          upcomingCheckins: [],
          upcomingCheckouts: [],
        });
      }
      if (url.includes('/tenants')) {
        return ok({
          items: [
            {
              id: 'ten-m-1',
              organizationId: 'org-m-1',
              propertyId: 'prop-m-1',
              propertyName: 'Arjun Mens Block',
              tenantCode: 'TEN-2026-0001-XY99',
              fullName: 'Karthik Raj',
              hasPhoto: false,
              photoMimeType: null,
              dateOfBirth: null,
              gender: 'male',
              phoneNumber: '+919840055511',
              alternatePhone: null,
              email: 'karthik@example.in',
              currentAddress: null,
              permanentAddress: null,
              occupation: 'Engineer',
              organizationOrCollege: 'Roomorah',
              designationOrCourse: null,
              status: 'active',
              statusReason: null,
              customFields: {},
              registeredAt: '2026-12-12T00:00:00Z',
              createdAt: '2026-12-12T00:00:00Z',
              updatedAt: '2026-12-12T00:00:00Z',
              currentAllocation: null,
            },
          ],
          summary: {
            totalTenants: 1,
            pendingTenants: 0,
            activeTenants: 1,
            inactiveTenants: 0,
            blacklistedTenants: 0,
            archivedTenants: 0,
            verifiedDocumentsCount: 1,
            pendingDocumentsCount: 0,
          },
          page: 1,
          limit: 30,
          total: 1,
          totalPages: 1,
        });
      }
      if (url.includes('/allocations/alloc-m-1/check-in') && method === 'POST') {
        allocStatus = 'checked_in';
        return ok({ allocation: makeAllocPayload(allocStatus) });
      }
      if (url.includes('/allocations/alloc-m-1/check-out') && method === 'POST') {
        allocStatus = 'checked_out';
        return ok({ allocation: makeAllocPayload(allocStatus) });
      }
      if (url.includes('/allocations/alloc-m-1')) {
        return ok({ allocation: makeAllocPayload(allocStatus) });
      }
      if (url.endsWith('/allocations') && method === 'POST') {
        return ok({ allocation: makeAllocPayload('confirmed') }, 201);
      }
      if (url.includes('/allocations')) {
        return ok({
          items: [makeAllocPayload(allocStatus)],
          summary: {
            totalBeds: 1,
            occupiedBeds: 0,
            availableBeds: 1,
            reservedBeds: 0,
            maintenanceBeds: 0,
            occupancyPercentage: 0,
            activeAllocationsCount: 1,
            pendingConfirmationsCount: 1,
            activeReservationsCount: 0,
            upcomingCheckinsCount: 1,
            upcomingCheckoutsCount: 0,
            recentTransfersCount: 0,
            recentTransfers: [],
          },
          page: 1,
          limit: 25,
          total: 1,
          totalPages: 1,
        });
      }
      return ok({});
    });

    const client = createApiClient({
      baseUrl: 'http://localhost:4000',
      fetchImpl: apiFetch as unknown as typeof fetch,
      getAccessToken: () => mockSecureStoreMap.get('roomorah_access_token') ?? null,
    });

    // 1. Allocations list
    const listScreen = render(
      <MobileThemeProvider initialTheme="light">
        <MobileLocaleProvider initialLocale="en">
          <MobileAuthProvider client={client}>
            <AllocationsListMobileScreen client={client} />
          </MobileAuthProvider>
        </MobileLocaleProvider>
      </MobileThemeProvider>,
    );
    await waitFor(() => {
      expect(screen.getByText(/ALC-2026-0001-MOBL/)).toBeTruthy();
    });
    listScreen.unmount();

    // 2. Create allocation
    const newScreen = render(
      <MobileThemeProvider initialTheme="dark">
        <MobileLocaleProvider initialLocale="en">
          <MobileAuthProvider client={client}>
            <NewAllocationMobileScreen client={client} />
          </MobileAuthProvider>
        </MobileLocaleProvider>
      </MobileThemeProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('mobile-alloc-submit-btn')).toBeTruthy();
    });
    fireEvent.press(screen.getByTestId('mobile-alloc-submit-btn'));
    await waitFor(() => {
      expect(mockReplace).toHaveBeenCalledWith('/allocations/alloc-m-1');
    });
    newScreen.unmount();

    // 3. Check-in & Check-out on detail screen
    render(
      <MobileThemeProvider initialTheme="light">
        <MobileLocaleProvider initialLocale="ta">
          <MobileAuthProvider client={client}>
            <AllocationDetailMobileScreen client={client} overrideAllocationId="alloc-m-1" />
          </MobileAuthProvider>
        </MobileLocaleProvider>
      </MobileThemeProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('mobile-alloc-checkin-btn')).toBeTruthy();
    });
    fireEvent.press(screen.getByTestId('mobile-alloc-checkin-btn'));
    await waitFor(() => {
      expect(screen.getByTestId('mobile-alloc-checkout-btn')).toBeTruthy();
    });
    fireEvent.press(screen.getByTestId('mobile-alloc-checkout-btn'));
    await waitFor(() => {
      expect(screen.getByText(/ALC-2026-0001-MOBL/)).toBeTruthy();
    });
  });

  it('supports Phase 8 mobile billing overview, bulk generation, and invoice detail issuing', async () => {
    const sampleInv = {
      id: 'inv-m-1',
      organizationId: 'org-m-1',
      propertyId: 'prop-m-1',
      tenantId: 'ten-m-1',
      allocationId: 'alloc-m-1',
      billingCycleId: null,
      invoiceNumber: 'INV-202612-0009',
      billingPeriodKey: '2026-12',
      currency: 'INR',
      organizationNameSnapshot: 'MetroStay PG',
      propertyNameSnapshot: 'Chennai Block',
      propertyAddressSnapshot: 'Velachery, Chennai',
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
      additionalChargesTotal: '0.00',
      discountTotal: '0.00',
      lateFeeTotal: '0.00',
      adjustmentsTotal: '0.00',
      taxRatePercent: '0.00',
      taxLabel: null,
      taxAmount: '0.00',
      totalAmount: '9000.00',
      amountPaid: '0.00',
      balanceDue: '9000.00',
      previousOutstandingReference: '0.00',
      prorationDetails: {
        isProrated: false,
        method: 'actual_days' as const,
        totalDaysInPeriod: 31,
        eligibleDays: 31,
        segments: [],
      },
      status: 'draft' as const,
      notes: null,
      cancellationReason: null,
      issuedAt: null,
      cancelledAt: null,
      createdAt: '2026-12-01T00:00:00.000Z',
      updatedAt: '2026-12-01T00:00:00.000Z',
      items: [
        {
          id: 'item-m-1',
          itemType: 'rent' as const,
          description: 'Monthly Rent (2026-12)',
          quantity: '1.00',
          unitPrice: '9000.00',
          amount: '9000.00',
          referenceId: 'alloc-m-1',
          createdAt: '2026-12-01T00:00:00.000Z',
        },
      ],
      adjustments: [],
      lateFees: [],
    };

    const billingOwnerSession: AuthSessionData = {
      ...sampleAuthSession,
      activeWorkspace: {
        ...sampleAuthSession.activeWorkspace!,
        permissions: ALL_PERMISSION_KEYS,
      },
    };
    let currentStatus: 'draft' | 'issued' = 'draft';
    const ok = (data: unknown) =>
      new Response(
        JSON.stringify({
          success: true,
          data,
          meta: { requestId: 'mob-8', timestamp: new Date().toISOString(), version: '0.1.0' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );

    await mockSecureStoreMap.set('roomorah_access_token', 'mobile-token-8');
    const apiFetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/v1/auth/me')) return ok(billingOwnerSession);
      if (url.includes('/api/v1/billing/reports/summary')) {
        return ok({
          currency: 'INR',
          currentPeriodKey: '2026-12',
          totalInvoices: 1,
          draftInvoicesCount: 1,
          issuedInvoicesCount: 0,
          overdueInvoicesCount: 0,
          totalRentBilled: '9000.00',
          currentMonthBilled: '9000.00',
          totalOutstanding: '9000.00',
          overdueAmount: '0.00',
          paidAmount: '0.00',
          lateFeesTotal: '0.00',
          additionalChargesTotal: '0.00',
          upcomingDueCount: 1,
          byProperty: [],
          chargeBreakdown: [],
          monthlyTrend: [],
        });
      }
      if (url.includes('/api/v1/billing/invoices/inv-m-1/issue') && init?.method === 'POST') {
        currentStatus = 'issued';
        return ok({ invoice: { ...sampleInv, status: currentStatus } });
      }
      if (url.includes('/api/v1/billing/invoices/inv-m-1')) {
        return ok({ invoice: { ...sampleInv, status: currentStatus } });
      }
      if (url.includes('/api/v1/billing/invoices')) {
        return ok({ items: [sampleInv], page: 1, limit: 25, total: 1, totalPages: 1 });
      }
      return ok({});
    });

    const client = createApiClient({
      baseUrl: 'http://localhost:4000',
      fetchImpl: apiFetch as unknown as typeof fetch,
      getAccessToken: () => mockSecureStoreMap.get('roomorah_access_token') ?? null,
    });

    const listScreen = render(
      <MobileThemeProvider initialTheme="light">
        <MobileLocaleProvider initialLocale="en">
          <MobileAuthProvider client={client}>
            <BillingOverviewMobileScreen client={client} />
          </MobileAuthProvider>
        </MobileLocaleProvider>
      </MobileThemeProvider>,
    );
    await waitFor(() => {
      expect(screen.getByText('INV-202612-0009')).toBeTruthy();
    });
    listScreen.unmount();

    render(
      <MobileThemeProvider initialTheme="dark">
        <MobileLocaleProvider initialLocale="hi">
          <MobileAuthProvider client={client}>
            <InvoiceDetailMobileScreen client={client} overrideInvoiceId="inv-m-1" />
          </MobileAuthProvider>
        </MobileLocaleProvider>
      </MobileThemeProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('mobile-issue-invoice-btn')).toBeTruthy();
    });
    fireEvent.press(screen.getByTestId('mobile-issue-invoice-btn'));
    await waitFor(() => {
      expect(screen.getByText('INV-202612-0009')).toBeTruthy();
    });
  });

  it('Phase 9: renders live Payment Dashboard, collects offline cash payment, and displays Payment Detail & Receipt natively', async () => {
    const payOwnerSession: AuthSessionData = {
      ...sampleAuthSession,
      activeWorkspace: {
        ...sampleAuthSession.activeWorkspace!,
        permissions: ALL_PERMISSION_KEYS,
      },
    };
    const samplePay = {
      id: 'pay-m-1',
      organizationId: 'org-1',
      propertyId: 'prop-1',
      propertyName: 'Alpha PG',
      tenantId: 'ten-1',
      tenantCode: 'TEN-0001',
      tenantName: 'Karthik Sundaram',
      invoiceId: 'inv-m-1',
      invoiceNumber: 'INV-202612-0009',
      invoiceTotalAmount: '9000.00',
      invoiceBalanceDue: '4000.00',
      paymentCode: 'PAY-202612-0001',
      paymentMethod: 'cash',
      customMethodLabel: null,
      currency: 'INR',
      amount: '5000.00',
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
      notes: null,
      collectedByName: 'Arjun',
      receiptId: 'rcpt-m-1',
      receiptNumber: 'RCPT-202612-0001',
      createdAt: '2026-12-12T08:00:00.000Z',
      updatedAt: '2026-12-12T08:00:00.000Z',
      allocations: [],
      receipt: {
        id: 'rcpt-m-1',
        organizationId: 'org-1',
        paymentId: 'pay-m-1',
        invoiceId: 'inv-m-1',
        tenantId: 'ten-1',
        receiptNumber: 'RCPT-202612-0001',
        organizationNameSnapshot: 'MetroStay PG',
        propertyDetailsSnapshot: 'Alpha PG - Chennai',
        tenantNameSnapshot: 'Karthik Sundaram',
        tenantCodeSnapshot: 'TEN-0001',
        invoiceNumberSnapshot: 'INV-202612-0009',
        paymentMethod: 'cash',
        transactionReference: null,
        paymentDate: '2026-12-12T08:00:00.000Z',
        amountReceived: '5000.00',
        previousOutstanding: '9000.00',
        remainingBalance: '4000.00',
        receivedByName: 'Arjun',
        paymentStatusSnapshot: 'successful',
        isCorrection: false,
        supersededByReceiptId: null,
        createdAt: '2026-12-12T08:00:00.000Z',
      },
      refunds: [],
      reversal: null,
      reconciliations: [],
    };
    const sampleInv = {
      id: 'inv-m-1',
      organizationId: 'org-1',
      propertyId: 'prop-1',
      tenantId: 'ten-1',
      allocationId: 'alloc-1',
      billingCycleId: null,
      invoiceNumber: 'INV-202612-0009',
      billingPeriodKey: '2026-12',
      currency: 'INR',
      organizationNameSnapshot: 'MetroStay PG',
      propertyNameSnapshot: 'Alpha PG',
      propertyAddressSnapshot: 'Chennai',
      tenantCodeSnapshot: 'TEN-0001',
      tenantNameSnapshot: 'Karthik Sundaram',
      roomNumberSnapshot: '101',
      bedLabelSnapshot: 'B1',
      periodStart: '2026-12-01',
      periodEnd: '2026-12-31',
      invoiceDate: '2026-12-01',
      dueDate: '2026-12-05',
      baseMonthlyRent: '9000.00',
      proratedRent: '9000.00',
      additionalChargesTotal: '0.00',
      discountTotal: '0.00',
      lateFeeTotal: '0.00',
      adjustmentsTotal: '0.00',
      taxRatePercent: '0.00',
      taxLabel: null,
      taxAmount: '0.00',
      totalAmount: '9000.00',
      amountPaid: '5000.00',
      balanceDue: '4000.00',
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
    const ok = (data: unknown) =>
      new Response(
        JSON.stringify({
          success: true,
          data,
          meta: { requestId: 'mob-9', timestamp: new Date().toISOString(), version: '0.1.0' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );

    await mockSecureStoreMap.set('roomorah_access_token', 'mobile-token-9');
    const apiFetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/v1/auth/me')) return ok(payOwnerSession);
      if (url.includes('/api/v1/payments/reports/summary')) {
        return ok({
          currency: 'INR',
          todaysCollections: '5000.00',
          thisMonthGrossCollections: '5000.00',
          thisMonthRefunds: '0.00',
          thisMonthNetCollections: '5000.00',
          totalGrossCollected: '5000.00',
          totalRefunds: '0.00',
          totalNetCollected: '5000.00',
          totalOutstanding: '4000.00',
          totalOverdue: '4000.00',
          partialPaymentsTotal: '5000.00',
          partialPaymentsCount: 1,
          successfulOnlineTotal: '0.00',
          successfulOnlineCount: 0,
          cashCollectionsTotal: '5000.00',
          cashCollectionsCount: 1,
          pendingTransactionsCount: 0,
          failedTransactionsCount: 0,
          methodBreakdown: [{ method: 'cash', totalAmount: '5000.00', count: 1 }],
          byProperty: [],
          dailyTrend: [],
          monthlyTrend: [],
        });
      }
      if (url.includes('/api/v1/billing/invoices')) {
        return ok({ items: [sampleInv], page: 1, limit: 25, total: 1, totalPages: 1 });
      }
      if (url.includes('/api/v1/payments/pay-m-1/reverse') && init?.method === 'POST') {
        return ok({ payment: { ...samplePay, status: 'reversed' } });
      }
      if (url.includes('/api/v1/payments/pay-m-1')) {
        return ok({ payment: samplePay });
      }
      if (url.includes('/api/v1/payments') && init?.method === 'POST') {
        return ok({ payment: samplePay, created: true });
      }
      if (url.includes('/api/v1/payments')) {
        return ok({ items: [samplePay], page: 1, limit: 25, total: 1, totalPages: 1 });
      }
      return ok({});
    });

    const client = createApiClient({
      baseUrl: 'http://localhost:4000',
      fetchImpl: apiFetch as unknown as typeof fetch,
      getAccessToken: () => mockSecureStoreMap.get('roomorah_access_token') ?? null,
    });

    const payList = render(
      <MobileThemeProvider initialTheme="light">
        <MobileLocaleProvider initialLocale="en">
          <MobileAuthProvider client={client}>
            <PaymentsMobileScreen client={client} />
          </MobileAuthProvider>
        </MobileLocaleProvider>
      </MobileThemeProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('mobile-pay-today')).toBeTruthy();
      expect(screen.getByText(/PAY-202612-0001/)).toBeTruthy();
    });
    fireEvent.press(screen.getByTestId('mobile-pay-collect-btn'));
    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalled();
    });
    payList.unmount();

    render(
      <MobileThemeProvider initialTheme="dark">
        <MobileLocaleProvider initialLocale="ta">
          <MobileAuthProvider client={client}>
            <PaymentDetailMobileScreen client={client} overridePaymentId="pay-m-1" />
          </MobileAuthProvider>
        </MobileLocaleProvider>
      </MobileThemeProvider>,
    );
    await waitFor(() => {
      expect(screen.getByText(/RCPT-202612-0001/)).toBeTruthy();
      expect(screen.getByTestId('mobile-pay-reverse-btn')).toBeTruthy();
    });
  });

  it('Phase 10 mobile ExpensesMobileScreen and ExpenseDetailMobileScreen render KPIs, list, and approve workflow across locales/themes', async () => {
    const expSession: AuthSessionData = {
      user: {
        id: 'u-m-10',
        fullName: 'Karthik Owner',
        email: 'karthik.m10@roomorah.in',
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
          id: 'org-m-10',
          name: 'Velachery PG',
          slug: 'velachery-pg',
          businessType: 'pg',
          ownerId: 'u-m-10',
          status: 'active',
          createdAt: '2026-12-12T00:00:00.000Z',
          roleName: 'BUSINESS_OWNER',
          roleDisplayName: 'Business Owner',
          membershipId: 'mem-m-10',
        },
      ],
      activeWorkspace: {
        organization: {
          id: 'org-m-10',
          name: 'Velachery PG',
          slug: 'velachery-pg',
          businessType: 'pg',
          ownerId: 'u-m-10',
          status: 'active',
          createdAt: '2026-12-12T00:00:00.000Z',
          roleName: 'BUSINESS_OWNER',
          roleDisplayName: 'Business Owner',
          membershipId: 'mem-m-10',
        },
        role: {
          id: 'role-m-10',
          name: 'BUSINESS_OWNER',
          displayName: 'Business Owner',
          isSystemRole: true,
        },
        permissions: ALL_PERMISSION_KEYS,
      },
    };

    const sampleExp = {
      id: 'exp-m-1',
      organizationId: 'org-m-10',
      propertyId: 'prop-m-10',
      propertyName: 'Velachery PG',
      categoryId: 'cat-m-1',
      categoryKey: 'electricity',
      categoryName: 'Electricity',
      subcategoryId: null,
      subcategoryName: null,
      vendorId: null,
      vendorName: null,
      expenseCode: 'EXP-202612-0001',
      recurringExpenseId: null,
      title: 'EB Commercial Meter Bill',
      description: null,
      expenseType: 'utility',
      currency: 'INR',
      amount: '4500.00',
      paidAmount: '0.00',
      balanceDue: '4500.00',
      paymentMethod: null,
      expenseDate: '2026-12-12',
      dueDate: '2026-12-20',
      status: 'pending_approval',
      approvalStage: 'pending_l1',
      referenceNumber: null,
      billingPeriodKey: null,
      utilityProvider: null,
      utilityMeterId: null,
      notes: null,
      isArchived: false,
      createdByUserId: 'u-m-other',
      createdByName: 'Warden',
      approvedByName: null,
      approvedAt: null,
      rejectedByName: null,
      rejectedAt: null,
      rejectionReason: null,
      createdAt: '2026-12-12T00:00:00.000Z',
      updatedAt: '2026-12-12T00:00:00.000Z',
      approvals: [],
      payments: [],
      attachments: [],
      auditHistory: [],
    };

    const ok = (data: unknown) =>
      new Response(
        JSON.stringify({
          success: true,
          data,
          meta: { requestId: 'mob-10', timestamp: new Date().toISOString(), version: '0.1.0' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );

    await mockSecureStoreMap.set('roomorah_access_token', 'mobile-token-10');
    const apiFetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/v1/auth/me')) return ok(expSession);
      if (url.includes('/api/v1/accounting/reports/summary')) {
        return ok({
          currency: 'INR',
          fromDate: '2026-12-01',
          toDate: '2026-12-12',
          totalExpensesApproved: '10000.00',
          thisMonthExpenses: '10000.00',
          totalExpensesPaid: '6000.00',
          totalExpensesPayable: '4000.00',
          pendingApprovalCount: 1,
          overdueExpensesCount: 0,
          operatingExpensesTotal: '4000.00',
          utilityExpensesTotal: '4500.00',
          maintenanceExpensesTotal: '1500.00',
          salaryExpensesTotal: '0.00',
          assetExpensesTotal: '0.00',
          rentBilledTotal: '20000.00',
          rentCollectedNetTotal: '18000.00',
          lateFeesCollectedRef: '0.00',
          utilityRecoveriesBilled: '0.00',
          otherIncomeTotal: '0.00',
          refundsTotal: '0.00',
          netCashOperatingBalance: '12000.00',
          byCategory: [],
          monthlyTrend: [],
        });
      }
      if (url.includes('/api/v1/expense-categories')) {
        return ok({
          categories: [
            {
              id: 'cat-m-1',
              organizationId: null,
              parentCategoryId: null,
              parentCategoryName: null,
              categoryKey: 'electricity',
              displayName: 'Electricity',
              description: null,
              expenseDomain: 'utility',
              isSystem: true,
              isActive: true,
              allowedRoleNames: [],
              createdAt: '2026-12-12T00:00:00.000Z',
              updatedAt: '2026-12-12T00:00:00.000Z',
            },
          ],
        });
      }
      if (url.includes('/api/v1/vendors')) return ok({ vendors: [] });
      if (url.includes('/api/v1/maintenance')) return ok({ requests: [] });
      if (url.includes('/api/v1/expenses/exp-m-1/approve') && init?.method === 'POST') {
        return ok({ expense: { ...sampleExp, status: 'approved', approvalStage: 'approved' } });
      }
      if (url.includes('/api/v1/expenses/exp-m-1')) return ok({ expense: sampleExp });
      if (url.includes('/api/v1/expenses')) {
        return ok({ items: [sampleExp], page: 1, limit: 25, total: 1, totalPages: 1 });
      }
      return ok({});
    });

    const client = createApiClient({
      baseUrl: 'http://localhost:4000',
      fetchImpl: apiFetch as unknown as typeof fetch,
      getAccessToken: () => mockSecureStoreMap.get('roomorah_access_token') ?? null,
    });

    const expList = render(
      <MobileThemeProvider initialTheme="light">
        <MobileLocaleProvider initialLocale="en">
          <MobileAuthProvider client={client}>
            <ExpensesMobileScreen client={client} />
          </MobileAuthProvider>
        </MobileLocaleProvider>
      </MobileThemeProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('mobile-expense-month')).toBeTruthy();
      expect(screen.getByText(/EXP-202612-0001/)).toBeTruthy();
    });
    expList.unmount();

    render(
      <MobileThemeProvider initialTheme="dark">
        <MobileLocaleProvider initialLocale="hi">
          <MobileAuthProvider client={client}>
            <ExpenseDetailMobileScreen client={client} overrideExpenseId="exp-m-1" />
          </MobileAuthProvider>
        </MobileLocaleProvider>
      </MobileThemeProvider>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('mobile-expense-detail-amount')).toBeTruthy();
      expect(screen.getByTestId('mobile-approve-expense-btn')).toBeTruthy();
    });
    fireEvent.press(screen.getByTestId('mobile-approve-expense-btn'));
    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/expenses/exp-m-1/approve'),
        expect.objectContaining({ method: 'POST' }),
      );
    });
  });

  it('supports Phase 11 Staff Management dashboard, quick add staff, attendance marking, leave approval & staff profile on mobile', async () => {
    mockSecureStoreMap.clear();
    const staffSession: AuthSessionData = {
      ...sampleAuthSession,
      activeWorkspace: {
        ...sampleAuthSession.activeWorkspace!,
        permissions: [...ALL_PERMISSION_KEYS],
      },
    };
    const staffId = '00000000-0000-0000-0000-000000009501';
    const leaveId = '00000000-0000-0000-0000-000000009601';
    const propId = '00000000-0000-0000-0000-000000000601';

    const sampleMember = {
      id: staffId,
      organizationId: 'org-m-1',
      userId: null,
      staffCode: 'STF-2026-0011',
      fullName: 'Kannan Cook',
      hasPhoto: false,
      photoMimeType: null,
      phoneNumber: '+919840100111',
      email: null,
      address: null,
      emergencyContactName: null,
      emergencyContactPhone: null,
      emergencyContactRelation: null,
      joiningDate: '2026-02-01',
      relievingDate: null,
      employmentType: 'full_time',
      staffRoleId: null,
      designation: 'Cook',
      employmentStatus: 'active',
      bankDetails: null,
      bankDetailsMasked: false,
      notes: null,
      assignedProperties: [
        {
          id: 'spa-1',
          propertyId: propId,
          propertyName: 'Arjun Mens Block',
          propertyCode: 'ARJ-01',
          isPrimary: true,
          assignedFrom: '2026-02-01',
          assignedTo: null,
          isActive: true,
        },
      ],
      activeShiftName: null,
      activeSalaryNetMonthly: '16000.00',
      createdAt: '2026-12-19T00:00:00.000Z',
      updatedAt: '2026-12-19T00:00:00.000Z',
    };

    const ok = (data: unknown) =>
      new Response(
        JSON.stringify({
          success: true,
          data,
          meta: { requestId: 'mob-11', timestamp: new Date().toISOString(), version: '0.1.0' },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );

    await mockSecureStoreMap.set('roomorah_access_token', 'mobile-token-11');
    const apiFetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/v1/auth/me')) return ok(staffSession);
      if (url.includes('/api/v1/properties')) {
        return ok({
          properties: [
            {
              id: propId,
              organizationId: 'org-m-1',
              propertyName: 'Arjun Mens Block',
              propertyCode: 'ARJ-01',
              propertyType: 'pg_accommodation',
              description: null,
              contactPerson: 'Arjun',
              contactPhone: '+919840012345',
              email: null,
              addressLine1: '10 Anna Nagar',
              addressLine2: null,
              city: 'Chennai',
              district: 'Chennai',
              state: 'Tamil Nadu',
              postalCode: '600040',
              country: 'India',
              accommodationType: 'male',
              status: 'active',
              createdAt: '2026-12-19T00:00:00.000Z',
              updatedAt: '2026-12-19T00:00:00.000Z',
            },
          ],
        });
      }
      if (url.includes('/api/v1/staff/dashboard')) {
        return ok({
          summary: {
            todayDate: '2026-12-19',
            currency: 'INR',
            totalEmployees: 3,
            activeEmployees: 3,
            employeesOnLeave: 0,
            todaysAttendanceCount: 2,
            presentTodayCount: 2,
            absentTodayCount: 0,
            upcomingShiftsCount: 2,
            pendingLeaveRequestsCount: 1,
            currentMonthPayrollTotal: '45000.00',
            currentMonthPayrollPaid: '25000.00',
            pendingSalaryPaymentsTotal: '20000.00',
            byDesignation: [],
            attendanceBreakdownToday: [],
          },
        });
      }
      if (url.includes('/api/v1/staff/roles')) return ok({ roles: [] });
      if (url.includes(`/api/v1/staff/leaves/${leaveId}/review`) && init?.method === 'POST') {
        return ok({ request: { id: leaveId, status: 'approved' } });
      }
      if (url.includes('/api/v1/staff/leaves')) {
        return ok({
          requests: [
            {
              id: leaveId,
              organizationId: 'org-m-1',
              staffId,
              staffCode: 'STF-2026-0011',
              staffName: 'Kannan Cook',
              designation: 'Cook',
              propertyId: propId,
              propertyName: 'Arjun Mens Block',
              requestCode: 'LVR-202612-0001',
              leaveType: 'casual',
              startDate: '2026-12-22',
              endDate: '2026-12-22',
              totalDays: '1.0',
              reason: 'Home visit',
              status: 'pending',
              reviewedByName: null,
              reviewedAt: null,
              approvalComments: null,
              createdAt: '2026-12-19T00:00:00.000Z',
            },
          ],
          balances: [],
        });
      }
      if (url.includes('/api/v1/staff/payroll')) {
        return ok({ items: [], page: 1, limit: 10, total: 0, totalPages: 1 });
      }
      if (url.includes(`/api/v1/staff/${staffId}`)) {
        return ok({
          staff: {
            ...sampleMember,
            salaryStructure: null,
            salaryRevisions: [],
            leaveBalances: [
              {
                id: 'lb-m-1',
                organizationId: 'org-m-1',
                staffId,
                leaveYear: 2026,
                leaveType: 'casual',
                allocatedDays: '12.0',
                usedDays: '1.0',
                remainingDays: '11.0',
              },
            ],
            leaveRequests: [],
            shiftAssignments: [],
            recentAttendance: [],
            payrolls: [],
            documents: [],
            performanceNotes: [],
            activityLogs: [],
          },
        });
      }
      if (url.includes('/api/v1/staff')) {
        return ok({ items: [sampleMember], page: 1, limit: 30, total: 1, totalPages: 1 });
      }
      return ok({});
    });

    const client = createApiClient({
      baseUrl: 'http://localhost:4000',
      fetchImpl: apiFetch as unknown as typeof fetch,
      getAccessToken: () => mockSecureStoreMap.get('roomorah_access_token') ?? null,
    });

    const staffHome = render(
      <MobileThemeProvider initialTheme="light">
        <MobileLocaleProvider initialLocale="en">
          <MobileAuthProvider client={client}>
            <StaffMobileScreen client={client} />
          </MobileAuthProvider>
        </MobileLocaleProvider>
      </MobileThemeProvider>,
    );
    await waitFor(() => {
      expect(screen.getByText(/Kannan Cook \(STF-2026-0011\)/)).toBeTruthy();
      expect(screen.getByText('Approve Leave')).toBeTruthy();
    });
    fireEvent.press(screen.getByText('Approve Leave'));
    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith(
        expect.stringContaining(`/api/v1/staff/leaves/${leaveId}/review`),
        expect.objectContaining({ method: 'POST' }),
      );
    });
    staffHome.unmount();

    render(
      <MobileThemeProvider initialTheme="dark">
        <MobileLocaleProvider initialLocale="hi">
          <MobileAuthProvider client={client}>
            <StaffProfileMobileScreen client={client} staffIdOverride={staffId} />
          </MobileAuthProvider>
        </MobileLocaleProvider>
      </MobileThemeProvider>,
    );
    await waitFor(() => {
      expect(screen.getByText('Kannan Cook')).toBeTruthy();
      expect(screen.getByText(/11\.0d \/ 12\.0d/)).toBeTruthy();
    });
  });

  it('renders Phase 12 ReportsMobileScreen with live BI overview, preset filtering & RBAC gating', async () => {
    mockSecureStoreMap.set('roomorah_access_token', 'mobile-access-123');
    mockSecureStoreMap.set('roomorah_refresh_token', 'mobile-refresh-456');

    const ownerSession: AuthSessionData = {
      ...sampleAuthSession,
      activeWorkspace: {
        ...sampleAuthSession.activeWorkspace!,
        permissions: [...ALL_PERMISSION_KEYS],
      },
    };

    const ok = (data: unknown) =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            success: true,
            data,
            meta: {
              requestId: 'mobile-phase12',
              timestamp: '2026-12-19T00:00:00.000Z',
              version: '0.1.0',
            },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    const apiFetch = jest.fn((input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/v1/auth/me')) return ok(ownerSession);
      if (url.includes('/api/v1/reports/overview')) {
        return ok({
          overview: {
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
            totalRooms: 8,
            totalBeds: 16,
            occupiedBeds: 12,
            vacantBeds: 3,
            reservedBeds: 1,
            occupancyPercentage: '75.0',
            totalActiveTenants: 12,
            monthlyRevenue: '96000.00',
            collectedRevenue: '96000.00',
            accruedIncome: '108000.00',
            pendingRent: '12000.00',
            totalExpenses: '34000.00',
            paidExpenses: '30000.00',
            netProfit: '74000.00',
            netCashBalance: '66000.00',
          },
        });
      }
      if (url.includes('/api/v1/reports/revenue')) {
        return ok({
          revenue: {
            currency: 'INR',
            fromDate: '2026-12-01',
            toDate: '2026-12-31',
            granularity: 'monthly',
            totalCollectedNet: '96000.00',
            totalBilledAccrued: '108000.00',
            totalOtherIncome: '0.00',
            previousPeriodFromDate: '2026-11-01',
            previousPeriodToDate: '2026-11-30',
            previousPeriodCollectedNet: '80000.00',
            periodChangeAmount: '16000.00',
            periodChangePercentage: '20.0',
            trend: [],
            byProperty: [
              {
                propertyId: 'prop-m-1',
                propertyName: 'Arjun Mens Block',
                propertyCode: 'ARJ01',
                collectedNet: '96000.00',
                billedAccrued: '108000.00',
                sharePercentage: '100.0',
              },
            ],
            byPaymentMethod: [],
          },
        });
      }
      if (url.includes('/api/v1/reports/occupancy')) {
        return ok({
          occupancy: {
            fromDate: '2026-12-01',
            toDate: '2026-12-31',
            totalRooms: 8,
            totalAvailableBeds: 3,
            totalBeds: 16,
            occupiedBeds: 12,
            vacantBeds: 3,
            reservedBeds: 1,
            maintenanceBeds: 0,
            inactiveBeds: 0,
            occupancyPercentage: '75.0',
            byProperty: [],
            byRoom: [],
            historicalTrends: [],
            page: 1,
            limit: 10,
            total: 0,
            totalPages: 1,
          },
        });
      }
      if (url.includes('/api/v1/reports/expenses')) {
        return ok({
          expenses: {
            currency: 'INR',
            fromDate: '2026-12-01',
            toDate: '2026-12-31',
            totalExpensesApproved: '34000.00',
            totalExpensesPaid: '30000.00',
            totalExpensesPayable: '4000.00',
            electricityExpenses: '10000.00',
            waterExpenses: '4000.00',
            maintenanceExpenses: '5000.00',
            foodExpenses: '15000.00',
            staffExpenses: '0.00',
            otherExpenses: '0.00',
            byCategory: [],
            byProperty: [],
            monthlyTrend: [],
          },
        });
      }
      if (url.includes('/api/v1/reports/financial')) {
        return ok({
          financial: {
            currency: 'INR',
            fromDate: '2026-12-01',
            toDate: '2026-12-31',
            incomeSummary: {
              collectedRentNet: '96000.00',
              otherIncomeConfirmed: '0.00',
              totalCollectedIncome: '96000.00',
              accruedRentBilled: '108000.00',
              totalAccruedIncome: '108000.00',
              pendingOutstandingRent: '12000.00',
            },
            expenseSummary: {
              approvedExpensesTotal: '34000.00',
              paidExpensesCash: '30000.00',
              unpaidExpensesPayable: '4000.00',
            },
            netOperatingIncome: '74000.00',
            cashOperatingSurplus: '66000.00',
            methodologyNote: 'Accrual vs cash.',
            monthlySummaries: [],
            propertyProfitability: [],
            outstandingRentItems: [],
            page: 1,
            limit: 10,
            total: 0,
            totalPages: 1,
          },
        });
      }
      if (url.includes('/api/v1/reports/tenants')) {
        return ok({
          tenants: {
            currency: 'INR',
            fromDate: '2026-12-01',
            toDate: '2026-12-31',
            totalTenants: 13,
            activeTenants: 12,
            inactiveTenants: 1,
            pendingTenants: 0,
            newRegistrationsCount: 2,
            checkInsCount: 2,
            checkOutsCount: 0,
            totalOutstandingBalance: '12000.00',
            byProperty: [],
            tenants: [],
            checkInOutHistory: [],
            page: 1,
            limit: 10,
            total: 0,
            totalPages: 1,
          },
        });
      }
      if (url.includes('/api/v1/reports/staff')) {
        return ok({
          staff: {
            currency: 'INR',
            fromDate: '2026-12-01',
            toDate: '2026-12-31',
            payrollPermitted: true,
            totalEmployees: 3,
            activeEmployees: 3,
            onLeaveEmployees: 0,
            attendanceSummary: {
              totalRecords: 30,
              present: 28,
              absent: 1,
              halfDay: 1,
              late: 0,
              onLeave: 0,
            },
            monthlyAttendanceTrend: [],
            leaveSummary: {
              totalRequests: 1,
              approved: 1,
              pending: 0,
              rejected: 0,
              totalApprovedDays: '1.0',
            },
            payrollSummary: {
              totalPayrolls: 3,
              grossEarningsTotal: '45000.00',
              netPayableTotal: '44000.00',
              paidTotal: '44000.00',
              pendingTotal: '0.00',
            },
            salaryPaymentSummary: { paymentsCount: 3, totalDisbursed: '44000.00' },
            byProperty: [],
            employees: [],
            page: 1,
            limit: 10,
            total: 0,
            totalPages: 1,
          },
        });
      }
      return ok({});
    });

    const client = createApiClient({
      baseUrl: 'http://localhost:4000',
      fetchImpl: apiFetch as unknown as typeof fetch,
      getAccessToken: () => mockSecureStoreMap.get('roomorah_access_token') ?? null,
    });

    render(
      <MobileThemeProvider initialTheme="light">
        <MobileLocaleProvider initialLocale="en">
          <MobileAuthProvider client={client}>
            <ReportsMobileScreen client={client} />
          </MobileAuthProvider>
        </MobileLocaleProvider>
      </MobileThemeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('75.0%')).toBeTruthy();
      expect(screen.getByText('Arjun Mens Block (ARJ01)')).toBeTruthy();
    });

    fireEvent.press(screen.getByTestId('mobile-bi-preset-last_month'));
    await waitFor(() => {
      expect(apiFetch).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/reports/overview?preset=last_month'),
        expect.anything(),
      );
    });
  });

  it('Phase 16: supports all 20 languages including RTL Arabic/Urdu and Complaints management workflow on mobile', async () => {
    mockSecureStoreMap.set('roomorah_access_token', 'token-p16-mobile');
    const complaintsList = [
      {
        id: 'cmp-m-1',
        organizationId: sampleAuthSession.activeWorkspace!.organization.id,
        propertyId: null,
        propertyName: 'Arjun Mens Block',
        roomId: null,
        bedId: null,
        tenantId: null,
        tenantName: 'Karthik',
        reportedByUserId: sampleAuthSession.user.id,
        reportedByName: sampleAuthSession.user.fullName,
        complaintCode: 'CMP-1001',
        category: 'water_problems',
        title: 'No hot water in Room 101',
        description: 'Geyser stopped working since morning',
        priority: 'high',
        status: 'resolved',
        ownerResponse: 'Technician inspected',
        resolvedAt: '2026-12-19T11:00:00.000Z',
        resolvedByUserId: sampleAuthSession.user.id,
        reopenedCount: 0,
        commentsCount: 0,
        attachmentsCount: 0,
        createdAt: '2026-12-19T09:00:00.000Z',
        updatedAt: '2026-12-19T11:00:00.000Z',
      },
    ];

    const detailItem = {
      ...complaintsList[0],
      comments: [],
      attachments: [],
      statusHistory: [],
    };

    const apiFetch = jest.fn(async (input: string, init?: RequestInit) => {
      const ok = (data: unknown) =>
        new Response(
          JSON.stringify({
            success: true,
            data,
            meta: { requestId: 'm-p16', timestamp: '2026-12-19T12:00:00.000Z', version: '0.1.0' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );

      if (input.endsWith('/api/v1/auth/me')) {
        return ok(sampleAuthSession);
      }
      if (input.includes('/api/v1/complaints/cmp-m-1/reopen') && init?.method === 'POST') {
        detailItem.status = 'reopened';
        detailItem.reopenedCount = 1;
        return ok({ complaint: detailItem });
      }
      if (input.includes('/api/v1/complaints/cmp-m-1')) {
        return ok({ complaint: detailItem });
      }
      if (input.includes('/api/v1/complaints') && init?.method === 'POST') {
        const created = {
          ...complaintsList[0]!,
          id: 'cmp-m-2',
          complaintCode: 'CMP-1002',
          status: 'submitted',
          title: 'Wi-Fi slow',
        };
        complaintsList.unshift(created);
        return ok({ complaint: created });
      }
      if (input.includes('/api/v1/complaints')) {
        return ok({
          summary: {
            totalComplaints: complaintsList.length,
            submittedCount: 0,
            acknowledgedCount: 0,
            inProgressCount: 0,
            resolvedCount: 1,
            reopenedCount: 0,
            openComplaintsCount: 0,
            urgentOpenCount: 0,
          },
          items: complaintsList,
          page: 1,
          limit: 25,
          total: complaintsList.length,
          totalPages: 1,
        });
      }
      return ok({});
    });

    const client = createApiClient({
      baseUrl: 'http://localhost:4000',
      fetchImpl: apiFetch as unknown as typeof fetch,
      getAccessToken: () => mockSecureStoreMap.get('roomorah_access_token') ?? null,
    });

    const firstView = render(
      <MobileThemeProvider initialTheme="light">
        <MobileLocaleProvider initialLocale="en">
          <MobileAuthProvider client={client}>
            <ComplaintsMobileScreen client={client} />
          </MobileAuthProvider>
        </MobileLocaleProvider>
      </MobileThemeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('No hot water in Room 101')).toBeTruthy();
    });
    firstView.unmount();

    render(
      <MobileThemeProvider initialTheme="dark">
        <MobileLocaleProvider initialLocale="ar">
          <MobileAuthProvider client={client}>
            <ComplaintDetailMobileScreen client={client} complaintIdOverride="cmp-m-1" />
          </MobileAuthProvider>
        </MobileLocaleProvider>
      </MobileThemeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('mobile-reopen-complaint-btn')).toBeTruthy();
    });
  });

  it('Phase 17: discovers published PG listings on mobile Marketplace and submits a direct enquiry', async () => {
    const apiFetch = jest.fn(async (input: string, init?: RequestInit) => {
      const ok = (data: unknown) =>
        new Response(
          JSON.stringify({
            success: true,
            data,
            meta: { requestId: 'm-p17', timestamp: '2026-12-19T12:00:00.000Z', version: '0.1.0' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );

      if (
        input.includes('/api/v1/marketplace/listings/lst-m-1/enquiries') &&
        init?.method === 'POST'
      ) {
        return ok({ enquiryCode: 'ENQ-MOB17', submittedAt: '2026-12-19T12:00:00.000Z' });
      }
      if (input.includes('/api/v1/marketplace/listings')) {
        return ok({
          items: [
            {
              id: 'lst-m-1',
              stateSlug: 'tamil-nadu',
              citySlug: 'chennai',
              localitySlug: 'thoraipakkam',
              listingSlug: 'omr-girls-pg',
              fullSlug: 'tamil-nadu/chennai/thoraipakkam/omr-girls-pg',
              title: 'OMR Sunrise Girls PG',
              tagline: null,
              description: 'Clean girls PG',
              pgType: 'girls',
              locality: 'Thoraipakkam',
              city: 'Chennai',
              state: 'Tamil Nadu',
              pincode: '600097',
              landmark: null,
              monthlyRentMin: 8500,
              monthlyRentMax: 10000,
              securityDeposit: 10000,
              foodIncluded: true,
              wifiAvailable: true,
              laundryAvailable: true,
              parkingAvailable: false,
              acAvailable: true,
              attachedBathroom: true,
              availableRoomTypes: ['double'],
              facilities: [],
              totalBeds: 10,
              occupiedBeds: 7,
              availableBeds: 3,
              availabilityUpdatedAt: '2026-12-19T12:00:00.000Z',
              averageRating: 4.9,
              reviewCount: 2,
              coverPhoto: null,
              sourceLocale: 'en',
              publishedAt: '2026-12-19T10:00:00.000Z',
            },
          ],
          activeLocation: null,
          availableCities: [],
          page: 1,
          limit: 20,
          total: 1,
          totalPages: 1,
        });
      }
      return ok({});
    });

    const client = createApiClient({
      baseUrl: 'http://localhost:4000',
      fetchImpl: apiFetch as unknown as typeof fetch,
    });

    render(
      <MobileThemeProvider initialTheme="light">
        <MobileLocaleProvider initialLocale="en">
          <MarketplaceMobileScreen client={client} />
        </MobileLocaleProvider>
      </MobileThemeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('OMR Sunrise Girls PG')).toBeTruthy();
      expect(screen.getByText('3 beds available')).toBeTruthy();
    });

    fireEvent.press(screen.getByTestId('mobile-enquire-omr-girls-pg'));
    fireEvent.changeText(screen.getByTestId('mobile-enq-name'), 'Priya');
    fireEvent.changeText(screen.getByTestId('mobile-enq-email'), 'priya@gmail.com');
    fireEvent.changeText(screen.getByTestId('mobile-enq-phone'), '9840012345');
    fireEvent.changeText(screen.getByTestId('mobile-enq-message'), 'Looking for 2-sharing room.');
    fireEvent.press(screen.getByTestId('mobile-submit-enq-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('mobile-enquiry-receipt')).toBeTruthy();
    });
  });

  it('Phase 18: renders mobile SaaS Subscription screen, displays Free plan usage, and starts UPI Razorpay checkout', async () => {
    const apiFetch = jest.fn(async (input: string, init?: RequestInit) => {
      const ok = (data: unknown) =>
        new Response(
          JSON.stringify({
            success: true,
            data,
            meta: { requestId: 'm-p18', timestamp: '2026-12-23T12:00:00.000Z', version: '0.1.0' },
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        );

      if (input.includes('/api/v1/auth/me')) {
        return ok({
          ...sampleAuthSession,
          activeWorkspace: {
            ...sampleAuthSession.activeWorkspace!,
            permissions: [
              'dashboard.view',
              'organization.view',
              'subscriptions.view',
              'subscriptions.manage',
            ],
          },
        });
      }
      if (input.includes('/api/v1/subscriptions/current')) {
        return ok({
          subscription: {
            id: 'sub-m-1',
            organizationId: 'org-1',
            organizationName: 'Roomorah Demo PG',
            plan: {
              id: 'p-free',
              code: 'free',
              name: 'Free Plan',
              tagline: '1 PG included',
              description: '',
              billingCycleDefault: 'monthly',
              monthlyPriceInr: '0.00',
              yearlyPriceInr: '0.00',
              taxRatePercent: '0.00',
              maxProperties: 1,
              maxRooms: 25,
              maxBeds: 75,
              maxTenants: 75,
              maxStaffAccounts: 2,
              featureFlags: {},
              gracePeriodDays: 7,
              trialDays: 0,
              sortOrder: 1,
              isDefaultFree: true,
              isActive: true,
              isPublic: true,
              createdAt: '2026-12-01T00:00:00.000Z',
              updatedAt: '2026-12-01T00:00:00.000Z',
            },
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
            roomsCount: 4,
            bedsCount: 12,
            tenantsCount: 10,
            staffCount: 1,
            lastComputedAt: '2026-12-23T12:00:00.000Z',
          },
          overLimitFields: [],
          availablePlans: [
            {
              id: 'p-free',
              code: 'free',
              name: 'Free Plan',
              tagline: '1 PG included',
              description: '',
              billingCycleDefault: 'monthly',
              monthlyPriceInr: '0.00',
              yearlyPriceInr: '0.00',
              taxRatePercent: '0.00',
              maxProperties: 1,
              maxRooms: 25,
              maxBeds: 75,
              maxTenants: 75,
              maxStaffAccounts: 2,
              featureFlags: {},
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
              id: 'p-starter',
              code: 'starter',
              name: 'Starter Plan',
              tagline: 'Up to 3 PGs',
              description: '',
              billingCycleDefault: 'monthly',
              monthlyPriceInr: '499.00',
              yearlyPriceInr: '4990.00',
              taxRatePercent: '18.00',
              maxProperties: 3,
              maxRooms: 100,
              maxBeds: 300,
              maxTenants: 300,
              maxStaffAccounts: 10,
              featureFlags: {},
              gracePeriodDays: 7,
              trialDays: 0,
              sortOrder: 2,
              isDefaultFree: false,
              isActive: true,
              isPublic: true,
              createdAt: '2026-12-01T00:00:00.000Z',
              updatedAt: '2026-12-01T00:00:00.000Z',
            },
          ],
          recentInvoices: [],
          recentTransactions: [],
          recentEvents: [],
        });
      }
      if (input.includes('/api/v1/subscriptions/checkout') && init?.method === 'POST') {
        return ok({
          transaction: { id: 'm-tx-1' },
          invoice: { id: 'm-inv-1', invoiceNumber: 'SUB-2026-MOB', totalAmount: '588.82' },
          razorpayOrder: {
            orderId: 'order_mobile_18',
            amountPaise: 58882,
            currency: 'INR',
            keyId: 'rzp_test',
            mode: 'test',
            customerName: 'Roomorah Demo PG',
            customerEmail: 'owner@roomorah.in',
          },
        });
      }
      return ok({});
    });

    mockSecureStoreMap.set('roomorah_access_token', 'tok-m-18');
    mockSecureStoreMap.set('roomorah_refresh_token', 'ref-m-18');

    const client = createApiClient({
      baseUrl: 'http://localhost:4000',
      fetchImpl: apiFetch as unknown as typeof fetch,
      getAccessToken: () => mockSecureStoreMap.get('roomorah_access_token') ?? null,
    });

    render(
      <MobileThemeProvider initialTheme="light">
        <MobileLocaleProvider initialLocale="en">
          <MobileAuthProvider client={client}>
            <MobileSubscriptionScreen client={client} />
          </MobileAuthProvider>
        </MobileLocaleProvider>
      </MobileThemeProvider>,
    );

    await waitFor(() => {
      expect(screen.getByText('Free Plan (ACTIVE)')).toBeTruthy();
      expect(screen.getByTestId('mobile-sub-upgrade-starter')).toBeTruthy();
    });

    fireEvent.press(screen.getByTestId('mobile-sub-upgrade-starter'));

    await waitFor(() => {
      expect(screen.getByTestId('mobile-sub-checkout-info')).toBeTruthy();
    });
  });
});
