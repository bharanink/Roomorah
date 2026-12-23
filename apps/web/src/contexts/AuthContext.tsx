import { ApiClientError } from '@roomorah/api-client';
import { useQueryClient } from '@tanstack/react-query';
import type {
  ActiveWorkspaceContext,
  AuthSessionData,
  AuthUserProfile,
  CreateOrganizationRequest,
  LoginRequest,
  OrganizationSummary,
  PermissionKey,
  RegisterRequest,
  UpdateUserPreferencesInput,
} from '@roomorah/shared-types';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { apiClient, setInMemoryCsrfToken } from '../lib/api';
import { LocaleContext } from './LocaleContext';

export type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

interface AuthContextValue {
  status: AuthStatus;
  sessionExpired: boolean;
  user: AuthUserProfile | null;
  organizations: readonly OrganizationSummary[];
  activeWorkspace: ActiveWorkspaceContext | null;
  hasPermission: (permission: PermissionKey) => boolean;
  login: (input: LoginRequest) => Promise<AuthSessionData>;
  register: (input: RegisterRequest) => Promise<AuthSessionData>;
  logout: () => Promise<void>;
  logoutAll: () => Promise<void>;
  switchOrganization: (organizationId: string) => Promise<void>;
  createOrganization: (input: CreateOrganizationRequest) => Promise<void>;
  updatePreferences: (input: UpdateUserPreferencesInput) => Promise<AuthSessionData>;
  restoreSession: () => Promise<void>;
  clearSessionExpired: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const isMountedRef = useRef(true);
  const [status, setStatus] = useState<AuthStatus>('loading');
  const [sessionExpired, setSessionExpired] = useState(false);
  const [session, setSession] = useState<AuthSessionData | null>(null);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const applySession = useCallback((next: AuthSessionData | null) => {
    if (!isMountedRef.current) return;
    setSession(next);
    setInMemoryCsrfToken(next?.csrfToken ?? null);
    setStatus(next ? 'authenticated' : 'unauthenticated');
    if (next) {
      setSessionExpired(false);
    }
  }, []);

  const restoreSession = useCallback(async () => {
    setStatus('loading');
    try {
      const me = await apiClient.getMe();
      applySession(me.data);
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 401) {
        try {
          const refreshed = await apiClient.refresh();
          applySession(refreshed.data);
          return;
        } catch {
          applySession(null);
          return;
        }
      }
      applySession(null);
    }
  }, [applySession]);

  useEffect(() => {
    void restoreSession();
  }, [restoreSession]);

  const localeCtx = useContext(LocaleContext);

  const login = useCallback(
    async (input: LoginRequest) => {
      const res = await apiClient.login(input);
      applySession(res.data);
      if (
        localeCtx &&
        res.data.user.preferredLanguage &&
        res.data.user.preferredLanguage !== 'en' &&
        res.data.user.preferredLanguage !== localeCtx.locale
      ) {
        localeCtx.switchLocale(res.data.user.preferredLanguage);
      }
      return res.data;
    },
    [applySession, localeCtx],
  );

  const register = useCallback(
    async (input: RegisterRequest) => {
      const res = await apiClient.register(input);
      applySession(res.data);
      return res.data;
    },
    [applySession],
  );

  const updatePreferences = useCallback(
    async (input: UpdateUserPreferencesInput) => {
      const res = await apiClient.updateProfilePreferences(input);
      applySession(res.data);
      return res.data;
    },
    [applySession],
  );

  const logout = useCallback(async () => {
    try {
      await apiClient.logout();
    } finally {
      queryClient.clear();
      applySession(null);
    }
  }, [applySession, queryClient]);

  const logoutAll = useCallback(async () => {
    try {
      await apiClient.logoutAll();
    } finally {
      queryClient.clear();
      applySession(null);
    }
  }, [applySession, queryClient]);

  const switchOrganization = useCallback(
    async (organizationId: string) => {
      try {
        const res = await apiClient.switchOrganization(organizationId);
        queryClient.clear();
        applySession(res.data);
      } catch (error) {
        if (error instanceof ApiClientError && error.status === 401) {
          queryClient.clear();
          setSessionExpired(true);
          applySession(null);
        }
        throw error;
      }
    },
    [applySession, queryClient],
  );

  const createOrganization = useCallback(
    async (input: CreateOrganizationRequest) => {
      const res = await apiClient.createOrganization(input);
      queryClient.clear();
      setSession((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          organizations: [...prev.organizations, res.data.organization],
          activeWorkspace: res.data.activeWorkspace,
        };
      });
    },
    [queryClient],
  );

  const hasPermission = useCallback(
    (permission: PermissionKey) => {
      return session?.activeWorkspace?.permissions.includes(permission) ?? false;
    },
    [session],
  );

  const clearSessionExpired = useCallback(() => {
    setSessionExpired(false);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      status,
      sessionExpired,
      user: session?.user ?? null,
      organizations: session?.organizations ?? [],
      activeWorkspace: session?.activeWorkspace ?? null,
      hasPermission,
      login,
      register,
      logout,
      logoutAll,
      switchOrganization,
      createOrganization,
      updatePreferences,
      restoreSession,
      clearSessionExpired,
    }),
    [
      clearSessionExpired,
      createOrganization,
      hasPermission,
      login,
      logout,
      logoutAll,
      register,
      restoreSession,
      session,
      sessionExpired,
      status,
      switchOrganization,
      updatePreferences,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}
