-- =============================================================================
-- Migration: 0038_rent_settings_and_billing_cycles.sql
-- Purpose:   Create hierarchical rent_settings (organization, property, room,
--            bed, allocation), rent_revision_history, and billing_cycles tables
--            with strict NUMERIC monetary types and forced PostgreSQL RLS.
-- Rollback:  DROP TABLE IF EXISTS public.billing_cycles;
--            DROP TABLE IF EXISTS public.rent_revision_history;
--            DROP TABLE IF EXISTS public.rent_settings;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.rent_settings (
  id                              UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id                 UUID          NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  scope_type                      VARCHAR(24)   NOT NULL,
  property_id                     UUID,
  room_id                         UUID,
  bed_id                          UUID,
  allocation_id                   UUID,
  currency                        CHAR(3)       NOT NULL DEFAULT 'INR',
  billing_frequency               VARCHAR(24)   NOT NULL DEFAULT 'monthly',
  monthly_rent                    NUMERIC(12,2),
  weekly_rent                     NUMERIC(12,2),
  custom_cycle_days               SMALLINT,
  billing_start_day               SMALLINT      NOT NULL DEFAULT 1,
  invoice_generation_day          SMALLINT      NOT NULL DEFAULT 1,
  payment_due_day                 SMALLINT      NOT NULL DEFAULT 5,
  grace_period_days               SMALLINT      NOT NULL DEFAULT 3,
  late_fee_type                   VARCHAR(24)   NOT NULL DEFAULT 'none',
  late_fee_value                  NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  security_deposit_reference      NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  proration_method                VARCHAR(24)   NOT NULL DEFAULT 'actual_days',
  tax_rate_percent                NUMERIC(5,2)  NOT NULL DEFAULT 0.00,
  tax_label                       VARCHAR(40),
  max_discount_percent            NUMERIC(5,2)  NOT NULL DEFAULT 100.00,
  max_discount_amount             NUMERIC(12,2),
  auto_generate_enabled           BOOLEAN       NOT NULL DEFAULT true,
  bill_future_reservations        BOOLEAN       NOT NULL DEFAULT false,
  auto_include_recurring_charges  BOOLEAN       NOT NULL DEFAULT true,
  effective_from                  DATE          NOT NULL DEFAULT CURRENT_DATE,
  notes                           TEXT,
  updated_by_user_id              UUID          REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at                      TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at                      TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT rs_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT rs_org_prop_fkey FOREIGN KEY (organization_id, property_id)
    REFERENCES public.properties(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT rs_org_room_fkey FOREIGN KEY (organization_id, room_id)
    REFERENCES public.rooms(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT rs_org_bed_fkey FOREIGN KEY (organization_id, bed_id)
    REFERENCES public.beds(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT rs_org_alloc_fkey FOREIGN KEY (organization_id, allocation_id)
    REFERENCES public.bed_allocations(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT rs_scope_check CHECK (
    scope_type IN ('organization', 'property', 'room', 'bed', 'allocation')
  ),
  CONSTRAINT rs_scope_target_check CHECK (
    (scope_type = 'organization' AND property_id IS NULL AND room_id IS NULL AND bed_id IS NULL AND allocation_id IS NULL) OR
    (scope_type = 'property'     AND property_id IS NOT NULL AND room_id IS NULL AND bed_id IS NULL AND allocation_id IS NULL) OR
    (scope_type = 'room'         AND room_id IS NOT NULL AND bed_id IS NULL AND allocation_id IS NULL) OR
    (scope_type = 'bed'          AND bed_id IS NOT NULL AND allocation_id IS NULL) OR
    (scope_type = 'allocation'   AND allocation_id IS NOT NULL)
  ),
  CONSTRAINT rs_frequency_check CHECK (billing_frequency IN ('monthly', 'weekly', 'custom')),
  CONSTRAINT rs_days_check CHECK (
    billing_start_day BETWEEN 1 AND 28
    AND invoice_generation_day BETWEEN 1 AND 28
    AND payment_due_day BETWEEN 1 AND 28
    AND grace_period_days BETWEEN 0 AND 30
    AND (custom_cycle_days IS NULL OR custom_cycle_days BETWEEN 1 AND 366)
  ),
  CONSTRAINT rs_late_fee_check CHECK (
    late_fee_type IN ('none', 'fixed', 'percentage', 'daily') AND late_fee_value >= 0
  ),
  CONSTRAINT rs_proration_check CHECK (proration_method IN ('actual_days', 'fixed_30')),
  CONSTRAINT rs_amounts_check CHECK (
    (monthly_rent IS NULL OR monthly_rent >= 0) AND
    (weekly_rent IS NULL OR weekly_rent >= 0) AND
    security_deposit_reference >= 0 AND
    tax_rate_percent BETWEEN 0 AND 100 AND
    max_discount_percent BETWEEN 0 AND 100 AND
    (max_discount_amount IS NULL OR max_discount_amount >= 0)
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_rs_org_scope_unique
  ON public.rent_settings (organization_id)
  WHERE scope_type = 'organization';

CREATE UNIQUE INDEX IF NOT EXISTS idx_rs_prop_scope_unique
  ON public.rent_settings (organization_id, property_id)
  WHERE scope_type = 'property';

CREATE UNIQUE INDEX IF NOT EXISTS idx_rs_room_scope_unique
  ON public.rent_settings (organization_id, room_id)
  WHERE scope_type = 'room';

CREATE UNIQUE INDEX IF NOT EXISTS idx_rs_bed_scope_unique
  ON public.rent_settings (organization_id, bed_id)
  WHERE scope_type = 'bed';

CREATE UNIQUE INDEX IF NOT EXISTS idx_rs_alloc_scope_unique
  ON public.rent_settings (organization_id, allocation_id)
  WHERE scope_type = 'allocation';

CREATE TABLE IF NOT EXISTS public.rent_revision_history (
  id                     UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id        UUID          NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  rent_setting_id        UUID          NOT NULL,
  scope_type             VARCHAR(24)   NOT NULL,
  previous_monthly_rent  NUMERIC(12,2),
  new_monthly_rent       NUMERIC(12,2),
  previous_weekly_rent   NUMERIC(12,2),
  new_weekly_rent        NUMERIC(12,2),
  effective_from         DATE          NOT NULL,
  reason                 TEXT,
  changed_by_user_id     UUID          REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at             TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT rrh_org_setting_fkey FOREIGN KEY (organization_id, rent_setting_id)
    REFERENCES public.rent_settings(organization_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS public.billing_cycles (
  id                 UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id    UUID        NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  property_id        UUID,
  cycle_name         VARCHAR(80) NOT NULL,
  cycle_type         VARCHAR(24) NOT NULL DEFAULT 'calendar_month',
  billing_period_key VARCHAR(32) NOT NULL,
  billing_start_day  SMALLINT    NOT NULL DEFAULT 1,
  generation_day     SMALLINT    NOT NULL DEFAULT 1,
  due_day            SMALLINT    NOT NULL DEFAULT 5,
  period_start       DATE        NOT NULL,
  period_end         DATE        NOT NULL,
  generation_date    DATE        NOT NULL,
  due_date           DATE        NOT NULL,
  status             VARCHAR(24) NOT NULL DEFAULT 'open',
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT bc_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT bc_org_prop_fkey FOREIGN KEY (organization_id, property_id)
    REFERENCES public.properties(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT bc_cycle_type_check CHECK (
    cycle_type IN ('calendar_month', 'fixed_monthly_date', 'custom')
  ),
  CONSTRAINT bc_dates_check CHECK (period_end >= period_start AND due_date >= period_start),
  CONSTRAINT bc_status_check CHECK (status IN ('open', 'closed'))
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_bc_unique_org_period
  ON public.billing_cycles (organization_id, billing_period_key)
  WHERE property_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_bc_unique_prop_period
  ON public.billing_cycles (organization_id, property_id, billing_period_key)
  WHERE property_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_rent_settings_updated_at ON public.rent_settings;
CREATE TRIGGER trg_rent_settings_updated_at
  BEFORE UPDATE ON public.rent_settings
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

DROP TRIGGER IF EXISTS trg_billing_cycles_updated_at ON public.billing_cycles;
CREATE TRIGGER trg_billing_cycles_updated_at
  BEFORE UPDATE ON public.billing_cycles
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.rent_settings TO roomorah_app;
GRANT SELECT, INSERT ON public.rent_revision_history TO roomorah_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.billing_cycles TO roomorah_app;

ALTER TABLE public.rent_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rent_settings FORCE ROW LEVEL SECURITY;
ALTER TABLE public.rent_revision_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rent_revision_history FORCE ROW LEVEL SECURITY;
ALTER TABLE public.billing_cycles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_cycles FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS rent_settings_tenant_isolation ON public.rent_settings;
CREATE POLICY rent_settings_tenant_isolation ON public.rent_settings
  USING (organization_id = app.current_organization_id() OR app.is_auth_system_context())
  WITH CHECK (organization_id = app.current_organization_id() OR app.is_auth_system_context());

DROP POLICY IF EXISTS rrh_tenant_isolation ON public.rent_revision_history;
CREATE POLICY rrh_tenant_isolation ON public.rent_revision_history
  USING (organization_id = app.current_organization_id() OR app.is_auth_system_context())
  WITH CHECK (organization_id = app.current_organization_id() OR app.is_auth_system_context());

DROP POLICY IF EXISTS billing_cycles_tenant_isolation ON public.billing_cycles;
CREATE POLICY billing_cycles_tenant_isolation ON public.billing_cycles
  USING (organization_id = app.current_organization_id() OR app.is_auth_system_context())
  WITH CHECK (organization_id = app.current_organization_id() OR app.is_auth_system_context());

COMMIT;
