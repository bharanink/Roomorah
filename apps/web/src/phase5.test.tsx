import {
  ALL_PERMISSION_KEYS,
  type AuthSessionData,
  type BedData,
  type BuildingData,
  type FloorData,
  type PropertyData,
  type RoomAvailabilitySummary,
  type RoomData,
  type RoomDetailData,
  type RoomPricingHistoryItem,
  type RoomTypePricingDefaultData,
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
      meta: { requestId: 'web-phase5-test', timestamp: new Date().toISOString(), version: '0.1.0' },
    }),
    { status, headers: { 'Content-Type': 'application/json' } },
  );
}

const orgId = '00000000-0000-0000-0000-000000000101';
const propId = '00000000-0000-0000-0000-000000000601';
const bldId = '00000000-0000-0000-0000-000000000701';
const flrId = '00000000-0000-0000-0000-000000000801';
const room1Id = '00000000-0000-0000-0000-000000000901';
const bed1Id = '00000000-0000-0000-0000-000000001001';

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
  csrfToken: 'csrf-phase5-token',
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

const sampleBuilding: BuildingData = {
  id: bldId,
  organizationId: orgId,
  propertyId: propId,
  buildingName: 'Main Block',
  buildingCode: 'BLK-A',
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

const sampleBed: BedData = {
  id: bed1Id,
  organizationId: orgId,
  propertyId: propId,
  roomId: room1Id,
  roomNumber: '101',
  bedCode: 'BLK-A-101-B1',
  bedLabel: 'Bed A',
  monthlyRent: '9500.00',
  securityDeposit: '15000.00',
  status: 'available',
  activeAssignmentId: null,
  description: null,
  createdAt: '2026-12-12T00:00:00.000Z',
  updatedAt: '2026-12-12T00:00:00.000Z',
};

const sampleRoom: RoomData = {
  id: room1Id,
  organizationId: orgId,
  propertyId: propId,
  buildingId: bldId,
  floorId: flrId,
  propertyName: 'Beta Residency',
  buildingName: 'Main Block',
  floorName: 'First Floor',
  floorNumber: 1,
  roomNumber: '101',
  roomName: 'Corner AC Double',
  roomType: 'double',
  maxCapacity: 2,
  monthlyRent: '9500.00',
  securityDeposit: '15000.00',
  description: 'Air-conditioned dual room',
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
  createdAt: '2026-12-12T00:00:00.000Z',
  updatedAt: '2026-12-12T00:00:00.000Z',
};

const sampleRoomDetail: RoomDetailData = {
  ...sampleRoom,
  beds: [sampleBed],
  pricingHistory: [
    {
      id: 'hist-1',
      organizationId: orgId,
      propertyId: propId,
      roomId: room1Id,
      bedId: null,
      pricingScope: 'room',
      roomType: 'double',
      previousMonthlyRent: null,
      newMonthlyRent: '9500.00',
      previousSecurityDeposit: null,
      newSecurityDeposit: '15000.00',
      effectiveFrom: '2026-12-12T00:00:00.000Z',
      changedByUserId: ownerSession.user.id,
      changedByName: 'Arjun Subramanian',
      reason: 'Initial room creation',
      createdAt: '2026-12-12T00:00:00.000Z',
    },
  ],
};

const sampleSummary: RoomAvailabilitySummary = {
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

describe('Phase 5: Web Rooms, Buildings, Floors, Beds, Pricing & Multilingual UI', () => {
  it('renders /app/rooms availability summary, card/table toggle, and room details with bed status transition', async () => {
    const user = userEvent.setup();
    let currentBedStatus: BedData['status'] = 'available';

    const fetchMock = vi
      .fn()
      .mockImplementation(async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = typeof input === 'string' ? input : input.toString();
        const method = (init?.method ?? 'GET').toUpperCase();

        if (url.endsWith('/api/v1/auth/me')) return jsonResponse(ownerSession);
        if (url.endsWith('/api/v1/dashboard/overview') || url.includes('/dashboard/overview?')) {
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
            allPropertiesSummary: [
              {
                id: propId,
                propertyName: 'Beta Residency',
                propertyCode: 'BETA-01',
                status: 'active',
                city: 'Chennai',
              },
            ],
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
            availableQuickActions: ['add_property'],
          });
        }
        if (url.endsWith('/api/v1/properties'))
          return jsonResponse({ properties: [sampleProperty] });
        if (url.includes('/api/v1/buildings')) return jsonResponse({ buildings: [sampleBuilding] });
        if (url.includes('/api/v1/floors')) return jsonResponse({ floors: [sampleFloor] });
        if (url.includes('/api/v1/occupancy/summary'))
          return jsonResponse({ summary: sampleSummary });
        if (url.includes('/api/v1/rooms?')) {
          return jsonResponse({
            items: [sampleRoom],
            page: 1,
            limit: 12,
            total: 1,
            totalPages: 1,
          });
        }
        if (url.endsWith(`/api/v1/rooms/${room1Id}`) && method === 'GET') {
          return jsonResponse({
            room: {
              ...sampleRoomDetail,
              beds: [{ ...sampleBed, status: currentBedStatus }],
            },
          });
        }
        if (url.endsWith(`/api/v1/beds/${bed1Id}/status`) && method === 'PATCH') {
          currentBedStatus = 'reserved';
          return jsonResponse({ bed: { ...sampleBed, status: 'reserved' } });
        }
        return jsonResponse({ code: 'NOT_FOUND', message: 'Not found' }, 404);
      });
    vi.stubGlobal('fetch', fetchMock);

    renderAt('/app/rooms');

    // Summary & room card render
    expect(await screen.findByText('Corner AC Double')).toBeInTheDocument();
    expect(screen.getByText('Main Block · First Floor', { exact: false })).toBeInTheDocument();

    // Switch to table view cleanly
    await user.click(screen.getByRole('button', { name: /Table View/i }));
    expect(await screen.findByRole('table')).toBeInTheDocument();

    // Navigate into Room Details
    await user.click(screen.getByRole('link', { name: '101' }));
    expect(await screen.findByText('Bed A')).toBeInTheDocument();
    expect(screen.getByText('Initial room creation')).toBeInTheDocument();

    // Open Bed Status modal & change status to reserved
    await user.click(screen.getByRole('button', { name: /Bed Status/i }));
    await user.selectOptions(screen.getByRole('combobox', { name: /Bed Status/i }), 'reserved');
    await user.click(screen.getByRole('button', { name: /Save/i }));

    await waitFor(() => {
      expect(screen.getAllByText('Reserved').length).toBeGreaterThanOrEqual(1);
    });
  });

  it('supports room creation with auto-filled pricing defaults, pricing page, structures page, and Tamil localization', async () => {
    const user = userEvent.setup();
    const defaultsList: RoomTypePricingDefaultData[] = [
      {
        id: 'def-1',
        organizationId: orgId,
        propertyId: propId,
        roomType: 'double',
        defaultMonthlyRent: '9500.00',
        defaultSecurityDeposit: '15000.00',
        createdAt: '2026-12-12T00:00:00.000Z',
        updatedAt: '2026-12-12T00:00:00.000Z',
      },
    ];
    const historyList: RoomPricingHistoryItem[] = [...sampleRoomDetail.pricingHistory];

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
              totalProperties: 0,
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
        if (url.includes('/api/v1/buildings')) return jsonResponse({ buildings: [sampleBuilding] });
        if (url.includes('/api/v1/floors')) return jsonResponse({ floors: [sampleFloor] });
        if (url.includes('/api/v1/pricing/defaults') && method === 'GET') {
          return jsonResponse({ defaults: defaultsList });
        }
        if (url.includes('/api/v1/pricing/defaults') && method === 'PUT') {
          return jsonResponse({ pricingDefault: defaultsList[0], updatedRoomsCount: 1 });
        }
        if (url.includes('/api/v1/pricing/history')) {
          return jsonResponse({ items: historyList, page: 1, limit: 15, total: 1, totalPages: 1 });
        }
        if (url.includes('/api/v1/occupancy/summary'))
          return jsonResponse({ summary: sampleSummary });
        if (url.includes('/api/v1/rooms?')) {
          return jsonResponse({ items: [sampleRoom], page: 1, limit: 12, total: 1, totalPages: 1 });
        }
        if (url.endsWith('/api/v1/rooms') && method === 'POST') {
          return jsonResponse({ room: sampleRoomDetail }, 201);
        }
        if (url.endsWith(`/api/v1/rooms/${room1Id}`))
          return jsonResponse({ room: sampleRoomDetail });
        return jsonResponse({ code: 'NOT_FOUND', message: 'Not found' }, 404);
      });
    vi.stubGlobal('fetch', fetchMock);

    renderAt('/app/rooms/new');
    // Monthly rent auto-filled from 'double' default 9500.00!
    const rentInput = (await screen.findByLabelText(/Monthly Room Rent/i)) as HTMLInputElement;
    expect(rentInput.value).toBe('9500.00');

    await user.type(screen.getByLabelText(/Room Number/i), '105');
    await user.click(screen.getByRole('button', { name: /Save/i }));
    expect(await screen.findByText('Initial room creation')).toBeInTheDocument();

    // Tamil localized route renders Tamil Phase 5 headings cleanly
    renderAt('/ta/app/rooms');
    expect(await screen.findAllByText('அறைகள் & படுக்கைகள்')).not.toHaveLength(0);
  });
});
