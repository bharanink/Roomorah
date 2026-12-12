-- =============================================================================
-- Migration: 0027_tenant_notes.sql
-- Purpose:   Create private internal staff notes per PG tenant with strict
--            organization-scoped RLS.
-- Rollback:  DROP TABLE IF EXISTS public.tenant_notes;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.tenant_notes (
  id                 UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id    UUID        NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  tenant_id          UUID        NOT NULL,
  content            TEXT        NOT NULL,
  created_by_user_id UUID        REFERENCES public.users(id) ON DELETE RESTRICT,
  updated_by_user_id UUID        REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT tn_org_tenant_fkey FOREIGN KEY (organization_id, tenant_id)
    REFERENCES public.tenants(organization_id, id) ON DELETE RESTRICT
);

DROP TRIGGER IF EXISTS trg_tenant_notes_updated_at ON public.tenant_notes;
CREATE TRIGGER trg_tenant_notes_updated_at
  BEFORE UPDATE ON public.tenant_notes
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.tenant_notes TO roomorah_app;

ALTER TABLE public.tenant_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_notes FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tn_tenant_isolation ON public.tenant_notes;
CREATE POLICY tn_tenant_isolation ON public.tenant_notes
  USING (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  );

COMMIT;
