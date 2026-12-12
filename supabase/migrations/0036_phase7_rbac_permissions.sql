-- =============================================================================
-- Migration: 0036_phase7_rbac_permissions.sql
-- Purpose:   Seed Phase 7 granular RBAC permissions for bed allocations,
--            reservations, check-ins, check-outs, transfers, and history.
-- Rollback:  DELETE FROM public.permissions WHERE permission_key IN (
--              'allocations.view', 'allocations.create', 'allocations.update',
--              'allocations.cancel', 'allocations.checkin', 'allocations.checkout',
--              'allocations.transfer', 'reservations.manage', 'allocations.history.view'
--            );
-- =============================================================================

BEGIN;

INSERT INTO public.permissions (permission_key, module, description)
VALUES
  ('allocations.view',         'allocations', 'View bed allocations, reservations, and availability calendar'),
  ('allocations.create',       'allocations', 'Create new bed allocations and assign beds to tenants'),
  ('allocations.update',       'allocations', 'Update allocation dates, pricing, and staff assignments'),
  ('allocations.cancel',       'allocations', 'Cancel pending or confirmed allocations and reservations'),
  ('allocations.checkin',      'allocations', 'Execute tenant check-in inspections and mark beds occupied'),
  ('allocations.checkout',     'allocations', 'Process tenant check-outs and room condition handovers'),
  ('allocations.transfer',     'allocations', 'Transfer active checked-in tenants across rooms or properties'),
  ('reservations.manage',      'allocations', 'Create, confirm, cancel, and convert future bed reservations'),
  ('allocations.history.view', 'allocations', 'View complete tenant allocation, check-in/out, and transfer history')
ON CONFLICT (permission_key) DO UPDATE SET
  module      = EXCLUDED.module,
  description = EXCLUDED.description;

WITH phase7_role_perm(role_name, perm_key) AS (
  SELECT r.name, p.permission_key
  FROM public.roles r
  CROSS JOIN public.permissions p
  WHERE r.is_system_role = true
    AND r.name IN ('SUPER_ADMIN', 'BUSINESS_OWNER', 'PROPERTY_MANAGER', 'WARDEN')
    AND p.permission_key IN (
      'allocations.view', 'allocations.create', 'allocations.update',
      'allocations.cancel', 'allocations.checkin', 'allocations.checkout',
      'allocations.transfer', 'reservations.manage', 'allocations.history.view'
    )

  UNION ALL
  SELECT 'RECEPTIONIST', perm_key FROM (VALUES
    ('allocations.view'),
    ('allocations.create'),
    ('allocations.checkin'),
    ('reservations.manage'),
    ('allocations.history.view')
  ) AS rec(perm_key)

  UNION ALL
  SELECT 'ACCOUNTANT', perm_key FROM (VALUES
    ('allocations.view'),
    ('allocations.history.view')
  ) AS acc(perm_key)
)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM phase7_role_perm m
JOIN public.roles r ON r.name = m.role_name AND r.is_system_role = true
JOIN public.permissions p ON p.permission_key = m.perm_key
ON CONFLICT (role_id, permission_id) DO NOTHING;

COMMIT;
