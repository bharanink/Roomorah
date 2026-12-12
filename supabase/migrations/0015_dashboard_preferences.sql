-- =============================================================================
-- Migration: 0015_dashboard_preferences.sql
-- Purpose:   Persist per-user, per-organization owner dashboard property filter
--            and default reporting period preferences with strict RLS.
-- Rollback:  DROP TABLE IF EXISTS public.dashboard_preferences;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.dashboard_preferences (
  id                   UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id      UUID        NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  user_id              UUID        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  selected_property_id UUID,
  default_period       VARCHAR(16) NOT NULL DEFAULT '30d',
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT dashboard_preferences_org_user_key UNIQUE (organization_id, user_id),
  CONSTRAINT dashboard_preferences_org_property_fkey FOREIGN KEY (organization_id, selected_property_id)
    REFERENCES public.properties(organization_id, id) ON DELETE NO ACTION,
  CONSTRAINT dashboard_preferences_period_check CHECK (
    default_period IN ('7d', '30d', '3m', '6m', '12m', 'custom')
  )
);

COMMENT ON TABLE public.dashboard_preferences IS 'Stores per-user persistent property filter and analytics date period per organization.';

DROP TRIGGER IF EXISTS trg_dashboard_preferences_updated_at ON public.dashboard_preferences;
CREATE TRIGGER trg_dashboard_preferences_updated_at
  BEFORE UPDATE ON public.dashboard_preferences
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.dashboard_preferences TO roomorah_app;

ALTER TABLE public.dashboard_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.dashboard_preferences FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS dashboard_preferences_tenant_user_isolation ON public.dashboard_preferences;
CREATE POLICY dashboard_preferences_tenant_user_isolation ON public.dashboard_preferences
  USING (
    (
      organization_id = app.current_organization_id()
      AND user_id = app.current_user_id()
    )
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    (
      organization_id = app.current_organization_id()
      AND user_id = app.current_user_id()
    )
    OR app.is_auth_system_context()
  );

COMMIT;
