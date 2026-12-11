-- =============================================================================
-- Migration: 0006_audit_logs.sql
-- Purpose:   Create immutable append-only audit_logs table for security,
--            authentication, organization, and RBAC events with RLS isolation.
-- Rollback:  DROP TABLE IF EXISTS public.audit_logs;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id               UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id    UUID         REFERENCES public.users(id) ON DELETE RESTRICT,
  organization_id  UUID         REFERENCES public.organizations(id) ON DELETE RESTRICT,
  action           VARCHAR(80)  NOT NULL,
  target_type      VARCHAR(60)  NOT NULL,
  target_id        VARCHAR(128),
  metadata         JSONB        NOT NULL DEFAULT '{}'::jsonb,
  ip_address       VARCHAR(64),
  created_at       TIMESTAMPTZ  NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.audit_logs IS 'Append-only audit trail for auth, RBAC role changes, and multi-tenant actions.';
COMMENT ON COLUMN public.audit_logs.actor_user_id IS 'User who triggered the action; RESTRICT deletion preserves audit integrity.';

-- Least-privilege grants: append-only (SELECT + INSERT only for roomorah_app)
GRANT SELECT, INSERT ON public.audit_logs TO roomorah_app;

ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS audit_logs_tenant_isolation ON public.audit_logs;
CREATE POLICY audit_logs_tenant_isolation ON public.audit_logs
  FOR SELECT
  USING (
    organization_id = app.current_organization_id()
    OR (organization_id IS NULL AND actor_user_id = app.current_user_id())
    OR app.is_auth_system_context()
  );

DROP POLICY IF EXISTS audit_logs_insert_policy ON public.audit_logs;
CREATE POLICY audit_logs_insert_policy ON public.audit_logs
  FOR INSERT
  WITH CHECK (
    organization_id = app.current_organization_id()
    OR (organization_id IS NULL AND actor_user_id = app.current_user_id())
    OR app.is_auth_system_context()
  );

COMMIT;
