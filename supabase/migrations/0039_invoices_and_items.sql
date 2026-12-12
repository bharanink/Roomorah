-- =============================================================================
-- Migration: 0039_invoices_and_items.sql
-- Purpose:   Create invoices, invoice_items, and invoice_adjustments tables
--            preserving issued invoice snapshots, billing-period uniqueness,
--            idempotency keys, NUMERIC(12,2) arithmetic, and forced RLS.
-- Rollback:  DROP TABLE IF EXISTS public.invoice_adjustments;
--            DROP TABLE IF EXISTS public.invoice_items;
--            DROP TABLE IF EXISTS public.invoices;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.invoices (
  id                              UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id                 UUID           NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  property_id                     UUID           NOT NULL,
  tenant_id                       UUID           NOT NULL,
  allocation_id                   UUID           NOT NULL,
  billing_cycle_id                UUID,
  invoice_number                  VARCHAR(40)    NOT NULL,
  idempotency_key                 VARCHAR(160),
  billing_period_key              VARCHAR(32)    NOT NULL,
  currency                        CHAR(3)        NOT NULL DEFAULT 'INR',
  organization_name_snapshot      VARCHAR(160)   NOT NULL,
  property_name_snapshot          VARCHAR(160)   NOT NULL,
  property_address_snapshot       TEXT           NOT NULL,
  tenant_code_snapshot            VARCHAR(32)    NOT NULL,
  tenant_name_snapshot            VARCHAR(160)   NOT NULL,
  room_number_snapshot            VARCHAR(40)    NOT NULL,
  bed_label_snapshot              VARCHAR(80)    NOT NULL,
  period_start                    DATE           NOT NULL,
  period_end                      DATE           NOT NULL,
  invoice_date                    DATE           NOT NULL,
  due_date                        DATE           NOT NULL,
  base_monthly_rent               NUMERIC(12,2)  NOT NULL,
  prorated_rent                   NUMERIC(12,2)  NOT NULL,
  additional_charges_total        NUMERIC(12,2)  NOT NULL DEFAULT 0.00,
  discount_total                  NUMERIC(12,2)  NOT NULL DEFAULT 0.00,
  late_fee_total                  NUMERIC(12,2)  NOT NULL DEFAULT 0.00,
  adjustments_total               NUMERIC(12,2)  NOT NULL DEFAULT 0.00,
  tax_rate_percent                NUMERIC(5,2)   NOT NULL DEFAULT 0.00,
  tax_label                       VARCHAR(40),
  tax_amount                      NUMERIC(12,2)  NOT NULL DEFAULT 0.00,
  total_amount                    NUMERIC(12,2)  NOT NULL DEFAULT 0.00,
  amount_paid                     NUMERIC(12,2)  NOT NULL DEFAULT 0.00,
  balance_due                     NUMERIC(12,2)  NOT NULL DEFAULT 0.00,
  previous_outstanding_reference  NUMERIC(12,2)  NOT NULL DEFAULT 0.00,
  proration_details               JSONB          NOT NULL DEFAULT '{}'::jsonb,
  status                          VARCHAR(24)    NOT NULL DEFAULT 'draft',
  notes                           TEXT,
  cancellation_reason             TEXT,
  issued_at                       TIMESTAMPTZ,
  cancelled_at                    TIMESTAMPTZ,
  created_by_user_id              UUID           REFERENCES public.users(id) ON DELETE RESTRICT,
  issued_by_user_id               UUID           REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at                      TIMESTAMPTZ    NOT NULL DEFAULT now(),
  updated_at                      TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CONSTRAINT inv_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT inv_org_number_key UNIQUE (organization_id, invoice_number),
  CONSTRAINT inv_org_prop_fkey FOREIGN KEY (organization_id, property_id)
    REFERENCES public.properties(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT inv_org_tenant_fkey FOREIGN KEY (organization_id, tenant_id)
    REFERENCES public.tenants(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT inv_org_alloc_fkey FOREIGN KEY (organization_id, allocation_id)
    REFERENCES public.bed_allocations(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT inv_org_cycle_fkey FOREIGN KEY (organization_id, billing_cycle_id)
    REFERENCES public.billing_cycles(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT inv_dates_check CHECK (period_end >= period_start AND due_date >= invoice_date),
  CONSTRAINT inv_amounts_check CHECK (
    base_monthly_rent >= 0 AND
    prorated_rent >= 0 AND
    additional_charges_total >= 0 AND
    discount_total >= 0 AND
    late_fee_total >= 0 AND
    tax_amount >= 0 AND
    total_amount >= 0 AND
    amount_paid >= 0 AND
    balance_due >= 0
  ),
  CONSTRAINT inv_status_check CHECK (
    status IN ('draft', 'issued', 'partially_paid', 'paid', 'overdue', 'cancelled', 'void')
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_inv_org_idempotency_unique
  ON public.invoices (organization_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_inv_org_alloc_period_unique
  ON public.invoices (organization_id, tenant_id, allocation_id, billing_period_key)
  WHERE status NOT IN ('cancelled', 'void');

CREATE TABLE IF NOT EXISTS public.invoice_items (
  id               UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  UUID           NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  invoice_id       UUID           NOT NULL,
  item_type        VARCHAR(32)    NOT NULL,
  description      VARCHAR(255)   NOT NULL,
  quantity         NUMERIC(10,2)  NOT NULL DEFAULT 1.00,
  unit_price       NUMERIC(12,2)  NOT NULL,
  amount           NUMERIC(12,2)  NOT NULL,
  reference_id     UUID,
  metadata         JSONB          NOT NULL DEFAULT '{}'::jsonb,
  created_at       TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CONSTRAINT ii_org_invoice_fkey FOREIGN KEY (organization_id, invoice_id)
    REFERENCES public.invoices(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT ii_type_check CHECK (
    item_type IN ('rent', 'prorated_rent', 'additional_charge', 'utility_charge', 'discount', 'late_fee', 'tax', 'adjustment')
  )
);

CREATE TABLE IF NOT EXISTS public.invoice_adjustments (
  id                  UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id     UUID           NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  invoice_id          UUID           NOT NULL,
  tenant_id           UUID           NOT NULL,
  adjustment_type     VARCHAR(24)    NOT NULL,
  amount              NUMERIC(12,2)  NOT NULL,
  reason              TEXT           NOT NULL,
  approved_by_user_id UUID           REFERENCES public.users(id) ON DELETE RESTRICT,
  created_by_user_id  UUID           REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at          TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CONSTRAINT ia_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT ia_org_invoice_fkey FOREIGN KEY (organization_id, invoice_id)
    REFERENCES public.invoices(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT ia_org_tenant_fkey FOREIGN KEY (organization_id, tenant_id)
    REFERENCES public.tenants(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT ia_type_check CHECK (
    adjustment_type IN ('credit_note', 'debit_adjustment', 'discount', 'late_fee', 'waiver')
  )
);

DROP TRIGGER IF EXISTS trg_invoices_updated_at ON public.invoices;
CREATE TRIGGER trg_invoices_updated_at
  BEFORE UPDATE ON public.invoices
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.invoices TO roomorah_app;
GRANT SELECT, INSERT ON public.invoice_items TO roomorah_app;
GRANT SELECT, INSERT ON public.invoice_adjustments TO roomorah_app;

ALTER TABLE public.invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoices FORCE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_items FORCE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invoice_adjustments FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS invoices_tenant_isolation ON public.invoices;
CREATE POLICY invoices_tenant_isolation ON public.invoices
  USING (organization_id = app.current_organization_id() OR app.is_auth_system_context())
  WITH CHECK (organization_id = app.current_organization_id() OR app.is_auth_system_context());

DROP POLICY IF EXISTS invoice_items_tenant_isolation ON public.invoice_items;
CREATE POLICY invoice_items_tenant_isolation ON public.invoice_items
  USING (organization_id = app.current_organization_id() OR app.is_auth_system_context())
  WITH CHECK (organization_id = app.current_organization_id() OR app.is_auth_system_context());

DROP POLICY IF EXISTS invoice_adjustments_tenant_isolation ON public.invoice_adjustments;
CREATE POLICY invoice_adjustments_tenant_isolation ON public.invoice_adjustments
  USING (organization_id = app.current_organization_id() OR app.is_auth_system_context())
  WITH CHECK (organization_id = app.current_organization_id() OR app.is_auth_system_context());

COMMIT;
