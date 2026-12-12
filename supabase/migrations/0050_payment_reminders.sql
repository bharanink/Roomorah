-- =============================================================================
-- Migration: 0050_payment_reminders.sql
-- Purpose:   Create payment_reminders schedules and payment_reminder_logs
--            with opt-out preferences, multi-channel tracking, deduplication,
--            and forced RLS.
-- Rollback:  DROP TABLE IF EXISTS public.payment_reminder_logs;
--            DROP TABLE IF EXISTS public.payment_reminders;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.payment_reminders (
  id                       UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id          UUID         NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  property_id              UUID,
  schedule_name            VARCHAR(120) NOT NULL,
  upcoming_due_days        SMALLINT     NOT NULL DEFAULT 3,
  remind_due_today         BOOLEAN      NOT NULL DEFAULT true,
  overdue_interval_days    SMALLINT     NOT NULL DEFAULT 3,
  remind_partial_balance   BOOLEAN      NOT NULL DEFAULT true,
  channel_in_app           BOOLEAN      NOT NULL DEFAULT true,
  channel_email            BOOLEAN      NOT NULL DEFAULT true,
  channel_whatsapp         BOOLEAN      NOT NULL DEFAULT false,
  is_enabled               BOOLEAN      NOT NULL DEFAULT true,
  opted_out_tenant_ids     UUID[]       NOT NULL DEFAULT '{}',
  created_by_user_id       UUID         REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at               TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at               TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT prem_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT prem_org_prop_fkey FOREIGN KEY (organization_id, property_id)
    REFERENCES public.properties(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT prem_days_check CHECK (upcoming_due_days >= 0 AND upcoming_due_days <= 30 AND overdue_interval_days >= 1 AND overdue_interval_days <= 30)
);

CREATE TABLE IF NOT EXISTS public.payment_reminder_logs (
  id                UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id   UUID         NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  reminder_id       UUID,
  invoice_id        UUID         NOT NULL,
  tenant_id         UUID         NOT NULL,
  trigger_type      VARCHAR(32)  NOT NULL,
  channel           VARCHAR(24)  NOT NULL,
  recipient         VARCHAR(160),
  dedup_key         VARCHAR(180) NOT NULL,
  delivery_status   VARCHAR(24)  NOT NULL DEFAULT 'sent',
  message_preview   TEXT,
  error_message     TEXT,
  sent_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
  created_at        TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT prl_org_dedup_unique UNIQUE (organization_id, dedup_key),
  CONSTRAINT prl_org_reminder_fkey FOREIGN KEY (organization_id, reminder_id)
    REFERENCES public.payment_reminders(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT prl_org_invoice_fkey FOREIGN KEY (organization_id, invoice_id)
    REFERENCES public.invoices(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT prl_org_tenant_fkey FOREIGN KEY (organization_id, tenant_id)
    REFERENCES public.tenants(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT prl_trigger_check CHECK (
    trigger_type IN ('upcoming_due', 'due_today', 'overdue', 'partial_balance')
  ),
  CONSTRAINT prl_channel_check CHECK (channel IN ('in_app', 'email', 'whatsapp')),
  CONSTRAINT prl_status_check CHECK (
    delivery_status IN ('sent', 'skipped_opt_out', 'failed', 'not_configured')
  )
);

DROP TRIGGER IF EXISTS trg_prem_updated_at ON public.payment_reminders;
CREATE TRIGGER trg_prem_updated_at
  BEFORE UPDATE ON public.payment_reminders
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

GRANT SELECT, INSERT, UPDATE ON public.payment_reminders TO roomorah_app;
GRANT SELECT, INSERT ON public.payment_reminder_logs TO roomorah_app;

ALTER TABLE public.payment_reminders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_reminders FORCE ROW LEVEL SECURITY;
ALTER TABLE public.payment_reminder_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_reminder_logs FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS prem_tenant_isolation ON public.payment_reminders;
CREATE POLICY prem_tenant_isolation ON public.payment_reminders
  USING (organization_id = app.current_organization_id() OR app.is_auth_system_context())
  WITH CHECK (organization_id = app.current_organization_id() OR app.is_auth_system_context());

DROP POLICY IF EXISTS prl_tenant_isolation ON public.payment_reminder_logs;
CREATE POLICY prl_tenant_isolation ON public.payment_reminder_logs
  USING (organization_id = app.current_organization_id() OR app.is_auth_system_context())
  WITH CHECK (organization_id = app.current_organization_id() OR app.is_auth_system_context());

COMMIT;
