-- =============================================================================
-- Migration: 0034_bed_transfer_history.sql
-- Purpose:   Immutable transfer ledger recording old and new properties,
--            rooms, beds, effective date, reason, and agreed rent changes.
-- Rollback:  DROP TABLE IF EXISTS public.bed_transfer_history;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.bed_transfer_history (
  id                   UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id      UUID           NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  tenant_id            UUID           NOT NULL,
  from_allocation_id   UUID           NOT NULL,
  to_allocation_id     UUID           NOT NULL,
  from_property_id     UUID           NOT NULL,
  from_room_id         UUID           NOT NULL,
  from_bed_id          UUID           NOT NULL,
  from_monthly_rent    NUMERIC(12,2)  NOT NULL,
  to_property_id       UUID           NOT NULL,
  to_room_id           UUID           NOT NULL,
  to_bed_id            UUID           NOT NULL,
  to_monthly_rent      NUMERIC(12,2)  NOT NULL,
  effective_date       DATE           NOT NULL,
  transfer_reason      TEXT           NOT NULL,
  performed_by_user_id UUID           REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at           TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CONSTRAINT bth_org_tenant_fkey FOREIGN KEY (organization_id, tenant_id)
    REFERENCES public.tenants(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT bth_from_alloc_fkey FOREIGN KEY (organization_id, from_allocation_id)
    REFERENCES public.bed_allocations(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT bth_to_alloc_fkey FOREIGN KEY (organization_id, to_allocation_id)
    REFERENCES public.bed_allocations(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT bth_from_bed_fkey FOREIGN KEY (organization_id, from_property_id, from_room_id, from_bed_id)
    REFERENCES public.beds(organization_id, property_id, room_id, id) ON DELETE RESTRICT,
  CONSTRAINT bth_to_bed_fkey FOREIGN KEY (organization_id, to_property_id, to_room_id, to_bed_id)
    REFERENCES public.beds(organization_id, property_id, room_id, id) ON DELETE RESTRICT,
  CONSTRAINT bth_different_alloc_check CHECK (from_allocation_id <> to_allocation_id),
  CONSTRAINT bth_different_bed_check CHECK (from_bed_id <> to_bed_id)
);

GRANT SELECT, INSERT ON public.bed_transfer_history TO roomorah_app;

ALTER TABLE public.bed_transfer_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bed_transfer_history FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS bth_tenant_isolation ON public.bed_transfer_history;
CREATE POLICY bth_tenant_isolation ON public.bed_transfer_history
  USING (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  );

COMMIT;
