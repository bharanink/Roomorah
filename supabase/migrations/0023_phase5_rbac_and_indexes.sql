-- =============================================================================
-- Migration: 0023_phase5_rbac_and_indexes.sql
-- Purpose:   Add Phase 5 granular permissions for buildings, rooms, beds, pricing,
--            and occupancy, plus composite indexes for fast availability queries.
-- Rollback:  DELETE FROM public.permissions WHERE permission_key IN (
--              'buildings.view', 'buildings.manage', 'rooms.create', 'rooms.update',
--              'rooms.archive', 'beds.manage', 'pricing.manage', 'occupancy.view'
--            );
-- =============================================================================

BEGIN;

INSERT INTO public.permissions (permission_key, module, description)
VALUES
  ('buildings.view',   'buildings', 'View PG buildings and floors'),
  ('buildings.manage', 'buildings', 'Create, update, and archive PG buildings and floors'),
  ('rooms.create',     'rooms',     'Create PG rooms'),
  ('rooms.update',     'rooms',     'Update PG room details and status'),
  ('rooms.archive',    'rooms',     'Archive PG rooms'),
  ('beds.manage',      'beds',      'Create, update, and manage individual bed records and statuses'),
  ('pricing.manage',   'pricing',   'Manage room, bed, and room-type monthly rent defaults'),
  ('occupancy.view',   'occupancy', 'View real-time room and bed occupancy availability')
ON CONFLICT (permission_key) DO UPDATE SET
  module      = EXCLUDED.module,
  description = EXCLUDED.description;

WITH phase5_role_perm(role_name, perm_key) AS (
  SELECT r.name, p.permission_key
  FROM public.roles r
  CROSS JOIN public.permissions p
  WHERE r.is_system_role = true
    AND r.name IN ('SUPER_ADMIN', 'BUSINESS_OWNER')
    AND p.permission_key IN (
      'buildings.view', 'buildings.manage',
      'rooms.create', 'rooms.update', 'rooms.archive',
      'beds.manage', 'pricing.manage', 'occupancy.view'
    )

  UNION ALL
  SELECT 'PROPERTY_MANAGER', perm_key FROM (VALUES
    ('buildings.view'), ('buildings.manage'),
    ('rooms.create'), ('rooms.update'), ('rooms.archive'),
    ('beds.manage'), ('pricing.manage'), ('occupancy.view')
  ) AS pm(perm_key)

  UNION ALL
  SELECT 'ACCOUNTANT', perm_key FROM (VALUES
    ('buildings.view'), ('rooms.view'), ('pricing.manage'), ('occupancy.view')
  ) AS acc(perm_key)

  UNION ALL
  SELECT 'WARDEN', perm_key FROM (VALUES
    ('buildings.view'), ('beds.manage'), ('occupancy.view')
  ) AS war(perm_key)

  UNION ALL
  SELECT 'RECEPTIONIST', perm_key FROM (VALUES
    ('buildings.view'), ('occupancy.view')
  ) AS rec(perm_key)

  UNION ALL
  SELECT 'MAINTENANCE_STAFF', perm_key FROM (VALUES
    ('buildings.view'), ('occupancy.view')
  ) AS mnt(perm_key)
)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM phase5_role_perm m
JOIN public.roles r ON r.name = m.role_name AND r.is_system_role = true
JOIN public.permissions p ON p.permission_key = m.perm_key
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Phase 5 performance indexes for fast hierarchy lookups, aggregation, & pricing audit history
CREATE INDEX IF NOT EXISTS idx_buildings_org_prop_status
  ON public.buildings (organization_id, property_id, status);

CREATE INDEX IF NOT EXISTS idx_floors_org_building_num
  ON public.floors (organization_id, building_id, floor_number);

CREATE INDEX IF NOT EXISTS idx_rooms_org_prop_bldg_floor_status
  ON public.rooms (organization_id, property_id, building_id, floor_id, status);

CREATE INDEX IF NOT EXISTS idx_beds_org_room_status
  ON public.beds (organization_id, room_id, status);

CREATE INDEX IF NOT EXISTS idx_beds_org_prop_status
  ON public.beds (organization_id, property_id, status);

CREATE INDEX IF NOT EXISTS idx_rph_org_room_created
  ON public.room_pricing_history (organization_id, room_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_rph_org_bed_created
  ON public.room_pricing_history (organization_id, bed_id, created_at DESC);

COMMIT;
