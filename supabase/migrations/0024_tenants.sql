-- =============================================================================
-- Migration: 0024_tenants.sql
-- Purpose:   Create multi-tenant PG resident/tenant directory table with
--            auto-generated readable tenant_code, normalized duplicate checks,
--            configurable custom_fields, and forced PostgreSQL RLS.
-- Rollback:  DROP TABLE IF EXISTS public.tenants;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.tenants (
  id                     UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id        UUID         NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  property_id            UUID,
  tenant_code            VARCHAR(32)  NOT NULL,
  full_name              VARCHAR(160) NOT NULL,
  photo_path             VARCHAR(512),
  photo_mime_type        VARCHAR(64),
  date_of_birth          DATE,
  gender                 VARCHAR(24),
  phone_number           VARCHAR(24)  NOT NULL,
  alternate_phone        VARCHAR(24),
  email                  VARCHAR(255),
  normalized_email       VARCHAR(255),
  current_address        TEXT,
  permanent_address      TEXT,
  occupation             VARCHAR(120),
  organization_or_college VARCHAR(160),
  designation_or_course  VARCHAR(120),
  status                 VARCHAR(24)  NOT NULL DEFAULT 'pending',
  status_reason          TEXT,
  custom_fields          JSONB        NOT NULL DEFAULT '{}'::jsonb,
  registered_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  created_by_user_id     UUID         REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at             TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT tenants_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT tenants_org_code_key UNIQUE (organization_id, tenant_code),
  CONSTRAINT tenants_org_property_fkey FOREIGN KEY (organization_id, property_id)
    REFERENCES public.properties(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT tenants_gender_check CHECK (
    gender IS NULL OR gender IN ('male', 'female', 'other', 'prefer_not_to_say')
  ),
  CONSTRAINT tenants_status_check CHECK (
    status IN ('pending', 'active', 'inactive', 'blacklisted', 'archived')
  )
);

COMMENT ON TABLE public.tenants IS 'Organization-scoped PG tenants/residents registered prior to or alongside room allocation.';
COMMENT ON COLUMN public.tenants.tenant_code IS 'Human-readable organization-unique tenant identifier (e.g. TEN-2026-0001).';

-- Prevent duplicate active/pending tenants with same phone or normalized email inside one organization
CREATE UNIQUE INDEX IF NOT EXISTS idx_tenants_org_phone_active_unique
  ON public.tenants (organization_id, phone_number)
  WHERE status <> 'archived';

CREATE UNIQUE INDEX IF NOT EXISTS idx_tenants_org_email_active_unique
  ON public.tenants (organization_id, normalized_email)
  WHERE normalized_email IS NOT NULL AND status <> 'archived';

DROP TRIGGER IF EXISTS trg_tenants_updated_at ON public.tenants;
CREATE TRIGGER trg_tenants_updated_at
  BEFORE UPDATE ON public.tenants
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.tenants TO roomorah_app;

ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenants FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tenants_tenant_isolation ON public.tenants;
CREATE POLICY tenants_tenant_isolation ON public.tenants
  USING (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  );

COMMIT;
