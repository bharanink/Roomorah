-- =============================================================================
-- Migration: 0016_notifications.sql
-- Purpose:   Create organization-scoped actionable notifications table supporting
--            Phase 4 alerts and extensible to future rent, payment & booking events.
-- Rollback:  DROP TABLE IF EXISTS public.notifications;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.notifications (
  id               UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  UUID         NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  user_id          UUID         REFERENCES public.users(id) ON DELETE CASCADE,
  property_id      UUID,
  category         VARCHAR(32)  NOT NULL,
  severity         VARCHAR(16)  NOT NULL DEFAULT 'info',
  notification_key VARCHAR(120),
  title            VARCHAR(180) NOT NULL,
  message          TEXT         NOT NULL,
  action_path      VARCHAR(255),
  metadata         JSONB        NOT NULL DEFAULT '{}'::jsonb,
  is_read          BOOLEAN      NOT NULL DEFAULT false,
  read_at          TIMESTAMPTZ,
  resolved_at      TIMESTAMPTZ,
  created_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT notifications_org_property_fkey FOREIGN KEY (organization_id, property_id)
    REFERENCES public.properties(organization_id, id) ON DELETE NO ACTION,
  CONSTRAINT notifications_category_check CHECK (
    category IN (
      'onboarding',
      'business_profile',
      'property',
      'security',
      'rent',
      'payment',
      'booking',
      'complaint',
      'maintenance',
      'announcement'
    )
  ),
  CONSTRAINT notifications_severity_check CHECK (
    severity IN ('info', 'warning', 'error', 'success')
  )
);

COMMENT ON TABLE public.notifications IS 'Persistent organization-scoped alerts and future rent/payment/complaint notifications.';

CREATE UNIQUE INDEX IF NOT EXISTS idx_notifications_active_org_key
  ON public.notifications (organization_id, notification_key)
  WHERE resolved_at IS NULL AND notification_key IS NOT NULL;

DROP TRIGGER IF EXISTS trg_notifications_updated_at ON public.notifications;
CREATE TRIGGER trg_notifications_updated_at
  BEFORE UPDATE ON public.notifications
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.notifications TO roomorah_app;

ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS notifications_tenant_isolation ON public.notifications;
CREATE POLICY notifications_tenant_isolation ON public.notifications
  USING (
    (
      organization_id = app.current_organization_id()
      AND (user_id IS NULL OR user_id = app.current_user_id())
    )
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    (
      organization_id = app.current_organization_id()
      AND (user_id IS NULL OR user_id = app.current_user_id())
    )
    OR app.is_auth_system_context()
  );

COMMIT;
