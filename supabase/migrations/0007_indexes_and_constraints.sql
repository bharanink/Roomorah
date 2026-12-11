-- =============================================================================
-- Migration: 0007_indexes_and_constraints.sql
-- Purpose:   Add performance indexes and data-integrity check constraints across
--            authentication, multi-tenant, RBAC, and audit tables.
-- Rollback:  DROP INDEX IF EXISTS idx_users_status, idx_refresh_sessions_user_active,
--              idx_email_tokens_user, idx_password_reset_tokens_user,
--              idx_organizations_owner, idx_org_memberships_user_status,
--              idx_org_memberships_org_status, idx_audit_logs_org_created,
--              idx_audit_logs_actor_created;
-- =============================================================================

BEGIN;

CREATE INDEX IF NOT EXISTS idx_users_status
  ON public.users (status);

CREATE INDEX IF NOT EXISTS idx_refresh_sessions_user_active
  ON public.refresh_sessions (user_id, revoked_at, expires_at);

CREATE INDEX IF NOT EXISTS idx_email_tokens_user
  ON public.email_verification_tokens (user_id, used_at, expires_at);

CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_user
  ON public.password_reset_tokens (user_id, used_at, expires_at);

CREATE INDEX IF NOT EXISTS idx_organizations_owner
  ON public.organizations (owner_id, status);

CREATE INDEX IF NOT EXISTS idx_org_memberships_user_status
  ON public.organization_memberships (user_id, status);

CREATE INDEX IF NOT EXISTS idx_org_memberships_org_status
  ON public.organization_memberships (organization_id, status);

CREATE INDEX IF NOT EXISTS idx_audit_logs_org_created
  ON public.audit_logs (organization_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_created
  ON public.audit_logs (actor_user_id, created_at DESC);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'organizations_name_not_blank_check'
  ) THEN
    ALTER TABLE public.organizations
      ADD CONSTRAINT organizations_name_not_blank_check
      CHECK (char_length(btrim(name)) >= 2);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'users_full_name_not_blank_check'
  ) THEN
    ALTER TABLE public.users
      ADD CONSTRAINT users_full_name_not_blank_check
      CHECK (char_length(btrim(full_name)) >= 2);
  END IF;
END $$;

COMMIT;
