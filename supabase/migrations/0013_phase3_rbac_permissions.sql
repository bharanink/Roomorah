-- =============================================================================
-- Migration: 0013_phase3_rbac_permissions.sql
-- Purpose:   Add Phase 3 RBAC permission keys for business profile, property
--            deactivation, property settings, financial defaults, and onboarding.
-- Rollback:  DELETE FROM public.permissions WHERE permission_key IN (
--              'business_profile.view', 'business_profile.manage',
--              'properties.deactivate', 'property_settings.view',
--              'property_settings.manage', 'organization_preferences.view',
--              'organization_preferences.manage', 'onboarding.view', 'onboarding.manage'
--            );
-- =============================================================================

BEGIN;

INSERT INTO public.permissions (permission_key, module, description)
VALUES
  ('business_profile.view',           'business_profile',         'View organization business profile and logo'),
  ('business_profile.manage',         'business_profile',         'Create, update, and manage organization business profile and logo'),
  ('properties.deactivate',           'properties',               'Activate, deactivate, or mark PG properties under maintenance'),
  ('property_settings.view',          'property_settings',        'View PG property operational policies and amenities'),
  ('property_settings.manage',        'property_settings',        'Configure PG property operational policies and amenities'),
  ('organization_preferences.view',   'organization_preferences', 'View organization financial and billing defaults'),
  ('organization_preferences.manage', 'organization_preferences', 'Configure organization financial and billing defaults'),
  ('onboarding.view',                 'onboarding',               'View organization onboarding progress'),
  ('onboarding.manage',               'onboarding',               'Update and complete organization onboarding')
ON CONFLICT (permission_key) DO UPDATE SET
  module      = EXCLUDED.module,
  description = EXCLUDED.description;

WITH phase3_role_perm(role_name, perm_key) AS (
  -- SUPER_ADMIN & BUSINESS_OWNER receive all Phase 3 permissions
  SELECT r.name, p.permission_key
  FROM public.roles r
  CROSS JOIN public.permissions p
  WHERE r.is_system_role = true
    AND r.name IN ('SUPER_ADMIN', 'BUSINESS_OWNER')
    AND p.permission_key IN (
      'business_profile.view', 'business_profile.manage',
      'properties.deactivate',
      'property_settings.view', 'property_settings.manage',
      'organization_preferences.view', 'organization_preferences.manage',
      'onboarding.view', 'onboarding.manage'
    )

  UNION ALL
  -- PROPERTY_MANAGER: operational profile/property/settings view & manage, financial defaults view-only
  SELECT 'PROPERTY_MANAGER', perm_key FROM (VALUES
    ('business_profile.view'),
    ('properties.deactivate'),
    ('property_settings.view'),
    ('property_settings.manage'),
    ('organization_preferences.view'),
    ('onboarding.view')
  ) AS pm(perm_key)

  UNION ALL
  -- ACCOUNTANT: view business profile & financial defaults (cannot edit org-level defaults)
  SELECT 'ACCOUNTANT', perm_key FROM (VALUES
    ('business_profile.view'),
    ('organization_preferences.view')
  ) AS acc(perm_key)

  UNION ALL
  -- WARDEN & RECEPTIONIST: view operational property settings only
  SELECT 'WARDEN', perm_key FROM (VALUES
    ('business_profile.view'),
    ('property_settings.view')
  ) AS war(perm_key)

  UNION ALL
  SELECT 'RECEPTIONIST', perm_key FROM (VALUES
    ('business_profile.view'),
    ('property_settings.view')
  ) AS rec(perm_key)

  UNION ALL
  SELECT 'MAINTENANCE_STAFF', perm_key FROM (VALUES
    ('property_settings.view')
  ) AS mnt(perm_key)
)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM phase3_role_perm m
JOIN public.roles r ON r.name = m.role_name AND r.is_system_role = true
JOIN public.permissions p ON p.permission_key = m.perm_key
ON CONFLICT (role_id, permission_id) DO NOTHING;

COMMIT;
