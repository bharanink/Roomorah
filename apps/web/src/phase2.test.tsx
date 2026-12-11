import type { AuthSessionData } from '@roomorah/shared-types';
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
      meta: { requestId: 'web-test', timestamp: new Date().toISOString(), version: '0.1.0' },
    }),
    { status, headers: { 'Content-Type': 'application/json' } },
  );
}

const sampleSession: AuthSessionData = {
  user: {
    id: '00000000-0000-0000-0000-000000000001',
    fullName: 'Meera Nair',
    email: 'meera@roomorah.in',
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
    {
      id: '00000000-0000-0000-0000-000000000102',
      name: 'Velachery Hostel',
      slug: 'velachery-hostel',
      businessType: 'hostel',
      ownerId: '00000000-0000-0000-0000-000000000001',
      status: 'active',
      createdAt: '2026-12-11T00:00:00.000Z',
      roleName: 'BUSINESS_OWNER',
      roleDisplayName: 'Business Owner',
      membershipId: '00000000-0000-0000-0000-000000000202',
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
    permissions: [
      'dashboard.view',
      'organization.view',
      'organization.update',
      'users.view',
      'users.manage',
    ],
  },
  csrfToken: 'csrf-web-token',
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

describe('Phase 2 Web Authentication & Workspace UI', () => {
  it('redirects unauthenticated access to /app toward /login', async () => {
    renderAt('/app');
    expect(
      await screen.findByRole('heading', { level: 1, name: /Sign in to Roomorah/i }),
    ).toBeInTheDocument();
  });

  it('validates registration form fields and submits registration to enter workspace', async () => {
    const user = userEvent.setup();
    renderAt('/register');

    await user.click(screen.getByRole('button', { name: /Create Account/i }));
    expect(await screen.findAllByRole('alert')).not.toHaveLength(0);

    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/auth/register')) {
        return jsonResponse(sampleSession, 201);
      }
      return jsonResponse({ code: 'UNAUTHORIZED', message: 'Not signed in' }, 401);
    });
    vi.stubGlobal('fetch', fetchMock);

    await user.type(screen.getByLabelText(/Owner Full Name/i), 'Meera Nair');
    await user.type(screen.getByLabelText(/Work Email/i), 'meera@roomorah.in');
    await user.type(screen.getByLabelText(/^Password$/i), 'Password123!');
    await user.type(screen.getByLabelText(/Confirm Password/i), 'Password123!');
    await user.click(screen.getByRole('checkbox'));
    await user.click(screen.getByRole('button', { name: /Create Account/i }));

    expect(
      await screen.findByRole('heading', { level: 1, name: /Welcome to Sri Lakshmi PG/i }),
    ).toBeInTheDocument();
  });

  it('restores authenticated session, switches organization, toggles theme & language, and signs out', async () => {
    const user = userEvent.setup();
    let currentSession: AuthSessionData = sampleSession;

    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/auth/me')) {
        return jsonResponse(currentSession);
      }
      if (url.includes('/organizations/00000000-0000-0000-0000-000000000102/switch')) {
        currentSession = {
          ...sampleSession,
          activeWorkspace: {
            ...sampleSession.activeWorkspace!,
            organization: sampleSession.organizations[1]!,
          },
        };
        return jsonResponse(currentSession);
      }
      if (url.endsWith('/auth/logout')) {
        return jsonResponse({ loggedOut: true });
      }
      return jsonResponse({ code: 'NOT_FOUND', message: 'Not found' }, 404);
    });
    vi.stubGlobal('fetch', fetchMock);

    renderAt('/app');

    expect(
      await screen.findByRole('heading', { level: 1, name: /Welcome to Sri Lakshmi PG/i }),
    ).toBeInTheDocument();

    // Switch organization via workspace dropdown
    await user.click(screen.getByRole('button', { name: /Switch Organization/i }));
    await user.click(screen.getByRole('menuitemradio', { name: /Velachery Hostel/i }));
    expect(
      await screen.findByRole('heading', { level: 1, name: /Welcome to Velachery Hostel/i }),
    ).toBeInTheDocument();

    // Toggle dark mode in authenticated layout
    await user.click(screen.getByTestId('workspace-theme-toggle'));
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    // Switch language to Tamil
    await user.click(screen.getByRole('button', { name: /Select language/i }));
    await user.click(screen.getByRole('menuitemradio', { name: /தமிழ்/i }));
    await waitFor(() => {
      expect(document.documentElement.lang).toBe('ta-IN');
    });

    // Sign out redirects to login
    await user.click(screen.getByRole('button', { name: /^வெளியேறு$/i }));
    expect(
      await screen.findByRole('heading', { level: 1, name: /Roomorah-இல் உள்நுழையவும்/i }),
    ).toBeInTheDocument();
  });

  it('blocks /app/team with UnauthorizedPage when user lacks users.view permission', async () => {
    const restrictedSession: AuthSessionData = {
      ...sampleSession,
      activeWorkspace: {
        ...sampleSession.activeWorkspace!,
        role: {
          id: 'role-tenant',
          name: 'TENANT',
          displayName: 'Tenant',
          isSystemRole: true,
        },
        permissions: ['dashboard.view', 'rent.view'],
      },
    };

    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(restrictedSession)));

    renderAt('/app/team');
    expect(
      await screen.findByRole('heading', { level: 1, name: /Access Restricted/i }),
    ).toBeInTheDocument();
  });

  it('renders forgot-password, reset-password, and verify-email pages cleanly', async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/auth/forgot-password')) {
          return jsonResponse({ accepted: true, message: 'Sent' });
        }
        if (url.endsWith('/auth/verify-email')) {
          return jsonResponse({ verified: true });
        }
        return jsonResponse({ code: 'UNAUTHORIZED', message: 'Not signed in' }, 401);
      }),
    );

    const { unmount } = renderAt('/forgot-password');
    await user.type(screen.getByLabelText(/Work Email/i), 'owner@example.in');
    await user.click(screen.getByRole('button', { name: /Send Reset Link/i }));
    expect(await screen.findByText(/a password reset link has been sent/i)).toBeInTheDocument();
    unmount();

    renderAt('/verify-email?token=1234567890abcdef1234567890abcdef');
    await user.click(screen.getByRole('button', { name: /Verify Email/i }));
    expect(await screen.findByText(/Your email address has been verified/i)).toBeInTheDocument();
  });
});
