-- =============================================================================
-- Migration: 0073_phase12_rbac_permissions.sql
-- Purpose:   Seed 4 granular Phase 12 Business Intelligence module-level RBAC
--            permissions alongside existing reports.view & reports.export.
-- Rollback:  DELETE FROM public.permissions WHERE permission_key IN (
--              'reports.financial.view', 'reports.occupancy.view',
--              'reports.tenants.view', 'reports.staff.view'
--            );
-- =============================================================================

BEGIN;

INSERT INTO public.permissions (permission_key, module, description)
VALUES
  ('reports.financial.view', 'reports', 'View revenue, payment, expense and P&L analytics reports'),
  ('reports.occupancy.view', 'reports', 'View room, bed and property occupancy analytics reports'),
  ('reports.tenants.view',   'reports', 'View tenant directory, check-in/out and balance BI reports'),
  ('reports.staff.view',     'reports', 'View staff attendance, leave and distribution BI reports')
ON CONFLICT (permission_key) DO UPDATE SET
  module      = EXCLUDED.module,
  description = EXCLUDED.description;

WITH phase12_role_perm(role_name, perm_key) AS (
  SELECT r.name, p.permission_key
  FROM public.roles r
  CROSS JOIN public.permissions p
  WHERE r.is_system_role = true
    AND r.name IN ('SUPER_ADMIN', 'BUSINESS_OWNER', 'PROPERTY_MANAGER')
    AND p.permission_key IN (
      'reports.view',
      'reports.export',
      'reports.financial.view',
      'reports.occupancy.view',
      'reports.tenants.view',
      'reports.staff.view'
    )

  UNION ALL
  SELECT 'ACCOUNTANT', perm_key FROM (VALUES
    ('reports.view'),
    ('reports.export'),
    ('reports.financial.view'),
    ('reports.tenants.view'),
    ('reports.staff.view')
  ) AS acc(perm_key)

  UNION ALL
  SELECT 'WARDEN', perm_key FROM (VALUES
    ('reports.view'),
    ('reports.occupancy.view'),
    ('reports.tenants.view'),
    ('reports.staff.view')
  ) AS war(perm_key)

  UNION ALL
  SELECT 'RECEPTIONIST', perm_key FROM (VALUES
    ('reports.view'),
    ('reports.occupancy.view'),
    ('reports.tenants.view')
  ) AS rec(perm_key)
)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM phase12_role_perm rp
JOIN public.roles r ON r.name = rp.role_name AND r.is_system_role = true
JOIN public.permissions p ON p.permission_key = rp.perm_key
ON CONFLICT (role_id, permission_id) DO NOTHING;

COMMIT;
