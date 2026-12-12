-- =============================================================================
-- Migration: 0052_phase9_rbac_permissions.sql
-- Purpose:   Seed Phase 9 payment tracking, collection, refund, reversal,
--            reconciliation, receipt, report, and reminder permissions cleanly.
-- Rollback:  DELETE FROM public.permissions WHERE permission_key IN (
--              'payments.collect', 'payments.record_offline', 'payments.reverse',
--              'payments.refund', 'payments.reconcile', 'payments.receipts.view',
--              'payments.reports.view', 'payments.reports.export',
--              'payment_reminders.manage'
--            );
-- =============================================================================

BEGIN;

INSERT INTO public.permissions (permission_key, module, description)
VALUES
  ('payments.collect',          'payments', 'Collect online and invoice payments cleanly'),
  ('payments.record_offline',   'payments', 'Record cash, UPI, bank transfer, NEFT, RTGS, IMPS, and cheque collections'),
  ('payments.reverse',          'payments', 'Reverse recorded financial payments through controlled audit entries'),
  ('payments.refund',           'payments', 'Process full or partial refunds and update tenant ledgers'),
  ('payments.reconcile',        'payments', 'Match gateway, UPI, and bank references and resolve unmatched payments'),
  ('payments.receipts.view',    'payments', 'View and download PDF payment receipts'),
  ('payments.reports.view',     'payments', 'View payment collection dashboards and method/property summaries'),
  ('payments.reports.export',   'payments', 'Export payment collection and reconciliation reports'),
  ('payment_reminders.manage',  'payments', 'Configure due-date reminders, channels, opt-outs, and dispatch notifications')
ON CONFLICT (permission_key) DO UPDATE SET
  module      = EXCLUDED.module,
  description = EXCLUDED.description;

WITH phase9_role_perm(role_name, perm_key) AS (
  SELECT r.name, p.permission_key
  FROM public.roles r
  CROSS JOIN public.permissions p
  WHERE r.is_system_role = true
    AND r.name IN ('SUPER_ADMIN', 'BUSINESS_OWNER', 'PROPERTY_MANAGER')
    AND p.permission_key IN (
      'payments.view', 'payments.manage', 'payments.collect',
      'payments.record_offline', 'payments.reverse', 'payments.refund',
      'payments.reconcile', 'payments.receipts.view', 'payments.reports.view',
      'payments.reports.export', 'payment_reminders.manage'
    )

  UNION ALL
  SELECT 'ACCOUNTANT', perm_key FROM (VALUES
    ('payments.view'),
    ('payments.manage'),
    ('payments.collect'),
    ('payments.record_offline'),
    ('payments.reverse'),
    ('payments.refund'),
    ('payments.reconcile'),
    ('payments.receipts.view'),
    ('payments.reports.view'),
    ('payments.reports.export'),
    ('payment_reminders.manage')
  ) AS acc(perm_key)

  UNION ALL
  SELECT 'RECEPTIONIST', perm_key FROM (VALUES
    ('payments.view'),
    ('payments.collect'),
    ('payments.record_offline'),
    ('payments.receipts.view')
  ) AS rec(perm_key)
)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM phase9_role_perm m
JOIN public.roles r ON r.name = m.role_name AND r.is_system_role = true
JOIN public.permissions p ON p.permission_key = m.perm_key
ON CONFLICT (role_id, permission_id) DO NOTHING;

COMMIT;
