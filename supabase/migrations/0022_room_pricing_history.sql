-- =============================================================================
-- Migration: 0022_room_pricing_history.sql
-- Purpose:   Create configurable per-room-type pricing defaults and immutable
--            room_pricing_history table for full monetary auditability.
-- Rollback:  DROP TABLE IF EXISTS public.room_pricing_history;
--            DROP TABLE IF EXISTS public.room_type_pricing_defaults;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.room_type_pricing_defaults (
  id                       UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id          UUID          NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  property_id              UUID,
  room_type                VARCHAR(24)   NOT NULL,
  default_monthly_rent     NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  default_security_deposit NUMERIC(12,2),
  created_at               TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at               TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT rtd_org_property_fkey FOREIGN KEY (organization_id, property_id)
    REFERENCES public.properties(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT rtd_room_type_check CHECK (
    room_type IN ('single', 'double', 'triple', 'dormitory', 'custom')
  ),
  CONSTRAINT rtd_rent_check CHECK (default_monthly_rent >= 0),
  CONSTRAINT rtd_deposit_check CHECK (default_security_deposit IS NULL OR default_security_deposit >= 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_rtd_org_default_unique
  ON public.room_type_pricing_defaults (organization_id, room_type)
  WHERE property_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_rtd_org_prop_unique
  ON public.room_type_pricing_defaults (organization_id, property_id, room_type)
  WHERE property_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_room_type_pricing_defaults_updated_at ON public.room_type_pricing_defaults;
CREATE TRIGGER trg_room_type_pricing_defaults_updated_at
  BEFORE UPDATE ON public.room_type_pricing_defaults
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.room_type_pricing_defaults TO roomorah_app;

ALTER TABLE public.room_type_pricing_defaults ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_type_pricing_defaults FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS rtd_tenant_isolation ON public.room_type_pricing_defaults;
CREATE POLICY rtd_tenant_isolation ON public.room_type_pricing_defaults
  USING (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  );

CREATE TABLE IF NOT EXISTS public.room_pricing_history (
  id                        UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id           UUID          NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  property_id               UUID,
  room_id                   UUID,
  bed_id                    UUID          REFERENCES public.beds(id) ON DELETE RESTRICT,
  pricing_scope             VARCHAR(16)   NOT NULL,
  room_type                 VARCHAR(24),
  previous_monthly_rent     NUMERIC(12,2),
  new_monthly_rent          NUMERIC(12,2) NOT NULL,
  previous_security_deposit NUMERIC(12,2),
  new_security_deposit      NUMERIC(12,2),
  effective_from            TIMESTAMPTZ   NOT NULL DEFAULT now(),
  changed_by_user_id        UUID          REFERENCES public.users(id) ON DELETE RESTRICT,
  reason                    VARCHAR(255),
  created_at                TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT rph_org_property_fkey FOREIGN KEY (organization_id, property_id)
    REFERENCES public.properties(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT rph_org_prop_room_fkey FOREIGN KEY (organization_id, property_id, room_id)
    REFERENCES public.rooms(organization_id, property_id, id) ON DELETE RESTRICT,
  CONSTRAINT rph_scope_check CHECK (pricing_scope IN ('room', 'bed', 'room_type')),
  CONSTRAINT rph_new_rent_check CHECK (new_monthly_rent >= 0),
  CONSTRAINT rph_new_deposit_check CHECK (new_security_deposit IS NULL OR new_security_deposit >= 0)
);

COMMENT ON TABLE public.room_pricing_history IS 'Immutable pricing audit ledger for rooms, beds, and room-type defaults.';

GRANT SELECT, INSERT ON public.room_pricing_history TO roomorah_app;

ALTER TABLE public.room_pricing_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.room_pricing_history FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS rph_tenant_isolation ON public.room_pricing_history;
CREATE POLICY rph_tenant_isolation ON public.room_pricing_history
  USING (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  );

COMMIT;
