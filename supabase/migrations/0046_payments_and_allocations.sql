-- =============================================================================
-- Migration: 0046_payments_and_allocations.sql
-- Purpose:   Create payments and payment_allocations tables supporting online,
--            offline, full, and partial PG rent collections with NUMERIC(12,2)
--            precision, duplicate transaction prevention, and forced RLS.
-- Rollback:  DROP TABLE IF EXISTS public.payment_allocations;
--            DROP TABLE IF EXISTS public.payments;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.payments (
  id                     UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id        UUID           NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  property_id            UUID           NOT NULL,
  tenant_id              UUID           NOT NULL,
  invoice_id             UUID           NOT NULL,
  payment_code           VARCHAR(40)    NOT NULL,
  idempotency_key        VARCHAR(160),
  payment_method         VARCHAR(32)    NOT NULL,
  custom_method_label    VARCHAR(80),
  currency               CHAR(3)        NOT NULL DEFAULT 'INR',
  amount                 NUMERIC(12,2)  NOT NULL,
  refunded_amount        NUMERIC(12,2)  NOT NULL DEFAULT 0.00,
  credit_applied_amount  NUMERIC(12,2)  NOT NULL DEFAULT 0.00,
  transaction_reference  VARCHAR(160),
  gateway_provider       VARCHAR(32),
  gateway_order_id       VARCHAR(120),
  gateway_payment_id     VARCHAR(120),
  gateway_signature      VARCHAR(256),
  payment_date           TIMESTAMPTZ    NOT NULL DEFAULT now(),
  status                 VARCHAR(24)    NOT NULL DEFAULT 'initiated',
  is_offline             BOOLEAN        NOT NULL DEFAULT false,
  proof_path             VARCHAR(512),
  proof_mime_type        VARCHAR(64),
  notes                  TEXT,
  collected_by_user_id   UUID           REFERENCES public.users(id) ON DELETE RESTRICT,
  created_by_user_id     UUID           REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at             TIMESTAMPTZ    NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CONSTRAINT pay_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT pay_org_code_key UNIQUE (organization_id, payment_code),
  CONSTRAINT pay_org_prop_fkey FOREIGN KEY (organization_id, property_id)
    REFERENCES public.properties(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT pay_org_tenant_fkey FOREIGN KEY (organization_id, tenant_id)
    REFERENCES public.tenants(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT pay_org_invoice_fkey FOREIGN KEY (organization_id, invoice_id)
    REFERENCES public.invoices(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT pay_method_check CHECK (
    payment_method IN ('cash', 'upi', 'bank_transfer', 'neft', 'rtgs', 'imps', 'cheque', 'payment_gateway', 'other')
  ),
  CONSTRAINT pay_status_check CHECK (
    status IN ('initiated', 'pending', 'successful', 'failed', 'reversed', 'partially_refunded', 'refunded')
  ),
  CONSTRAINT pay_amount_positive CHECK (amount > 0),
  CONSTRAINT pay_refunded_bounds CHECK (refunded_amount >= 0 AND refunded_amount <= amount),
  CONSTRAINT pay_credit_bounds CHECK (credit_applied_amount >= 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_pay_org_idempotency_unique
  ON public.payments (organization_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_pay_org_gateway_payment_unique
  ON public.payments (organization_id, gateway_payment_id)
  WHERE gateway_payment_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_pay_org_method_txref_unique
  ON public.payments (organization_id, payment_method, transaction_reference)
  WHERE transaction_reference IS NOT NULL
    AND status NOT IN ('failed', 'reversed');

CREATE TABLE IF NOT EXISTS public.payment_allocations (
  id                UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id   UUID           NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  payment_id        UUID           NOT NULL,
  invoice_id        UUID           NOT NULL,
  invoice_item_id   UUID,
  allocated_amount  NUMERIC(12,2)  NOT NULL,
  created_at        TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CONSTRAINT pa_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT pa_org_payment_fkey FOREIGN KEY (organization_id, payment_id)
    REFERENCES public.payments(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT pa_org_invoice_fkey FOREIGN KEY (organization_id, invoice_id)
    REFERENCES public.invoices(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT pa_item_fkey FOREIGN KEY (invoice_item_id)
    REFERENCES public.invoice_items(id) ON DELETE RESTRICT,
  CONSTRAINT pa_amount_positive CHECK (allocated_amount > 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_pa_org_payment_item_unique
  ON public.payment_allocations (organization_id, payment_id, COALESCE(invoice_item_id, '00000000-0000-0000-0000-000000000000'::uuid));

DROP TRIGGER IF EXISTS trg_payments_updated_at ON public.payments;
CREATE TRIGGER trg_payments_updated_at
  BEFORE UPDATE ON public.payments
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

GRANT SELECT, INSERT, UPDATE ON public.payments TO roomorah_app;
GRANT SELECT, INSERT ON public.payment_allocations TO roomorah_app;

ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments FORCE ROW LEVEL SECURITY;
ALTER TABLE public.payment_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_allocations FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS payments_tenant_isolation ON public.payments;
CREATE POLICY payments_tenant_isolation ON public.payments
  USING (organization_id = app.current_organization_id() OR app.is_auth_system_context())
  WITH CHECK (organization_id = app.current_organization_id() OR app.is_auth_system_context());

DROP POLICY IF EXISTS payment_allocations_tenant_isolation ON public.payment_allocations;
CREATE POLICY payment_allocations_tenant_isolation ON public.payment_allocations
  USING (organization_id = app.current_organization_id() OR app.is_auth_system_context())
  WITH CHECK (organization_id = app.current_organization_id() OR app.is_auth_system_context());

COMMIT;
