-- =============================================================================
-- Migration: 0025_tenant_contacts_and_guardians.sql
-- Purpose:   Create emergency contacts and guardian records for tenants with
--            composite organization-tenant foreign keys and forced RLS.
-- Rollback:  DROP TABLE IF EXISTS public.tenant_guardians;
--            DROP TABLE IF EXISTS public.tenant_emergency_contacts;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.tenant_emergency_contacts (
  id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID         NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  tenant_id       UUID         NOT NULL,
  contact_name    VARCHAR(160) NOT NULL,
  relationship    VARCHAR(80)  NOT NULL,
  phone_number    VARCHAR(24)  NOT NULL,
  alternate_phone VARCHAR(24),
  address         TEXT,
  is_primary      BOOLEAN      NOT NULL DEFAULT true,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT tec_org_tenant_fkey FOREIGN KEY (organization_id, tenant_id)
    REFERENCES public.tenants(organization_id, id) ON DELETE RESTRICT
);

DROP TRIGGER IF EXISTS trg_tenant_emergency_contacts_updated_at ON public.tenant_emergency_contacts;
CREATE TRIGGER trg_tenant_emergency_contacts_updated_at
  BEFORE UPDATE ON public.tenant_emergency_contacts
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.tenant_emergency_contacts TO roomorah_app;

ALTER TABLE public.tenant_emergency_contacts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_emergency_contacts FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tec_tenant_isolation ON public.tenant_emergency_contacts;
CREATE POLICY tec_tenant_isolation ON public.tenant_emergency_contacts
  USING (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  );

CREATE TABLE IF NOT EXISTS public.tenant_guardians (
  id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID         NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  tenant_id       UUID         NOT NULL,
  guardian_name   VARCHAR(160) NOT NULL,
  relationship    VARCHAR(80)  NOT NULL,
  phone_number    VARCHAR(24)  NOT NULL,
  address         TEXT,
  is_primary      BOOLEAN      NOT NULL DEFAULT true,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT tg_org_tenant_fkey FOREIGN KEY (organization_id, tenant_id)
    REFERENCES public.tenants(organization_id, id) ON DELETE RESTRICT
);

DROP TRIGGER IF EXISTS trg_tenant_guardians_updated_at ON public.tenant_guardians;
CREATE TRIGGER trg_tenant_guardians_updated_at
  BEFORE UPDATE ON public.tenant_guardians
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.tenant_guardians TO roomorah_app;

ALTER TABLE public.tenant_guardians ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_guardians FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS tg_tenant_isolation ON public.tenant_guardians;
CREATE POLICY tg_tenant_isolation ON public.tenant_guardians
  USING (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  );

COMMIT;
