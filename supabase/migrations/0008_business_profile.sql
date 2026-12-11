-- =============================================================================
-- Migration: 0008_business_profile.sql
-- Purpose:   Create organization-scoped business_profiles table with logo
--            storage path metadata and strict PostgreSQL RLS isolation.
-- Rollback:  DROP TABLE IF EXISTS public.business_profiles;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.business_profiles (
  id                   UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id      UUID         NOT NULL UNIQUE REFERENCES public.organizations(id) ON DELETE RESTRICT,
  business_name        VARCHAR(160) NOT NULL,
  display_name         VARCHAR(160) NOT NULL,
  business_type        VARCHAR(40)  NOT NULL DEFAULT 'pg_accommodation',
  logo_path            VARCHAR(512),
  logo_mime_type       VARCHAR(64),
  logo_size_bytes      INTEGER,
  primary_contact_name VARCHAR(120) NOT NULL,
  contact_email        VARCHAR(255) NOT NULL,
  contact_phone        VARCHAR(32)  NOT NULL,
  alternate_phone      VARCHAR(32),
  website              VARCHAR(255),
  address_line_1       VARCHAR(255) NOT NULL,
  address_line_2       VARCHAR(255),
  city                 VARCHAR(100) NOT NULL,
  district             VARCHAR(100) NOT NULL,
  state                VARCHAR(100) NOT NULL,
  postal_code          VARCHAR(20)  NOT NULL,
  country              VARCHAR(80)  NOT NULL DEFAULT 'India',
  description          TEXT,
  created_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT business_profiles_type_check CHECK (
    business_type IN ('pg_accommodation', 'hostel', 'coliving', 'rental_property', 'service_apartment')
  ),
  CONSTRAINT business_profiles_logo_size_check CHECK (
    logo_size_bytes IS NULL OR (logo_size_bytes > 0 AND logo_size_bytes <= 2097152)
  )
);

COMMENT ON TABLE public.business_profiles IS 'Organization-level PG business identity, contact, address, and private logo metadata.';
COMMENT ON COLUMN public.business_profiles.logo_path IS 'Private storage object key scoped under organizations/<organization_id>/logo/. Never stores public tokens.';

DROP TRIGGER IF EXISTS trg_business_profiles_updated_at ON public.business_profiles;
CREATE TRIGGER trg_business_profiles_updated_at
  BEFORE UPDATE ON public.business_profiles
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.business_profiles TO roomorah_app;

ALTER TABLE public.business_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_profiles FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS business_profiles_tenant_isolation ON public.business_profiles;
CREATE POLICY business_profiles_tenant_isolation ON public.business_profiles
  USING (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  );

COMMIT;
