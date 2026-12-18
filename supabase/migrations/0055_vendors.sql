-- =============================================================================
-- Migration: 0055_vendors.sql
-- Purpose:   Create organization-scoped vendors table with optional GSTIN,
--            restricted payment details JSONB, and forced RLS.
-- Rollback:  DROP TABLE IF EXISTS public.vendors;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.vendors (
  id                 UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id    UUID          NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  vendor_code        VARCHAR(40)   NOT NULL,
  vendor_name        VARCHAR(160)  NOT NULL,
  business_name      VARCHAR(180),
  contact_person     VARCHAR(120),
  phone_number       VARCHAR(32)   NOT NULL,
  email              VARCHAR(255),
  address            TEXT,
  gstin              VARCHAR(32),
  vendor_category    VARCHAR(64)   NOT NULL DEFAULT 'general',
  payment_details    JSONB         NOT NULL DEFAULT '{}'::jsonb,
  notes              TEXT,
  status             VARCHAR(24)   NOT NULL DEFAULT 'active',
  created_by_user_id UUID          REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at         TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT vnd_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT vnd_org_code_key UNIQUE (organization_id, vendor_code),
  CONSTRAINT vnd_status_check CHECK (status IN ('active', 'inactive', 'archived'))
);

DROP TRIGGER IF EXISTS trg_vendors_updated_at ON public.vendors;
CREATE TRIGGER trg_vendors_updated_at
  BEFORE UPDATE ON public.vendors
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

ALTER TABLE public.vendors ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.vendors FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS vendors_tenant_isolation ON public.vendors;
CREATE POLICY vendors_tenant_isolation ON public.vendors
  USING (app.is_auth_system_context() OR organization_id = app.current_organization_id())
  WITH CHECK (app.is_auth_system_context() OR organization_id = app.current_organization_id());

GRANT SELECT, INSERT, UPDATE ON TABLE public.vendors TO roomorah_app;

COMMIT;
