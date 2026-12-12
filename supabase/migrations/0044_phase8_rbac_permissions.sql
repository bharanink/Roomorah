-- =============================================================================
-- Migration: 0044_phase8_rbac_permissions.sql
-- Purpose:   Seed Phase 8 granular RBAC permissions for rent settings, invoice
--            generation, issuing, cancellation, adjustments, charges, utilities,
--            discounts, late fees, and billing reports.
-- Rollback:  DELETE FROM public.permissions WHERE permission_key IN (
--              'billing.view', 'billing.settings.manage', 'billing.generate',
--              'billing.invoice.issue', 'billing.invoice.cancel', 'billing.adjust',
--              'billing.charges.manage', 'billing.discounts.manage',
--              'billing.latefees.manage', 'billing.reports.export'
--            );
-- =============================================================================

BEGIN;

INSERT INTO public.permissions (permission_key, module, description)
VALUES
  ('billing.view',             'billing', 'View invoices, rent configuration, utility readings, and tenant ledgers'),
  ('billing.settings.manage',  'billing', 'Configure rent defaults, billing cycles, proration, tax, and discount caps'),
  ('billing.generate',         'billing', 'Generate manual, bulk, and scheduled monthly rent invoices'),
  ('billing.invoice.issue',    'billing', 'Issue draft invoices and freeze billing snapshots'),
  ('billing.invoice.cancel',   'billing', 'Cancel or void invoices with an audit reason'),
  ('billing.adjust',           'billing', 'Create credit notes and controlled invoice adjustments'),
  ('billing.charges.manage',   'billing', 'Add and manage additional charges and utility meter readings'),
  ('billing.discounts.manage', 'billing', 'Create and approve billing discounts'),
  ('billing.latefees.manage',  'billing', 'Configure late fee policies, apply overdue fees, and grant waivers'),
  ('billing.reports.export',   'billing', 'Access and export monthly billing and outstanding reports')
ON CONFLICT (permission_key) DO UPDATE SET
  module      = EXCLUDED.module,
  description = EXCLUDED.description;

WITH phase8_role_perm(role_name, perm_key) AS (
  SELECT r.name, p.permission_key
  FROM public.roles r
  CROSS JOIN public.permissions p
  WHERE r.is_system_role = true
    AND r.name IN ('SUPER_ADMIN', 'BUSINESS_OWNER', 'PROPERTY_MANAGER')
    AND p.permission_key IN (
      'billing.view', 'billing.settings.manage', 'billing.generate',
      'billing.invoice.issue', 'billing.invoice.cancel', 'billing.adjust',
      'billing.charges.manage', 'billing.discounts.manage',
      'billing.latefees.manage', 'billing.reports.export'
    )

  UNION ALL
  SELECT 'ACCOUNTANT', perm_key FROM (VALUES
    ('billing.view'),
    ('billing.generate'),
    ('billing.invoice.issue'),
    ('billing.adjust'),
    ('billing.charges.manage'),
    ('billing.discounts.manage'),
    ('billing.latefees.manage'),
    ('billing.reports.export')
  ) AS acc(perm_key)

  UNION ALL
  SELECT 'WARDEN', perm_key FROM (VALUES
    ('billing.view'),
    ('billing.charges.manage')
  ) AS war(perm_key)

  UNION ALL
  SELECT 'RECEPTIONIST', perm_key FROM (VALUES
    ('billing.view')
  ) AS rec(perm_key)
)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM phase8_role_perm m
JOIN public.roles r ON r.name = m.role_name AND r.is_system_role = true
JOIN public.permissions p ON p.permission_key = m.perm_key
ON CONFLICT (role_id, permission_id) DO NOTHING;

COMMIT;
