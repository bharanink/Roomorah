-- =============================================================================
-- Migration: 0042_discounts_and_late_fees.sql
-- Purpose:   Create billing_discounts (fixed, percentage, promotional,
--            owner_adjustment), late_fee_policies, and late_fee_records with
--            duplicate prevention, waiver audit trail, and forced RLS.
-- Rollback:  DROP TABLE IF EXISTS public.late_fee_records;
--            DROP TABLE IF EXISTS public.late_fee_policies;
--            DROP TABLE IF EXISTS public.billing_discounts;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.billing_discounts (
  id                  UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id     UUID           NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  tenant_id           UUID           NOT NULL,
  allocation_id       UUID,
  invoice_id          UUID,
  discount_type       VARCHAR(24)    NOT NULL,
  value               NUMERIC(12,2)  NOT NULL,
  computed_amount     NUMERIC(12,2)  NOT NULL DEFAULT 0.00,
  reason              TEXT           NOT NULL,
  valid_from          DATE,
  valid_to            DATE,
  approved_by_user_id UUID           NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  created_by_user_id  UUID           REFERENCES public.users(id) ON DELETE RESTRICT,
  status              VARCHAR(24)    NOT NULL DEFAULT 'active',
  created_at          TIMESTAMPTZ    NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CONSTRAINT bd_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT bd_org_tenant_fkey FOREIGN KEY (organization_id, tenant_id)
    REFERENCES public.tenants(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT bd_org_alloc_fkey FOREIGN KEY (organization_id, allocation_id)
    REFERENCES public.bed_allocations(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT bd_org_inv_fkey FOREIGN KEY (organization_id, invoice_id)
    REFERENCES public.invoices(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT bd_type_check CHECK (
    discount_type IN ('fixed', 'percentage', 'promotional', 'owner_adjustment')
  ),
  CONSTRAINT bd_amounts_check CHECK (value >= 0 AND computed_amount >= 0),
  CONSTRAINT bd_dates_check CHECK (valid_from IS NULL OR valid_to IS NULL OR valid_to >= valid_from),
  CONSTRAINT bd_status_check CHECK (status IN ('active', 'applied', 'expired', 'revoked'))
);

CREATE TABLE IF NOT EXISTS public.late_fee_policies (
  id                 UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id    UUID           NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  property_id        UUID,
  policy_name        VARCHAR(120)   NOT NULL,
  fee_type           VARCHAR(24)    NOT NULL,
  fee_value          NUMERIC(12,2)  NOT NULL,
  grace_period_days  SMALLINT       NOT NULL DEFAULT 3,
  max_cap_amount     NUMERIC(12,2),
  is_active          BOOLEAN        NOT NULL DEFAULT true,
  created_at         TIMESTAMPTZ    NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CONSTRAINT lfp_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT lfp_org_prop_fkey FOREIGN KEY (organization_id, property_id)
    REFERENCES public.properties(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT lfp_type_check CHECK (fee_type IN ('fixed', 'percentage', 'daily', 'one_time')),
  CONSTRAINT lfp_values_check CHECK (
    fee_value >= 0 AND grace_period_days BETWEEN 0 AND 30 AND (max_cap_amount IS NULL OR max_cap_amount >= 0)
  )
);

CREATE TABLE IF NOT EXISTS public.late_fee_records (
  id                 UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id    UUID           NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  invoice_id         UUID           NOT NULL,
  tenant_id          UUID           NOT NULL,
  policy_id          UUID,
  fee_type           VARCHAR(24)    NOT NULL,
  applied_for_date   DATE           NOT NULL,
  amount             NUMERIC(12,2)  NOT NULL,
  status             VARCHAR(24)    NOT NULL DEFAULT 'applied',
  waived_reason      TEXT,
  waived_by_user_id  UUID           REFERENCES public.users(id) ON DELETE RESTRICT,
  waived_at          TIMESTAMPTZ,
  adjustment_id      UUID,
  created_by_user_id UUID           REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at         TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CONSTRAINT lfr_org_inv_type_date_unique UNIQUE (organization_id, invoice_id, fee_type, applied_for_date),
  CONSTRAINT lfr_org_inv_fkey FOREIGN KEY (organization_id, invoice_id)
    REFERENCES public.invoices(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT lfr_org_tenant_fkey FOREIGN KEY (organization_id, tenant_id)
    REFERENCES public.tenants(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT lfr_org_policy_fkey FOREIGN KEY (organization_id, policy_id)
    REFERENCES public.late_fee_policies(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT lfr_org_adj_fkey FOREIGN KEY (organization_id, adjustment_id)
    REFERENCES public.invoice_adjustments(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT lfr_amount_check CHECK (amount >= 0),
  CONSTRAINT lfr_status_check CHECK (status IN ('applied', 'waived'))
);

DROP TRIGGER IF EXISTS trg_bd_updated_at ON public.billing_discounts;
CREATE TRIGGER trg_bd_updated_at
  BEFORE UPDATE ON public.billing_discounts
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

DROP TRIGGER IF EXISTS trg_lfp_updated_at ON public.late_fee_policies;
CREATE TRIGGER trg_lfp_updated_at
  BEFORE UPDATE ON public.late_fee_policies
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.billing_discounts TO roomorah_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.late_fee_policies TO roomorah_app;
GRANT SELECT, INSERT, UPDATE ON public.late_fee_records TO roomorah_app;

ALTER TABLE public.billing_discounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_discounts FORCE ROW LEVEL SECURITY;
ALTER TABLE public.late_fee_policies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.late_fee_policies FORCE ROW LEVEL SECURITY;
ALTER TABLE public.late_fee_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.late_fee_records FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS bd_tenant_isolation ON public.billing_discounts;
CREATE POLICY bd_tenant_isolation ON public.billing_discounts
  USING (organization_id = app.current_organization_id() OR app.is_auth_system_context())
  WITH CHECK (organization_id = app.current_organization_id() OR app.is_auth_system_context());

DROP POLICY IF EXISTS lfp_tenant_isolation ON public.late_fee_policies;
CREATE POLICY lfp_tenant_isolation ON public.late_fee_policies
  USING (organization_id = app.current_organization_id() OR app.is_auth_system_context())
  WITH CHECK (organization_id = app.current_organization_id() OR app.is_auth_system_context());

DROP POLICY IF EXISTS lfr_tenant_isolation ON public.late_fee_records;
CREATE POLICY lfr_tenant_isolation ON public.late_fee_records
  USING (organization_id = app.current_organization_id() OR app.is_auth_system_context())
  WITH CHECK (organization_id = app.current_organization_id() OR app.is_auth_system_context());

COMMIT;
