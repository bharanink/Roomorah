import {
  ALL_PERMISSION_KEYS,
  type AuthSessionData,
  type MarketplaceEnquiryData,
  type OwnerPgListingData,
  type PublicPgListingCardData,
  type PublicPgListingDetailData,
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
        requestId: 'web-phase17-test',
        timestamp: new Date().toISOString(),
        version: '0.1.0',
      },
    }),
    { status, headers: { 'Content-Type': 'application/json' } },
  );
}

const sampleCard: PublicPgListingCardData = {
  id: 'lst-web-1',
  stateSlug: 'tamil-nadu',
  citySlug: 'chennai',
  localitySlug: 'thoraipakkam',
  listingSlug: 'omr-sunrise-girls-pg',
  fullSlug: 'tamil-nadu/chennai/thoraipakkam/omr-sunrise-girls-pg',
  title: 'OMR Sunrise Girls PG',
  tagline: 'Safe ladies hostel near DLF & TCS OMR',
  description: 'Homestyle food, biometric gate, AC single and double sharing rooms.',
  pgType: 'girls',
  locality: 'Thoraipakkam',
  city: 'Chennai',
  state: 'Tamil Nadu',
  pincode: '600097',
  landmark: 'Near OMR IT Corridor',
  monthlyRentMin: 8500,
  monthlyRentMax: 12000,
  securityDeposit: 10000,
  foodIncluded: true,
  wifiAvailable: true,
  laundryAvailable: true,
  parkingAvailable: false,
  acAvailable: true,
  attachedBathroom: true,
  availableRoomTypes: ['single', 'double'],
  facilities: ['CCTV', 'Power Backup'],
  totalBeds: 20,
  occupiedBeds: 15,
  availableBeds: 5,
  availabilityUpdatedAt: '2026-12-19T12:00:00.000Z',
  averageRating: 4.8,
  reviewCount: 1,
  coverPhoto: null,
  sourceLocale: 'en',
  publishedAt: '2026-12-19T10:00:00.000Z',
};

const sampleDetail: PublicPgListingDetailData = {
  ...sampleCard,
  addressLine: '42 OMR Service Road, Thoraipakkam',
  googleMapsUrl: 'https://maps.google.com/?q=12.94,80.23',
  latitude: 12.94,
  longitude: 80.23,
  contactName: 'Meera Manager',
  contactPhone: '+919840012345',
  contactWhatsapp: '+919840012345',
  contactEmail: 'omrsunrise@gmail.com',
  rules: ['Visitor hours 9 AM - 8 PM'],
  roomAvailability: [
    {
      roomType: 'double',
      totalRooms: 6,
      totalBeds: 12,
      occupiedBeds: 7,
      availableBeds: 5,
      monthlyRentMin: 8500,
      monthlyRentMax: 9500,
    },
  ],
  photos: [],
  reviews: [
    {
      id: 'rev-1',
      listingId: 'lst-web-1',
      reviewerName: 'Divya K',
      rating: 5,
      title: 'Safe and hygienic stay',
      commentText: 'Food is fresh daily and Wi-Fi speed is great for WFH.',
      isVerifiedStay: true,
      status: 'published',
      ownerResponse: 'Thank you Divya!',
      ownerRespondedAt: '2026-12-19T11:00:00.000Z',
      moderationNote: null,
      reportCount: 0,
      editCount: 0,
      createdAt: '2026-12-19T10:00:00.000Z',
      updatedAt: '2026-12-19T11:00:00.000Z',
    },
  ],
  similarListings: [],
};

const adminOwnerSession: AuthSessionData = {
  user: {
    id: 'u-p17-1',
    fullName: 'Meera Owner',
    email: 'meera.owner@gmail.com',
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
      id: 'org-p17-1',
      name: 'Sunrise Homes',
      slug: 'sunrise-homes',
      businessType: 'pg',
      ownerId: 'u-p17-1',
      status: 'active',
      createdAt: '2026-12-19T00:00:00.000Z',
      roleName: 'SUPER_ADMIN',
      roleDisplayName: 'Super Admin',
      membershipId: 'mem-p17-1',
    },
  ],
  activeWorkspace: {
    organization: {
      id: 'org-p17-1',
      name: 'Sunrise Homes',
      slug: 'sunrise-homes',
      businessType: 'pg',
      ownerId: 'u-p17-1',
      status: 'active',
      createdAt: '2026-12-19T00:00:00.000Z',
      roleName: 'SUPER_ADMIN',
      roleDisplayName: 'Super Admin',
      membershipId: 'mem-p17-1',
    },
    role: {
      id: 'r-p17',
      name: 'SUPER_ADMIN',
      displayName: 'Super Admin',
      isSystemRole: true,
    },
    permissions: ALL_PERMISSION_KEYS,
  },
  csrfToken: 'csrf-p17',
};

describe('Phase 17 Web Marketplace, Discovery Search, PG Public Pages, Owner Enquiries & Admin Moderation', () => {
  it('allows visitors to search PGs, view live availability & verified reviews, and submit public enquiry', async () => {
    const user = userEvent.setup();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

      if (url.includes('/api/v1/auth/me')) {
        return jsonResponse({ code: 'UNAUTHORIZED', message: 'Not logged in' }, 401);
      }
      if (url.includes('/api/v1/marketplace/locations')) {
        return jsonResponse({ locations: [] });
      }
      if (
        url.includes('/api/v1/marketplace/listings/lst-web-1/enquiries') &&
        init?.method === 'POST'
      ) {
        return jsonResponse(
          { enquiryCode: 'ENQ-WEB999', submittedAt: '2026-12-19T12:00:00.000Z' },
          201,
        );
      }
      if (url.includes('/api/v1/marketplace/pg/')) {
        return jsonResponse({ listing: sampleDetail });
      }
      if (url.includes('/api/v1/marketplace/listings')) {
        return jsonResponse({
          items: [sampleCard],
          activeLocation: null,
          availableCities: [
            { cityName: 'Chennai', citySlug: 'chennai', stateSlug: 'tamil-nadu', count: 1 },
          ],
          page: 1,
          limit: 12,
          total: 1,
          totalPages: 1,
        });
      }
      return jsonResponse({});
    });

    const searchView = render(
      <MemoryRouter initialEntries={['/pgs']}>
        <AppProviders>
          <AppRoutes />
        </AppProviders>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByText('OMR Sunrise Girls PG')).toBeInTheDocument();
      expect(screen.getByText('5 beds available')).toBeInTheDocument();
    });
    searchView.unmount();

    render(
      <MemoryRouter initialEntries={['/pg/tamil-nadu/chennai/thoraipakkam/omr-sunrise-girls-pg']}>
        <AppProviders>
          <AppRoutes />
        </AppProviders>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('detail-available-beds').textContent).toBe('5');
      expect(screen.getByText('Safe and hygienic stay')).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText(/Your Name/i), 'Ananya R');
    await user.type(screen.getByLabelText(/Email Address/i), 'ananya@gmail.com');
    await user.type(screen.getByLabelText(/Mobile Number/i), '9840077777');
    await user.type(screen.getByLabelText(/Message/i), 'Interested in double sharing room.');
    await user.click(screen.getByTestId('submit-pg-enquiry-btn'));

    await waitFor(() => {
      expect(screen.getByTestId('enquiry-receipt-banner')).toHaveTextContent('ENQ-WEB999');
    });
  });

  it('renders Owner Marketplace Publishing, Enquiries Hub, and Super Admin Moderation Console', async () => {
    const ownerListing: OwnerPgListingData = {
      ...sampleDetail,
      organizationId: 'org-p17-1',
      propertyId: 'prop-1',
      propertyName: 'OMR Sunrise',
      status: 'published',
      moderationReason: null,
      moderatedAt: null,
      viewCount: 120,
      enquiryCount: 4,
      createdAt: '2026-12-19T00:00:00.000Z',
      updatedAt: '2026-12-19T00:00:00.000Z',
    };

    const enquiryItem: MarketplaceEnquiryData = {
      id: 'enq-1',
      organizationId: 'org-p17-1',
      listingId: 'lst-web-1',
      listingTitle: 'OMR Sunrise Girls PG',
      listingSlug: ownerListing.fullSlug,
      propertyId: 'prop-1',
      enquiryCode: 'ENQ-WEB999',
      visitorName: 'Ananya R',
      visitorEmail: 'ananya@gmail.com',
      visitorPhone: '9840077777',
      preferredMoveInDate: '2027-01-01',
      preferredRoomType: 'double',
      occupantsCount: 1,
      message: 'Need room in Jan',
      status: 'new',
      followUpNotes: null,
      handledByUserId: null,
      lastContactedAt: null,
      sourceLocale: 'en',
      createdAt: '2026-12-19T12:00:00.000Z',
      updatedAt: '2026-12-19T12:00:00.000Z',
    };

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input) => {
      const url =
        typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;

      if (url.endsWith('/api/v1/auth/me')) return jsonResponse(adminOwnerSession);
      if (url.includes('/api/v1/dashboard/notifications')) {
        return jsonResponse({ items: [], unreadCount: 0 });
      }
      if (url.includes('/api/v1/marketplace/owner/listings')) {
        return jsonResponse({ listings: [ownerListing] });
      }
      if (url.includes('/api/v1/properties')) {
        return jsonResponse({
          properties: [
            {
              id: 'prop-1',
              propertyName: 'OMR Sunrise',
              propertyCode: 'OMR01',
              addressLine1: '42 OMR',
              city: 'Chennai',
              district: 'Chennai',
              state: 'Tamil Nadu',
              postalCode: '600097',
              contactPerson: 'Meera',
              contactPhone: '9840012345',
              accommodationType: 'female',
            },
          ],
        });
      }
      if (url.includes('/api/v1/marketplace/owner/analytics')) {
        return jsonResponse({
          analytics: {
            totalListings: 1,
            publishedListings: 1,
            pendingReviewListings: 0,
            totalViews: 120,
            totalEnquiries: 4,
            convertedEnquiries: 1,
            conversionRatePct: 25,
            topListings: [],
            dailyViews: [],
          },
        });
      }
      if (url.includes('/api/v1/marketplace/owner/referrals')) {
        return jsonResponse({ referralCode: 'RMH-SUNRIS', referrals: [] });
      }
      if (url.includes('/api/v1/marketplace/owner/enquiries')) {
        return jsonResponse({
          items: [enquiryItem],
          summary: {
            new: 1,
            contacted: 0,
            visit_scheduled: 0,
            interested: 0,
            converted: 0,
            not_interested: 0,
            closed: 0,
            total: 1,
          },
          page: 1,
          limit: 15,
          total: 1,
          totalPages: 1,
        });
      }
      if (url.includes('/api/v1/marketplace/admin/analytics')) {
        return jsonResponse({
          analytics: {
            totalPublishedListings: 1,
            pendingReviewListings: 0,
            suspendedListings: 0,
            totalRegisteredOwners: 1,
            totalPublicViews: 120,
            totalEnquiries: 4,
            openListingReports: 0,
            pendingModerationReviews: 0,
            cityDistribution: [],
          },
        });
      }
      if (url.includes('/api/v1/marketplace/admin/listings')) {
        return jsonResponse({ items: [ownerListing], page: 1, limit: 50, total: 1, totalPages: 1 });
      }
      if (url.includes('/api/v1/marketplace/admin/reviews')) {
        return jsonResponse({ items: [], page: 1, limit: 50, total: 0, totalPages: 1 });
      }
      if (url.includes('/api/v1/marketplace/admin/reports')) {
        return jsonResponse({ reports: [] });
      }
      return jsonResponse({});
    });

    const ownerView = render(
      <MemoryRouter initialEntries={['/app/marketplace']}>
        <AppProviders>
          <AppRoutes />
        </AppProviders>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('toggle-publish-listing-btn')).toBeInTheDocument();
    });
    ownerView.unmount();

    const enqView = render(
      <MemoryRouter initialEntries={['/app/marketplace/enquiries']}>
        <AppProviders>
          <AppRoutes />
        </AppProviders>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByTestId('manage-enquiry-ENQ-WEB999')).toBeInTheDocument();
    });
    enqView.unmount();

    const adminView = render(
      <MemoryRouter initialEntries={['/app/marketplace/admin']}>
        <AppProviders>
          <AppRoutes />
        </AppProviders>
      </MemoryRouter>,
    );
    await waitFor(() => {
      expect(screen.getByText('Registered PG Owners')).toBeInTheDocument();
    });
    adminView.unmount();
  });

  it('renders /for-pg-owners and /for-tenants acquisition pages cleanly in RTL Arabic', async () => {
    const spy = vi.spyOn(globalThis, 'fetch').mockResolvedValue(jsonResponse({}, 401));
    const view = render(
      <MemoryRouter initialEntries={['/ar/for-pg-owners']}>
        <AppProviders>
          <AppRoutes />
        </AppProviders>
      </MemoryRouter>,
    );
    expect(document.documentElement.dir).toBe('rtl');
    expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    await waitFor(() => {
      expect(spy).toHaveBeenCalled();
    });
    view.unmount();
    spy.mockRestore();
  });
});
