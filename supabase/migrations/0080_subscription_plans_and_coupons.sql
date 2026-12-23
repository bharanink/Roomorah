-- =============================================================================
-- Migration: 0080_subscription_plans_and_coupons.sql
-- Purpose:   Create SaaS subscription_plans and promotional_coupons tables
--            with configurable pricing, tax, limits, and RLS policies.
-- Rollback:  DROP TABLE IF EXISTS public.promotional_coupons CASCADE;
--            DROP TABLE IF EXISTS public.subscription_plans CASCADE;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.subscription_plans (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code                   TEXT NOT NULL,
  name                   TEXT NOT NULL,
  tagline                TEXT NOT NULL DEFAULT '',
  description            TEXT NOT NULL DEFAULT '',
  billing_cycle_default  TEXT NOT NULL DEFAULT 'monthly',
  monthly_price_inr      NUMERIC(12, 2) NOT NULL DEFAULT 0,
  yearly_price_inr       NUMERIC(12, 2) NOT NULL DEFAULT 0,
  tax_rate_percent       NUMERIC(5, 2) NOT NULL DEFAULT 18.00,
  max_properties         INTEGER NULL,
  max_rooms              INTEGER NULL,
  max_beds               INTEGER NULL,
  max_tenants            INTEGER NULL,
  max_staff_accounts     INTEGER NULL,
  feature_flags          JSONB NOT NULL DEFAULT '{}'::jsonb,
  grace_period_days      INTEGER NOT NULL DEFAULT 7,
  trial_days             INTEGER NOT NULL DEFAULT 0,
  sort_order             INTEGER NOT NULL DEFAULT 0,
  is_default_free        BOOLEAN NOT NULL DEFAULT false,
  is_active              BOOLEAN NOT NULL DEFAULT true,
  is_public              BOOLEAN NOT NULL DEFAULT true,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT subscription_plans_code_unique UNIQUE (code),
  CONSTRAINT subscription_plans_code_format CHECK (code ~ '^[a-z][a-z0-9_-]{1,40}$'),
  CONSTRAINT subscription_plans_cycle_check CHECK (billing_cycle_default IN ('monthly', 'yearly')),
  CONSTRAINT subscription_plans_monthly_nonneg CHECK (monthly_price_inr >= 0),
  CONSTRAINT subscription_plans_yearly_nonneg CHECK (yearly_price_inr >= 0),
  CONSTRAINT subscription_plans_tax_range CHECK (tax_rate_percent >= 0 AND tax_rate_percent <= 50),
  CONSTRAINT subscription_plans_limits_pos CHECK (
    (max_properties IS NULL OR max_properties >= 1) AND
    (max_rooms IS NULL OR max_rooms >= 1) AND
    (max_beds IS NULL OR max_beds >= 1) AND
    (max_tenants IS NULL OR max_tenants >= 1) AND
    (max_staff_accounts IS NULL OR max_staff_accounts >= 1)
  ),
  CONSTRAINT subscription_plans_grace_nonneg CHECK (grace_period_days >= 0 AND grace_period_days <= 60),
  CONSTRAINT subscription_plans_trial_nonneg CHECK (trial_days >= 0 AND trial_days <= 90)
);

CREATE INDEX IF NOT EXISTS idx_subscription_plans_active_sort
  ON public.subscription_plans (is_active, is_public, sort_order);

COMMENT ON TABLE public.subscription_plans IS 'Super Admin configurable SaaS subscription tiers with Indian INR pricing and resource limits.';

CREATE TABLE IF NOT EXISTS public.promotional_coupons (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code                   TEXT NOT NULL,
  description            TEXT NOT NULL DEFAULT '',
  discount_type          TEXT NOT NULL,
  discount_value         NUMERIC(12, 2) NOT NULL,
  max_discount_inr       NUMERIC(12, 2) NULL,
  min_amount_inr         NUMERIC(12, 2) NOT NULL DEFAULT 0,
  applicable_plan_codes  TEXT[] NULL,
  max_redemptions        INTEGER NULL,
  redemption_count       INTEGER NOT NULL DEFAULT 0,
  valid_from             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  valid_until            TIMESTAMPTZ NULL,
  is_active              BOOLEAN NOT NULL DEFAULT true,
  created_by_user_id     UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT promotional_coupons_code_unique UNIQUE (code),
  CONSTRAINT promotional_coupons_type_check CHECK (discount_type IN ('percentage', 'fixed')),
  CONSTRAINT promotional_coupons_value_pos CHECK (
    discount_value > 0 AND
    (discount_type <> 'percentage' OR discount_value <= 100)
  ),
  CONSTRAINT promotional_coupons_max_disc_pos CHECK (max_discount_inr IS NULL OR max_discount_inr > 0),
  CONSTRAINT promotional_coupons_min_amt_nonneg CHECK (min_amount_inr >= 0),
  CONSTRAINT promotional_coupons_redemptions_nonneg CHECK (
    redemption_count >= 0 AND
    (max_redemptions IS NULL OR max_redemptions >= 1)
  )
);

CREATE INDEX IF NOT EXISTS idx_promotional_coupons_active
  ON public.promotional_coupons (is_active, valid_from, valid_until);

COMMENT ON TABLE public.promotional_coupons IS 'Super Admin managed promotional discount coupons for SaaS plan upgrades and renewals.';

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.subscription_plans,
  public.promotional_coupons
TO roomorah_app;

ALTER TABLE public.subscription_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_plans FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS subscription_plans_read ON public.subscription_plans;
CREATE POLICY subscription_plans_read
  ON public.subscription_plans
  FOR SELECT
  USING (
    is_active = true
    OR app.is_auth_system_context()
  );

DROP POLICY IF EXISTS subscription_plans_system_write ON public.subscription_plans;
CREATE POLICY subscription_plans_system_write
  ON public.subscription_plans
  FOR ALL
  USING (app.is_auth_system_context())
  WITH CHECK (app.is_auth_system_context());

ALTER TABLE public.promotional_coupons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promotional_coupons FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS promotional_coupons_read ON public.promotional_coupons;
CREATE POLICY promotional_coupons_read
  ON public.promotional_coupons
  FOR SELECT
  USING (
    app.is_auth_system_context()
    OR is_active = true
  );

DROP POLICY IF EXISTS promotional_coupons_system_write ON public.promotional_coupons;
CREATE POLICY promotional_coupons_system_write
  ON public.promotional_coupons
  FOR ALL
  USING (app.is_auth_system_context())
  WITH CHECK (app.is_auth_system_context());

COMMIT;
