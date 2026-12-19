-- =============================================================================
-- Migration: 0076_phase16_user_languages_and_rbac.sql
-- Purpose:   1. Extend users.preferred_language CHECK constraint to 20 languages.
--            2. Add Complaints Management RBAC permissions and role grants.
-- Rollback:  DELETE FROM public.permissions WHERE permission_key IN (
--              'complaints.view', 'complaints.create', 'complaints.manage'
--            );
-- =============================================================================

BEGIN;

ALTER TABLE public.users
  DROP CONSTRAINT IF EXISTS users_language_check;

ALTER TABLE public.users
  ADD CONSTRAINT users_language_check CHECK (
    preferred_language IN (
      'en', 'ta', 'hi', 'te', 'kn',
      'ml', 'bn', 'mr', 'gu', 'pa',
      'ur', 'or', 'as', 'es', 'fr',
      'de', 'pt', 'ar', 'zh', 'ja'
    )
  );

INSERT INTO public.permissions (permission_key, module, description)
VALUES
  ('complaints.view', 'complaints', 'View PG complaints within permitted tenant or organization scope'),
  ('complaints.create', 'complaints', 'Submit new PG maintenance or service complaints and comments'),
  ('complaints.manage', 'complaints', 'Assign complaint priority, update status, and respond to tenants')
ON CONFLICT (permission_key) DO UPDATE SET
  module      = EXCLUDED.module,
  description = EXCLUDED.description;

-- Grant complaints.view & complaints.create to Tenants and operational roles
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.permission_key IN ('complaints.view', 'complaints.create')
WHERE r.is_system_role = true
  AND r.name IN (
    'SUPER_ADMIN',
    'BUSINESS_OWNER',
    'PROPERTY_MANAGER',
    'WARDEN',
    'RECEPTIONIST',
    'MAINTENANCE_STAFF',
    'TENANT'
  )
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Grant complaints.view to Accountants (read-only visibility)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.permission_key = 'complaints.view'
WHERE r.is_system_role = true
  AND r.name = 'ACCOUNTANT'
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Grant complaints.manage strictly to Owner and authorized PG management/maintenance staff
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.permission_key = 'complaints.manage'
WHERE r.is_system_role = true
  AND r.name IN (
    'SUPER_ADMIN',
    'BUSINESS_OWNER',
    'PROPERTY_MANAGER',
    'WARDEN',
    'RECEPTIONIST',
    'MAINTENANCE_STAFF'
  )
ON CONFLICT (role_id, permission_id) DO NOTHING;

COMMIT;
