-- =============================================================================
-- Migration: 0035_allocation_history.sql
-- Purpose:   Immutable lifecycle audit trail for bed allocations, reservations,
--            check-ins, transfers, check-outs, cancellations, and expiries.
-- Rollback:  DROP TABLE IF EXISTS public.allocation_history;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.allocation_history (
  id              UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID           NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  allocation_id   UUID,
  reservation_id  UUID,
  tenant_id       UUID           NOT NULL,
  property_id     UUID           NOT NULL,
  room_id         UUID           NOT NULL,
  bed_id          UUID           NOT NULL,
  event_type      VARCHAR(32)    NOT NULL,
  previous_status VARCHAR(24),
  new_status      VARCHAR(24)    NOT NULL,
  monthly_rent    NUMERIC(12,2),
  effective_at    TIMESTAMPTZ    NOT NULL DEFAULT now(),
  reason          TEXT,
  metadata        JSONB          NOT NULL DEFAULT '{}'::jsonb,
  actor_user_id   UUID           REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at      TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CONSTRAINT ah_org_tenant_fkey FOREIGN KEY (organization_id, tenant_id)
    REFERENCES public.tenants(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT ah_org_alloc_fkey FOREIGN KEY (organization_id, allocation_id)
    REFERENCES public.bed_allocations(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT ah_org_res_fkey FOREIGN KEY (organization_id, reservation_id)
    REFERENCES public.bed_reservations(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT ah_org_bed_fkey FOREIGN KEY (organization_id, property_id, room_id, bed_id)
    REFERENCES public.beds(organization_id, property_id, room_id, id) ON DELETE RESTRICT,
  CONSTRAINT ah_target_presence_check CHECK (
    allocation_id IS NOT NULL OR reservation_id IS NOT NULL
  ),
  CONSTRAINT ah_event_type_check CHECK (
    event_type IN (
      'allocation_created',
      'allocation_confirmed',
      'reservation_created',
      'reservation_confirmed',
      'reservation_converted',
      'reservation_cancelled',
      'reservation_expired',
      'checked_in',
      'transferred_out',
      'transferred_in',
      'checked_out',
      'allocation_cancelled',
      'allocation_expired'
    )
  )
);

GRANT SELECT, INSERT ON public.allocation_history TO roomorah_app;

ALTER TABLE public.allocation_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.allocation_history FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS ah_tenant_isolation ON public.allocation_history;
CREATE POLICY ah_tenant_isolation ON public.allocation_history
  USING (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  );

COMMIT;
