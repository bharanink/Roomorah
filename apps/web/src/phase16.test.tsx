import { getLocaleTranslationCoverage, translate } from '@roomorah/i18n';
import {
  ALL_PERMISSION_KEYS,
  ALL_SUPPORTED_LOCALES,
  type AuthSessionData,
  type ComplaintDetailData,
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
      meta: {
        requestId: 'web-phase16-test',
        timestamp: new Date().toISOString(),
        version: '0.1.0',
      },
    }),
    { status, headers: { 'Content-Type': 'application/json' } },
  );
}

function makeSession(roleName: 'BUSINESS_OWNER' | 'TENANT' = 'BUSINESS_OWNER'): AuthSessionData {
  return {
    user: {
      id: 'user-p16-1',
      fullName: roleName === 'TENANT' ? 'Karthik Resident' : 'Priya PG Owner',
      email: roleName === 'TENANT' ? 'karthik@gmail.com' : 'priya@gmail.com',
      phoneNumber: '+919840012345',
      status: 'active',
      emailVerifiedAt: '2026-12-19T00:00:00.000Z',
      preferredLanguage: 'en',
      preferredTheme: 'light',
      createdAt: '2026-12-19T00:00:00.000Z',
      lastLoginAt: '2026-12-19T10:00:00.000Z',
    },
    organizations: [
      {
        id: 'org-p16-1',
        name: 'Sri Sai PG',
        slug: 'sri-sai-pg',
        businessType: 'pg',
        ownerId: 'user-p16-1',
        status: 'active',
        createdAt: '2026-12-19T00:00:00.000Z',
        roleName,
        roleDisplayName: roleName === 'TENANT' ? 'Tenant' : 'Business Owner',
        membershipId: 'mem-p16-1',
      },
    ],
    activeWorkspace: {
      organization: {
        id: 'org-p16-1',
        name: 'Sri Sai PG',
        slug: 'sri-sai-pg',
        businessType: 'pg',
        ownerId: 'user-p16-1',
        status: 'active',
        createdAt: '2026-12-19T00:00:00.000Z',
        roleName,
        roleDisplayName: roleName === 'TENANT' ? 'Tenant' : 'Business Owner',
        membershipId: 'mem-p16-1',
      },
      role: {
        id: 'role-p16',
        name: roleName,
        displayName: roleName === 'TENANT' ? 'Tenant' : 'Business Owner',
        isSystemRole: true,
      },
      permissions:
        roleName === 'TENANT'
          ? ['dashboard.view', 'organization.view', 'complaints.view', 'complaints.create']
          : ALL_PERMISSION_KEYS,
    },
    csrfToken: 'csrf-p16',
  };
}

describe('Phase 16 Web UI: Personal Email & Password Toggle, 20 Languages + RTL, Quick Setup, Complaints & Tenant Portal', () => {
  it('supports personal emails, show/hide password toggle, and language selection on Login', async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, 'fetch').mockImplementation(async () =>
      jsonResponse({ message: 'Invalid credentials' }, 401),
    );

    render(
      <MemoryRouter initialEntries={['/login']}>
        <AppProviders>
          <AppRoutes />
        </AppProviders>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/Gmail, Outlook, Yahoo/i)).toBeInTheDocument();
    });

    const pwdField = document.querySelector<HTMLInputElement>('input[name="password"]')!;
    expect(pwdField.type).toBe('password');

    const toggleBtn = screen.getByTestId(`toggle-password-${pwdField.id}`);
    await user.click(toggleBtn);
    expect(pwdField.type).toBe('text');
  });

  it('applies RTL dir="rtl" for Arabic (ar) and Urdu (ur) and renders non-empty fallback across all 20 languages', () => {
    expect(getLocaleTranslationCoverage('en').percentage).toBe(100);
    expect(getLocaleTranslationCoverage('ta').percentage).toBe(100);
    expect(getLocaleTranslationCoverage('hi').percentage).toBe(100);

    for (const code of ALL_SUPPORTED_LOCALES) {
      const cov = getLocaleTranslationCoverage(code);
      expect(cov.percentage).toBeGreaterThan(0);
      expect(translate(code, 'complaints.title').length).toBeGreaterThan(0);
    }

    const { unmount } = render(
      <MemoryRouter initialEntries={['/ar/login']}>
        <AppProviders>
          <AppRoutes />
        </AppProviders>
      </MemoryRouter>,
    );
    expect(document.documentElement.dir).toBe('rtl');
    expect(document.documentElement.lang).toContain('ar');
    unmount();

    const urRender = render(
      <MemoryRouter initialEntries={['/ur/login']}>
        <AppProviders>
          <AppRoutes />
        </AppProviders>
      </MemoryRouter>,
    );
    expect(document.documentElement.dir).toBe('rtl');
    urRender.unmount();
  });

  it('renders Complaints Hub & Complaint Detail with owner resolve and tenant reopen actions', async () => {
    const user = userEvent.setup();
    const session = makeSession('BUSINESS_OWNER');

    const detail: ComplaintDetailData = {
      id: 'cmp-web-1',
      organizationId: session.activeWorkspace!.organization.id,
      propertyId: 'prop-1',
      propertyName: 'Sri Sai PG',
      roomId: null,
      bedId: null,
      tenantId: null,
      tenantName: 'Karthik',
      reportedByUserId: 'user-p16-1',
      reportedByName: 'Priya PG Owner',
      complaintCode: 'CMP-1001',
      category: 'wifi_internet',
      title: 'Wi-Fi drops on Floor 3',
      description: 'Router loses signal every evening',
      priority: 'high',
      status: 'resolved',
      ownerResponse: 'Replaced power adapter',
      resolvedAt: '2026-12-19T11:00:00.000Z',
      resolvedByUserId: 'user-p16-1',
      reopenedCount: 0,
      commentsCount: 0,
      attachmentsCount: 0,
      createdAt: '2026-12-19T09:00:00.000Z',
      updatedAt: '2026-12-19T11:00:00.000Z',
      comments: [],
      attachments: [],
      statusHistory: [
        {
          id: 'h-1',
          complaintId: 'cmp-web-1',
          previousStatus: 'submitted',
          newStatus: 'resolved',
          changedByUserId: 'user-p16-1',
          changedByName: 'Priya PG Owner',
          note: 'Done',
          createdAt: '2026-12-19T11:00:00.000Z',
        },
      ],
    };

    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith('/api/v1/auth/me')) return jsonResponse(session);
      if (url.includes('/api/v1/dashboard/notifications')) {
        return jsonResponse({ items: [], unreadCount: 0 });
      }
      if (url.includes('/api/v1/properties')) return jsonResponse({ properties: [] });
      if (url.includes('/api/v1/complaints/cmp-web-1/reopen') && init?.method === 'POST') {
        detail.status = 'reopened';
        detail.reopenedCount = 1;
        return jsonResponse({ complaint: detail });
      }
      if (url.includes('/api/v1/complaints/cmp-web-1')) {
        return jsonResponse({ complaint: detail });
      }
      return jsonResponse({
        summary: {
          totalComplaints: 1,
          submittedCount: 0,
          acknowledgedCount: 0,
          inProgressCount: 0,
          resolvedCount: 1,
          reopenedCount: 0,
          openComplaintsCount: 0,
          urgentOpenCount: 0,
        },
        items: [detail],
        page: 1,
        limit: 12,
        total: 1,
        totalPages: 1,
      });
    });

    const hub = render(
      <MemoryRouter initialEntries={['/app/complaints/cmp-web-1']}>
        <AppProviders>
          <AppRoutes />
        </AppProviders>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Wi-Fi drops on Floor 3')).toBeInTheDocument();
    });

    await user.click(screen.getByTestId('open-reopen-btn'));
    await user.type(screen.getByPlaceholderText(/explain why/i), 'Signal still drops after 9 PM');
    await user.click(screen.getByRole('button', { name: /confirm reopen/i }));

    await waitFor(() => {
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/complaints/cmp-web-1/reopen'),
        expect.objectContaining({ method: 'POST' }),
      );
    });

    hub.unmount();
  });

  it('renders 8-step Guided Quick Setup wizard and Tenant Self-Service Hub', async () => {
    const user = userEvent.setup();
    const tenantSession = makeSession('TENANT');

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith('/api/v1/auth/me')) return jsonResponse(tenantSession);
      if (url.includes('/api/v1/dashboard/notifications')) {
        return jsonResponse({ items: [], unreadCount: 0 });
      }
      if (url.includes('/api/v1/complaints')) {
        return jsonResponse({
          summary: {
            totalComplaints: 0,
            submittedCount: 0,
            acknowledgedCount: 0,
            inProgressCount: 0,
            resolvedCount: 0,
            reopenedCount: 0,
            openComplaintsCount: 0,
            urgentOpenCount: 0,
          },
          items: [],
          page: 1,
          limit: 5,
          total: 0,
          totalPages: 1,
        });
      }
      return jsonResponse({});
    });

    const tView = render(
      <MemoryRouter initialEntries={['/app']}>
        <AppProviders>
          <AppRoutes />
        </AppProviders>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('tenant-self-service-hub')).toBeInTheDocument();
    });
    tView.unmount();

    const ownerSession = makeSession('BUSINESS_OWNER');
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      if (url.endsWith('/api/v1/auth/me')) return jsonResponse(ownerSession);
      if (url.includes('/api/v1/dashboard/notifications')) {
        return jsonResponse({ items: [], unreadCount: 0 });
      }
      if (url.includes('/api/v1/onboarding')) {
        return jsonResponse({
          businessProfile: null,
          progress: {
            currentStep: 1,
            completedSteps: [],
            isCompleted: false,
            completedAt: null,
            updatedAt: '2026-12-19T00:00:00.000Z',
          },
        });
      }
      if (url.includes('/api/v1/properties')) return jsonResponse({ properties: [] });
      if (url.includes('/api/v1/organization-preferences'))
        return jsonResponse({ preferences: null });
      return jsonResponse({});
    });

    render(
      <MemoryRouter initialEntries={['/app/quick-setup']}>
        <AppProviders>
          <AppRoutes />
        </AppProviders>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('Step 1 of 8')).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText(/pg name/i), 'Rainbow PG');
    await user.click(screen.getByTestId('quick-setup-next-btn'));

    await waitFor(() => {
      expect(screen.getByText('Step 2 of 8')).toBeInTheDocument();
    });
  });
});
