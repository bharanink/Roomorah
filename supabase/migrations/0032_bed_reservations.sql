-- =============================================================================
-- Migration: 0032_bed_reservations.sql
-- Purpose:   Create future bed_reservations with PostgreSQL daterange overlap
--            prevention against active reservations and open allocations.
-- Rollback:  DROP TABLE IF EXISTS public.bed_reservations;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.bed_reservations (
  id                      UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id         UUID           NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  tenant_id               UUID           NOT NULL,
  property_id             UUID           NOT NULL,
  room_id                 UUID           NOT NULL,
  bed_id                  UUID           NOT NULL,
  reservation_code        VARCHAR(32)    NOT NULL,
  reservation_start_date  DATE           NOT NULL,
  expected_move_in_date   DATE           NOT NULL,
  expiry_date             DATE           NOT NULL,
  agreed_monthly_rent     NUMERIC(12,2)  NOT NULL,
  security_deposit        NUMERIC(12,2)  NOT NULL DEFAULT 0.00,
  status                  VARCHAR(24)    NOT NULL DEFAULT 'pending',
  cancellation_reason     TEXT,
  cancelled_at            TIMESTAMPTZ,
  converted_allocation_id UUID,
  converted_at            TIMESTAMPTZ,
  notes                   TEXT,
  created_by_user_id      UUID           REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at              TIMESTAMPTZ    NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CONSTRAINT bed_reservations_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT bed_reservations_org_code_key UNIQUE (organization_id, reservation_code),
  CONSTRAINT bed_reservations_org_tenant_fkey FOREIGN KEY (organization_id, tenant_id)
    REFERENCES public.tenants(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT bed_reservations_org_prop_room_bed_fkey FOREIGN KEY (organization_id, property_id, room_id, bed_id)
    REFERENCES public.beds(organization_id, property_id, room_id, id) ON DELETE RESTRICT,
  CONSTRAINT bed_reservations_converted_allocation_fkey FOREIGN KEY (organization_id, converted_allocation_id)
    REFERENCES public.bed_allocations(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT bed_reservations_dates_check CHECK (
    expected_move_in_date >= reservation_start_date
    AND expiry_date >= reservation_start_date
  ),
  CONSTRAINT bed_reservations_rent_check CHECK (agreed_monthly_rent >= 0),
  CONSTRAINT bed_reservations_deposit_check CHECK (security_deposit >= 0),
  CONSTRAINT bed_reservations_status_check CHECK (
    status IN ('pending', 'confirmed', 'checked_in', 'cancelled', 'expired')
  )
);

COMMENT ON TABLE public.bed_reservations IS 'Future bed reservations with daterange overlap checks and conversion into bed allocations.';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'bed_allocations_source_reservation_fkey'
  ) THEN
    ALTER TABLE public.bed_allocations
      ADD CONSTRAINT bed_allocations_source_reservation_fkey
      FOREIGN KEY (organization_id, source_reservation_id)
      REFERENCES public.bed_reservations(organization_id, id) ON DELETE RESTRICT;
  END IF;
END
$$;

CREATE OR REPLACE FUNCTION app.enforce_bed_reservation_no_overlap()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_bed_status    VARCHAR(24);
  v_room_status   VARCHAR(24);
  v_tenant_status VARCHAR(24);
  v_conflict      UUID;
BEGIN
  SELECT b.status, r.status
  INTO v_bed_status, v_room_status
  FROM public.beds b
  JOIN public.rooms r
    ON r.id = b.room_id AND r.organization_id = b.organization_id
  WHERE b.id = NEW.bed_id
    AND b.organization_id = NEW.organization_id
  FOR UPDATE OF b;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'reservation_bed_not_found';
  END IF;

  SELECT t.status
  INTO v_tenant_status
  FROM public.tenants t
  WHERE t.id = NEW.tenant_id
    AND t.organization_id = NEW.organization_id
  FOR UPDATE OF t;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'reservation_tenant_not_found';
  END IF;

  IF TG_OP = 'UPDATE' AND OLD.status IS DISTINCT FROM NEW.status THEN
    IF NOT (
      (OLD.status = 'pending'   AND NEW.status IN ('confirmed', 'checked_in', 'cancelled', 'expired')) OR
      (OLD.status = 'confirmed' AND NEW.status IN ('checked_in', 'cancelled', 'expired'))
    ) THEN
      RAISE EXCEPTION 'invalid_reservation_status_transition';
    END IF;
  END IF;

  IF NEW.status IN ('pending', 'confirmed') THEN
    IF v_room_status <> 'active' THEN
      RAISE EXCEPTION 'cannot_reserve_bed_in_non_active_room';
    END IF;
    IF v_bed_status IN ('maintenance', 'inactive') THEN
      RAISE EXCEPTION 'cannot_reserve_maintenance_or_inactive_bed';
    END IF;
    IF v_tenant_status IN ('blacklisted', 'archived', 'inactive') THEN
      RAISE EXCEPTION 'reservation_tenant_ineligible';
    END IF;

    -- Prevent overlapping active reservations on the same bed
    SELECT r2.id
    INTO v_conflict
    FROM public.bed_reservations r2
    WHERE r2.organization_id = NEW.organization_id
      AND r2.bed_id = NEW.bed_id
      AND r2.id IS DISTINCT FROM NEW.id
      AND r2.status IN ('pending', 'confirmed')
      AND daterange(r2.reservation_start_date, GREATEST(r2.expiry_date, r2.expected_move_in_date), '[]')
          && daterange(NEW.reservation_start_date, GREATEST(NEW.expiry_date, NEW.expected_move_in_date), '[]')
    LIMIT 1;

    IF FOUND THEN
      RAISE EXCEPTION 'overlapping_bed_reservation';
    END IF;

    -- Prevent overlapping active allocations on the same bed
    SELECT a.id
    INTO v_conflict
    FROM public.bed_allocations a
    WHERE a.organization_id = NEW.organization_id
      AND a.bed_id = NEW.bed_id
      AND a.status IN ('reserved', 'confirmed', 'checked_in')
      AND daterange(a.start_date, COALESCE(a.expected_end_date, '9999-12-31'::date), '[]')
          && daterange(NEW.reservation_start_date, GREATEST(NEW.expiry_date, NEW.expected_move_in_date), '[]')
    LIMIT 1;

    IF FOUND THEN
      RAISE EXCEPTION 'overlapping_active_allocation';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_bed_reservations_no_overlap ON public.bed_reservations;
CREATE TRIGGER trg_bed_reservations_no_overlap
  BEFORE INSERT OR UPDATE ON public.bed_reservations
  FOR EACH ROW
  EXECUTE FUNCTION app.enforce_bed_reservation_no_overlap();

DROP TRIGGER IF EXISTS trg_bed_reservations_updated_at ON public.bed_reservations;
CREATE TRIGGER trg_bed_reservations_updated_at
  BEFORE UPDATE ON public.bed_reservations
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.bed_reservations TO roomorah_app;

ALTER TABLE public.bed_reservations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bed_reservations FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS bed_reservations_tenant_isolation ON public.bed_reservations;
CREATE POLICY bed_reservations_tenant_isolation ON public.bed_reservations
  USING (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  );

COMMIT;
