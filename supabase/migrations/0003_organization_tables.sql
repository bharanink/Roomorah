-- =============================================================================
-- Migration: 0003_organization_tables.sql
-- Purpose:   Create multi-tenant PG organizations and organization memberships.
-- Rollback:  DROP TABLE IF EXISTS public.organization_memberships, public.organizations;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.organizations (
  id             UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  name           VARCHAR(160) NOT NULL,
  slug           VARCHAR(160) NOT NULL,
  business_type  VARCHAR(40)  NOT NULL DEFAULT 'pg',
  owner_id       UUID         NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  status         VARCHAR(24)  NOT NULL DEFAULT 'active',
  created_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT organizations_slug_key UNIQUE (slug),
  CONSTRAINT organizations_business_type_check CHECK (business_type IN ('pg', 'hostel', 'coliving', 'rental')),
  CONSTRAINT organizations_status_check CHECK (status IN ('active', 'suspended', 'archived'))
);

COMMENT ON TABLE public.organizations IS 'Multi-tenant PG businesses/organizations. Every business record references an organization.';
COMMENT ON COLUMN public.organizations.owner_id IS 'Primary business owner user ID; restricted from cascading deletion.';

DROP TRIGGER IF EXISTS trg_organizations_updated_at ON public.organizations;
CREATE TRIGGER trg_organizations_updated_at
  BEFORE UPDATE ON public.organizations
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

CREATE TABLE IF NOT EXISTS public.organization_memberships (
  id               UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  UUID        NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  user_id          UUID        NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role_id          UUID        NOT NULL,
  status           VARCHAR(24) NOT NULL DEFAULT 'active',
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT organization_memberships_org_user_key UNIQUE (organization_id, user_id),
  CONSTRAINT organization_memberships_status_check CHECK (status IN ('active', 'invited', 'disabled'))
);

COMMENT ON TABLE public.organization_memberships IS 'Joins users to organizations with an organization-scoped role.';

DROP TRIGGER IF EXISTS trg_organization_memberships_updated_at ON public.organization_memberships;
CREATE TRIGGER trg_organization_memberships_updated_at
  BEFORE UPDATE ON public.organization_memberships
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

-- Link refresh_sessions.active_organization_id cleanly once organizations exists
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'refresh_sessions_active_org_fkey'
  ) THEN
    ALTER TABLE public.refresh_sessions
      ADD CONSTRAINT refresh_sessions_active_org_fkey
      FOREIGN KEY (active_organization_id)
      REFERENCES public.organizations(id)
      ON DELETE SET NULL;
  END IF;
END $$;

COMMIT;
