-- =============================================================================
-- Migration: 0047_gateway_orders_and_events.sql
-- Purpose:   Create payment_gateway_orders and payment_gateway_events for
--            Razorpay order tracking, signature verification, and idempotent
--            raw webhook event processing with forced RLS.
-- Rollback:  DROP TABLE IF EXISTS public.payment_gateway_events;
--            DROP TABLE IF EXISTS public.payment_gateway_orders;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.payment_gateway_orders (
  id                  UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id     UUID           NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  property_id         UUID           NOT NULL,
  tenant_id           UUID           NOT NULL,
  invoice_id          UUID           NOT NULL,
  payment_id          UUID,
  provider            VARCHAR(32)    NOT NULL DEFAULT 'razorpay',
  mode                VARCHAR(16)    NOT NULL DEFAULT 'test',
  gateway_order_id    VARCHAR(120)   NOT NULL,
  key_id              VARCHAR(120),
  receipt_ref         VARCHAR(80)    NOT NULL,
  currency            CHAR(3)        NOT NULL DEFAULT 'INR',
  amount              NUMERIC(12,2)  NOT NULL,
  status              VARCHAR(24)    NOT NULL DEFAULT 'created',
  gateway_payload     JSONB          NOT NULL DEFAULT '{}'::jsonb,
  created_by_user_id  UUID           REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at          TIMESTAMPTZ    NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CONSTRAINT pgo_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT pgo_gateway_order_unique UNIQUE (gateway_order_id),
  CONSTRAINT pgo_org_prop_fkey FOREIGN KEY (organization_id, property_id)
    REFERENCES public.properties(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT pgo_org_tenant_fkey FOREIGN KEY (organization_id, tenant_id)
    REFERENCES public.tenants(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT pgo_org_invoice_fkey FOREIGN KEY (organization_id, invoice_id)
    REFERENCES public.invoices(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT pgo_org_payment_fkey FOREIGN KEY (organization_id, payment_id)
    REFERENCES public.payments(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT pgo_amount_positive CHECK (amount > 0),
  CONSTRAINT pgo_status_check CHECK (status IN ('created', 'attempted', 'paid', 'failed'))
);

CREATE TABLE IF NOT EXISTS public.payment_gateway_events (
  id                  UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id     UUID         NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  gateway_order_row_id UUID,
  provider            VARCHAR(32)  NOT NULL DEFAULT 'razorpay',
  provider_event_id   VARCHAR(160) NOT NULL,
  event_type          VARCHAR(80)  NOT NULL,
  gateway_order_id    VARCHAR(120),
  gateway_payment_id  VARCHAR(120),
  signature_verified  BOOLEAN      NOT NULL DEFAULT false,
  processing_status   VARCHAR(24)  NOT NULL DEFAULT 'processed',
  raw_payload         JSONB        NOT NULL DEFAULT '{}'::jsonb,
  error_message       TEXT,
  processed_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT pge_provider_event_unique UNIQUE (provider, provider_event_id),
  CONSTRAINT pge_org_order_fkey FOREIGN KEY (organization_id, gateway_order_row_id)
    REFERENCES public.payment_gateway_orders(organization_id, id) ON DELETE RESTRICT
);

DROP TRIGGER IF EXISTS trg_pgo_updated_at ON public.payment_gateway_orders;
CREATE TRIGGER trg_pgo_updated_at
  BEFORE UPDATE ON public.payment_gateway_orders
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

GRANT SELECT, INSERT, UPDATE ON public.payment_gateway_orders TO roomorah_app;
GRANT SELECT, INSERT, UPDATE ON public.payment_gateway_events TO roomorah_app;

ALTER TABLE public.payment_gateway_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_gateway_orders FORCE ROW LEVEL SECURITY;
ALTER TABLE public.payment_gateway_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_gateway_events FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS pgo_tenant_isolation ON public.payment_gateway_orders;
CREATE POLICY pgo_tenant_isolation ON public.payment_gateway_orders
  USING (organization_id = app.current_organization_id() OR app.is_auth_system_context())
  WITH CHECK (organization_id = app.current_organization_id() OR app.is_auth_system_context());

DROP POLICY IF EXISTS pge_tenant_isolation ON public.payment_gateway_events;
CREATE POLICY pge_tenant_isolation ON public.payment_gateway_events
  USING (organization_id = app.current_organization_id() OR app.is_auth_system_context())
  WITH CHECK (organization_id = app.current_organization_id() OR app.is_auth_system_context());

COMMIT;
