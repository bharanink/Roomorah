import {
  ALL_PERMISSION_KEYS,
  type AllocationDashboardSummaryData,
  type AuthSessionData,
  type AvailabilityCalendarPayload,
  type AvailabilityOverviewPayload,
  type BedAllocationDetailData,
  type BedReservationData,
  type BuildingData,
  type FloorData,
  type PropertyData,
  type RoomData,
  type TenantData,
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
      meta: { requestId: 'web-phase7-test', timestamp: new Date().toISOString(), version: '0.1.0' },
    }),
    { status, headers: { 'Content-Type': 'application/json' } },
  );
}

const orgId = '00000000-0000-0000-0000-000000000101';
const propId = '00000000-0000-0000-0000-000000000601';
const bldId = '00000000-0000-0000-0000-000000000701';
const flrId = '00000000-0000-0000-0000-000000000801';
const roomId = '00000000-0000-0000-0000-000000000901';
const bed1Id = '00000000-0000-0000-0000-000000001001';
const bed2Id = '00000000-0000-0000-0000-000000001002';
const tenant1Id = '00000000-0000-0000-0000-000000002001';
const alloc1Id = '00000000-0000-0000-0000-000000004001';
const res1Id = '00000000-0000-0000-0000-000000005001';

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
    role: { id: 'r1', name: 'BUSINESS_OWNER', displayName: 'Business Owner', isSystemRole: true },
    permissions: ALL_PERMISSION_KEYS,
  },
  csrfToken: 'csrf-p7',
};

const sampleProperty: PropertyData = {
  id: propId,
  organizationId: orgId,
  propertyName: 'MetroStay Koramangala',
  propertyCode: 'MSK-01',
  propertyType: 'pg_accommodation',
  description: null,
  contactPerson: 'Arjun',
  contactPhone: '+919840012345',
  email: null,
  addressLine1: '10 Main Road',
  addressLine2: null,
  city: 'Bengaluru',
  district: 'Bengaluru Urban',
  state: 'Karnataka',
  postalCode: '560034',
  country: 'India',
  accommodationType: 'co_ed',
  status: 'active',
  createdAt: '2026-12-12T00:00:00.000Z',
  updatedAt: '2026-12-12T00:00:00.000Z',
};

const sampleBuilding: BuildingData = {
  id: bldId,
  organizationId: orgId,
  propertyId: propId,
  buildingName: 'Main Block',
  buildingCode: 'MB-1',
  description: null,
  status: 'active',
  floorsCount: 1,
  roomsCount: 1,
  createdAt: '2026-12-12T00:00:00.000Z',
  updatedAt: '2026-12-12T00:00:00.000Z',
};

const sampleFloor: FloorData = {
  id: flrId,
  organizationId: orgId,
  propertyId: propId,
  buildingId: bldId,
  floorNumber: 1,
  floorName: 'First Floor',
  description: null,
  status: 'active',
  roomsCount: 1,
  createdAt: '2026-12-12T00:00:00.000Z',
  updatedAt: '2026-12-12T00:00:00.000Z',
};

const sampleRoom: RoomData = {
  id: roomId,
  organizationId: orgId,
  propertyId: propId,
  propertyName: 'MetroStay Koramangala',
  buildingId: bldId,
  buildingName: 'Main Block',
  floorId: flrId,
  floorName: 'First Floor',
  floorNumber: 1,
  roomNumber: '101',
  roomName: 'Twin AC',
  roomType: 'double',
  maxCapacity: 2,
  monthlyRent: '9500.00',
  securityDeposit: '15000.00',
  description: null,
  amenities: ['ac', 'wifi'],
  status: 'active',
  images: [],
  bedCounts: {
    totalBeds: 2,
    availableBeds: 2,
    occupiedBeds: 0,
    reservedBeds: 0,
    maintenanceBeds: 0,
    inactiveBeds: 0,
  },
  createdAt: '2026-12-12T00:00:00.000Z',
  updatedAt: '2026-12-12T00:00:00.000Z',
};

const sampleTenant: TenantData = {
  id: tenant1Id,
  organizationId: orgId,
  propertyId: propId,
  propertyName: 'MetroStay Koramangala',
  tenantCode: 'TEN-2026-0001-ABCD',
  fullName: 'Karthik Subramanian',
  hasPhoto: false,
  photoMimeType: null,
  dateOfBirth: null,
  gender: 'male',
  phoneNumber: '+919840055511',
  alternatePhone: null,
  email: 'karthik@example.in',
  currentAddress: null,
  permanentAddress: null,
  occupation: 'Software Engineer',
  organizationOrCollege: 'Roomorah Labs',
  designationOrCourse: null,
  status: 'active',
  statusReason: null,
  customFields: {},
  registeredAt: '2026-12-12T00:00:00.000Z',
  createdAt: '2026-12-12T00:00:00.000Z',
  updatedAt: '2026-12-12T00:00:00.000Z',
  currentAllocation: null,
};

function makeAllocation(status: BedAllocationDetailData['status']): BedAllocationDetailData {
  return {
    id: alloc1Id,
    organizationId: orgId,
    allocationCode: 'ALC-2026-0001-QWER',
    tenantId: tenant1Id,
    tenantCode: sampleTenant.tenantCode,
    tenantFullName: sampleTenant.fullName,
    tenantPhone: sampleTenant.phoneNumber,
    propertyId: propId,
    propertyName: sampleProperty.propertyName,
    buildingId: bldId,
    buildingName: 'Main Block',
    floorId: flrId,
    floorName: 'First Floor',
    roomId,
    roomNumber: '101',
    roomType: 'double',
    bedId: bed1Id,
    bedCode: 'MB1-101-A',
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
    specialInstructions: 'Corner bed',
    cancellationReason: null,
    assignedStaffUserId: ownerSession.user.id,
    assignedStaffName: ownerSession.user.fullName,
    createdAt: '2026-12-12T00:00:00Z',
    updatedAt: '2026-12-12T00:00:00Z',
    checkinRecord:
      status === 'checked_in' || status === 'checked_out'
        ? {
            id: 'ci-1',
            organizationId: orgId,
            allocationId: alloc1Id,
            tenantId: tenant1Id,
            propertyId: propId,
            roomId,
            bedId: bed1Id,
            checkinAt: '2026-12-15T10:00:00Z',
            expectedCheckoutDate: '2027-06-15',
            agreedMonthlyRent: '9500.00',
            securityDeposit: '15000.00',
            identityConfirmed: true,
            documentsVerified: true,
            bedAvailabilityConfirmed: true,
            roomConditionConfirmed: true,
            roomConditionNotes: 'Ready',
            inventoryChecklist: [{ itemName: 'Room Key', condition: 'good' }],
            specialInstructions: null,
            assignedStaffUserId: ownerSession.user.id,
            assignedStaffName: ownerSession.user.fullName,
            performedByUserId: ownerSession.user.id,
            performedByName: ownerSession.user.fullName,
            createdAt: '2026-12-15T10:00:00Z',
          }
        : null,
    checkoutRecord:
      status === 'checked_out'
        ? {
            id: 'co-1',
            organizationId: orgId,
            allocationId: alloc1Id,
            tenantId: tenant1Id,
            propertyId: propId,
            roomId,
            bedId: bed1Id,
            checkoutAt: '2026-12-28T10:00:00Z',
            checkoutReason: 'Notice period completed',
            roomCondition: 'good',
            resultingBedStatus: 'available',
            damageNotes: null,
            outstandingBalanceReference: null,
            inventoryReturnChecklist: [],
            additionalNotes: null,
            staffUserId: ownerSession.user.id,
            staffName: ownerSession.user.fullName,
            performedByUserId: ownerSession.user.id,
            performedByName: ownerSession.user.fullName,
            createdAt: '2026-12-28T10:00:00Z',
          }
        : null,
    transferHistory: [],
    historyEvents: [
      {
        id: 'he-1',
        organizationId: orgId,
        allocationId: alloc1Id,
        reservationId: null,
        tenantId: tenant1Id,
        propertyId: propId,
        roomId,
        bedId: bed1Id,
        eventType: status === 'checked_in' ? 'checked_in' : 'allocation_confirmed',
        previousStatus: null,
        newStatus: status,
        monthlyRent: '9500.00',
        effectiveAt: '2026-12-15T10:00:00Z',
        reason: 'Bed allocation active',
        actorUserId: ownerSession.user.id,
        actorName: ownerSession.user.fullName,
        createdAt: '2026-12-15T10:00:00Z',
      },
    ],
  };
}

describe('Phase 7 Web UI — Bed Allocations, Reservations, Check-In, Check-Out & Availability Calendar', () => {
  it('renders Allocations Hub, Reservations, Availability Calendar, Wizard, and completes Check-In & Check-Out', async () => {
    const user = userEvent.setup();
    let currentAlloc = makeAllocation('confirmed');
    const summary: AllocationDashboardSummaryData = {
      totalBeds: 2,
      occupiedBeds: 0,
      availableBeds: 2,
      reservedBeds: 0,
      maintenanceBeds: 0,
      occupancyPercentage: 0,
      activeAllocationsCount: 1,
      pendingConfirmationsCount: 1,
      activeReservationsCount: 1,
      upcomingCheckinsCount: 1,
      upcomingCheckoutsCount: 0,
      recentTransfersCount: 0,
      recentTransfers: [],
    };
    const reservation: BedReservationData = {
      id: res1Id,
      organizationId: orgId,
      reservationCode: 'RSV-2026-0001-ZXCV',
      tenantId: tenant1Id,
      tenantCode: sampleTenant.tenantCode,
      tenantFullName: sampleTenant.fullName,
      tenantPhone: sampleTenant.phoneNumber,
      propertyId: propId,
      propertyName: sampleProperty.propertyName,
      buildingId: bldId,
      buildingName: 'Main Block',
      floorId: flrId,
      floorName: 'First Floor',
      roomId,
      roomNumber: '101',
      bedId: bed2Id,
      bedCode: 'MB1-101-B',
      bedLabel: 'Bed B',
      reservationStartDate: '2026-12-20',
      expectedMoveInDate: '2026-12-21',
      expiryDate: '2026-12-23',
      agreedMonthlyRent: '9500.00',
      securityDeposit: '15000.00',
      status: 'confirmed',
      cancellationReason: null,
      cancelledAt: null,
      convertedAllocationId: null,
      convertedAt: null,
      notes: 'Arriving morning train',
      createdAt: '2026-12-12T00:00:00Z',
      updatedAt: '2026-12-12T00:00:00Z',
    };
    const availability: AvailabilityOverviewPayload = {
      summary,
      beds: [
        {
          bedId: bed1Id,
          bedCode: 'MB1-101-A',
          bedLabel: 'Bed A',
          propertyId: propId,
          propertyName: sampleProperty.propertyName,
          buildingName: 'Main Block',
          floorName: 'First Floor',
          roomId,
          roomNumber: '101',
          roomType: 'double',
          monthlyRent: '9500.00',
          securityDeposit: '15000.00',
          currentStatus: 'available',
          activeAllocation: null,
          upcomingReservations: [],
        },
        {
          bedId: bed2Id,
          bedCode: 'MB1-101-B',
          bedLabel: 'Bed B',
          propertyId: propId,
          propertyName: sampleProperty.propertyName,
          buildingName: 'Main Block',
          floorName: 'First Floor',
          roomId,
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
    };
    const calendar: AvailabilityCalendarPayload = {
      view: 'weekly',
      anchorDate: '2026-12-15',
      fromDate: '2026-12-15',
      toDate: '2026-12-21',
      dates: ['2026-12-15', '2026-12-16', '2026-12-17'],
      rows: [
        {
          bedId: bed1Id,
          bedCode: 'MB1-101-A',
          bedLabel: 'Bed A',
          propertyId: propId,
          propertyName: sampleProperty.propertyName,
          roomId,
          roomNumber: '101',
          bedStatus: 'available',
          cells: [
            { date: '2026-12-15', status: 'available' },
            { date: '2026-12-16', status: 'reserved', tenantFullName: sampleTenant.fullName },
            { date: '2026-12-17', status: 'occupied', tenantFullName: sampleTenant.fullName },
          ],
        },
      ],
    };

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      const method = (init?.method ?? 'GET').toUpperCase();

      if (url.endsWith('/auth/me')) return jsonResponse(ownerSession);
      if (url.includes('/dashboard/notifications'))
        return jsonResponse({ items: [], unreadCount: 0 });
      if (url.endsWith('/properties')) return jsonResponse({ properties: [sampleProperty] });
      if (url.includes('/buildings')) return jsonResponse({ buildings: [sampleBuilding] });
      if (url.includes('/floors')) return jsonResponse({ floors: [sampleFloor] });
      if (url.includes('/rooms')) {
        return jsonResponse({ items: [sampleRoom], page: 1, limit: 50, total: 1, totalPages: 1 });
      }
      if (url.includes('/tenants')) {
        return jsonResponse({
          items: [sampleTenant],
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
          limit: 50,
          total: 1,
          totalPages: 1,
        });
      }
      if (url.includes('/availability/calendar')) return jsonResponse(calendar);
      if (url.includes('/availability')) return jsonResponse(availability);
      if (url.includes('/reservations')) {
        return jsonResponse({ items: [reservation], page: 1, limit: 30, total: 1, totalPages: 1 });
      }
      if (url.includes(`/allocations/${alloc1Id}/check-in`) && method === 'POST') {
        currentAlloc = makeAllocation('checked_in');
        return jsonResponse({ allocation: currentAlloc });
      }
      if (url.includes(`/allocations/${alloc1Id}/check-out`) && method === 'POST') {
        currentAlloc = makeAllocation('checked_out');
        return jsonResponse({ allocation: currentAlloc });
      }
      if (url.includes(`/allocations/${alloc1Id}`) && method === 'GET') {
        return jsonResponse({ allocation: currentAlloc });
      }
      if (url.endsWith('/allocations') && method === 'POST') {
        currentAlloc = makeAllocation('confirmed');
        return jsonResponse({ allocation: currentAlloc }, 201);
      }
      if (url.includes('/allocations')) {
        return jsonResponse({
          items: [currentAlloc],
          summary,
          page: 1,
          limit: 15,
          total: 1,
          totalPages: 1,
        });
      }
      return jsonResponse({});
    });
    vi.stubGlobal('fetch', fetchMock);

    // 1. Hub -> Allocations + Reservations + Calendar tabs
    const hubRender = render(
      <MemoryRouter initialEntries={['/app/allocations']}>
        <AppProviders>
          <AppRoutes />
        </AppProviders>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('ALC-2026-0001-QWER')).toBeInTheDocument();
      expect(screen.getByText(/Karthik Subramanian/)).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Reservations' }));
    await waitFor(() => {
      expect(screen.getByText('RSV-2026-0001-ZXCV')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Availability Calendar' }));
    await waitFor(() => {
      expect(screen.getByText('Bed Availability Calendar')).toBeInTheDocument();
      expect(screen.getByText(/101 · Bed A/)).toBeInTheDocument();
    });
    hubRender.unmount();

    // 2. 4-Step Allocation Wizard
    const wizRender = render(
      <MemoryRouter initialEntries={['/app/allocations/new']}>
        <AppProviders>
          <AppRoutes />
        </AppProviders>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText(/101 · Bed A/)).toBeInTheDocument();
    });
    await user.click(screen.getByText(/101 · Bed A/));
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await waitFor(() => {
      expect(screen.getByText('Karthik Subramanian')).toBeInTheDocument();
    });
    await user.click(screen.getByText('Karthik Subramanian'));
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await user.click(screen.getByRole('button', { name: 'Next' }));
    await user.click(screen.getByRole('button', { name: 'Confirm Allocation' }));

    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Check In' })).toBeInTheDocument();
    });

    // 3. Check-In Checklist -> Checked In -> Check-Out Handover
    await user.click(screen.getByRole('button', { name: 'Check In' }));
    await user.click(screen.getByRole('button', { name: 'Complete Check-In' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Check Out' })).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: 'Check Out' }));
    await user.click(screen.getByRole('button', { name: 'Confirm Check-Out' }));
    await waitFor(() => {
      expect(screen.getByText('Checked Out')).toBeInTheDocument();
    });
    wizRender.unmount();
  });

  it('redirects TENANT role away from /app/allocations to /unauthorized', async () => {
    const tenantSession: AuthSessionData = {
      ...ownerSession,
      activeWorkspace: {
        ...ownerSession.activeWorkspace!,
        role: { id: 'rt', name: 'TENANT', displayName: 'Tenant', isSystemRole: true },
        permissions: ['settings.view'],
      },
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => jsonResponse(tenantSession)),
    );

    render(
      <MemoryRouter initialEntries={['/app/allocations']}>
        <AppProviders>
          <AppRoutes />
        </AppProviders>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: /access restricted/i })).toBeInTheDocument();
    });
  });
});
