-- =============================================================================
-- Migration: 0064_draft_expense_audit_unlink.sql
-- Purpose:   Allow detaching immutable expense_audit_history rows from deleted
--            zero-payment draft expenses (setting expense_id = NULL while keeping
--            entity_id and full immutable audit state intact) without granting
--            DELETE on expense_audit_history.
-- Rollback:  REVOKE UPDATE (expense_id) ON TABLE public.expense_audit_history FROM roomorah_app;
-- =============================================================================

BEGIN;

COMMENT ON COLUMN public.expense_audit_history.expense_id IS
  'Nullable FK to expenses; set to NULL only when an unsubmitted zero-payment draft expense is deleted so entity_id and audit payload remain immutable.';

GRANT UPDATE (expense_id) ON TABLE public.expense_audit_history TO roomorah_app;

COMMIT;
