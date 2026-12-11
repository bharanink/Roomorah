-- =============================================================================
-- Migration: 0012_onboarding_progress.sql
-- Purpose:   Persist multi-step organization onboarding progress across sessions.
-- Rollback:  DROP TABLE IF EXISTS public.onboarding_progress;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.onboarding_progress (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  UUID        NOT NULL UNIQUE REFERENCES public.organizations(id) ON DELETE RESTRICT,
  current_step     SMALLINT    NOT NULL DEFAULT 1,
  completed_steps  INTEGER[]   NOT NULL DEFAULT ARRAY[]::INTEGER[],
  is_completed     BOOLEAN     NOT NULL DEFAULT false,
  completed_at     TIMESTAMPTZ,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT onboarding_current_step_check CHECK (current_step BETWEEN 1 AND 6)
);

COMMENT ON TABLE public.onboarding_progress IS 'Tracks persistent 6-step onboarding progress per organization.';

DROP TRIGGER IF EXISTS trg_onboarding_progress_updated_at ON public.onboarding_progress;
CREATE TRIGGER trg_onboarding_progress_updated_at
  BEFORE UPDATE ON public.onboarding_progress
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.onboarding_progress TO roomorah_app;

ALTER TABLE public.onboarding_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.onboarding_progress FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS onboarding_progress_tenant_isolation ON public.onboarding_progress;
CREATE POLICY onboarding_progress_tenant_isolation ON public.onboarding_progress
  USING (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  );

COMMIT;
