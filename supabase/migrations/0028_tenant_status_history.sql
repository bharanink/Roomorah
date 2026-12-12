-- =============================================================================
-- Migration: 0028_tenant_status_history.sql
-- Purpose:   Create immutable status transition history ledger for PG tenants
--            enforcing auditability of blacklists, activations, and archival.
-- Rollback:  DROP TABLE IF EXISTS public.tenant_status_history;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.tenant_status_history (
  id                 UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id    UUID        NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  tenant_id          UUID        NOT NULL,
  previous_status    VARCHAR(24),
  new_status         VARCHAR(24) NOT NULL,
  reason             TEXT,
  changed_by_user_id UUID        REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT tsh_org_tenant_fkey FOREIGN KEY (organization_id, tenant_id)
    REFERENCES public.tenants(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT tsh_new_status_check CHECK (
    new_status IN ('pending', 'active', 'inactive', 'blacklisted', 'archived')
  )
);

GRANT SELECT, INSERT ON public.tenant_status_history TO roomorah_app;

ALTER TABLE public.tenant_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_status_history FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tsh_tenant_isolation ON public.tenant_status_history;
CREATE POLICY tsh_tenant_isolation ON public.tenant_status_history
  USING (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  );

COMMIT;
