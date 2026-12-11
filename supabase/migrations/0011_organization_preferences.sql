-- =============================================================================
-- Migration: 0011_organization_preferences.sql
-- Purpose:   Create organization-level financial and billing default settings
--            using exact PostgreSQL NUMERIC monetary columns (never floats).
-- Rollback:  DROP TABLE IF EXISTS public.organization_preferences;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.organization_preferences (
  id                         UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id            UUID           NOT NULL UNIQUE REFERENCES public.organizations(id) ON DELETE RESTRICT,
  default_currency           VARCHAR(8)     NOT NULL DEFAULT 'INR',
  billing_frequency          VARCHAR(24)    NOT NULL DEFAULT 'monthly',
  rent_due_day               SMALLINT       NOT NULL DEFAULT 5,
  grace_period_days          SMALLINT       NOT NULL DEFAULT 3,
  late_fee_type              VARCHAR(24)    NOT NULL DEFAULT 'none',
  late_fee_value             NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  default_security_deposit   NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  payment_reminders_enabled  BOOLEAN        NOT NULL DEFAULT true,
  receipt_display_name       VARCHAR(160)   NOT NULL,
  created_at                 TIMESTAMPTZ    NOT NULL DEFAULT now(),
  updated_at                 TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CONSTRAINT org_prefs_currency_check CHECK (default_currency IN ('INR')),
  CONSTRAINT org_prefs_billing_freq_check CHECK (billing_frequency IN ('monthly')),
  CONSTRAINT org_prefs_due_day_check CHECK (rent_due_day BETWEEN 1 AND 28),
  CONSTRAINT org_prefs_grace_days_check CHECK (grace_period_days BETWEEN 0 AND 30),
  CONSTRAINT org_prefs_late_fee_type_check CHECK (late_fee_type IN ('fixed', 'percentage', 'none')),
  CONSTRAINT org_prefs_late_fee_val_check CHECK (
    late_fee_value >= 0 AND
    (late_fee_type <> 'percentage' OR late_fee_value <= 100)
  ),
  CONSTRAINT org_prefs_deposit_check CHECK (default_security_deposit >= 0)
);

COMMENT ON TABLE public.organization_preferences IS 'Organization-wide financial defaults for future agreements without altering historical transactions.';
COMMENT ON COLUMN public.organization_preferences.late_fee_value IS 'Exact NUMERIC(12,2) fee amount (INR) or percentage value depending on late_fee_type.';
COMMENT ON COLUMN public.organization_preferences.default_security_deposit IS 'Exact NUMERIC(12,2) default security deposit in INR.';

DROP TRIGGER IF EXISTS trg_organization_preferences_updated_at ON public.organization_preferences;
CREATE TRIGGER trg_organization_preferences_updated_at
  BEFORE UPDATE ON public.organization_preferences
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.organization_preferences TO roomorah_app;

ALTER TABLE public.organization_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_preferences FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS org_preferences_tenant_isolation ON public.organization_preferences;
CREATE POLICY org_preferences_tenant_isolation ON public.organization_preferences
  USING (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  );

COMMIT;
