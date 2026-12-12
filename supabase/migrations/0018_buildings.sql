-- =============================================================================
-- Migration: 0018_buildings.sql
-- Purpose:   Create buildings under PG properties (Property -> Building hierarchy)
--            with composite FKs, unique building codes per property, and forced RLS.
-- Rollback:  DROP TABLE IF EXISTS public.buildings;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.buildings (
  id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID         NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  property_id     UUID         NOT NULL,
  building_name   VARCHAR(120) NOT NULL,
  building_code   VARCHAR(40)  NOT NULL,
  description     TEXT,
  status          VARCHAR(24)  NOT NULL DEFAULT 'active',
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT buildings_org_property_fkey FOREIGN KEY (organization_id, property_id)
    REFERENCES public.properties(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT buildings_org_prop_code_key UNIQUE (organization_id, property_id, building_code),
  CONSTRAINT buildings_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT buildings_org_prop_id_key UNIQUE (organization_id, property_id, id),
  CONSTRAINT buildings_code_format_check CHECK (building_code ~ '^[A-Z0-9_-]+$'),
  CONSTRAINT buildings_status_check CHECK (status IN ('active', 'inactive', 'archived'))
);

COMMENT ON TABLE public.buildings IS 'Buildings or blocks inside a PG property (supports multi-building PG properties).';

DROP TRIGGER IF EXISTS trg_buildings_updated_at ON public.buildings;
CREATE TRIGGER trg_buildings_updated_at
  BEFORE UPDATE ON public.buildings
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.buildings TO roomorah_app;

ALTER TABLE public.buildings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.buildings FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS buildings_tenant_isolation ON public.buildings;
CREATE POLICY buildings_tenant_isolation ON public.buildings
  USING (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  );

COMMIT;
