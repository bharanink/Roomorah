-- =============================================================================
-- Migration: 0049_payment_reconciliation_records.sql
-- Purpose:   Create payment_reconciliation_records for gateway, UPI, bank,
--            unmatched, duplicate, and manual transaction reconciliation.
-- Rollback:  DROP TABLE IF EXISTS public.payment_reconciliation_records;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.payment_reconciliation_records (
  id                    UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id       UUID           NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  payment_id            UUID,
  match_source          VARCHAR(32)    NOT NULL,
  external_reference    VARCHAR(160)   NOT NULL,
  matched_amount        NUMERIC(12,2)  NOT NULL,
  discrepancy_amount    NUMERIC(12,2)  NOT NULL DEFAULT 0.00,
  reconciliation_status VARCHAR(24)    NOT NULL DEFAULT 'matched',
  notes                 TEXT,
  reconciled_by_user_id UUID           REFERENCES public.users(id) ON DELETE RESTRICT,
  reconciled_at         TIMESTAMPTZ    NOT NULL DEFAULT now(),
  created_at            TIMESTAMPTZ    NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CONSTRAINT prr_org_payment_fkey FOREIGN KEY (organization_id, payment_id)
    REFERENCES public.payments(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT prr_source_check CHECK (
    match_source IN ('razorpay_settlement', 'upi_utr', 'bank_statement', 'manual')
  ),
  CONSTRAINT prr_status_check CHECK (
    reconciliation_status IN ('matched', 'unmatched', 'duplicate', 'discrepancy', 'manual_resolved')
  )
);

DROP TRIGGER IF EXISTS trg_prr_updated_at ON public.payment_reconciliation_records;
CREATE TRIGGER trg_prr_updated_at
  BEFORE UPDATE ON public.payment_reconciliation_records
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

GRANT SELECT, INSERT, UPDATE ON public.payment_reconciliation_records TO roomorah_app;

ALTER TABLE public.payment_reconciliation_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_reconciliation_records FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS prr_tenant_isolation ON public.payment_reconciliation_records;
CREATE POLICY prr_tenant_isolation ON public.payment_reconciliation_records
  USING (organization_id = app.current_organization_id() OR app.is_auth_system_context())
  WITH CHECK (organization_id = app.current_organization_id() OR app.is_auth_system_context());

COMMIT;
