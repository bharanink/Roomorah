-- =============================================================================
-- Migration: 0079_marketplace_rbac_locations_and_notifications.sql
-- Purpose:   1. Add notification categories ('marketplace', 'enquiry').
--            2. Add Phase 17 Marketplace, Enquiry, Review, Referral & Admin RBAC.
--            3. Seed curated major Indian city/IT-hub/college SEO location metadata.
-- Rollback:  DELETE FROM public.permissions WHERE permission_key IN (
--              'marketplace.view', 'marketplace.manage', 'enquiries.view',
--              'enquiries.manage', 'reviews.create', 'referrals.manage',
--              'marketplace.admin'
--            );
-- =============================================================================

BEGIN;

ALTER TABLE public.notifications
  DROP CONSTRAINT IF EXISTS notifications_category_check;

ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_category_check CHECK (
    category IN (
      'onboarding',
      'business_profile',
      'property',
      'security',
      'rent',
      'payment',
      'expense',
      'staff',
      'booking',
      'complaint',
      'maintenance',
      'announcement',
      'marketplace',
      'enquiry'
    )
  );

INSERT INTO public.permissions (permission_key, module, description)
VALUES
  ('marketplace.view', 'marketplace', 'View PG marketplace listings and performance analytics'),
  ('marketplace.manage', 'marketplace', 'Create, edit, upload photos, and publish PG marketplace listings'),
  ('enquiries.view', 'marketplace', 'View tenant marketplace enquiries for own PG listings'),
  ('enquiries.manage', 'marketplace', 'Update enquiry statuses and add follow-up notes'),
  ('reviews.create', 'marketplace', 'Submit and edit verified tenant reviews for stayed PG properties'),
  ('referrals.manage', 'marketplace', 'Generate and track PG owner referral invitations'),
  ('marketplace.admin', 'marketplace', 'Approve, reject, suspend listings, moderate reviews, and manage marketplace hubs')
ON CONFLICT (permission_key) DO UPDATE SET
  module      = EXCLUDED.module,
  description = EXCLUDED.description;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.permission_key IN (
  'marketplace.view',
  'marketplace.manage',
  'enquiries.view',
  'enquiries.manage',
  'referrals.manage'
)
WHERE r.is_system_role = true
  AND r.name IN ('SUPER_ADMIN', 'BUSINESS_OWNER', 'PROPERTY_MANAGER')
ON CONFLICT (role_id, permission_id) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.permission_key IN ('marketplace.view', 'enquiries.view', 'enquiries.manage')
WHERE r.is_system_role = true
  AND r.name IN ('WARDEN', 'RECEPTIONIST')
ON CONFLICT (role_id, permission_id) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.permission_key = 'reviews.create'
WHERE r.is_system_role = true
  AND r.name = 'TENANT'
ON CONFLICT (role_id, permission_id) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.permission_key = 'marketplace.admin'
WHERE r.is_system_role = true
  AND r.name = 'SUPER_ADMIN'
ON CONFLICT (role_id, permission_id) DO NOTHING;

INSERT INTO public.marketplace_locations (
  state_name, state_slug, city_name, city_slug, locality_name, locality_slug,
  landmark_name, landmark_type, seo_title, seo_description, is_active
)
VALUES
  ('Tamil Nadu', 'tamil-nadu', 'Chennai', 'chennai', 'Thoraipakkam', 'thoraipakkam',
   'OMR IT Corridor', 'it_park',
   'PG in Thoraipakkam, Chennai Near OMR IT Corridor — Roomorah',
   'Discover verified Boys, Girls, and Co-living PG accommodations in Thoraipakkam and OMR Chennai with live bed availability.', true),
  ('Tamil Nadu', 'tamil-nadu', 'Chennai', 'chennai', 'Guindy', 'guindy',
   'Anna University & Guindy IT Park', 'college',
   'PG in Guindy, Chennai Near Colleges & IT Park — Roomorah',
   'Find student-friendly and working-professional PG homes in Guindy, Chennai with clear monthly rent and amenities.', true),
  ('Tamil Nadu', 'tamil-nadu', 'Coimbatore', 'coimbatore', 'Peelamedu', 'peelamedu',
   'TIDEL Park & PSG College', 'college',
   'PG in Peelamedu, Coimbatore — Roomorah',
   'Explore PG accommodations in Peelamedu, Coimbatore with Wi-Fi, food, and verified room availability.', true),
  ('Karnataka', 'karnataka', 'Bengaluru', 'bengaluru', 'Electronic City', 'electronic-city',
   'Infosys & Electronic City Phase 1', 'it_park',
   'PG in Electronic City, Bengaluru — Roomorah',
   'Compare Boys, Girls, and Co-living PG rooms in Electronic City, Bengaluru with real-time vacant bed counts.', true),
  ('Karnataka', 'karnataka', 'Bengaluru', 'bengaluru', 'Koramangala', 'koramangala',
   'Koramangala Startup Hub', 'hub',
   'PG in Koramangala, Bengaluru — Roomorah',
   'Browse PG accommodations in Koramangala, Bengaluru with transparent rent, security deposit, and facilities.', true)
ON CONFLICT (state_slug, city_slug, locality_slug, landmark_name) DO NOTHING;

COMMIT;
