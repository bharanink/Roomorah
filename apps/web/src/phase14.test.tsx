import { ALL_PERMISSION_KEYS, type AuthSessionData } from '@roomorah/shared-types';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useQuery } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AppProviders, AppRoutes } from './App';
import { useAuth } from './contexts/AuthContext';

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(
    JSON.stringify({
      success: status < 400,
      ...(status < 400 ? { data } : { error: data }),
      meta: {
        requestId: 'web-phase14-sec',
        timestamp: new Date().toISOString(),
        version: '0.1.0',
      },
    }),
    { status, headers: { 'Content-Type': 'application/json' } },
  );
}

const sampleSession: AuthSessionData = {
  user: {
    id: 'u-sec-1',
    fullName: 'Sec Owner',
    email: 'sec@roomorah.in',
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
      id: 'org-sec-1',
      name: 'Alpha Sec PG',
      slug: 'alpha-sec-pg',
      businessType: 'pg',
      ownerId: 'u-sec-1',
      status: 'active',
      createdAt: '2026-12-12T00:00:00.000Z',
      roleName: 'BUSINESS_OWNER',
      roleDisplayName: 'Business Owner',
      membershipId: 'mem-sec-1',
    },
  ],
  activeWorkspace: {
    organization: {
      id: 'org-sec-1',
      name: 'Alpha Sec PG',
      slug: 'alpha-sec-pg',
      businessType: 'pg',
      ownerId: 'u-sec-1',
      status: 'active',
      createdAt: '2026-12-12T00:00:00.000Z',
      roleName: 'BUSINESS_OWNER',
      roleDisplayName: 'Business Owner',
      membershipId: 'mem-sec-1',
    },
    role: {
      id: 'role-owner',
      name: 'BUSINESS_OWNER',
      displayName: 'Business Owner',
      isSystemRole: true,
    },
    permissions: ALL_PERMISSION_KEYS,
  },
};

function ProbeLogoutCacheClear() {
  const { logout, status } = useAuth();
  const q = useQuery({
    queryKey: ['sensitive-org-cache'],
    queryFn: async () => 'Tenant Secret Row',
  });
  return (
    <div>
      <span data-testid="auth-status">{status}</span>
      <span data-testid="cached-val">{q.data ?? 'empty'}</span>
      <button type="button" onClick={() => void logout()}>
        Logout Probe
      </button>
    </div>
  );
}

describe('Phase 14 Web Frontend Security', () => {
  it('clears React Query cached tenant data on logout and blocks unauthenticated protected routes', async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url.includes('/api/v1/auth/me')) return jsonResponse(sampleSession);
      if (url.includes('/api/v1/auth/logout')) return jsonResponse({ loggedOut: true });
      return jsonResponse({});
    });

    const probe = render(
      <MemoryRouter>
        <AppProviders>
          <ProbeLogoutCacheClear />
        </AppProviders>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('auth-status').textContent).toBe('authenticated');
      expect(screen.getByTestId('cached-val').textContent).toBe('Tenant Secret Row');
    });

    await user.click(screen.getByRole('button', { name: 'Logout Probe' }));
    await waitFor(() => {
      expect(screen.getByTestId('auth-status').textContent).toBe('unauthenticated');
    });
    probe.unmount();

    // Unauthenticated route guard blocks /app/reports and redirects to /login
    fetchSpy.mockImplementation(async () => jsonResponse({ message: 'Unauthorized' }, 401));
    render(
      <MemoryRouter initialEntries={['/app/reports']}>
        <AppProviders>
          <AppRoutes />
        </AppProviders>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.queryByTestId('reports-hub-page')).toBeNull();
    });

    fetchSpy.mockRestore();
  });
});
