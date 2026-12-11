-- =============================================================================
-- Migration: 0010_property_settings.sql
-- Purpose:   Create property operational settings table with composite FK
--            enforcing same-organization property ownership and RLS isolation.
-- Rollback:  DROP TABLE IF EXISTS public.property_settings;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.property_settings (
  id                 UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id    UUID         NOT NULL,
  property_id        UUID         NOT NULL UNIQUE,
  check_in_policy    VARCHAR(120) NOT NULL DEFAULT '12:00 PM onwards',
  check_out_policy   VARCHAR(120) NOT NULL DEFAULT '11:00 AM',
  reception_phone    VARCHAR(32),
  emergency_contact  VARCHAR(120),
  visitor_policy     TEXT,
  food_available     VARCHAR(24)  NOT NULL DEFAULT 'optional',
  wifi_available     BOOLEAN      NOT NULL DEFAULT true,
  laundry_available  BOOLEAN      NOT NULL DEFAULT false,
  parking_available  BOOLEAN      NOT NULL DEFAULT false,
  house_rules        TEXT,
  extra_settings     JSONB        NOT NULL DEFAULT '{}'::jsonb,
  created_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT property_settings_org_prop_key UNIQUE (organization_id, property_id),
  CONSTRAINT property_settings_org_property_fkey
    FOREIGN KEY (organization_id, property_id)
    REFERENCES public.properties (organization_id, id)
    ON DELETE CASCADE,
  CONSTRAINT property_settings_food_check CHECK (
    food_available IN ('available', 'not_available', 'optional')
  )
);

COMMENT ON TABLE public.property_settings IS 'Operational policies and amenity defaults for each PG property.';
COMMENT ON CONSTRAINT property_settings_org_property_fkey ON public.property_settings IS 'Prevents linking settings to a property in another organization.';

DROP TRIGGER IF EXISTS trg_property_settings_updated_at ON public.property_settings;
CREATE TRIGGER trg_property_settings_updated_at
  BEFORE UPDATE ON public.property_settings
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.property_settings TO roomorah_app;

ALTER TABLE public.property_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.property_settings FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS property_settings_tenant_isolation ON public.property_settings;
CREATE POLICY property_settings_tenant_isolation ON public.property_settings
  USING (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  );

COMMIT;
