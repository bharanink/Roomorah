-- =============================================================================
-- Migration: 0061_phase10_rbac_permissions.sql
-- Purpose:   Seed Phase 10 expenses, vendor, maintenance, recurring schedules,
--            restricted salary records, and accounting report permissions cleanly.
-- Rollback:  DELETE FROM public.permissions WHERE permission_key IN (
--              'expenses.create', 'expenses.update', 'expenses.archive',
--              'expenses.approve', 'expenses.reject', 'expenses.mark_paid',
--              'expenses.categories.manage', 'vendors.manage',
--              'vendors.payment_details.view', 'recurring_expenses.manage',
--              'maintenance.manage', 'salary_expenses.view',
--              'salary_expenses.manage', 'accounting.reports.view',
--              'accounting.reports.export'
--            );
-- =============================================================================

BEGIN;

INSERT INTO public.permissions (permission_key, module, description)
VALUES
  ('expenses.create',              'expenses',   'Create draft and pending PG operational expenses'),
  ('expenses.update',              'expenses',   'Edit unfinalized expenses and manage attachments'),
  ('expenses.archive',             'expenses',   'Archive completed expenses or delete draft expenses'),
  ('expenses.approve',             'expenses',   'Approve submitted expenses subject to policy limits'),
  ('expenses.reject',              'expenses',   'Reject submitted expenses with audit reason'),
  ('expenses.mark_paid',           'expenses',   'Record full or partial expense settlements and reversals'),
  ('expenses.categories.manage',   'expenses',   'Configure custom expense categories, subcategories and rules'),
  ('vendors.manage',               'vendors',    'Create, update and archive PG suppliers and service vendors'),
  ('vendors.payment_details.view', 'vendors',    'View restricted vendor bank account and UPI settlement info'),
  ('recurring_expenses.manage',    'expenses',   'Manage recurring expense schedules and automation triggers'),
  ('maintenance.manage',           'maintenance','Log and track room/bed maintenance requests and repairs'),
  ('salary_expenses.view',         'accounting', 'View staff salary expense records (restricted access)'),
  ('salary_expenses.manage',       'accounting', 'Create and update staff salary expense records'),
  ('accounting.reports.view',      'accounting', 'View income, P&L, cash flow and property financial reports'),
  ('accounting.reports.export',    'accounting', 'Export accounting, expense, P&L and cash flow CSV/PDF reports')
ON CONFLICT (permission_key) DO UPDATE SET
  module      = EXCLUDED.module,
  description = EXCLUDED.description;

WITH phase10_role_perm(role_name, perm_key) AS (
  SELECT r.name, p.permission_key
  FROM public.roles r
  CROSS JOIN public.permissions p
  WHERE r.is_system_role = true
    AND r.name IN ('SUPER_ADMIN', 'BUSINESS_OWNER')
    AND p.permission_key IN (
      'expenses.view', 'expenses.manage', 'expenses.create', 'expenses.update',
      'expenses.archive', 'expenses.approve', 'expenses.reject', 'expenses.mark_paid',
      'expenses.categories.manage', 'vendors.manage', 'vendors.payment_details.view',
      'recurring_expenses.manage', 'maintenance.manage', 'salary_expenses.view',
      'salary_expenses.manage', 'accounting.reports.view', 'accounting.reports.export'
    )

  UNION ALL
  SELECT 'ACCOUNTANT', perm_key FROM (VALUES
    ('expenses.view'),
    ('expenses.manage'),
    ('expenses.create'),
    ('expenses.update'),
    ('expenses.archive'),
    ('expenses.approve'),
    ('expenses.reject'),
    ('expenses.mark_paid'),
    ('expenses.categories.manage'),
    ('vendors.manage'),
    ('vendors.payment_details.view'),
    ('recurring_expenses.manage'),
    ('maintenance.manage'),
    ('salary_expenses.view'),
    ('salary_expenses.manage'),
    ('accounting.reports.view'),
    ('accounting.reports.export')
  ) AS acc(perm_key)

  UNION ALL
  SELECT 'PROPERTY_MANAGER', perm_key FROM (VALUES
    ('expenses.view'),
    ('expenses.create'),
    ('expenses.update'),
    ('expenses.approve'),
    ('expenses.reject'),
    ('vendors.manage'),
    ('recurring_expenses.manage'),
    ('maintenance.manage'),
    ('accounting.reports.view')
  ) AS pm(perm_key)

  UNION ALL
  SELECT 'WARDEN', perm_key FROM (VALUES
    ('expenses.view'),
    ('expenses.create'),
    ('maintenance.manage')
  ) AS war(perm_key)

  UNION ALL
  SELECT 'MAINTENANCE_STAFF', perm_key FROM (VALUES
    ('maintenance.manage')
  ) AS ms(perm_key)
)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM phase10_role_perm m
JOIN public.roles r ON r.name = m.role_name AND r.is_system_role = true
JOIN public.permissions p ON p.permission_key = m.perm_key
ON CONFLICT (role_id, permission_id) DO NOTHING;

COMMIT;
