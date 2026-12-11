-- =============================================================================
-- Migration: 0005_security_policies.sql
-- Purpose:   Configure least-privilege non-owner application role (roomorah_app),
--            revoke unrestricted PUBLIC access, and enforce Row-Level Security
--            (ENABLE + FORCE ROW LEVEL SECURITY) using transaction-local
--            PostgreSQL settings established by Fastify.
-- Rollback:  DROP POLICY IF EXISTS ...; ALTER TABLE ... DISABLE ROW LEVEL SECURITY;
-- =============================================================================

BEGIN;

-- Create non-privileged runtime database role without BYPASSRLS
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'roomorah_app') THEN
    CREATE ROLE roomorah_app NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOBYPASSRLS;
  END IF;
END $$;

-- Remove unrestricted defaults for PUBLIC / anon / authenticated roles where applicable
REVOKE ALL ON SCHEMA public FROM PUBLIC;
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM PUBLIC;

-- Grant controlled schema & table privileges to roomorah_app
GRANT USAGE ON SCHEMA public TO roomorah_app;
GRANT USAGE ON SCHEMA app TO roomorah_app;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA app TO roomorah_app;

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.platform_metadata,
  public.system_heartbeats,
  public.users,
  public.refresh_sessions,
  public.email_verification_tokens,
  public.password_reset_tokens,
  public.organizations,
  public.organization_memberships,
  public.roles,
  public.permissions,
  public.role_permissions
TO roomorah_app;

GRANT SELECT ON public.schema_migrations TO roomorah_app;

-- Enable and FORCE RLS on user, session, token, organization, and RBAC tables
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users FORCE ROW LEVEL SECURITY;

ALTER TABLE public.refresh_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refresh_sessions FORCE ROW LEVEL SECURITY;

ALTER TABLE public.email_verification_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_verification_tokens FORCE ROW LEVEL SECURITY;

ALTER TABLE public.password_reset_tokens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.password_reset_tokens FORCE ROW LEVEL SECURITY;

ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organizations FORCE ROW LEVEL SECURITY;

ALTER TABLE public.organization_memberships ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.organization_memberships FORCE ROW LEVEL SECURITY;

ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles FORCE ROW LEVEL SECURITY;

-- Users policy: user sees/updates self, or auth system transaction
DROP POLICY IF EXISTS users_isolation_policy ON public.users;
CREATE POLICY users_isolation_policy ON public.users
  USING (
    id = app.current_user_id()
    OR app.is_auth_system_context()
    OR EXISTS (
      SELECT 1
      FROM public.organization_memberships m
      WHERE m.user_id = users.id
        AND m.organization_id = app.current_organization_id()
    )
  )
  WITH CHECK (
    id = app.current_user_id()
    OR app.is_auth_system_context()
  );

-- Refresh sessions policy: owner user or auth system transaction
DROP POLICY IF EXISTS refresh_sessions_isolation_policy ON public.refresh_sessions;
CREATE POLICY refresh_sessions_isolation_policy ON public.refresh_sessions
  USING (
    user_id = app.current_user_id()
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    user_id = app.current_user_id()
    OR app.is_auth_system_context()
  );

-- Verification & reset tokens: restricted to auth system transactions or owning user
DROP POLICY IF EXISTS email_tokens_isolation_policy ON public.email_verification_tokens;
CREATE POLICY email_tokens_isolation_policy ON public.email_verification_tokens
  USING (user_id = app.current_user_id() OR app.is_auth_system_context())
  WITH CHECK (user_id = app.current_user_id() OR app.is_auth_system_context());

DROP POLICY IF EXISTS password_reset_tokens_isolation_policy ON public.password_reset_tokens;
CREATE POLICY password_reset_tokens_isolation_policy ON public.password_reset_tokens
  USING (user_id = app.current_user_id() OR app.is_auth_system_context())
  WITH CHECK (user_id = app.current_user_id() OR app.is_auth_system_context());

-- Organizations policy: strictly current transaction organization_id (or auth system context)
-- Missing tenant context evaluates to NULL -> denied by default.
DROP POLICY IF EXISTS organizations_tenant_isolation ON public.organizations;
CREATE POLICY organizations_tenant_isolation ON public.organizations
  USING (
    id = app.current_organization_id()
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    id = app.current_organization_id()
    OR app.is_auth_system_context()
  );

-- Organization memberships policy: strictly scoped to active transaction organization_id
DROP POLICY IF EXISTS org_memberships_tenant_isolation ON public.organization_memberships;
CREATE POLICY org_memberships_tenant_isolation ON public.organization_memberships
  USING (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  );

-- Roles policy: system roles readable by authenticated queries; custom roles strictly org-scoped
DROP POLICY IF EXISTS roles_tenant_isolation ON public.roles;
CREATE POLICY roles_tenant_isolation ON public.roles
  USING (
    is_system_role = true
    OR organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    (is_system_role = false AND organization_id = app.current_organization_id())
    OR app.is_auth_system_context()
  );

COMMIT;
