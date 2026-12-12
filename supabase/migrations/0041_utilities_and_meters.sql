-- =============================================================================
-- Migration: 0041_utilities_and_meters.sql
-- Purpose:   Create utility_meters, utility_readings (preventing backward
--            readings without authorized correction), and split utility charge
--            allocations with forced PostgreSQL RLS.
-- Rollback:  DROP TABLE IF EXISTS public.utility_charge_allocations;
--            DROP TABLE IF EXISTS public.utility_readings;
--            DROP TABLE IF EXISTS public.utility_meters;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.utility_meters (
  id                 UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id    UUID          NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  property_id        UUID          NOT NULL,
  room_id            UUID,
  meter_number       VARCHAR(64)   NOT NULL,
  utility_type       VARCHAR(32)   NOT NULL DEFAULT 'electricity',
  meter_name         VARCHAR(120)  NOT NULL,
  allocation_method  VARCHAR(24)   NOT NULL DEFAULT 'per_bed',
  unit_rate          NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  status             VARCHAR(24)   NOT NULL DEFAULT 'active',
  created_at         TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT um_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT um_org_number_key UNIQUE (organization_id, property_id, meter_number),
  CONSTRAINT um_org_prop_fkey FOREIGN KEY (organization_id, property_id)
    REFERENCES public.properties(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT um_org_room_fkey FOREIGN KEY (organization_id, room_id)
    REFERENCES public.rooms(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT um_type_check CHECK (utility_type IN ('electricity', 'water', 'gas')),
  CONSTRAINT um_alloc_method_check CHECK (allocation_method IN ('equal', 'per_bed', 'custom')),
  CONSTRAINT um_rate_check CHECK (unit_rate >= 0),
  CONSTRAINT um_status_check CHECK (status IN ('active', 'inactive'))
);

CREATE TABLE IF NOT EXISTS public.utility_readings (
  id                   UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id      UUID          NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  meter_id             UUID          NOT NULL,
  property_id          UUID          NOT NULL,
  room_id              UUID,
  billing_period_key   VARCHAR(32)   NOT NULL,
  reading_date         DATE          NOT NULL,
  previous_reading     NUMERIC(12,2) NOT NULL,
  current_reading      NUMERIC(12,2) NOT NULL,
  units_consumed       NUMERIC(12,2) NOT NULL,
  price_per_unit       NUMERIC(12,2) NOT NULL,
  total_charge         NUMERIC(12,2) NOT NULL,
  allocation_method    VARCHAR(24)   NOT NULL DEFAULT 'per_bed',
  is_correction        BOOLEAN       NOT NULL DEFAULT false,
  correction_reason    TEXT,
  recorded_by_user_id  UUID          REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at           TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT ur_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT ur_org_meter_fkey FOREIGN KEY (organization_id, meter_id)
    REFERENCES public.utility_meters(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT ur_org_prop_fkey FOREIGN KEY (organization_id, property_id)
    REFERENCES public.properties(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT ur_org_room_fkey FOREIGN KEY (organization_id, room_id)
    REFERENCES public.rooms(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT ur_readings_monotonic_check CHECK (
    is_correction = true OR current_reading >= previous_reading
  ),
  CONSTRAINT ur_amounts_check CHECK (
    previous_reading >= 0 AND current_reading >= 0 AND price_per_unit >= 0 AND total_charge >= 0
  ),
  CONSTRAINT ur_method_check CHECK (allocation_method IN ('equal', 'per_bed', 'custom'))
);

CREATE TABLE IF NOT EXISTS public.utility_charge_allocations (
  id                   UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id      UUID          NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  reading_id           UUID          NOT NULL,
  tenant_id            UUID          NOT NULL,
  allocation_id        UUID,
  bed_id               UUID,
  additional_charge_id UUID,
  share_amount         NUMERIC(12,2) NOT NULL,
  created_at           TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT uca_org_reading_fkey FOREIGN KEY (organization_id, reading_id)
    REFERENCES public.utility_readings(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT uca_org_tenant_fkey FOREIGN KEY (organization_id, tenant_id)
    REFERENCES public.tenants(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT uca_org_alloc_fkey FOREIGN KEY (organization_id, allocation_id)
    REFERENCES public.bed_allocations(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT uca_org_bed_fkey FOREIGN KEY (organization_id, bed_id)
    REFERENCES public.beds(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT uca_org_charge_fkey FOREIGN KEY (organization_id, additional_charge_id)
    REFERENCES public.additional_charges(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT uca_share_check CHECK (share_amount >= 0)
);

DROP TRIGGER IF EXISTS trg_um_updated_at ON public.utility_meters;
CREATE TRIGGER trg_um_updated_at
  BEFORE UPDATE ON public.utility_meters
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.utility_meters TO roomorah_app;
GRANT SELECT, INSERT ON public.utility_readings TO roomorah_app;
GRANT SELECT, INSERT ON public.utility_charge_allocations TO roomorah_app;

ALTER TABLE public.utility_meters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.utility_meters FORCE ROW LEVEL SECURITY;
ALTER TABLE public.utility_readings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.utility_readings FORCE ROW LEVEL SECURITY;
ALTER TABLE public.utility_charge_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.utility_charge_allocations FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS um_tenant_isolation ON public.utility_meters;
CREATE POLICY um_tenant_isolation ON public.utility_meters
  USING (organization_id = app.current_organization_id() OR app.is_auth_system_context())
  WITH CHECK (organization_id = app.current_organization_id() OR app.is_auth_system_context());

DROP POLICY IF EXISTS ur_tenant_isolation ON public.utility_readings;
CREATE POLICY ur_tenant_isolation ON public.utility_readings
  USING (organization_id = app.current_organization_id() OR app.is_auth_system_context())
  WITH CHECK (organization_id = app.current_organization_id() OR app.is_auth_system_context());

DROP POLICY IF EXISTS uca_tenant_isolation ON public.utility_charge_allocations;
CREATE POLICY uca_tenant_isolation ON public.utility_charge_allocations
  USING (organization_id = app.current_organization_id() OR app.is_auth_system_context())
  WITH CHECK (organization_id = app.current_organization_id() OR app.is_auth_system_context());

COMMIT;
