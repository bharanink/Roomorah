-- =============================================================================
-- Migration: 0021_beds.sql
-- Purpose:   Create beds inside PG rooms with unique bed codes, capacity & status
--            enforcement triggers (row-locked for concurrency safety), and forced RLS.
-- Rollback:  DROP TRIGGER IF EXISTS trg_beds_enforce_room_constraints ON public.beds;
--            DROP FUNCTION IF EXISTS app.enforce_bed_room_constraints();
--            DROP TABLE IF EXISTS public.beds;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.beds (
  id                   UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id      UUID          NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  property_id          UUID          NOT NULL,
  room_id              UUID          NOT NULL,
  bed_code             VARCHAR(40)   NOT NULL,
  bed_label            VARCHAR(80)   NOT NULL,
  monthly_rent         NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  security_deposit     NUMERIC(12,2),
  status               VARCHAR(24)   NOT NULL DEFAULT 'available',
  active_assignment_id UUID,
  description          TEXT,
  created_at           TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT beds_org_prop_room_fkey FOREIGN KEY (organization_id, property_id, room_id)
    REFERENCES public.rooms(organization_id, property_id, id) ON DELETE RESTRICT,
  CONSTRAINT beds_org_code_key UNIQUE (organization_id, bed_code),
  CONSTRAINT beds_org_room_label_key UNIQUE (organization_id, room_id, bed_label),
  CONSTRAINT beds_monthly_rent_check CHECK (monthly_rent >= 0),
  CONSTRAINT beds_security_deposit_check CHECK (security_deposit IS NULL OR security_deposit >= 0),
  CONSTRAINT beds_status_check CHECK (
    status IN ('available', 'occupied', 'reserved', 'maintenance', 'inactive')
  )
);

COMMENT ON TABLE public.beds IS 'Individual rent-bearing beds within a room, protected by row-locked capacity & status triggers.';

CREATE OR REPLACE FUNCTION app.enforce_bed_room_constraints()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_max_capacity INTEGER;
  v_room_status  VARCHAR(24);
  v_active_beds  INTEGER;
BEGIN
  -- Serialize concurrent operations on the parent room inside the current transaction
  SELECT r.max_capacity, r.status
  INTO v_max_capacity, v_room_status
  FROM public.rooms r
  WHERE r.id = NEW.room_id
    AND r.organization_id = NEW.organization_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'room_not_found_for_bed';
  END IF;

  -- Prevent booking/activating allocation when parent room itself is inactive, under maintenance, or archived
  IF NEW.status IN ('occupied', 'reserved') AND v_room_status <> 'active' THEN
    RAISE EXCEPTION 'cannot_allocate_bed_in_non_active_room';
  END IF;

  -- Maintenance and inactive beds must be explicitly restored to available before booking/occupancy
  IF TG_OP = 'UPDATE'
     AND OLD.status IN ('maintenance', 'inactive')
     AND NEW.status IN ('occupied', 'reserved') THEN
    RAISE EXCEPTION 'cannot_assign_maintenance_or_inactive_bed';
  END IF;

  IF TG_OP = 'INSERT' AND NEW.status IN ('occupied', 'reserved') THEN
    NULL;
  END IF;

  -- Prevent silently overwriting an occupied bed's active assignment with another tenant
  IF TG_OP = 'UPDATE'
     AND OLD.status = 'occupied'
     AND NEW.status = 'occupied'
     AND OLD.active_assignment_id IS NOT NULL
     AND NEW.active_assignment_id IS DISTINCT FROM OLD.active_assignment_id THEN
    RAISE EXCEPTION 'bed_already_occupied_by_active_tenant';
  END IF;

  -- Prevent total non-inactive beds (including occupied/reserved/available/maintenance) from exceeding room capacity
  IF NEW.status <> 'inactive' THEN
    SELECT COUNT(*)::int
    INTO v_active_beds
    FROM public.beds b
    WHERE b.room_id = NEW.room_id
      AND b.organization_id = NEW.organization_id
      AND b.status <> 'inactive'
      AND b.id IS DISTINCT FROM NEW.id;

    IF v_active_beds >= v_max_capacity THEN
      RAISE EXCEPTION 'room_capacity_exceeded';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_beds_enforce_room_constraints ON public.beds;
CREATE TRIGGER trg_beds_enforce_room_constraints
  BEFORE INSERT OR UPDATE ON public.beds
  FOR EACH ROW
  EXECUTE FUNCTION app.enforce_bed_room_constraints();

DROP TRIGGER IF EXISTS trg_beds_updated_at ON public.beds;
CREATE TRIGGER trg_beds_updated_at
  BEFORE UPDATE ON public.beds
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.beds TO roomorah_app;

ALTER TABLE public.beds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.beds FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS beds_tenant_isolation ON public.beds;
CREATE POLICY beds_tenant_isolation ON public.beds
  USING (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  );

COMMIT;
