-- =============================================================================
-- Migration: 0062_phase10_indexes_and_constraints.sql
-- Purpose:   Create high-selectivity Phase 10 indexes for expenses, P&L,
--            cash flow date ranges, vendor tracking, and job monitoring.
-- Rollback:  DROP INDEX IF EXISTS idx_exp_org_status_date,
--              idx_exp_org_prop_date, idx_exp_org_vendor,
--              idx_ep_org_date, idx_rexp_org_next_active,
--              idx_mr_org_prop_status, idx_sse_org_period,
--              idx_oir_org_date, idx_eah_org_created;
-- =============================================================================

BEGIN;

CREATE INDEX IF NOT EXISTS idx_exp_org_status_date
  ON public.expenses (organization_id, status, expense_date DESC);

CREATE INDEX IF NOT EXISTS idx_exp_org_prop_date
  ON public.expenses (organization_id, property_id, expense_date DESC);

CREATE INDEX IF NOT EXISTS idx_exp_org_vendor
  ON public.expenses (organization_id, vendor_id, status);

CREATE INDEX IF NOT EXISTS idx_ep_org_date
  ON public.expense_payments (organization_id, status, payment_date DESC);

CREATE INDEX IF NOT EXISTS idx_rexp_org_next_active
  ON public.recurring_expenses (organization_id, is_active, next_execution_date);

CREATE INDEX IF NOT EXISTS idx_mr_org_prop_status
  ON public.maintenance_requests (organization_id, property_id, status, requested_date DESC);

CREATE INDEX IF NOT EXISTS idx_sse_org_period
  ON public.staff_salary_expenses (organization_id, salary_period_key, payment_status);

CREATE INDEX IF NOT EXISTS idx_oir_org_date
  ON public.other_income_records (organization_id, status, received_date DESC);

CREATE INDEX IF NOT EXISTS idx_eah_org_created
  ON public.expense_audit_history (organization_id, created_at DESC);

COMMIT;
