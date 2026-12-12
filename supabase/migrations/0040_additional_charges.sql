-- =============================================================================
-- Migration: 0040_additional_charges.sql
-- Purpose:   Create additional_charge_categories (system + org customizable)
--            and additional_charges supporting fixed, per_tenant, per_bed,
--            meter_based, one_time, and recurring charges with forced RLS.
-- Rollback:  DROP TABLE IF EXISTS public.additional_charges;
--            DROP TABLE IF EXISTS public.additional_charge_categories;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.additional_charge_categories (
  id                          UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id             UUID        REFERENCES public.organizations(id) ON DELETE RESTRICT,
  category_key                VARCHAR(40) NOT NULL,
  display_name                VARCHAR(80) NOT NULL,
  is_system                   BOOLEAN     NOT NULL DEFAULT false,
  default_include_in_monthly  BOOLEAN     NOT NULL DEFAULT true,
  is_active                   BOOLEAN     NOT NULL DEFAULT true,
  created_at                  TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at                  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT acc_system_org_check CHECK (
    (is_system = true AND organization_id IS NULL) OR
    (is_system = false AND organization_id IS NOT NULL)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_acc_system_key_unique
  ON public.additional_charge_categories (category_key)
  WHERE is_system = true;

CREATE UNIQUE INDEX IF NOT EXISTS idx_acc_org_key_unique
  ON public.additional_charge_categories (organization_id, category_key)
  WHERE organization_id IS NOT NULL;

INSERT INTO public.additional_charge_categories (category_key, display_name, is_system, default_include_in_monthly)
VALUES
  ('electricity', 'Electricity', true, true),
  ('water',       'Water',       true, true),
  ('food',        'Food / Mess', true, true),
  ('laundry',     'Laundry',     true, true),
  ('wifi',        'Wi-Fi',       true, true),
  ('maintenance', 'Maintenance', true, true),
  ('cleaning',    'Cleaning',    true, true),
  ('parking',     'Parking',     true, true),
  ('other',       'Other Custom',true, false)
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS public.additional_charges (
  id                          UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id             UUID           NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  property_id                 UUID,
  category_id                 UUID           REFERENCES public.additional_charge_categories(id) ON DELETE RESTRICT,
  category_key                VARCHAR(40)    NOT NULL,
  description                 VARCHAR(255)   NOT NULL,
  charge_scope                VARCHAR(24)    NOT NULL DEFAULT 'per_tenant',
  recurrence                  VARCHAR(24)    NOT NULL DEFAULT 'one_time',
  amount                      NUMERIC(12,2)  NOT NULL,
  billing_period_key          VARCHAR(32)    NOT NULL,
  tenant_id                   UUID,
  allocation_id               UUID,
  bed_id                      UUID,
  include_in_monthly_invoice  BOOLEAN        NOT NULL DEFAULT true,
  billed_invoice_id           UUID,
  status                      VARCHAR(24)    NOT NULL DEFAULT 'pending',
  created_by_user_id          UUID           REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at                  TIMESTAMPTZ    NOT NULL DEFAULT now(),
  updated_at                  TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CONSTRAINT ac_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT ac_org_prop_fkey FOREIGN KEY (organization_id, property_id)
    REFERENCES public.properties(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT ac_org_tenant_fkey FOREIGN KEY (organization_id, tenant_id)
    REFERENCES public.tenants(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT ac_org_alloc_fkey FOREIGN KEY (organization_id, allocation_id)
    REFERENCES public.bed_allocations(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT ac_org_bed_fkey FOREIGN KEY (organization_id, bed_id)
    REFERENCES public.beds(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT ac_org_invoice_fkey FOREIGN KEY (organization_id, billed_invoice_id)
    REFERENCES public.invoices(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT ac_scope_check CHECK (
    charge_scope IN ('fixed', 'per_tenant', 'per_bed', 'meter_based')
  ),
  CONSTRAINT ac_recurrence_check CHECK (recurrence IN ('one_time', 'recurring')),
  CONSTRAINT ac_amount_check CHECK (amount >= 0),
  CONSTRAINT ac_status_check CHECK (status IN ('pending', 'billed', 'cancelled'))
);

DROP TRIGGER IF EXISTS trg_acc_updated_at ON public.additional_charge_categories;
CREATE TRIGGER trg_acc_updated_at
  BEFORE UPDATE ON public.additional_charge_categories
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

DROP TRIGGER IF EXISTS trg_ac_updated_at ON public.additional_charges;
CREATE TRIGGER trg_ac_updated_at
  BEFORE UPDATE ON public.additional_charges
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.additional_charge_categories TO roomorah_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.additional_charges TO roomorah_app;

ALTER TABLE public.additional_charge_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.additional_charge_categories FORCE ROW LEVEL SECURITY;
ALTER TABLE public.additional_charges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.additional_charges FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS acc_tenant_isolation ON public.additional_charge_categories;
CREATE POLICY acc_tenant_isolation ON public.additional_charge_categories
  USING (is_system = true OR organization_id = app.current_organization_id() OR app.is_auth_system_context())
  WITH CHECK (organization_id = app.current_organization_id() OR app.is_auth_system_context());

DROP POLICY IF EXISTS ac_tenant_isolation ON public.additional_charges;
CREATE POLICY ac_tenant_isolation ON public.additional_charges
  USING (organization_id = app.current_organization_id() OR app.is_auth_system_context())
  WITH CHECK (organization_id = app.current_organization_id() OR app.is_auth_system_context());

COMMIT;
