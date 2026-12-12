-- =============================================================================
-- Migration: 0029_phase6_rbac_permissions.sql
-- Purpose:   Seed Phase 6 granular RBAC permissions for Tenant registration,
--            updates, status governance, private documents, notes, and exports.
-- Rollback:  DELETE FROM public.permissions WHERE permission_key IN (
--              'tenants.create', 'tenants.update', 'tenants.archive',
--              'tenants.status.update', 'tenants.documents.view',
--              'tenants.documents.manage', 'tenants.notes.manage', 'tenants.export'
--            );
-- =============================================================================

BEGIN;

INSERT INTO public.permissions (permission_key, module, description)
VALUES
  ('tenants.create',           'tenants', 'Register new PG tenants and contacts'),
  ('tenants.update',           'tenants', 'Update PG tenant personal, emergency, and guardian details'),
  ('tenants.archive',          'tenants', 'Archive inactive tenant records'),
  ('tenants.status.update',    'tenants', 'Change tenant operational status including blacklisting'),
  ('tenants.documents.view',   'tenants', 'View and download private tenant identity documents'),
  ('tenants.documents.manage', 'tenants', 'Upload, verify, replace, and archive tenant documents'),
  ('tenants.notes.manage',     'tenants', 'Create, edit, and delete private staff notes on tenants'),
  ('tenants.export',           'tenants', 'Export filtered tenant directories to CSV and PDF')
ON CONFLICT (permission_key) DO UPDATE SET
  module      = EXCLUDED.module,
  description = EXCLUDED.description;

WITH phase6_role_perm(role_name, perm_key) AS (
  SELECT r.name, p.permission_key
  FROM public.roles r
  CROSS JOIN public.permissions p
  WHERE r.is_system_role = true
    AND r.name IN ('SUPER_ADMIN', 'BUSINESS_OWNER', 'PROPERTY_MANAGER')
    AND p.permission_key IN (
      'tenants.create', 'tenants.update', 'tenants.archive',
      'tenants.status.update', 'tenants.documents.view',
      'tenants.documents.manage', 'tenants.notes.manage', 'tenants.export'
    )

  UNION ALL
  SELECT 'WARDEN', perm_key FROM (VALUES
    ('tenants.create'), ('tenants.update'), ('tenants.status.update'),
    ('tenants.documents.view'), ('tenants.documents.manage'), ('tenants.notes.manage')
  ) AS war(perm_key)

  UNION ALL
  SELECT 'RECEPTIONIST', perm_key FROM (VALUES
    ('tenants.create'), ('tenants.update'),
    ('tenants.documents.view'), ('tenants.documents.manage'), ('tenants.notes.manage')
  ) AS rec(perm_key)

  UNION ALL
  SELECT 'ACCOUNTANT', perm_key FROM (VALUES
    ('tenants.export')
  ) AS acc(perm_key)
)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM phase6_role_perm m
JOIN public.roles r ON r.name = m.role_name AND r.is_system_role = true
JOIN public.permissions p ON p.permission_key = m.perm_key
ON CONFLICT (role_id, permission_id) DO NOTHING;

COMMIT;
