import { createApiClient } from '@roomorah/api-client';
import type { AuthSessionData } from '@roomorah/shared-types';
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

import RootLayout from '../../app/_layout';
import { HomeWorkspaceScreen } from '../../app/home';
import WelcomeScreen from '../../app/index';
import LoginScreen from '../../app/login';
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
});
