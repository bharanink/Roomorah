-- =============================================================================
-- Migration: 0043_ledger_and_generation_logs.sql
-- Purpose:   Create tenant_billing_ledger (reconciled summary per tenant) and
--            invoice_generation_logs (job execution history & retry tracking)
--            with forced PostgreSQL RLS.
-- Rollback:  DROP TABLE IF EXISTS public.invoice_generation_logs;
--            DROP TABLE IF EXISTS public.tenant_billing_ledger;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.tenant_billing_ledger (
  id                       UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id          UUID           NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  tenant_id                UUID           NOT NULL,
  currency                 CHAR(3)        NOT NULL DEFAULT 'INR',
  total_invoices           INTEGER        NOT NULL DEFAULT 0,
  paid_invoices            INTEGER        NOT NULL DEFAULT 0,
  unpaid_invoices          INTEGER        NOT NULL DEFAULT 0,
  partially_paid_invoices  INTEGER        NOT NULL DEFAULT 0,
  overdue_invoices         INTEGER        NOT NULL DEFAULT 0,
  total_billed             NUMERIC(12,2)  NOT NULL DEFAULT 0.00,
  total_credits            NUMERIC(12,2)  NOT NULL DEFAULT 0.00,
  total_late_fees          NUMERIC(12,2)  NOT NULL DEFAULT 0.00,
  total_paid               NUMERIC(12,2)  NOT NULL DEFAULT 0.00,
  outstanding_amount       NUMERIC(12,2)  NOT NULL DEFAULT 0.00,
  last_invoice_at          TIMESTAMPTZ,
  created_at               TIMESTAMPTZ    NOT NULL DEFAULT now(),
  updated_at               TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CONSTRAINT tbl_org_tenant_unique UNIQUE (organization_id, tenant_id),
  CONSTRAINT tbl_org_tenant_fkey FOREIGN KEY (organization_id, tenant_id)
    REFERENCES public.tenants(organization_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS public.invoice_generation_logs (
  id                   UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id      UUID         NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  property_id          UUID,
  job_type             VARCHAR(32)  NOT NULL,
  billing_period_key   VARCHAR(32)  NOT NULL,
  idempotency_key      VARCHAR(160),
  status               VARCHAR(24)  NOT NULL DEFAULT 'running',
  invoices_created     INTEGER      NOT NULL DEFAULT 0,
  invoices_skipped     INTEGER      NOT NULL DEFAULT 0,
  failed_count         INTEGER      NOT NULL DEFAULT 0,
  error_summary        TEXT,
  details              JSONB        NOT NULL DEFAULT '{}'::jsonb,
  retry_of_log_id      UUID         REFERENCES public.invoice_generation_logs(id) ON DELETE RESTRICT,
  triggered_by_user_id UUID         REFERENCES public.users(id) ON DELETE RESTRICT,
  started_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
  completed_at         TIMESTAMPTZ,
  created_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT igl_org_prop_fkey FOREIGN KEY (organization_id, property_id)
    REFERENCES public.properties(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT igl_job_type_check CHECK (
    job_type IN ('manual', 'bulk', 'scheduled_monthly', 'scheduled_late_fee')
  ),
  CONSTRAINT igl_status_check CHECK (
    status IN ('running', 'completed', 'partial_failed', 'failed')
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_igl_org_idempotency_unique
  ON public.invoice_generation_logs (organization_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

DROP TRIGGER IF EXISTS trg_tbl_updated_at ON public.tenant_billing_ledger;
CREATE TRIGGER trg_tbl_updated_at
  BEFORE UPDATE ON public.tenant_billing_ledger
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

GRANT SELECT, INSERT, UPDATE ON public.tenant_billing_ledger TO roomorah_app;
GRANT SELECT, INSERT, UPDATE ON public.invoice_generation_logs TO roomorah_app;

ALTER TABLE public.tenant_billing_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_billing_ledger FORCE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_generation_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_generation_logs FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tbl_tenant_isolation ON public.tenant_billing_ledger;
CREATE POLICY tbl_tenant_isolation ON public.tenant_billing_ledger
  USING (organization_id = app.current_organization_id() OR app.is_auth_system_context())
  WITH CHECK (organization_id = app.current_organization_id() OR app.is_auth_system_context());

DROP POLICY IF EXISTS igl_tenant_isolation ON public.invoice_generation_logs;
CREATE POLICY igl_tenant_isolation ON public.invoice_generation_logs
  USING (organization_id = app.current_organization_id() OR app.is_auth_system_context())
  WITH CHECK (organization_id = app.current_organization_id() OR app.is_auth_system_context());

COMMIT;
