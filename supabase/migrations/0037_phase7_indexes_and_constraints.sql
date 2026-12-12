-- =============================================================================
-- Migration: 0037_phase7_indexes_and_constraints.sql
-- Purpose:   Performance indexes for availability calendar, active allocations,
--            expiring reservations, tenant stays, and transfer audit timelines.
-- =============================================================================

BEGIN;

CREATE INDEX IF NOT EXISTS idx_ba_org_status_dates
  ON public.bed_allocations (organization_id, status, start_date, expected_end_date);

CREATE INDEX IF NOT EXISTS idx_ba_org_prop_status
  ON public.bed_allocations (organization_id, property_id, status, start_date DESC);

CREATE INDEX IF NOT EXISTS idx_ba_org_tenant_created
  ON public.bed_allocations (organization_id, tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ba_org_bed_status
  ON public.bed_allocations (organization_id, bed_id, status);

CREATE INDEX IF NOT EXISTS idx_br_org_status_dates
  ON public.bed_reservations (organization_id, status, reservation_start_date, expiry_date);

CREATE INDEX IF NOT EXISTS idx_br_org_prop_status
  ON public.bed_reservations (organization_id, property_id, status);

CREATE INDEX IF NOT EXISTS idx_br_org_tenant_created
  ON public.bed_reservations (organization_id, tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_tci_org_tenant_checkin
  ON public.tenant_checkin_records (organization_id, tenant_id, checkin_at DESC);

CREATE INDEX IF NOT EXISTS idx_tco_org_tenant_checkout
  ON public.tenant_checkout_records (organization_id, tenant_id, checkout_at DESC);

CREATE INDEX IF NOT EXISTS idx_bth_org_tenant_effective
  ON public.bed_transfer_history (organization_id, tenant_id, effective_date DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ah_org_tenant_effective
  ON public.allocation_history (organization_id, tenant_id, effective_at DESC);

CREATE INDEX IF NOT EXISTS idx_ah_org_alloc_effective
  ON public.allocation_history (organization_id, allocation_id, effective_at DESC)
  WHERE allocation_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_ah_org_res_effective
  ON public.allocation_history (organization_id, reservation_id, effective_at DESC)
  WHERE reservation_id IS NOT NULL;

COMMIT;
