-- =============================================================================
-- Migration: 0065_staff_and_roles.sql
-- Purpose:   Create staff designations (staff_roles), employee directory (staff),
--            and multi-property staff assignments with strict tenant isolation.
-- Rollback:  DROP TABLE IF EXISTS public.staff_property_assignments, public.staff, public.staff_roles;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.staff_roles (
  id                     UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id        UUID          REFERENCES public.organizations(id) ON DELETE RESTRICT,
  role_key               VARCHAR(64)   NOT NULL,
  display_name           VARCHAR(120)  NOT NULL,
  description            TEXT,
  rbac_role_name         VARCHAR(64),
  default_permissions    TEXT[]        NOT NULL DEFAULT ARRAY[]::TEXT[],
  is_system              BOOLEAN       NOT NULL DEFAULT false,
  is_active              BOOLEAN       NOT NULL DEFAULT true,
  created_at             TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ   NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_sr_system_key_unique
  ON public.staff_roles (role_key)
  WHERE organization_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_sr_org_key_unique
  ON public.staff_roles (organization_id, role_key)
  WHERE organization_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_staff_roles_updated_at ON public.staff_roles;
CREATE TRIGGER trg_staff_roles_updated_at
  BEFORE UPDATE ON public.staff_roles
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

INSERT INTO public.staff_roles (
  organization_id,
  role_key,
  display_name,
  description,
  rbac_role_name,
  default_permissions,
  is_system,
  is_active
)
VALUES
  (NULL, 'warden',   'Warden',   'Resident floor supervision, attendance & property operations', 'WARDEN', ARRAY['staff.view','staff.attendance.view','staff.attendance.manage','staff.shifts.view','staff.leave.request'], true, true),
  (NULL, 'cook',     'Cook',     'Mess kitchen preparation, hygiene & food schedule execution', NULL, ARRAY['staff.shifts.view','staff.leave.request'], true, true),
  (NULL, 'cleaner',  'Cleaner',  'Housekeeping, room sanitation & common-area upkeep', NULL, ARRAY['staff.shifts.view','staff.leave.request'], true, true),
  (NULL, 'security', 'Security', 'Gate watch, visitor verification & night patrol duties', NULL, ARRAY['staff.shifts.view','staff.leave.request'], true, true),
  (NULL, 'manager',  'Manager',  'PG property supervision, rosters, leave approvals & operations', 'PROPERTY_MANAGER', ARRAY['staff.view','staff.create','staff.update','staff.attendance.manage','staff.shifts.manage','staff.leave.approve'], true, true)
ON CONFLICT DO NOTHING;

CREATE TABLE IF NOT EXISTS public.staff (
  id                       UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id          UUID          NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  user_id                  UUID          REFERENCES public.users(id) ON DELETE RESTRICT,
  staff_code               VARCHAR(40)   NOT NULL,
  full_name                VARCHAR(160)  NOT NULL,
  photo_path               TEXT,
  photo_mime_type          VARCHAR(64),
  phone_number             VARCHAR(32)   NOT NULL,
  email                    VARCHAR(255),
  address                  TEXT,
  emergency_contact_name   VARCHAR(120),
  emergency_contact_phone  VARCHAR(32),
  emergency_contact_relation VARCHAR(64),
  joining_date             DATE          NOT NULL,
  relieving_date           DATE,
  employment_type          VARCHAR(24)   NOT NULL DEFAULT 'full_time',
  staff_role_id            UUID          REFERENCES public.staff_roles(id) ON DELETE RESTRICT,
  designation              VARCHAR(80)   NOT NULL,
  employment_status        VARCHAR(24)   NOT NULL DEFAULT 'active',
  bank_details             JSONB         NOT NULL DEFAULT '{}'::jsonb,
  notes                    TEXT,
  is_deleted               BOOLEAN       NOT NULL DEFAULT false,
  created_by_user_id       UUID          REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at               TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at               TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT stf_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT stf_org_code_key UNIQUE (organization_id, staff_code),
  CONSTRAINT stf_emp_type_check CHECK (
    employment_type IN ('full_time', 'part_time', 'contract', 'intern')
  ),
  CONSTRAINT stf_status_check CHECK (
    employment_status IN ('active', 'on_leave', 'inactive', 'terminated', 'archived')
  )
);

CREATE TABLE IF NOT EXISTS public.staff_property_assignments (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID        NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  staff_id        UUID        NOT NULL,
  property_id     UUID        NOT NULL,
  is_primary      BOOLEAN     NOT NULL DEFAULT false,
  assigned_from   DATE        NOT NULL DEFAULT CURRENT_DATE,
  assigned_to     DATE,
  is_active       BOOLEAN     NOT NULL DEFAULT true,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT spa_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT spa_org_staff_fkey FOREIGN KEY (organization_id, staff_id)
    REFERENCES public.staff(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT spa_org_prop_fkey FOREIGN KEY (organization_id, property_id)
    REFERENCES public.properties(organization_id, id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_spa_active_staff_prop_unique
  ON public.staff_property_assignments (organization_id, staff_id, property_id)
  WHERE is_active = true;

DROP TRIGGER IF EXISTS trg_staff_updated_at ON public.staff;
CREATE TRIGGER trg_staff_updated_at
  BEFORE UPDATE ON public.staff
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

DROP TRIGGER IF EXISTS trg_staff_property_assignments_updated_at ON public.staff_property_assignments;
CREATE TRIGGER trg_staff_property_assignments_updated_at
  BEFORE UPDATE ON public.staff_property_assignments
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

ALTER TABLE public.staff_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_roles FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_roles_tenant_isolation ON public.staff_roles;
CREATE POLICY staff_roles_tenant_isolation ON public.staff_roles
  USING (
    app.is_auth_system_context()
    OR organization_id IS NULL
    OR organization_id = app.current_organization_id()
  )
  WITH CHECK (
    app.is_auth_system_context()
    OR (organization_id IS NOT NULL AND organization_id = app.current_organization_id())
  );

ALTER TABLE public.staff ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_tenant_isolation ON public.staff;
CREATE POLICY staff_tenant_isolation ON public.staff
  USING (app.is_auth_system_context() OR organization_id = app.current_organization_id())
  WITH CHECK (app.is_auth_system_context() OR organization_id = app.current_organization_id());

ALTER TABLE public.staff_property_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_property_assignments FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_property_assignments_tenant_isolation ON public.staff_property_assignments;
CREATE POLICY staff_property_assignments_tenant_isolation ON public.staff_property_assignments
  USING (app.is_auth_system_context() OR organization_id = app.current_organization_id())
  WITH CHECK (app.is_auth_system_context() OR organization_id = app.current_organization_id());

GRANT SELECT, INSERT, UPDATE ON TABLE public.staff_roles TO roomorah_app;
GRANT SELECT, INSERT, UPDATE ON TABLE public.staff TO roomorah_app;
GRANT SELECT, INSERT, UPDATE ON TABLE public.staff_property_assignments TO roomorah_app;

COMMIT;
