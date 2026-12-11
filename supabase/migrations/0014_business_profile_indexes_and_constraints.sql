-- =============================================================================
-- Migration: 0014_business_profile_indexes_and_constraints.sql
-- Purpose:   Add Phase 3 search/filter indexes and non-blank text constraints
--            for business profiles, properties, preferences, and onboarding.
-- Rollback:  DROP INDEX IF EXISTS idx_properties_org_status, idx_properties_org_name,
--              idx_properties_org_city, idx_property_settings_org_prop,
--              idx_onboarding_org_completed;
-- =============================================================================

BEGIN;

CREATE INDEX IF NOT EXISTS idx_properties_org_status
  ON public.properties (organization_id, status);

CREATE INDEX IF NOT EXISTS idx_properties_org_name
  ON public.properties (organization_id, property_name);

CREATE INDEX IF NOT EXISTS idx_properties_org_city
  ON public.properties (organization_id, city);

CREATE INDEX IF NOT EXISTS idx_property_settings_org_prop
  ON public.property_settings (organization_id, property_id);

CREATE INDEX IF NOT EXISTS idx_onboarding_org_completed
  ON public.onboarding_progress (organization_id, is_completed);

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'business_profiles_name_not_blank_check'
  ) THEN
    ALTER TABLE public.business_profiles
      ADD CONSTRAINT business_profiles_name_not_blank_check
      CHECK (char_length(btrim(business_name)) >= 2 AND char_length(btrim(display_name)) >= 2);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'properties_name_code_not_blank_check'
  ) THEN
    ALTER TABLE public.properties
      ADD CONSTRAINT properties_name_code_not_blank_check
      CHECK (char_length(btrim(property_name)) >= 2 AND char_length(btrim(property_code)) >= 2);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'org_prefs_receipt_name_not_blank_check'
  ) THEN
    ALTER TABLE public.organization_preferences
      ADD CONSTRAINT org_prefs_receipt_name_not_blank_check
      CHECK (char_length(btrim(receipt_display_name)) >= 2);
  END IF;
END $$;

COMMIT;
