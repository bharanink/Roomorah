import { ApiClientError, type RoomorahApiClient } from '@roomorah/api-client';
import type {
  ActiveWorkspaceContext,
  AuthSessionData,
  AuthUserProfile,
  LoginRequest,
  OrganizationSummary,
  PermissionKey,
  RegisterRequest,
} from '@roomorah/shared-types';
import * as SecureStore from 'expo-secure-store';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { mobileApiClient, setMobileAccessToken } from '../lib/api';

const ACCESS_TOKEN_KEY = 'roomorah_access_token';
const REFRESH_TOKEN_KEY = 'roomorah_refresh_token';

export type MobileAuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

interface MobileAuthContextValue {
  status: MobileAuthStatus;
  user: AuthUserProfile | null;
  organizations: readonly OrganizationSummary[];
  activeWorkspace: ActiveWorkspaceContext | null;
  hasPermission: (permission: PermissionKey) => boolean;
  login: (input: LoginRequest) => Promise<void>;
  register: (input: RegisterRequest) => Promise<void>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  switchOrganization: (organizationId: string) => Promise<void>;
  restoreSession: () => Promise<void>;
}

const MobileAuthContext = createContext<MobileAuthContextValue | null>(null);

async function saveTokens(accessToken: string, refreshToken?: string): Promise<void> {
  setMobileAccessToken(accessToken);
  await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, accessToken);
  if (refreshToken) {
    await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, refreshToken);
  }
}

async function clearTokens(): Promise<void> {
  setMobileAccessToken(null);
  await SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY).catch(() => {});
  await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY).catch(() => {});
}

export function MobileAuthProvider({
  children,
  client = mobileApiClient,
  skipAutoRestore = false,
}: {
  children: ReactNode;
  client?: RoomorahApiClient;
  skipAutoRestore?: boolean;
}) {
  const [status, setStatus] = useState<MobileAuthStatus>(
    skipAutoRestore ? 'unauthenticated' : 'loading',
  );
  const [session, setSession] = useState<AuthSessionData | null>(null);

  const applyAuthSession = useCallback(async (data: AuthSessionData | null) => {
    if (!data) {
      await clearTokens();
      setSession(null);
      setStatus('unauthenticated');
      return;
    }

    if (data.tokens?.accessToken) {
      await saveTokens(data.tokens.accessToken, data.tokens.refreshToken);
    }
    setSession(data);
    setStatus('authenticated');
  }, []);

  const restoreSession = useCallback(async () => {
    setStatus('loading');
    try {
      const storedAccess = await SecureStore.getItemAsync(ACCESS_TOKEN_KEY);
      const storedRefresh = await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);

      if (!storedAccess && !storedRefresh) {
        await applyAuthSession(null);
        return;
      }

      if (storedAccess) {
        setMobileAccessToken(storedAccess);
        try {
          const me = await client.getMe();
          setSession(me.data);
          setStatus('authenticated');
          return;
        } catch (error) {
          if (!(error instanceof ApiClientError) || error.status !== 401) {
            await applyAuthSession(null);
            return;
          }
        }
      }

      if (storedRefresh) {
        const refreshed = await client.refresh(storedRefresh);
        await applyAuthSession(refreshed.data);
        return;
      }

      await applyAuthSession(null);
    } catch {
      await applyAuthSession(null);
    }
  }, [applyAuthSession, client]);

  useEffect(() => {
    if (!skipAutoRestore) {
      void restoreSession();
    }
  }, [restoreSession, skipAutoRestore]);

  const login = useCallback(
    async (input: LoginRequest) => {
      const res = await client.login(input);
      await applyAuthSession(res.data);
    },
    [applyAuthSession, client],
  );

  const register = useCallback(
    async (input: RegisterRequest) => {
      const res = await client.register(input);
      await applyAuthSession(res.data);
    },
    [applyAuthSession, client],
  );

  const logout = useCallback(async () => {
    try {
      const refreshToken = (await SecureStore.getItemAsync(REFRESH_TOKEN_KEY)) ?? undefined;
      await client.logout(refreshToken);
    } finally {
      await applyAuthSession(null);
    }
  }, [applyAuthSession, client]);

  const logoutAll = useCallback(async () => {
    try {
      await client.logoutAll();
    } finally {
      await applyAuthSession(null);
    }
  }, [applyAuthSession, client]);

  const switchOrganization = useCallback(
    async (organizationId: string) => {
      const res = await client.switchOrganization(organizationId);
      if (res.data.tokens?.accessToken) {
        await saveTokens(res.data.tokens.accessToken);
      }
      setSession(res.data);
    },
    [client],
  );

  const hasPermission = useCallback(
    (permission: PermissionKey) => {
      return session?.activeWorkspace?.permissions.includes(permission) ?? false;
    },
    [session],
  );

  const value = useMemo<MobileAuthContextValue>(
    () => ({
      status,
      user: session?.user ?? null,
      organizations: session?.organizations ?? [],
      activeWorkspace: session?.activeWorkspace ?? null,
      hasPermission,
      login,
      register,
      logout,
      logoutAll,
      switchOrganization,
      restoreSession,
    }),
    [
      hasPermission,
      login,
      logout,
      logoutAll,
      register,
      restoreSession,
      session,
      status,
      switchOrganization,
    ],
  );

  return <MobileAuthContext.Provider value={value}>{children}</MobileAuthContext.Provider>;
}

export function useMobileAuth(): MobileAuthContextValue {
  const ctx = useContext(MobileAuthContext);
  if (!ctx) {
    throw new Error('useMobileAuth must be used within MobileAuthProvider');
  }
  return ctx;
}
