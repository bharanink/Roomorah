-- =============================================================================
-- Migration: 0081_owner_subscriptions_invoices_and_transactions.sql
-- Purpose:   Create owner_subscriptions, subscription_invoices,
--            payment_transactions, subscription_usage, and subscription_events
--            with strict tenant isolation, idempotency constraints, and RLS.
-- Rollback:  DROP TABLE IF EXISTS public.subscription_events CASCADE;
--            DROP TABLE IF EXISTS public.subscription_usage CASCADE;
--            DROP TABLE IF EXISTS public.payment_transactions CASCADE;
--            DROP TABLE IF EXISTS public.subscription_invoices CASCADE;
--            DROP TABLE IF EXISTS public.owner_subscriptions CASCADE;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.owner_subscriptions (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id         UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  plan_id                 UUID NOT NULL REFERENCES public.subscription_plans(id) ON DELETE RESTRICT,
  billing_cycle           TEXT NOT NULL DEFAULT 'monthly',
  status                  TEXT NOT NULL DEFAULT 'active',
  auto_renew              BOOLEAN NOT NULL DEFAULT false,
  current_period_start    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  current_period_end      TIMESTAMPTZ NULL,
  grace_period_ends_at    TIMESTAMPTZ NULL,
  cancel_at_period_end    BOOLEAN NOT NULL DEFAULT false,
  cancelled_at            TIMESTAMPTZ NULL,
  cancellation_reason     TEXT NULL,
  pending_plan_id         UUID NULL REFERENCES public.subscription_plans(id) ON DELETE SET NULL,
  pending_billing_cycle   TEXT NULL,
  last_reminder_stage     TEXT NULL,
  last_reminder_sent_at   TIMESTAMPTZ NULL,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT owner_subscriptions_org_unique UNIQUE (organization_id),
  CONSTRAINT owner_subscriptions_cycle_check CHECK (billing_cycle IN ('monthly', 'yearly')),
  CONSTRAINT owner_subscriptions_pending_cycle_check CHECK (
    pending_billing_cycle IS NULL OR pending_billing_cycle IN ('monthly', 'yearly')
  ),
  CONSTRAINT owner_subscriptions_status_check CHECK (
    status IN ('active', 'trialing', 'past_due', 'grace_period', 'expired', 'cancelled')
  )
);

CREATE INDEX IF NOT EXISTS idx_owner_subscriptions_status_end
  ON public.owner_subscriptions (status, current_period_end, grace_period_ends_at);

CREATE INDEX IF NOT EXISTS idx_owner_subscriptions_plan
  ON public.owner_subscriptions (plan_id);

COMMENT ON TABLE public.owner_subscriptions IS 'Organization-scoped current Roomorah SaaS subscription state.';

CREATE TABLE IF NOT EXISTS public.subscription_invoices (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id           UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  subscription_id           UUID NOT NULL REFERENCES public.owner_subscriptions(id) ON DELETE CASCADE,
  plan_id                   UUID NOT NULL REFERENCES public.subscription_plans(id) ON DELETE RESTRICT,
  coupon_id                 UUID NULL REFERENCES public.promotional_coupons(id) ON DELETE SET NULL,
  invoice_number            TEXT NOT NULL,
  billing_cycle             TEXT NOT NULL DEFAULT 'monthly',
  period_start              TIMESTAMPTZ NOT NULL,
  period_end                TIMESTAMPTZ NOT NULL,
  customer_name_snapshot    TEXT NOT NULL,
  customer_email_snapshot   TEXT NULL,
  customer_gstin_snapshot   TEXT NULL,
  plan_name_snapshot        TEXT NOT NULL,
  currency                  TEXT NOT NULL DEFAULT 'INR',
  subtotal_amount           NUMERIC(12, 2) NOT NULL DEFAULT 0,
  discount_amount           NUMERIC(12, 2) NOT NULL DEFAULT 0,
  taxable_amount            NUMERIC(12, 2) NOT NULL DEFAULT 0,
  cgst_rate_percent         NUMERIC(5, 2) NOT NULL DEFAULT 9.00,
  sgst_rate_percent         NUMERIC(5, 2) NOT NULL DEFAULT 9.00,
  cgst_amount               NUMERIC(12, 2) NOT NULL DEFAULT 0,
  sgst_amount               NUMERIC(12, 2) NOT NULL DEFAULT 0,
  igst_amount               NUMERIC(12, 2) NOT NULL DEFAULT 0,
  tax_amount                NUMERIC(12, 2) NOT NULL DEFAULT 0,
  total_amount              NUMERIC(12, 2) NOT NULL DEFAULT 0,
  amount_paid               NUMERIC(12, 2) NOT NULL DEFAULT 0,
  status                    TEXT NOT NULL DEFAULT 'issued',
  issued_at                 TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  due_at                    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  paid_at                   TIMESTAMPTZ NULL,
  gateway_reference         TEXT NULL,
  notes                     TEXT NULL,
  created_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at                TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT subscription_invoices_number_unique UNIQUE (invoice_number),
  CONSTRAINT subscription_invoices_cycle_check CHECK (billing_cycle IN ('monthly', 'yearly')),
  CONSTRAINT subscription_invoices_status_check CHECK (
    status IN ('draft', 'issued', 'paid', 'partially_paid', 'failed', 'refunded', 'void')
  ),
  CONSTRAINT subscription_invoices_amounts_nonneg CHECK (
    subtotal_amount >= 0 AND
    discount_amount >= 0 AND
    taxable_amount >= 0 AND
    tax_amount >= 0 AND
    total_amount >= 0 AND
    amount_paid >= 0
  )
);

CREATE INDEX IF NOT EXISTS idx_subscription_invoices_org_issued
  ON public.subscription_invoices (organization_id, issued_at DESC);

CREATE INDEX IF NOT EXISTS idx_subscription_invoices_sub
  ON public.subscription_invoices (subscription_id);

COMMENT ON TABLE public.subscription_invoices IS 'Tax-compliant INR SaaS subscription invoices for PG owner organizations.';

CREATE TABLE IF NOT EXISTS public.payment_transactions (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id        UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  subscription_id        UUID NOT NULL REFERENCES public.owner_subscriptions(id) ON DELETE CASCADE,
  invoice_id             UUID NULL REFERENCES public.subscription_invoices(id) ON DELETE SET NULL,
  target_plan_id         UUID NOT NULL REFERENCES public.subscription_plans(id) ON DELETE RESTRICT,
  target_billing_cycle   TEXT NOT NULL DEFAULT 'monthly',
  coupon_id              UUID NULL REFERENCES public.promotional_coupons(id) ON DELETE SET NULL,
  gateway_provider       TEXT NOT NULL DEFAULT 'razorpay',
  gateway_mode           TEXT NOT NULL DEFAULT 'test',
  gateway_order_id       TEXT NOT NULL,
  gateway_payment_id     TEXT NULL,
  gateway_refund_id      TEXT NULL,
  payment_method         TEXT NULL,
  currency               TEXT NOT NULL DEFAULT 'INR',
  amount                 NUMERIC(12, 2) NOT NULL,
  refunded_amount        NUMERIC(12, 2) NOT NULL DEFAULT 0,
  status                 TEXT NOT NULL DEFAULT 'created',
  signature_verified     BOOLEAN NOT NULL DEFAULT false,
  idempotency_key        TEXT NOT NULL,
  webhook_event_id       TEXT NULL,
  failure_code           TEXT NULL,
  failure_reason         TEXT NULL,
  raw_payload            JSONB NOT NULL DEFAULT '{}'::jsonb,
  initiated_by_user_id   UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  verified_at            TIMESTAMPTZ NULL,
  created_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at             TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT payment_transactions_order_unique UNIQUE (gateway_order_id),
  CONSTRAINT payment_transactions_payment_unique UNIQUE (gateway_payment_id),
  CONSTRAINT payment_transactions_idem_unique UNIQUE (idempotency_key),
  CONSTRAINT payment_transactions_webhook_unique UNIQUE (webhook_event_id),
  CONSTRAINT payment_transactions_cycle_check CHECK (target_billing_cycle IN ('monthly', 'yearly')),
  CONSTRAINT payment_transactions_mode_check CHECK (gateway_mode IN ('test', 'live')),
  CONSTRAINT payment_transactions_status_check CHECK (
    status IN ('created', 'pending', 'captured', 'failed', 'refunded', 'partially_refunded')
  ),
  CONSTRAINT payment_transactions_amounts_check CHECK (
    amount > 0 AND refunded_amount >= 0 AND refunded_amount <= amount
  )
);

CREATE INDEX IF NOT EXISTS idx_payment_transactions_org_created
  ON public.payment_transactions (organization_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_payment_transactions_status
  ON public.payment_transactions (status, created_at DESC);

COMMENT ON TABLE public.payment_transactions IS 'Idempotent SaaS payment gateway order, verification, webhook, and refund ledger.';

CREATE TABLE IF NOT EXISTS public.subscription_usage (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id    UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  properties_count   INTEGER NOT NULL DEFAULT 0,
  rooms_count        INTEGER NOT NULL DEFAULT 0,
  beds_count         INTEGER NOT NULL DEFAULT 0,
  tenants_count      INTEGER NOT NULL DEFAULT 0,
  staff_count        INTEGER NOT NULL DEFAULT 0,
  last_computed_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT subscription_usage_org_unique UNIQUE (organization_id),
  CONSTRAINT subscription_usage_counts_nonneg CHECK (
    properties_count >= 0 AND
    rooms_count >= 0 AND
    beds_count >= 0 AND
    tenants_count >= 0 AND
    staff_count >= 0
  )
);

CREATE TABLE IF NOT EXISTS public.subscription_events (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id    UUID NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  subscription_id    UUID NOT NULL REFERENCES public.owner_subscriptions(id) ON DELETE CASCADE,
  actor_user_id      UUID NULL REFERENCES public.users(id) ON DELETE SET NULL,
  event_type         TEXT NOT NULL,
  from_plan_code     TEXT NULL,
  to_plan_code       TEXT NULL,
  metadata           JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_subscription_events_org_created
  ON public.subscription_events (organization_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_subscription_events_sub_created
  ON public.subscription_events (subscription_id, created_at DESC);

-- Grants & PostgreSQL Row-Level Security across all 5 SaaS tables
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.owner_subscriptions,
  public.subscription_invoices,
  public.payment_transactions,
  public.subscription_usage,
  public.subscription_events
TO roomorah_app;

ALTER TABLE public.owner_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.owner_subscriptions FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS owner_subscriptions_tenant_isolation ON public.owner_subscriptions;
CREATE POLICY owner_subscriptions_tenant_isolation
  ON public.owner_subscriptions
  FOR ALL
  USING (app.is_auth_system_context() OR organization_id = app.current_organization_id())
  WITH CHECK (app.is_auth_system_context() OR organization_id = app.current_organization_id());

ALTER TABLE public.subscription_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_invoices FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS subscription_invoices_tenant_isolation ON public.subscription_invoices;
CREATE POLICY subscription_invoices_tenant_isolation
  ON public.subscription_invoices
  FOR ALL
  USING (app.is_auth_system_context() OR organization_id = app.current_organization_id())
  WITH CHECK (app.is_auth_system_context() OR organization_id = app.current_organization_id());

ALTER TABLE public.payment_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_transactions FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS payment_transactions_tenant_isolation ON public.payment_transactions;
CREATE POLICY payment_transactions_tenant_isolation
  ON public.payment_transactions
  FOR ALL
  USING (app.is_auth_system_context() OR organization_id = app.current_organization_id())
  WITH CHECK (app.is_auth_system_context() OR organization_id = app.current_organization_id());

ALTER TABLE public.subscription_usage ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_usage FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS subscription_usage_tenant_isolation ON public.subscription_usage;
CREATE POLICY subscription_usage_tenant_isolation
  ON public.subscription_usage
  FOR ALL
  USING (app.is_auth_system_context() OR organization_id = app.current_organization_id())
  WITH CHECK (app.is_auth_system_context() OR organization_id = app.current_organization_id());

ALTER TABLE public.subscription_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscription_events FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS subscription_events_tenant_isolation ON public.subscription_events;
CREATE POLICY subscription_events_tenant_isolation
  ON public.subscription_events
  FOR ALL
  USING (app.is_auth_system_context() OR organization_id = app.current_organization_id())
  WITH CHECK (app.is_auth_system_context() OR organization_id = app.current_organization_id());

COMMIT;
