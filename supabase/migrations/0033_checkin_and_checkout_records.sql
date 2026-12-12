-- =============================================================================
-- Migration: 0033_checkin_and_checkout_records.sql
-- Purpose:   Create immutable check-in and check-out inspection & checklist
--            records tied transactionally to bed_allocations.
-- Rollback:  DROP TABLE IF EXISTS public.tenant_checkout_records;
--            DROP TABLE IF EXISTS public.tenant_checkin_records;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.tenant_checkin_records (
  id                        UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id           UUID           NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  allocation_id             UUID           NOT NULL,
  tenant_id                 UUID           NOT NULL,
  property_id               UUID           NOT NULL,
  room_id                   UUID           NOT NULL,
  bed_id                    UUID           NOT NULL,
  checkin_at                TIMESTAMPTZ    NOT NULL,
  expected_checkout_date    DATE,
  agreed_monthly_rent       NUMERIC(12,2)  NOT NULL,
  security_deposit          NUMERIC(12,2)  NOT NULL DEFAULT 0.00,
  identity_confirmed        BOOLEAN        NOT NULL DEFAULT false,
  documents_verified        BOOLEAN        NOT NULL DEFAULT false,
  bed_availability_confirmed BOOLEAN       NOT NULL DEFAULT false,
  room_condition_confirmed  BOOLEAN        NOT NULL DEFAULT false,
  room_condition_notes      TEXT,
  inventory_checklist       JSONB          NOT NULL DEFAULT '[]'::jsonb,
  special_instructions      TEXT,
  assigned_staff_user_id    UUID           REFERENCES public.users(id) ON DELETE RESTRICT,
  performed_by_user_id      UUID           REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at                TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CONSTRAINT tci_org_allocation_key UNIQUE (organization_id, allocation_id),
  CONSTRAINT tci_org_allocation_fkey FOREIGN KEY (organization_id, allocation_id)
    REFERENCES public.bed_allocations(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT tci_org_tenant_fkey FOREIGN KEY (organization_id, tenant_id)
    REFERENCES public.tenants(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT tci_org_bed_fkey FOREIGN KEY (organization_id, property_id, room_id, bed_id)
    REFERENCES public.beds(organization_id, property_id, room_id, id) ON DELETE RESTRICT,
  CONSTRAINT tci_rent_check CHECK (agreed_monthly_rent >= 0),
  CONSTRAINT tci_deposit_check CHECK (security_deposit >= 0)
);

CREATE TABLE IF NOT EXISTS public.tenant_checkout_records (
  id                          UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id             UUID         NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  allocation_id               UUID         NOT NULL,
  tenant_id                   UUID         NOT NULL,
  property_id                 UUID         NOT NULL,
  room_id                     UUID         NOT NULL,
  bed_id                      UUID         NOT NULL,
  checkout_at                 TIMESTAMPTZ  NOT NULL,
  checkout_reason             VARCHAR(160) NOT NULL,
  room_condition              VARCHAR(32)  NOT NULL,
  resulting_bed_status        VARCHAR(24)  NOT NULL DEFAULT 'available',
  damage_notes                TEXT,
  outstanding_balance_reference VARCHAR(160),
  inventory_return_checklist  JSONB        NOT NULL DEFAULT '[]'::jsonb,
  additional_notes            TEXT,
  staff_user_id               UUID         REFERENCES public.users(id) ON DELETE RESTRICT,
  performed_by_user_id        UUID         REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at                  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT tco_org_allocation_key UNIQUE (organization_id, allocation_id),
  CONSTRAINT tco_org_allocation_fkey FOREIGN KEY (organization_id, allocation_id)
    REFERENCES public.bed_allocations(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT tco_org_tenant_fkey FOREIGN KEY (organization_id, tenant_id)
    REFERENCES public.tenants(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT tco_org_bed_fkey FOREIGN KEY (organization_id, property_id, room_id, bed_id)
    REFERENCES public.beds(organization_id, property_id, room_id, id) ON DELETE RESTRICT,
  CONSTRAINT tco_room_condition_check CHECK (
    room_condition IN ('good', 'needs_cleaning', 'damaged', 'maintenance_required')
  ),
  CONSTRAINT tco_resulting_bed_status_check CHECK (
    resulting_bed_status IN ('available', 'maintenance')
  )
);

GRANT SELECT, INSERT ON public.tenant_checkin_records TO roomorah_app;
GRANT SELECT, INSERT ON public.tenant_checkout_records TO roomorah_app;

ALTER TABLE public.tenant_checkin_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_checkin_records FORCE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_checkout_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_checkout_records FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tci_tenant_isolation ON public.tenant_checkin_records;
CREATE POLICY tci_tenant_isolation ON public.tenant_checkin_records
  USING (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  );

DROP POLICY IF EXISTS tco_tenant_isolation ON public.tenant_checkout_records;
CREATE POLICY tco_tenant_isolation ON public.tenant_checkout_records
  USING (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  );

COMMIT;
