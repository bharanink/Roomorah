-- =============================================================================
-- Migration: 0017_phase4_indexes_and_rbac.sql
-- Purpose:   Add owner_dashboard.view permission (excluding TENANT) and composite
--            indexes for high-efficiency dashboard analytics and activity queries.
-- Rollback:  DELETE FROM public.permissions WHERE permission_key = 'owner_dashboard.view';
-- =============================================================================

BEGIN;

INSERT INTO public.permissions (permission_key, module, description)
VALUES (
  'owner_dashboard.view',
  'dashboard',
  'Access owner and staff business operations dashboard, KPIs, and activity overview'
)
ON CONFLICT (permission_key) DO UPDATE SET
  module      = EXCLUDED.module,
  description = EXCLUDED.description;

-- Grant owner_dashboard.view to platform & staff roles, explicitly excluding TENANT
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM public.roles r
JOIN public.permissions p ON p.permission_key = 'owner_dashboard.view'
WHERE r.is_system_role = true
  AND r.name IN (
    'SUPER_ADMIN',
    'BUSINESS_OWNER',
    'PROPERTY_MANAGER',
    'ACCOUNTANT',
    'WARDEN',
    'RECEPTIONIST',
    'MAINTENANCE_STAFF'
  )
ON CONFLICT (role_id, permission_id) DO NOTHING;

-- Composite performance indexes for Phase 4 aggregations, pagination & alert lookups
CREATE INDEX IF NOT EXISTS idx_properties_org_status_created
  ON public.properties (organization_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_audit_logs_org_action_created
  ON public.audit_logs (organization_id, action, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_notifications_org_unread_created
  ON public.notifications (organization_id, is_read, resolved_at, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_dashboard_preferences_org_user
  ON public.dashboard_preferences (organization_id, user_id);

COMMIT;
