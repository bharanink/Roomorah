import type { AuthSessionData } from '@roomorah/shared-types';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AppProviders, AppRoutes } from './App';
import { AppErrorBoundary } from './components/ui';

function jsonResponse(data: unknown, status = 200): Response {
  return new Response(
    JSON.stringify({
      success: status < 400,
      ...(status < 400 ? { data } : { error: data }),
      meta: {
        requestId: 'web-phase15-req',
        timestamp: new Date().toISOString(),
        version: '0.1.0',
      },
    }),
    { status, headers: { 'Content-Type': 'application/json' } },
  );
}

const tenantSession: AuthSessionData = {
  user: {
    id: 'u-tenant-15',
    fullName: 'Meera Resident',
    email: 'meera@roomorah.in',
    phoneNumber: '+919840011122',
    status: 'active',
    emailVerifiedAt: null,
    preferredLanguage: 'en',
    preferredTheme: 'light',
    createdAt: '2026-12-12T00:00:00.000Z',
    lastLoginAt: '2026-12-12T00:00:00.000Z',
  },
  organizations: [
    {
      id: 'org-pg-15',
      name: 'Sunrise Ladies PG',
      slug: 'sunrise-ladies-pg',
      businessType: 'pg',
      ownerId: 'u-owner-15',
      status: 'active',
      createdAt: '2026-12-12T00:00:00.000Z',
      roleName: 'TENANT',
      roleDisplayName: 'Tenant',
      membershipId: 'mem-tenant-15',
    },
  ],
  activeWorkspace: {
    organization: {
      id: 'org-pg-15',
      name: 'Sunrise Ladies PG',
      slug: 'sunrise-ladies-pg',
      businessType: 'pg',
      ownerId: 'u-owner-15',
      status: 'active',
      createdAt: '2026-12-12T00:00:00.000Z',
      roleName: 'TENANT',
      roleDisplayName: 'Tenant',
      membershipId: 'mem-tenant-15',
    },
    role: {
      id: 'role-tenant-15',
      name: 'TENANT',
      displayName: 'Tenant',
      isSystemRole: true,
    },
    permissions: ['dashboard.view', 'organization.view'],
  },
};

function CrashingWidget({ shouldCrash }: { shouldCrash: boolean }) {
  if (shouldCrash) {
    throw new Error('Simulated runtime render failure');
  }
  return <div data-testid="healthy-widget">Recovered workspace panel</div>;
}

describe('Phase 15: Web ErrorBoundary & Reliable Notifications', () => {
  it('captures component render errors in AppErrorBoundary and recovers on Reload View', async () => {
    const consoleErr = vi.spyOn(console, 'error').mockImplementation(() => {});
    const user = userEvent.setup();

    function Harness() {
      const [shouldCrash, setShouldCrash] = useState(true);
      return (
        <MemoryRouter initialEntries={['/']}>
          <AppProviders>
            <AppErrorBoundary onReset={() => setShouldCrash(false)}>
              <CrashingWidget shouldCrash={shouldCrash} />
            </AppErrorBoundary>
          </AppProviders>
        </MemoryRouter>
      );
    }

    render(<Harness />);
    expect(await screen.findByTestId('app-error-boundary')).toBeTruthy();
    expect(screen.getByText(/Something went wrong while rendering this view/i)).toBeTruthy();

    await user.click(screen.getByRole('button', { name: /Reload View/i }));
    expect(await screen.findByTestId('healthy-widget')).toBeTruthy();
    consoleErr.mockRestore();
  });

  it('auto-fetches role-scoped notifications for TENANT in navbar bell & marks all read', async () => {
    let unread = 1;
    const fetchSpy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url.includes('/api/v1/auth/me')) {
        return jsonResponse(tenantSession);
      }
      if (url.includes('/api/v1/notifications/read-all') && method === 'POST') {
        unread = 0;
        return jsonResponse({ unreadCount: 0 });
      }
      if (url.includes('/api/v1/notifications')) {
        return jsonResponse({
          items: [
            {
              id: 'notif-tenant-1',
              category: 'security',
              severity: 'warning',
              notificationKey: 'EMAIL_UNVERIFIED:u-tenant-15',
              title: 'Verify your account email address',
              message: 'Confirm your email address to keep your Roomorah account secure.',
              actionPath: '/verify-email',
              propertyId: null,
              metadata: {},
              isRead: unread === 0,
              readAt: unread === 0 ? '2026-12-19T12:00:00.000Z' : null,
              createdAt: '2026-12-19T11:00:00.000Z',
            },
          ],
          unreadCount: unread,
        });
      }
      return jsonResponse({ code: 'NOT_FOUND', message: 'Unhandled in test' }, 404);
    });

    vi.stubGlobal('fetch', fetchSpy);
    const user = userEvent.setup();

    render(
      <MemoryRouter initialEntries={['/app']}>
        <AppProviders>
          <AppRoutes />
        </AppProviders>
      </MemoryRouter>,
    );

    expect(await screen.findByText(/Sunrise Ladies PG/i)).toBeTruthy();
    const badge = await screen.findByTestId('navbar-unread-badge');
    expect(badge.textContent).toBe('1');

    await user.click(screen.getByTestId('navbar-notifications-btn'));
    expect(await screen.findByTestId('navbar-notifications-drawer')).toBeTruthy();

    await user.click(screen.getByRole('button', { name: /Mark all read/i }));
    await waitFor(() => {
      expect(screen.queryByTestId('navbar-unread-badge')).toBeNull();
    });
  });
});
