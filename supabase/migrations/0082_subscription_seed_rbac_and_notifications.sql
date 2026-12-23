-- =============================================================================
-- Migration: 0082_subscription_seed_rbac_and_notifications.sql
-- Purpose:   1. Add 'subscription' category to notifications check constraint.
--            2. Seed Phase 18 SaaS permissions and role mappings.
--            3. Seed default configurable Free, Starter, Professional, and
--               Enterprise plans + sample promotional coupon.
--            4. Backfill Free Plan subscriptions for any existing organizations.
-- Rollback:  DELETE FROM public.permissions WHERE permission_key IN (
--              'subscriptions.view', 'subscriptions.manage', 'subscriptions.admin'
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
      'enquiry',
      'subscription'
    )
  );

INSERT INTO public.permissions (permission_key, module, description)
VALUES
  ('subscriptions.view', 'subscriptions', 'View organization subscription plan, resource usage, invoices, and transaction history'),
  ('subscriptions.manage', 'subscriptions', 'Upgrade, downgrade, renew, cancel subscription plans and initiate SaaS billing checkouts'),
  ('subscriptions.admin', 'subscriptions', 'Super Admin control over SaaS plans, coupons, manual extensions, revenue analytics, and refunds')
ON CONFLICT (permission_key) DO UPDATE SET
  module      = EXCLUDED.module,
  description = EXCLUDED.description;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.permission_key IN ('subscriptions.view', 'subscriptions.manage')
WHERE r.is_system_role = true
  AND r.name IN ('SUPER_ADMIN', 'BUSINESS_OWNER')
ON CONFLICT (role_id, permission_id) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.permission_key = 'subscriptions.view'
WHERE r.is_system_role = true
  AND r.name IN ('PROPERTY_MANAGER', 'ACCOUNTANT')
ON CONFLICT (role_id, permission_id) DO NOTHING;

INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.permission_key = 'subscriptions.admin'
WHERE r.is_system_role = true
  AND r.name = 'SUPER_ADMIN'
ON CONFLICT (role_id, permission_id) DO NOTHING;

INSERT INTO public.subscription_plans (
  code, name, tagline, description, billing_cycle_default,
  monthly_price_inr, yearly_price_inr, tax_rate_percent,
  max_properties, max_rooms, max_beds, max_tenants, max_staff_accounts,
  feature_flags, grace_period_days, trial_days, sort_order,
  is_default_free, is_active, is_public
)
VALUES
  (
    'free',
    'Free Plan',
    'Everything needed to run your first PG',
    'Built for single-PG owners starting out: 1 property, tenant directory, bed allocations, rent tracking, complaints, and core dashboard.',
    'monthly',
    0.00,
    0.00,
    0.00,
    1,
    25,
    75,
    75,
    2,
    '{"advancedReports":false,"paymentTracking":true,"expenseManagement":false,"emailNotifications":false,"automatedReminders":false,"prioritySupport":false,"advancedRoleManagement":false,"customConfig":false,"apiExports":true}'::jsonb,
    7,
    0,
    1,
    true,
    true,
    true
  ),
  (
    'starter',
    'Starter Plan',
    'Growing PG operators with multiple buildings',
    'Manage multiple PGs with full payment gateway collection, expense tracking, email notifications, and standard GST/profit reports.',
    'monthly',
    499.00,
    4990.00,
    18.00,
    3,
    100,
    300,
    300,
    10,
    '{"advancedReports":true,"paymentTracking":true,"expenseManagement":true,"emailNotifications":true,"automatedReminders":false,"prioritySupport":false,"advancedRoleManagement":false,"customConfig":false,"apiExports":true}'::jsonb,
    7,
    0,
    2,
    false,
    true,
    true
  ),
  (
    'professional',
    'Professional Plan',
    'Automated billing, reminders & multi-property BI',
    'Full PG operations suite with up to 10 properties, automated rent reminders, deep BI analytics, priority support, and 30 staff seats.',
    'monthly',
    1499.00,
    14990.00,
    18.00,
    10,
    500,
    1500,
    1500,
    30,
    '{"advancedReports":true,"paymentTracking":true,"expenseManagement":true,"emailNotifications":true,"automatedReminders":true,"prioritySupport":true,"advancedRoleManagement":true,"customConfig":false,"apiExports":true}'::jsonb,
    7,
    0,
    3,
    false,
    true,
    true
  ),
  (
    'enterprise',
    'Enterprise Plan',
    'Unlimited scale for co-living & hostel chains',
    'Unlimited PG properties, beds, tenants, and staff accounts with custom role controls, complete business intelligence, and dedicated assistance.',
    'monthly',
    3999.00,
    39990.00,
    18.00,
    NULL,
    NULL,
    NULL,
    NULL,
    NULL,
    '{"advancedReports":true,"paymentTracking":true,"expenseManagement":true,"emailNotifications":true,"automatedReminders":true,"prioritySupport":true,"advancedRoleManagement":true,"customConfig":true,"apiExports":true}'::jsonb,
    14,
    0,
    4,
    false,
    true,
    true
  )
ON CONFLICT (code) DO NOTHING;

INSERT INTO public.promotional_coupons (
  code, description, discount_type, discount_value, max_discount_inr, min_amount_inr,
  applicable_plan_codes, max_redemptions, is_active
)
VALUES
  (
    'WELCOME20',
    '20% launch discount on Starter, Professional, or Enterprise upgrades',
    'percentage',
    20.00,
    1000.00,
    100.00,
    ARRAY['starter', 'professional', 'enterprise'],
    500,
    true
  )
ON CONFLICT (code) DO NOTHING;

-- Backfill default Free Plan subscription for any existing organizations
INSERT INTO public.owner_subscriptions (organization_id, plan_id, billing_cycle, status, current_period_start)
SELECT o.id, p.id, 'monthly', 'active', NOW()
FROM public.organizations o
JOIN public.subscription_plans p ON p.is_default_free = true AND p.code = 'free'
WHERE NOT EXISTS (
  SELECT 1 FROM public.owner_subscriptions s WHERE s.organization_id = o.id
)
ON CONFLICT (organization_id) DO NOTHING;

INSERT INTO public.subscription_usage (organization_id)
SELECT o.id
FROM public.organizations o
WHERE NOT EXISTS (
  SELECT 1 FROM public.subscription_usage u WHERE u.organization_id = o.id
)
ON CONFLICT (organization_id) DO NOTHING;

COMMIT;
