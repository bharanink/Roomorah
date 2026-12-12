-- =============================================================================
-- Migration: 0031_bed_allocations.sql
-- Purpose:   Create bed_allocations table with composite foreign keys to beds
--            and tenants, single-active-per-bed/tenant unique safeguards,
--            lifecycle transition & locking trigger, and forced PostgreSQL RLS.
-- Rollback:  DROP TABLE IF EXISTS public.bed_allocations;
-- =============================================================================

BEGIN;

-- Ensure composite uniqueness on public.beds so allocations & reservations
-- can strictly reference (organization_id, property_id, room_id, bed_id).
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'beds_org_id_key'
  ) THEN
    ALTER TABLE public.beds
      ADD CONSTRAINT beds_org_id_key UNIQUE (organization_id, id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'beds_org_prop_room_id_key'
  ) THEN
    ALTER TABLE public.beds
      ADD CONSTRAINT beds_org_prop_room_id_key UNIQUE (organization_id, property_id, room_id, id);
  END IF;
END
$$;

CREATE TABLE IF NOT EXISTS public.bed_allocations (
  id                    UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id       UUID           NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  tenant_id             UUID           NOT NULL,
  property_id           UUID           NOT NULL,
  room_id               UUID           NOT NULL,
  bed_id                UUID           NOT NULL,
  source_reservation_id UUID,
  allocation_code       VARCHAR(32)    NOT NULL,
  start_date            DATE           NOT NULL,
  expected_end_date     DATE,
  actual_checkin_at     TIMESTAMPTZ,
  actual_checkout_at    TIMESTAMPTZ,
  agreed_monthly_rent   NUMERIC(12,2)  NOT NULL,
  security_deposit      NUMERIC(12,2)  NOT NULL DEFAULT 0.00,
  status                VARCHAR(24)    NOT NULL DEFAULT 'confirmed',
  special_instructions  TEXT,
  cancellation_reason   TEXT,
  assigned_staff_user_id UUID          REFERENCES public.users(id) ON DELETE RESTRICT,
  created_by_user_id    UUID           REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at            TIMESTAMPTZ    NOT NULL DEFAULT now(),
  updated_at            TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CONSTRAINT bed_allocations_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT bed_allocations_org_code_key UNIQUE (organization_id, allocation_code),
  CONSTRAINT bed_allocations_org_tenant_fkey FOREIGN KEY (organization_id, tenant_id)
    REFERENCES public.tenants(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT bed_allocations_org_prop_room_bed_fkey FOREIGN KEY (organization_id, property_id, room_id, bed_id)
    REFERENCES public.beds(organization_id, property_id, room_id, id) ON DELETE RESTRICT,
  CONSTRAINT bed_allocations_dates_check CHECK (
    expected_end_date IS NULL OR expected_end_date >= start_date
  ),
  CONSTRAINT bed_allocations_rent_check CHECK (agreed_monthly_rent >= 0),
  CONSTRAINT bed_allocations_deposit_check CHECK (security_deposit >= 0),
  CONSTRAINT bed_allocations_status_check CHECK (
    status IN ('reserved', 'confirmed', 'checked_in', 'checked_out', 'cancelled', 'expired', 'transferred')
  )
);

COMMENT ON TABLE public.bed_allocations IS 'Tenant-to-bed allocations storing historical agreed rent, deposit, and stay lifecycle.';

-- Physically guarantee at most ONE open allocation per bed and per tenant inside an organization
CREATE UNIQUE INDEX IF NOT EXISTS idx_bed_allocations_one_open_per_bed
  ON public.bed_allocations (organization_id, bed_id)
  WHERE status IN ('reserved', 'confirmed', 'checked_in');

CREATE UNIQUE INDEX IF NOT EXISTS idx_bed_allocations_one_open_per_tenant
  ON public.bed_allocations (organization_id, tenant_id)
  WHERE status IN ('reserved', 'confirmed', 'checked_in');

CREATE OR REPLACE FUNCTION app.enforce_bed_allocation_integrity()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_bed_status    VARCHAR(24);
  v_room_status   VARCHAR(24);
  v_tenant_status VARCHAR(24);
BEGIN
  -- Serialize allocation inserts/updates on both the target bed and tenant
  SELECT b.status, r.status
  INTO v_bed_status, v_room_status
  FROM public.beds b
  JOIN public.rooms r
    ON r.id = b.room_id AND r.organization_id = b.organization_id
  WHERE b.id = NEW.bed_id
    AND b.organization_id = NEW.organization_id
  FOR UPDATE OF b;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'allocation_bed_not_found';
  END IF;

  SELECT t.status
  INTO v_tenant_status
  FROM public.tenants t
  WHERE t.id = NEW.tenant_id
    AND t.organization_id = NEW.organization_id
  FOR UPDATE OF t;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'allocation_tenant_not_found';
  END IF;

  IF TG_OP = 'INSERT' THEN
    IF NEW.status IN ('reserved', 'confirmed', 'checked_in') THEN
      IF v_room_status <> 'active' THEN
        RAISE EXCEPTION 'cannot_allocate_bed_in_non_active_room';
      END IF;
      IF v_bed_status IN ('maintenance', 'inactive', 'occupied') THEN
        RAISE EXCEPTION 'allocation_bed_unavailable';
      END IF;
      IF v_tenant_status IN ('blacklisted', 'archived', 'inactive') THEN
        RAISE EXCEPTION 'allocation_tenant_ineligible';
      END IF;
    END IF;
  ELSIF TG_OP = 'UPDATE' AND OLD.status IS DISTINCT FROM NEW.status THEN
    IF NOT (
      (OLD.status = 'reserved'   AND NEW.status IN ('confirmed', 'checked_in', 'cancelled', 'expired')) OR
      (OLD.status = 'confirmed'  AND NEW.status IN ('checked_in', 'cancelled', 'expired')) OR
      (OLD.status = 'checked_in' AND NEW.status IN ('checked_out', 'transferred'))
    ) THEN
      RAISE EXCEPTION 'invalid_allocation_status_transition';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_bed_allocations_integrity ON public.bed_allocations;
CREATE TRIGGER trg_bed_allocations_integrity
  BEFORE INSERT OR UPDATE ON public.bed_allocations
  FOR EACH ROW
  EXECUTE FUNCTION app.enforce_bed_allocation_integrity();

DROP TRIGGER IF EXISTS trg_bed_allocations_updated_at ON public.bed_allocations;
CREATE TRIGGER trg_bed_allocations_updated_at
  BEFORE UPDATE ON public.bed_allocations
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.bed_allocations TO roomorah_app;

ALTER TABLE public.bed_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bed_allocations FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS bed_allocations_tenant_isolation ON public.bed_allocations;
CREATE POLICY bed_allocations_tenant_isolation ON public.bed_allocations
  USING (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  );

COMMIT;
