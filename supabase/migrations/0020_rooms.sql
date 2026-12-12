-- =============================================================================
-- Migration: 0020_rooms.sql
-- Purpose:   Create PG rooms linked strictly via composite FK to organization,
--            property, building, and floor with room-number uniqueness & NUMERIC pricing.
-- Rollback:  DROP TABLE IF EXISTS public.rooms;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.rooms (
  id               UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  UUID           NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  property_id      UUID           NOT NULL,
  building_id      UUID           NOT NULL,
  floor_id         UUID           NOT NULL,
  room_number      VARCHAR(40)    NOT NULL,
  room_name        VARCHAR(120),
  room_type        VARCHAR(24)    NOT NULL DEFAULT 'single',
  max_capacity     SMALLINT       NOT NULL DEFAULT 1,
  monthly_rent     NUMERIC(12,2)  NOT NULL DEFAULT 0.00,
  security_deposit NUMERIC(12,2),
  description      TEXT,
  amenities        TEXT[]         NOT NULL DEFAULT ARRAY[]::TEXT[],
  status           VARCHAR(24)    NOT NULL DEFAULT 'active',
  images           JSONB          NOT NULL DEFAULT '[]'::jsonb,
  created_at       TIMESTAMPTZ    NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CONSTRAINT rooms_org_prop_bldg_floor_fkey FOREIGN KEY (organization_id, property_id, building_id, floor_id)
    REFERENCES public.floors(organization_id, property_id, building_id, id) ON DELETE RESTRICT,
  CONSTRAINT rooms_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT rooms_org_prop_id_key UNIQUE (organization_id, property_id, id),
  CONSTRAINT rooms_type_check CHECK (
    room_type IN ('single', 'double', 'triple', 'dormitory', 'custom')
  ),
  CONSTRAINT rooms_capacity_check CHECK (max_capacity BETWEEN 1 AND 50),
  CONSTRAINT rooms_monthly_rent_check CHECK (monthly_rent >= 0),
  CONSTRAINT rooms_security_deposit_check CHECK (security_deposit IS NULL OR security_deposit >= 0),
  CONSTRAINT rooms_status_check CHECK (status IN ('active', 'maintenance', 'inactive', 'archived'))
);

COMMENT ON TABLE public.rooms IS 'PG rooms within a building and floor. Real occupancy comes from child bed records.';

-- Enforce case-insensitive unique room numbers inside a building for non-archived rooms
CREATE UNIQUE INDEX IF NOT EXISTS idx_rooms_building_number_active_unique
  ON public.rooms (organization_id, building_id, upper(room_number))
  WHERE status <> 'archived';

DROP TRIGGER IF EXISTS trg_rooms_updated_at ON public.rooms;
CREATE TRIGGER trg_rooms_updated_at
  BEFORE UPDATE ON public.rooms
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.rooms TO roomorah_app;

ALTER TABLE public.rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rooms FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS rooms_tenant_isolation ON public.rooms;
CREATE POLICY rooms_tenant_isolation ON public.rooms
  USING (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  );

COMMIT;
