import {
  ALL_PERMISSION_KEYS,
  type AuthSessionData,
  type PropertyData,
  type TenantData,
  type TenantDetailData,
  type TenantDocumentData,
  type TenantNoteData,
  type TenantSummaryData,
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
      meta: { requestId: 'web-phase6-test', timestamp: new Date().toISOString(), version: '0.1.0' },
    }),
    { status, headers: { 'Content-Type': 'application/json' } },
  );
}

const orgId = '00000000-0000-0000-0000-000000000101';
const propId = '00000000-0000-0000-0000-000000000601';
const tenant1Id = '00000000-0000-0000-0000-000000002001';
const doc1Id = '00000000-0000-0000-0000-000000003001';

const ownerSession: AuthSessionData = {
  user: {
    id: '00000000-0000-0000-0000-000000000001',
    fullName: 'Arjun Subramanian',
    email: 'arjun@roomorah.in',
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
      id: orgId,
      name: 'MetroStay PG',
      slug: 'metrostay-pg',
      businessType: 'pg',
      ownerId: '00000000-0000-0000-0000-000000000001',
      status: 'active',
      createdAt: '2026-12-12T00:00:00.000Z',
      roleName: 'BUSINESS_OWNER',
      roleDisplayName: 'Business Owner',
      membershipId: '00000000-0000-0000-0000-000000000201',
    },
  ],
  activeWorkspace: {
    organization: {
      id: orgId,
      name: 'MetroStay PG',
      slug: 'metrostay-pg',
      businessType: 'pg',
      ownerId: '00000000-0000-0000-0000-000000000001',
      status: 'active',
      createdAt: '2026-12-12T00:00:00.000Z',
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
    permissions: ALL_PERMISSION_KEYS,
  },
  csrfToken: 'csrf-phase6-token',
};

const sampleProperty: PropertyData = {
  id: propId,
  organizationId: orgId,
  propertyName: 'Beta Residency',
  propertyCode: 'BETA-01',
  propertyType: 'pg_accommodation',
  description: null,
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
  accommodationType: 'male',
  status: 'active',
  createdAt: '2026-12-12T00:00:00.000Z',
  updatedAt: '2026-12-12T00:00:00.000Z',
};

const sampleDoc: TenantDocumentData = {
  id: doc1Id,
  organizationId: orgId,
  tenantId: tenant1Id,
  documentType: 'aadhaar',
  documentLabel: 'Aadhaar Copy',
  mimeType: 'application/pdf',
  sizeBytes: 2048,
  uploadedAt: '2026-12-12T00:00:00.000Z',
  expiryDate: null,
  verificationStatus: 'pending',
  verifiedByUserId: null,
  verifiedByName: null,
  verifiedAt: null,
  verificationNotes: null,
  replacedByDocumentId: null,
  isArchived: false,
  archivedAt: null,
  uploadedByUserId: ownerSession.user.id,
  uploadedByName: 'Arjun Subramanian',
  createdAt: '2026-12-12T00:00:00.000Z',
  updatedAt: '2026-12-12T00:00:00.000Z',
};

const sampleNote: TenantNoteData = {
  id: 'note-1',
  organizationId: orgId,
  tenantId: tenant1Id,
  content: 'Vegetarian mess preference',
  createdByUserId: ownerSession.user.id,
  createdByName: 'Arjun Subramanian',
  updatedByUserId: ownerSession.user.id,
  updatedByName: 'Arjun Subramanian',
  createdAt: '2026-12-12T00:00:00.000Z',
  updatedAt: '2026-12-12T00:00:00.000Z',
};

const sampleTenant: TenantData = {
  id: tenant1Id,
  organizationId: orgId,
  propertyId: propId,
  propertyName: 'Beta Residency',
  tenantCode: 'TEN-2026-0001-AB12',
  fullName: 'Karthik Subramanian',
  hasPhoto: false,
  photoMimeType: null,
  dateOfBirth: '1999-05-14',
  gender: 'male',
  phoneNumber: '+919840055511',
  alternatePhone: null,
  email: 'karthik@example.in',
  currentAddress: 'Velachery, Chennai',
  permanentAddress: 'Madurai, Tamil Nadu',
  occupation: 'Software Engineer',
  organizationOrCollege: 'Roomorah Labs',
  designationOrCourse: 'SDE',
  status: 'pending',
  statusReason: null,
  customFields: {},
  registeredAt: '2026-12-12T00:00:00.000Z',
  createdAt: '2026-12-12T00:00:00.000Z',
  updatedAt: '2026-12-12T00:00:00.000Z',
  documentsCount: 1,
  verifiedDocumentsCount: 0,
  notesCount: 1,
  currentAllocation: null,
};

const sampleTenantDetail: TenantDetailData = {
  ...sampleTenant,
  emergencyContacts: [
    {
      id: 'ec-1',
      organizationId: orgId,
      tenantId: tenant1Id,
      contactName: 'Ramesh',
      relationship: 'Father',
      phoneNumber: '+919840055522',
      alternatePhone: null,
      address: null,
      isPrimary: true,
      createdAt: '2026-12-12T00:00:00.000Z',
      updatedAt: '2026-12-12T00:00:00.000Z',
    },
  ],
  guardians: [],
  documents: [sampleDoc],
  notes: [sampleNote],
  statusHistory: [
    {
      id: 'sh-1',
      organizationId: orgId,
      tenantId: tenant1Id,
      previousStatus: null,
      newStatus: 'pending',
      reason: 'Initial tenant registration (no bed allocated)',
      changedByUserId: ownerSession.user.id,
      changedByName: 'Arjun Subramanian',
      createdAt: '2026-12-12T00:00:00.000Z',
    },
  ],
  stayHistory: [],
};

const sampleSummary: TenantSummaryData = {
  totalTenants: 1,
  pendingTenants: 1,
  activeTenants: 0,
  inactiveTenants: 0,
  blacklistedTenants: 0,
  archivedTenants: 0,
  verifiedDocumentsCount: 0,
  pendingDocumentsCount: 1,
};

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AppProviders>
        <AppRoutes />
      </AppProviders>
    </MemoryRouter>,
  );
}

describe('Phase 6: Web Tenant Directory, 3-Step Registration Wizard, Profile, Documents & Notes UI', () => {
  it('renders /app/tenants summary, card/table toggle, and Tenant Profile documents + notes workflows', async () => {
    const user = userEvent.setup();
    let docVerified = false;
    const notesList: TenantNoteData[] = [sampleNote];

    const fetchMock = vi
      .fn()
      .mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input.toString();
        const method = (init?.method ?? 'GET').toUpperCase();

        if (url.endsWith('/api/v1/auth/me')) return jsonResponse(ownerSession);
        if (url.includes('/dashboard/overview')) {
          return jsonResponse({
            organization: ownerSession.activeWorkspace!.organization,
            businessProfile: null,
            onboardingProgress: null,
            selectedPropertyId: null,
            selectedProperty: null,
            period: '30d',
            fromDate: '2026-11-12T00:00:00.000Z',
            toDate: '2026-12-12T00:00:00.000Z',
            kpis: [],
            properties: [],
            allPropertiesSummary: [],
            financialOverview: {
              permitted: true,
              defaultCurrency: 'INR',
              billingFrequency: 'monthly',
              rentDueDay: 5,
              gracePeriodDays: 3,
              lateFeeType: 'none',
              lateFeeValue: null,
              defaultSecurityDeposit: null,
              rentModuleAvailable: false,
              expenseModuleAvailable: false,
              expectedMonthlyRent: null,
              collectedRent: null,
              outstandingRent: null,
              partialPaymentsTotal: null,
              overdueRent: null,
              collectionPercentage: null,
              monthlyExpenseTotal: null,
              netOperatingBalance: null,
            },
            propertyDistribution: {
              totalProperties: 1,
              byStatus: [],
              byAccommodationType: [],
              byCity: [],
            },
            recentActivities: [],
            notifications: { items: [], unreadCount: 0 },
            availableQuickActions: [],
            tenantSummary: sampleSummary,
          });
        }
        if (url.endsWith('/api/v1/properties'))
          return jsonResponse({ properties: [sampleProperty] });
        if (url.includes('/api/v1/tenants?')) {
          return jsonResponse({
            items: [sampleTenant],
            summary: sampleSummary,
            page: 1,
            limit: 12,
            total: 1,
            totalPages: 1,
          });
        }
        if (url.endsWith(`/api/v1/tenants/${tenant1Id}`) && method === 'GET') {
          return jsonResponse({
            tenant: {
              ...sampleTenantDetail,
              documents: [
                { ...sampleDoc, verificationStatus: docVerified ? 'verified' : 'pending' },
              ],
              notes: notesList,
            },
          });
        }
        if (
          url.endsWith(`/api/v1/tenants/${tenant1Id}/documents/${doc1Id}/verify`) &&
          method === 'PATCH'
        ) {
          docVerified = true;
          return jsonResponse({ document: { ...sampleDoc, verificationStatus: 'verified' } });
        }
        if (url.endsWith(`/api/v1/tenants/${tenant1Id}/notes`) && method === 'POST') {
          const nextNote: TenantNoteData = {
            ...sampleNote,
            id: 'note-2',
            content: 'Prefers evening meal option',
          };
          notesList.unshift(nextNote);
          return jsonResponse({ note: nextNote }, 201);
        }
        return jsonResponse({ code: 'NOT_FOUND', message: 'Not found' }, 404);
      });
    vi.stubGlobal('fetch', fetchMock);

    renderAt('/app/tenants');

    expect(await screen.findByText('Karthik Subramanian')).toBeInTheDocument();
    expect(screen.getByText('TEN-2026-0001-AB12')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Table View/i }));
    expect(await screen.findByRole('table')).toBeInTheDocument();

    // Open profile & inspect empty allocation readiness
    await user.click(screen.getByRole('link', { name: 'TEN-2026-0001-AB12' }));
    expect(await screen.findByText(/No room or bed allocation is active yet/i)).toBeInTheDocument();

    // Open Documents tab & verify Aadhaar document
    await user.click(screen.getByRole('button', { name: /Identity & Verification Documents/i }));
    expect(await screen.findByText('Aadhaar Copy')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Verify \/ Reject/i }));
    await user.click(screen.getByRole('button', { name: /^Save$/i }));
    await waitFor(() => {
      expect(screen.getAllByText('Verified').length).toBeGreaterThanOrEqual(1);
    });

    // Open Notes tab & add a private staff note
    await user.click(screen.getByRole('button', { name: /Private Staff Notes/i }));
    await user.type(
      screen.getByLabelText(/Add an internal staff note/i),
      'Prefers evening meal option',
    );
    await user.click(screen.getByRole('button', { name: /Add Note/i }));
    expect(await screen.findByText('Prefers evening meal option')).toBeInTheDocument();
  });

  it('completes the 3-step registration wizard and renders Tamil localized route cleanly', async () => {
    const user = userEvent.setup();
    const fetchMock = vi
      .fn()
      .mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input.toString();
        const method = (init?.method ?? 'GET').toUpperCase();

        if (url.endsWith('/api/v1/auth/me')) return jsonResponse(ownerSession);
        if (url.includes('/dashboard/overview')) {
          return jsonResponse({
            organization: ownerSession.activeWorkspace!.organization,
            businessProfile: null,
            onboardingProgress: null,
            selectedPropertyId: null,
            selectedProperty: null,
            period: '30d',
            fromDate: '2026-11-12T00:00:00.000Z',
            toDate: '2026-12-12T00:00:00.000Z',
            kpis: [],
            properties: [],
            allPropertiesSummary: [],
            financialOverview: {
              permitted: true,
              defaultCurrency: 'INR',
              billingFrequency: 'monthly',
              rentDueDay: 5,
              gracePeriodDays: 3,
              lateFeeType: 'none',
              lateFeeValue: null,
              defaultSecurityDeposit: null,
              rentModuleAvailable: false,
              expenseModuleAvailable: false,
              expectedMonthlyRent: null,
              collectedRent: null,
              outstandingRent: null,
              partialPaymentsTotal: null,
              overdueRent: null,
              collectionPercentage: null,
              monthlyExpenseTotal: null,
              netOperatingBalance: null,
            },
            propertyDistribution: {
              totalProperties: 1,
              byStatus: [],
              byAccommodationType: [],
              byCity: [],
            },
            recentActivities: [],
            notifications: { items: [], unreadCount: 0 },
            availableQuickActions: [],
          });
        }
        if (url.endsWith('/api/v1/properties'))
          return jsonResponse({ properties: [sampleProperty] });
        if (url.endsWith('/api/v1/tenants') && method === 'POST') {
          return jsonResponse({ tenant: sampleTenantDetail }, 201);
        }
        if (url.endsWith(`/api/v1/tenants/${tenant1Id}`)) {
          return jsonResponse({ tenant: sampleTenantDetail });
        }
        if (url.includes('/api/v1/tenants?')) {
          return jsonResponse({
            items: [sampleTenant],
            summary: sampleSummary,
            page: 1,
            limit: 12,
            total: 1,
            totalPages: 1,
          });
        }
        return jsonResponse({ code: 'NOT_FOUND', message: 'Not found' }, 404);
      });
    vi.stubGlobal('fetch', fetchMock);

    renderAt('/app/tenants/new');
    await user.type(await screen.findByLabelText(/Full Name/i), 'Karthik Subramanian');
    await user.type(screen.getByLabelText(/Mobile Phone Number/i), '+919840055511');
    await user.click(screen.getByRole('button', { name: /^Next$/i }));

    await user.type(screen.getByLabelText(/Emergency Contact Name/i), 'Ramesh');
    await user.type(screen.getByLabelText(/Guardian Name/i), 'Lakshmi');
    await user.click(screen.getByRole('button', { name: /^Next$/i }));

    await user.click(screen.getByRole('button', { name: /^Save$/i }));
    expect(await screen.findByText('TEN-2026-0001-AB12')).toBeInTheDocument();

    // Verify Tamil localized tenants route
    renderAt('/ta/app/tenants');
    expect(await screen.findAllByText('குடியிருப்பாளர்கள்')).not.toHaveLength(0);
  });
});
