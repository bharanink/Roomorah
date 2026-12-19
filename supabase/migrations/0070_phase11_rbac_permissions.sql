-- =============================================================================
-- Migration: 0070_phase11_rbac_permissions.sql
-- Purpose:   Seed 14 granular Phase 11 Staff, Attendance, Shifts, Leave,
--            Payroll & Documents RBAC permissions and map across system roles.
-- Rollback:  DELETE FROM public.permissions WHERE permission_key IN (
--              'staff.create', 'staff.update', 'staff.status.update', 'staff.roles.manage',
--              'staff.attendance.view', 'staff.attendance.manage', 'staff.shifts.view',
--              'staff.shifts.manage', 'staff.leave.view', 'staff.leave.request',
--              'staff.leave.approve', 'staff.payroll.view', 'staff.payroll.manage',
--              'staff.documents.manage'
--            );
-- =============================================================================

BEGIN;

INSERT INTO public.permissions (permission_key, module, description)
VALUES
  ('staff.create',            'staff', 'Register new employees and assign properties'),
  ('staff.update',            'staff', 'Edit employee details, performance notes and profile photos'),
  ('staff.status.update',     'staff', 'Activate, deactivate or archive staff employment status'),
  ('staff.roles.manage',      'staff', 'Manage staff designations and custom staff roles'),
  ('staff.attendance.view',   'staff', 'View employee attendance records, calendars and reports'),
  ('staff.attendance.manage', 'staff', 'Mark daily employee attendance and check-in/check-out times'),
  ('staff.shifts.view',       'staff', 'View staff shifts and employee shift schedules'),
  ('staff.shifts.manage',     'staff', 'Create shifts and manage non-overlapping shift assignments'),
  ('staff.leave.view',        'staff', 'View leave requests and employee leave balances'),
  ('staff.leave.request',     'staff', 'Submit employee leave requests'),
  ('staff.leave.approve',     'staff', 'Approve or reject employee leave requests'),
  ('staff.payroll.view',      'staff', 'View salary structures, monthly payrolls and salary slips'),
  ('staff.payroll.manage',    'staff', 'Manage salary structures, generate payrolls and record salary payments'),
  ('staff.documents.manage',  'staff', 'Upload, view signed URLs for and archive private staff documents')
ON CONFLICT (permission_key) DO UPDATE SET
  module      = EXCLUDED.module,
  description = EXCLUDED.description;

WITH phase11_role_perm(role_name, perm_key) AS (
  SELECT r.name, p.permission_key
  FROM public.roles r
  CROSS JOIN public.permissions p
  WHERE r.is_system_role = true
    AND r.name IN ('SUPER_ADMIN', 'BUSINESS_OWNER')
    AND p.permission_key IN (
      'staff.view', 'staff.manage', 'staff.create', 'staff.update', 'staff.status.update',
      'staff.roles.manage', 'staff.attendance.view', 'staff.attendance.manage',
      'staff.shifts.view', 'staff.shifts.manage', 'staff.leave.view',
      'staff.leave.request', 'staff.leave.approve', 'staff.payroll.view',
      'staff.payroll.manage', 'staff.documents.manage'
    )

  UNION ALL
  SELECT 'PROPERTY_MANAGER', perm_key FROM (VALUES
    ('staff.view'),
    ('staff.manage'),
    ('staff.create'),
    ('staff.update'),
    ('staff.status.update'),
    ('staff.roles.manage'),
    ('staff.attendance.view'),
    ('staff.attendance.manage'),
    ('staff.shifts.view'),
    ('staff.shifts.manage'),
    ('staff.leave.view'),
    ('staff.leave.request'),
    ('staff.leave.approve'),
    ('staff.documents.manage')
  ) AS pm(perm_key)

  UNION ALL
  SELECT 'ACCOUNTANT', perm_key FROM (VALUES
    ('staff.view'),
    ('staff.attendance.view'),
    ('staff.leave.view'),
    ('staff.payroll.view'),
    ('staff.payroll.manage')
  ) AS acc(perm_key)

  UNION ALL
  SELECT 'WARDEN', perm_key FROM (VALUES
    ('staff.view'),
    ('staff.attendance.view'),
    ('staff.attendance.manage'),
    ('staff.shifts.view'),
    ('staff.leave.view'),
    ('staff.leave.request')
  ) AS war(perm_key)

  UNION ALL
  SELECT 'RECEPTIONIST', perm_key FROM (VALUES
    ('staff.view'),
    ('staff.shifts.view'),
    ('staff.leave.view'),
    ('staff.leave.request')
  ) AS rec(perm_key)

  UNION ALL
  SELECT 'MAINTENANCE_STAFF', perm_key FROM (VALUES
    ('staff.shifts.view'),
    ('staff.leave.view'),
    ('staff.leave.request')
  ) AS mnt(perm_key)
)
INSERT INTO public.role_permissions (role_id, permission_id)
SELECT r.id, p.id
FROM phase11_role_perm rp
JOIN public.roles r ON r.name = rp.role_name AND r.is_system_role = true
JOIN public.permissions p ON p.permission_key = rp.perm_key
ON CONFLICT (role_id, permission_id) DO NOTHING;

COMMIT;
