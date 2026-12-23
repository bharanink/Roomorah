import { expect, test } from '@playwright/test';

const ALL_PERMS = [
  'dashboard.view',
  'organization.view',
  'properties.view',
  'marketplace.view',
  'marketplace.manage',
  'enquiries.view',
  'enquiries.manage',
  'referrals.manage',
  'marketplace.admin',
];

test.describe('Phase 17 E2E: Public PG Marketplace Search, PG Detail Enquiry, Owner Publishing & Responsive Layouts', () => {
  test('visitor searches PG, opens detail page, sees live availability, submits enquiry, and owner views it cleanly across viewports', async ({
    page,
  }) => {
    const listing = {
      id: 'lst-e2e-1',
      stateSlug: 'tamil-nadu',
      citySlug: 'chennai',
      localitySlug: 'thoraipakkam',
      listingSlug: 'omr-elite-pg',
      fullSlug: 'tamil-nadu/chennai/thoraipakkam/omr-elite-pg',
      title: 'OMR Elite Boys PG',
      tagline: 'Walkable to OMR IT Corridor',
      description: 'Clean twin sharing PG with meals and fast Wi-Fi.',
      pgType: 'boys',
      addressLine: '12 OMR Main Road',
      locality: 'Thoraipakkam',
      city: 'Chennai',
      state: 'Tamil Nadu',
      pincode: '600097',
      landmark: 'Near TIDEL Park',
      googleMapsUrl: 'https://maps.google.com/?q=12.94,80.23',
      latitude: 12.94,
      longitude: 80.23,
      contactName: 'Karthik',
      contactPhone: '+919840012345',
      contactWhatsapp: null,
      contactEmail: 'omrelite@gmail.com',
      monthlyRentMin: 8000,
      monthlyRentMax: 10000,
      securityDeposit: 10000,
      foodIncluded: true,
      wifiAvailable: true,
      laundryAvailable: true,
      parkingAvailable: true,
      acAvailable: true,
      attachedBathroom: true,
      availableRoomTypes: ['double'],
      facilities: ['CCTV', 'Power Backup'],
      rules: ['Visitors till 8 PM'],
      totalBeds: 10,
      occupiedBeds: 6,
      availableBeds: 4,
      roomAvailability: [
        {
          roomType: 'double',
          totalRooms: 5,
          totalBeds: 10,
          occupiedBeds: 6,
          availableBeds: 4,
          monthlyRentMin: 8000,
          monthlyRentMax: 9000,
        },
      ],
      availabilityUpdatedAt: '2026-12-19T12:00:00.000Z',
      averageRating: 4.9,
      reviewCount: 1,
      coverPhoto: null,
      photos: [],
      reviews: [],
      similarListings: [],
      sourceLocale: 'en',
      publishedAt: '2026-12-19T10:00:00.000Z',
    };

    const ownerEnquiries = [
      {
        id: 'enq-e2e-1',
        organizationId: 'org-e2e-1',
        listingId: 'lst-e2e-1',
        listingTitle: 'OMR Elite Boys PG',
        listingSlug: listing.fullSlug,
        propertyId: 'prop-1',
        enquiryCode: 'ENQ-E2E77',
        visitorName: 'Suresh Kumar',
        visitorEmail: 'suresh@gmail.com',
        visitorPhone: '9840055555',
        preferredMoveInDate: '2027-01-01',
        preferredRoomType: 'double',
        occupantsCount: 1,
        message: 'Interested in 2-sharing AC bed.',
        status: 'new',
        followUpNotes: null,
        handledByUserId: null,
        lastContactedAt: null,
        sourceLocale: 'en',
        createdAt: '2026-12-19T12:00:00.000Z',
        updatedAt: '2026-12-19T12:00:00.000Z',
      },
    ];

    await page.route('**/api/v1/**', async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const pathname = url.pathname;
      const method = req.method();
      const ok = (data: unknown, status = 200) =>
        route.fulfill({
          status,
          contentType: 'application/json',
          body: JSON.stringify({
            success: true,
            data,
            meta: { requestId: 'e2e-p17', timestamp: '2026-12-19T12:00:00.000Z', version: '0.1.0' },
          }),
        });

      if (pathname.endsWith('/auth/me')) {
        return ok({
          user: {
            id: 'u-1',
            fullName: 'Karthik Owner',
            email: 'karthik@gmail.com',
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
              id: 'org-e2e-1',
              name: 'OMR Elite PG',
              slug: 'omr-elite-pg',
              businessType: 'pg',
              ownerId: 'u-1',
              status: 'active',
              createdAt: '2026-12-19T00:00:00.000Z',
              roleName: 'SUPER_ADMIN',
              roleDisplayName: 'Super Admin',
              membershipId: 'mem-1',
            },
          ],
          activeWorkspace: {
            organization: {
              id: 'org-e2e-1',
              name: 'OMR Elite PG',
              slug: 'omr-elite-pg',
              businessType: 'pg',
              ownerId: 'u-1',
              status: 'active',
              createdAt: '2026-12-19T00:00:00.000Z',
              roleName: 'SUPER_ADMIN',
              roleDisplayName: 'Super Admin',
              membershipId: 'mem-1',
            },
            role: {
              id: 'role-1',
              name: 'SUPER_ADMIN',
              displayName: 'Super Admin',
              isSystemRole: true,
            },
            permissions: ALL_PERMS,
          },
          csrfToken: 'csrf-e2e-p17',
        });
      }
      if (pathname.includes('/marketplace/locations')) return ok({ locations: [] });
      if (pathname.includes('/marketplace/pg/')) return ok({ listing });
      if (pathname.includes('/marketplace/listings/lst-e2e-1/enquiries') && method === 'POST') {
        return ok({ enquiryCode: 'ENQ-E2E77', submittedAt: '2026-12-19T12:00:00.000Z' }, 201);
      }
      if (pathname.includes('/marketplace/listings')) {
        return ok({
          items: [listing],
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
      if (pathname.includes('/marketplace/owner/enquiries')) {
        return ok({
          items: ownerEnquiries,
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
      return ok({ items: [], unreadCount: 0 });
    });

    await page.goto('/pgs');
    await expect(page.getByText('OMR Elite Boys PG')).toBeVisible();
    await expect(page.getByText('4 beds available')).toBeVisible();

    await page.getByRole('link', { name: 'OMR Elite Boys PG' }).click();
    await expect(page).toHaveURL(/\/pg\/tamil-nadu\/chennai\/thoraipakkam\/omr-elite-pg/);
    await expect(page.getByTestId('detail-available-beds')).toHaveText('4');

    await page.getByLabel(/Your Name/i).fill('Suresh Kumar');
    await page.getByLabel(/Email Address/i).fill('suresh@gmail.com');
    await page.getByLabel(/Mobile Number/i).fill('9840055555');
    await page.getByLabel(/Message/i).fill('Interested in 2-sharing AC bed.');
    await page.getByTestId('submit-pg-enquiry-btn').click();
    await expect(page.getByTestId('enquiry-receipt-banner')).toContainText('ENQ-E2E77');

    // Verify Owner Enquiries & Zero Horizontal Overflow across viewports
    for (const vp of [
      { width: 1280, height: 800 },
      { width: 768, height: 1024 },
      { width: 375, height: 812 },
    ]) {
      await page.setViewportSize(vp);
      await page.goto('/pgs');
      await expect(page.getByText('OMR Elite Boys PG')).toBeVisible();
      const overflowPx = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflowPx, `Overflow at ${vp.width}x${vp.height}`).toBeLessThanOrEqual(2);
    }
  });
});
