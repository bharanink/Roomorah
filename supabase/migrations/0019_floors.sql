-- =============================================================================
-- Migration: 0019_floors.sql
-- Purpose:   Create configurable floors inside a PG building with unique floor
--            numbers per building, composite FKs, and forced RLS.
-- Rollback:  DROP TABLE IF EXISTS public.floors;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.floors (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID        NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  property_id     UUID        NOT NULL,
  building_id     UUID        NOT NULL,
  floor_number    SMALLINT    NOT NULL,
  floor_name      VARCHAR(80) NOT NULL,
  description     TEXT,
  status          VARCHAR(24) NOT NULL DEFAULT 'active',
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT floors_org_prop_building_fkey FOREIGN KEY (organization_id, property_id, building_id)
    REFERENCES public.buildings(organization_id, property_id, id) ON DELETE RESTRICT,
  CONSTRAINT floors_org_building_number_key UNIQUE (organization_id, building_id, floor_number),
  CONSTRAINT floors_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT floors_org_prop_bldg_id_key UNIQUE (organization_id, property_id, building_id, id),
  CONSTRAINT floors_number_range_check CHECK (floor_number BETWEEN -5 AND 100),
  CONSTRAINT floors_status_check CHECK (status IN ('active', 'inactive', 'archived'))
);

COMMENT ON TABLE public.floors IS 'Configurable floors belonging to a PG building.';

DROP TRIGGER IF EXISTS trg_floors_updated_at ON public.floors;
CREATE TRIGGER trg_floors_updated_at
  BEFORE UPDATE ON public.floors
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.floors TO roomorah_app;

ALTER TABLE public.floors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.floors FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS floors_tenant_isolation ON public.floors;
CREATE POLICY floors_tenant_isolation ON public.floors
  USING (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  );

COMMIT;
