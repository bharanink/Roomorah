-- =============================================================================
-- Migration: 0058_recurring_expenses_and_jobs.sql
-- Purpose:   Create recurring_expenses and accounting_job_logs tables with
--            idempotency keys and forced RLS.
-- Rollback:  DROP TABLE IF EXISTS public.accounting_job_logs;
--            DROP TABLE IF EXISTS public.recurring_expenses;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.recurring_expenses (
  id                   UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id      UUID           NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  property_id          UUID,
  category_id          UUID           NOT NULL REFERENCES public.expense_categories(id) ON DELETE RESTRICT,
  vendor_id            UUID,
  schedule_code        VARCHAR(40)    NOT NULL,
  title                VARCHAR(180)   NOT NULL,
  description          TEXT,
  expense_type         VARCHAR(24)    NOT NULL DEFAULT 'operating',
  frequency            VARCHAR(24)    NOT NULL DEFAULT 'monthly',
  custom_interval_days SMALLINT,
  expected_amount      NUMERIC(12,2)  NOT NULL,
  currency             CHAR(3)        NOT NULL DEFAULT 'INR',
  start_date           DATE           NOT NULL,
  end_date             DATE,
  next_execution_date  DATE           NOT NULL,
  auto_approve         BOOLEAN        NOT NULL DEFAULT false,
  is_active            BOOLEAN        NOT NULL DEFAULT true,
  last_executed_at     TIMESTAMPTZ,
  created_by_user_id   UUID           REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at           TIMESTAMPTZ    NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CONSTRAINT rexp_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT rexp_org_code_key UNIQUE (organization_id, schedule_code),
  CONSTRAINT rexp_org_prop_fkey FOREIGN KEY (organization_id, property_id)
    REFERENCES public.properties(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT rexp_org_vendor_fkey FOREIGN KEY (organization_id, vendor_id)
    REFERENCES public.vendors(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT rexp_type_check CHECK (
    expense_type IN ('operating', 'utility', 'maintenance', 'salary', 'asset')
  ),
  CONSTRAINT rexp_freq_check CHECK (
    frequency IN ('daily', 'weekly', 'monthly', 'quarterly', 'yearly', 'custom')
  ),
  CONSTRAINT rexp_amount_positive CHECK (expected_amount > 0),
  CONSTRAINT rexp_custom_days_check CHECK (
    frequency <> 'custom' OR (custom_interval_days IS NOT NULL AND custom_interval_days >= 1)
  )
);

CREATE TABLE IF NOT EXISTS public.accounting_job_logs (
  id                UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id   UUID          NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  job_type          VARCHAR(40)   NOT NULL,
  run_key           VARCHAR(120)  NOT NULL,
  status            VARCHAR(24)   NOT NULL DEFAULT 'running',
  items_processed   INTEGER       NOT NULL DEFAULT 0,
  items_created     INTEGER       NOT NULL DEFAULT 0,
  items_skipped     INTEGER       NOT NULL DEFAULT 0,
  error_summary     TEXT,
  details           JSONB         NOT NULL DEFAULT '{}'::jsonb,
  started_at        TIMESTAMPTZ   NOT NULL DEFAULT now(),
  completed_at      TIMESTAMPTZ,
  created_at        TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT ajl_org_run_key UNIQUE (organization_id, job_type, run_key),
  CONSTRAINT ajl_type_check CHECK (
    job_type IN (
      'recurring_expenses',
      'upcoming_expense_reminders',
      'overdue_expense_reminders',
      'approval_notifications',
      'scheduled_report'
    )
  ),
  CONSTRAINT ajl_status_check CHECK (status IN ('running', 'completed', 'failed'))
);

DROP TRIGGER IF EXISTS trg_recurring_expenses_updated_at ON public.recurring_expenses;
CREATE TRIGGER trg_recurring_expenses_updated_at
  BEFORE UPDATE ON public.recurring_expenses
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

ALTER TABLE public.recurring_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recurring_expenses FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS recurring_expenses_tenant_isolation ON public.recurring_expenses;
CREATE POLICY recurring_expenses_tenant_isolation ON public.recurring_expenses
  USING (app.is_auth_system_context() OR organization_id = app.current_organization_id())
  WITH CHECK (app.is_auth_system_context() OR organization_id = app.current_organization_id());

ALTER TABLE public.accounting_job_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.accounting_job_logs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS accounting_job_logs_tenant_isolation ON public.accounting_job_logs;
CREATE POLICY accounting_job_logs_tenant_isolation ON public.accounting_job_logs
  USING (app.is_auth_system_context() OR organization_id = app.current_organization_id())
  WITH CHECK (app.is_auth_system_context() OR organization_id = app.current_organization_id());

GRANT SELECT, INSERT, UPDATE ON TABLE public.recurring_expenses TO roomorah_app;
GRANT SELECT, INSERT, UPDATE ON TABLE public.accounting_job_logs TO roomorah_app;

COMMIT;
