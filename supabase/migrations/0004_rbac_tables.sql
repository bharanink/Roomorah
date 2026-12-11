-- =============================================================================
-- Migration: 0004_rbac_tables.sql
-- Purpose:   Create roles, permissions, role_permissions tables, link
--            organization_memberships.role_id, and seed default RBAC definitions.
-- Rollback:  ALTER TABLE public.organization_memberships
--              DROP CONSTRAINT IF EXISTS organization_memberships_role_id_fkey;
--            DROP TABLE IF EXISTS public.role_permissions, public.permissions, public.roles;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.roles (
  id               UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  UUID         REFERENCES public.organizations(id) ON DELETE CASCADE,
  name             VARCHAR(64)  NOT NULL,
  display_name     VARCHAR(100) NOT NULL,
  description      VARCHAR(255),
  is_system_role   BOOLEAN      NOT NULL DEFAULT false,
  created_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT roles_system_org_consistency_check CHECK (
    (is_system_role = true AND organization_id IS NULL) OR
    (is_system_role = false AND organization_id IS NOT NULL)
  )
);

COMMENT ON TABLE public.roles IS 'System-wide and organization-custom RBAC roles.';

DROP TRIGGER IF EXISTS trg_roles_updated_at ON public.roles;
CREATE TRIGGER trg_roles_updated_at
  BEFORE UPDATE ON public.roles
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

CREATE TABLE IF NOT EXISTS public.permissions (
  id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  permission_key  VARCHAR(80)  NOT NULL,
  module          VARCHAR(40)  NOT NULL,
  description     VARCHAR(255) NOT NULL,
  CONSTRAINT permissions_key_unique UNIQUE (permission_key)
);

COMMENT ON TABLE public.permissions IS 'Canonical explicit permission keys enforced on backend routes.';

CREATE TABLE IF NOT EXISTS public.role_permissions (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  role_id        UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  permission_id  UUID NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
  CONSTRAINT role_permissions_unique UNIQUE (role_id, permission_id)
);

COMMENT ON TABLE public.role_permissions IS 'Maps explicit permissions to RBAC roles.';

-- Unique indexes supporting nullable organization_id on system roles
CREATE UNIQUE INDEX IF NOT EXISTS roles_system_name_uidx
  ON public.roles (name)
  WHERE organization_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS roles_org_name_uidx
  ON public.roles (organization_id, name)
  WHERE organization_id IS NOT NULL;

-- Attach foreign key from organization_memberships.role_id -> roles.id
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'organization_memberships_role_id_fkey'
  ) THEN
    ALTER TABLE public.organization_memberships
      ADD CONSTRAINT organization_memberships_role_id_fkey
      FOREIGN KEY (role_id)
      REFERENCES public.roles(id)
      ON DELETE RESTRICT;
  END IF;
END $$;

-- Seed canonical 8 system roles idempotently
INSERT INTO public.roles (organization_id, name, display_name, description, is_system_role)
VALUES
  (NULL, 'SUPER_ADMIN',       'Super Admin',       'Platform-level administrative role (never self-assigned publicly).', true),
  (NULL, 'BUSINESS_OWNER',    'Business Owner',    'Full control over owned PG organizations, billing, staff, and settings.', true),
  (NULL, 'PROPERTY_MANAGER',  'Property Manager',  'Manages daily PG properties, rooms, tenants, bookings, rent, and staff.', true),
  (NULL, 'ACCOUNTANT',        'Accountant',        'Manages rent schedules, payments, expenses, and financial exports.', true),
  (NULL, 'WARDEN',            'Warden',            'Handles on-site room checks, tenant operations, and complaints.', true),
  (NULL, 'RECEPTIONIST',      'Receptionist',      'Handles tenant inquiries, bookings, onboarding, and front-desk tasks.', true),
  (NULL, 'MAINTENANCE_STAFF', 'Maintenance Staff', 'Resolves maintenance tickets and room repair complaints.', true),
  (NULL, 'TENANT',            'Tenant',            'Resident access to view personal stay, dues, and submit complaints.', true)
ON CONFLICT (name) WHERE organization_id IS NULL DO UPDATE SET
  display_name = EXCLUDED.display_name,
  description  = EXCLUDED.description;

-- Seed all 29 explicit permission keys idempotently
INSERT INTO public.permissions (permission_key, module, description)
VALUES
  ('dashboard.view',    'dashboard',    'View organization workspace dashboard'),
  ('organization.view', 'organization', 'View active organization details'),
  ('organization.update','organization','Update active organization details'),
  ('users.view',        'users',        'View organization members'),
  ('users.invite',      'users',        'Invite new members to organization'),
  ('users.manage',      'users',        'Update member roles and membership status'),
  ('properties.view',   'properties',   'View PG properties'),
  ('properties.create', 'properties',   'Create new PG properties'),
  ('properties.update', 'properties',   'Update PG property details'),
  ('rooms.view',        'rooms',        'View floors, rooms, and beds'),
  ('rooms.manage',      'rooms',        'Create and manage floors, rooms, and beds'),
  ('tenants.view',      'tenants',      'View tenant profiles'),
  ('tenants.manage',    'tenants',      'Onboard and manage tenant profiles'),
  ('bookings.view',     'bookings',     'View bed bookings'),
  ('bookings.manage',   'bookings',     'Create and manage bed bookings'),
  ('rent.view',         'rent',         'View rent schedules and dues'),
  ('rent.manage',       'rent',         'Generate and adjust rent schedules'),
  ('payments.view',     'payments',     'View payment receipts'),
  ('payments.manage',   'payments',     'Record and reconcile payments'),
  ('expenses.view',     'expenses',     'View PG expenses'),
  ('expenses.manage',   'expenses',     'Record and manage PG expenses'),
  ('staff.view',        'staff',        'View PG staff directory'),
  ('staff.manage',      'staff',        'Manage PG staff assignments'),
  ('complaints.view',   'complaints',   'View maintenance complaints'),
  ('complaints.manage', 'complaints',   'Create and resolve maintenance complaints'),
  ('reports.view',      'reports',      'View operational and financial reports'),
  ('reports.export',    'reports',      'Export operational and financial reports'),
  ('settings.view',     'settings',     'View organization settings'),
  ('settings.manage',   'settings',     'Modify organization settings')
ON CONFLICT (permission_key) DO UPDATE SET
  module      = EXCLUDED.module,
  description = EXCLUDED.description;

-- Centralized role-permission matrix seed
WITH role_perm_map(role_name, perm_key) AS (
  -- SUPER_ADMIN & BUSINESS_OWNER receive full organization permissions
  SELECT r.name, p.permission_key
  FROM public.roles r
  CROSS JOIN public.permissions p
  WHERE r.is_system_role = true AND r.name IN ('SUPER_ADMIN', 'BUSINESS_OWNER')

  UNION ALL
  -- PROPERTY_MANAGER
  SELECT 'PROPERTY_MANAGER', perm_key FROM (VALUES
    ('dashboard.view'), ('organization.view'), ('users.view'), ('users.invite'),
    ('properties.view'), ('properties.create'), ('properties.update'),
    ('rooms.view'), ('rooms.manage'), ('tenants.view'), ('tenants.manage'),
    ('bookings.view'), ('bookings.manage'), ('rent.view'), ('rent.manage'),
    ('payments.view'), ('payments.manage'), ('expenses.view'), ('expenses.manage'),
    ('staff.view'), ('staff.manage'), ('complaints.view'), ('complaints.manage'),
    ('reports.view'), ('settings.view')
  ) AS pm(perm_key)

  UNION ALL
  -- ACCOUNTANT
  SELECT 'ACCOUNTANT', perm_key FROM (VALUES
    ('dashboard.view'), ('organization.view'), ('properties.view'),
    ('tenants.view'), ('rent.view'), ('rent.manage'),
    ('payments.view'), ('payments.manage'), ('expenses.view'), ('expenses.manage'),
    ('reports.view'), ('reports.export')
  ) AS acc(perm_key)

  UNION ALL
  -- WARDEN
  SELECT 'WARDEN', perm_key FROM (VALUES
    ('dashboard.view'), ('organization.view'), ('properties.view'),
    ('rooms.view'), ('rooms.manage'), ('tenants.view'), ('tenants.manage'),
    ('bookings.view'), ('complaints.view'), ('complaints.manage')
  ) AS war(perm_key)

  UNION ALL
  -- RECEPTIONIST
  SELECT 'RECEPTIONIST', perm_key FROM (VALUES
    ('dashboard.view'), ('organization.view'), ('properties.view'),
    ('rooms.view'), ('tenants.view'), ('tenants.manage'),
    ('bookings.view'), ('bookings.manage'), ('payments.view'), ('complaints.view')
  ) AS rec(perm_key)

  UNION ALL
  -- MAINTENANCE_STAFF
  SELECT 'MAINTENANCE_STAFF', perm_key FROM (VALUES
    ('dashboard.view'), ('properties.view'), ('rooms.view'),
    ('complaints.view'), ('complaints.manage')
  ) AS mnt(perm_key)

  UNION ALL
  -- TENANT
  SELECT 'TENANT', perm_key FROM (VALUES
    ('dashboard.view'), ('rent.view'), ('payments.view'), ('complaints.view'), ('complaints.manage')
  ) AS ten(perm_key)
)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM role_perm_map m
JOIN public.roles r ON r.name = m.role_name AND r.is_system_role = true
JOIN public.permissions p ON p.permission_key = m.perm_key
ON CONFLICT (role_id, permission_id) DO NOTHING;

COMMIT;
