-- =============================================================================
-- Migration: 0009_properties.sql
-- Purpose:   Create multi-property PG registry scoped by organization_id with
--            unique property codes per organization and composite FK support.
-- Rollback:  DROP TABLE IF EXISTS public.properties;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.properties (
  id                  UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id     UUID         NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  property_name       VARCHAR(160) NOT NULL,
  property_code       VARCHAR(40)  NOT NULL,
  property_type       VARCHAR(40)  NOT NULL DEFAULT 'pg_accommodation',
  description         TEXT,
  contact_person      VARCHAR(120) NOT NULL,
  contact_phone       VARCHAR(32)  NOT NULL,
  email               VARCHAR(255),
  address_line_1      VARCHAR(255) NOT NULL,
  address_line_2      VARCHAR(255),
  city                VARCHAR(100) NOT NULL,
  district            VARCHAR(100) NOT NULL,
  state               VARCHAR(100) NOT NULL,
  postal_code         VARCHAR(20)  NOT NULL,
  country             VARCHAR(80)  NOT NULL DEFAULT 'India',
  accommodation_type  VARCHAR(24)  NOT NULL DEFAULT 'not_specified',
  status              VARCHAR(24)  NOT NULL DEFAULT 'active',
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT properties_org_code_key UNIQUE (organization_id, property_code),
  CONSTRAINT properties_org_id_composite_key UNIQUE (organization_id, id),
  CONSTRAINT properties_type_check CHECK (
    property_type IN ('pg_accommodation', 'hostel', 'coliving', 'rental_property', 'service_apartment')
  ),
  CONSTRAINT properties_accommodation_type_check CHECK (
    accommodation_type IN ('male', 'female', 'co_ed', 'not_specified')
  ),
  CONSTRAINT properties_status_check CHECK (
    status IN ('active', 'inactive', 'under_maintenance')
  )
);

COMMENT ON TABLE public.properties IS 'PG properties belonging to an organization. Supports multiple properties per organization.';
COMMENT ON CONSTRAINT properties_org_id_composite_key ON public.properties IS 'Enables composite FKs on child tables so properties cannot be linked across organizations.';

DROP TRIGGER IF EXISTS trg_properties_updated_at ON public.properties;
CREATE TRIGGER trg_properties_updated_at
  BEFORE UPDATE ON public.properties
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.properties TO roomorah_app;

ALTER TABLE public.properties ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.properties FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS properties_tenant_isolation ON public.properties;
CREATE POLICY properties_tenant_isolation ON public.properties
  USING (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  );

COMMIT;
