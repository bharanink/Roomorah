-- =============================================================================
-- Migration: 0001_initial_foundation.sql
-- Purpose:   Establish schemas, helper functions for transaction-local context,
--            migration tracking, and Phase 1 foundation tables.
-- Rollback:  DROP TABLE IF EXISTS public.system_heartbeats, public.platform_metadata;
--            DROP FUNCTION IF EXISTS app.set_updated_at(), app.current_user_id(),
--              app.current_organization_id(), app.is_auth_system_context();
--            DROP SCHEMA IF EXISTS app;
-- =============================================================================

BEGIN;

CREATE SCHEMA IF NOT EXISTS app;

COMMENT ON SCHEMA app IS 'Internal helper functions for Roomorah transaction-local RLS context and triggers.';

-- Migration history table for SQL-first tracking outside or alongside Supabase CLI
CREATE TABLE IF NOT EXISTS public.schema_migrations (
  version     VARCHAR(128) PRIMARY KEY,
  checksum    VARCHAR(64)  NOT NULL,
  applied_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.schema_migrations IS 'Tracks applied SQL-first database migrations in chronological order.';

-- Phase 1 foundation tables
CREATE TABLE IF NOT EXISTS public.platform_metadata (
  key         VARCHAR(100) PRIMARY KEY,
  value       TEXT         NOT NULL,
  description VARCHAR(255),
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.platform_metadata IS 'Key-value platform foundation configuration entries.';

CREATE TABLE IF NOT EXISTS public.system_heartbeats (
  id          UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  service     VARCHAR(64)  NOT NULL,
  status      VARCHAR(32)  NOT NULL,
  checked_at  TIMESTAMPTZ  NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.system_heartbeats IS 'Diagnostic service connectivity heartbeats.';

-- Shared updated_at trigger helper
CREATE OR REPLACE FUNCTION app.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END;
$$;

-- Transaction-local authenticated user ID (NULL when unset)
CREATE OR REPLACE FUNCTION app.current_user_id()
RETURNS UUID
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('app.current_user_id', true), '')::uuid;
$$;

-- Transaction-local active organization ID (NULL when unset)
CREATE OR REPLACE FUNCTION app.current_organization_id()
RETURNS UUID
LANGUAGE sql
STABLE
AS $$
  SELECT NULLIF(current_setting('app.current_organization_id', true), '')::uuid;
$$;

-- Transaction-local flag reserved strictly for unauthenticated/cross-org auth workflows
CREATE OR REPLACE FUNCTION app.is_auth_system_context()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
AS $$
  SELECT COALESCE(current_setting('app.auth_context', true), '') = 'system_auth';
$$;

DROP TRIGGER IF EXISTS trg_platform_metadata_updated_at ON public.platform_metadata;
CREATE TRIGGER trg_platform_metadata_updated_at
  BEFORE UPDATE ON public.platform_metadata
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

COMMIT;
