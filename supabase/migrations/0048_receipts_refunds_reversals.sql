-- =============================================================================
-- Migration: 0048_receipts_refunds_reversals.sql
-- Purpose:   Create immutable payment_receipts, payment_refunds, and
--            payment_reversals preserving audit trails and preventing over-refunds.
-- Rollback:  DROP TABLE IF EXISTS public.payment_reversals;
--            DROP TABLE IF EXISTS public.payment_refunds;
--            DROP TABLE IF EXISTS public.payment_receipts;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.payment_receipts (
  id                         UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id            UUID           NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  payment_id                 UUID           NOT NULL,
  invoice_id                 UUID           NOT NULL,
  tenant_id                  UUID           NOT NULL,
  receipt_number             VARCHAR(40)    NOT NULL,
  organization_name_snapshot VARCHAR(160)   NOT NULL,
  property_details_snapshot  TEXT           NOT NULL,
  tenant_name_snapshot       VARCHAR(160)   NOT NULL,
  tenant_code_snapshot       VARCHAR(32)    NOT NULL,
  invoice_number_snapshot    VARCHAR(40)    NOT NULL,
  payment_method             VARCHAR(32)    NOT NULL,
  transaction_reference      VARCHAR(160),
  payment_date               TIMESTAMPTZ    NOT NULL,
  amount_received            NUMERIC(12,2)  NOT NULL,
  previous_outstanding       NUMERIC(12,2)  NOT NULL,
  remaining_balance          NUMERIC(12,2)  NOT NULL,
  received_by_name           VARCHAR(160),
  payment_status_snapshot    VARCHAR(24)    NOT NULL,
  is_correction              BOOLEAN        NOT NULL DEFAULT false,
  superseded_by_receipt_id   UUID,
  created_at                 TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CONSTRAINT pr_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT pr_org_number_key UNIQUE (organization_id, receipt_number),
  CONSTRAINT pr_org_payment_fkey FOREIGN KEY (organization_id, payment_id)
    REFERENCES public.payments(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT pr_org_invoice_fkey FOREIGN KEY (organization_id, invoice_id)
    REFERENCES public.invoices(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT pr_org_tenant_fkey FOREIGN KEY (organization_id, tenant_id)
    REFERENCES public.tenants(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT pr_superseded_fkey FOREIGN KEY (superseded_by_receipt_id)
    REFERENCES public.payment_receipts(id) ON DELETE RESTRICT
);

-- Prevent duplicate active receipt per payment unless explicitly superseded by correction
CREATE UNIQUE INDEX IF NOT EXISTS idx_pr_org_payment_active_unique
  ON public.payment_receipts (organization_id, payment_id)
  WHERE superseded_by_receipt_id IS NULL AND is_correction = false;

CREATE TABLE IF NOT EXISTS public.payment_refunds (
  id                   UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id      UUID           NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  payment_id           UUID           NOT NULL,
  invoice_id           UUID           NOT NULL,
  tenant_id            UUID           NOT NULL,
  refund_number        VARCHAR(40)    NOT NULL,
  refund_type          VARCHAR(16)    NOT NULL,
  refund_channel       VARCHAR(32)    NOT NULL,
  amount               NUMERIC(12,2)  NOT NULL,
  reason               TEXT           NOT NULL,
  refund_reference     VARCHAR(160),
  gateway_refund_id    VARCHAR(120),
  refund_date          TIMESTAMPTZ    NOT NULL DEFAULT now(),
  status               VARCHAR(24)    NOT NULL DEFAULT 'completed',
  approved_by_user_id  UUID           NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at           TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CONSTRAINT pref_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT pref_org_number_key UNIQUE (organization_id, refund_number),
  CONSTRAINT pref_org_payment_fkey FOREIGN KEY (organization_id, payment_id)
    REFERENCES public.payments(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT pref_org_invoice_fkey FOREIGN KEY (organization_id, invoice_id)
    REFERENCES public.invoices(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT pref_org_tenant_fkey FOREIGN KEY (organization_id, tenant_id)
    REFERENCES public.tenants(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT pref_type_check CHECK (refund_type IN ('full', 'partial')),
  CONSTRAINT pref_channel_check CHECK (
    refund_channel IN ('gateway_razorpay', 'offline_cash', 'offline_bank', 'offline_upi')
  ),
  CONSTRAINT pref_status_check CHECK (status IN ('pending', 'completed', 'failed')),
  CONSTRAINT pref_amount_positive CHECK (amount > 0)
);

CREATE TABLE IF NOT EXISTS public.payment_reversals (
  id                   UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id      UUID         NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  payment_id           UUID         NOT NULL,
  invoice_id           UUID         NOT NULL,
  tenant_id            UUID         NOT NULL,
  reversal_reference   VARCHAR(80)  NOT NULL,
  reason               TEXT         NOT NULL,
  reversed_by_user_id  UUID         NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  reversed_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  created_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT prev_org_payment_unique UNIQUE (organization_id, payment_id),
  CONSTRAINT prev_org_payment_fkey FOREIGN KEY (organization_id, payment_id)
    REFERENCES public.payments(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT prev_org_invoice_fkey FOREIGN KEY (organization_id, invoice_id)
    REFERENCES public.invoices(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT prev_org_tenant_fkey FOREIGN KEY (organization_id, tenant_id)
    REFERENCES public.tenants(organization_id, id) ON DELETE RESTRICT
);

GRANT SELECT, INSERT, UPDATE ON public.payment_receipts TO roomorah_app;
GRANT SELECT, INSERT ON public.payment_refunds TO roomorah_app;
GRANT SELECT, INSERT ON public.payment_reversals TO roomorah_app;

ALTER TABLE public.payment_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_receipts FORCE ROW LEVEL SECURITY;
ALTER TABLE public.payment_refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_refunds FORCE ROW LEVEL SECURITY;
ALTER TABLE public.payment_reversals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_reversals FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS pr_tenant_isolation ON public.payment_receipts;
CREATE POLICY pr_tenant_isolation ON public.payment_receipts
  USING (organization_id = app.current_organization_id() OR app.is_auth_system_context())
  WITH CHECK (organization_id = app.current_organization_id() OR app.is_auth_system_context());

DROP POLICY IF EXISTS pref_tenant_isolation ON public.payment_refunds;
CREATE POLICY pref_tenant_isolation ON public.payment_refunds
  USING (organization_id = app.current_organization_id() OR app.is_auth_system_context())
  WITH CHECK (organization_id = app.current_organization_id() OR app.is_auth_system_context());

DROP POLICY IF EXISTS prev_tenant_isolation ON public.payment_reversals;
CREATE POLICY prev_tenant_isolation ON public.payment_reversals
  USING (organization_id = app.current_organization_id() OR app.is_auth_system_context())
  WITH CHECK (organization_id = app.current_organization_id() OR app.is_auth_system_context());

COMMIT;
