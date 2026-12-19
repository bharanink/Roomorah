-- =============================================================================
-- Migration: 0071_phase11_indexes_constraints_notifications.sql
-- Purpose:   Create performance indexes across Phase 11 staff, attendance,
--            shifts, leave, payroll, and logs; extend notifications_category_check
--            for 'staff' reminders and pending leave/payroll alerts.
-- Rollback:  DROP INDEX IF EXISTS idx_staff_org_status, idx_spa_org_prop,
--              idx_satt_org_date, idx_ssa_org_dates, idx_slr_org_status,
--              idx_spay_org_period_status, idx_ssp_org_date, idx_sdoc_org_staff,
--              idx_spn_org_staff, idx_sal_org_staff_created;
-- =============================================================================

BEGIN;

CREATE INDEX IF NOT EXISTS idx_staff_org_status
  ON public.staff (organization_id, employment_status, created_at DESC)
  WHERE is_deleted = false;

CREATE INDEX IF NOT EXISTS idx_spa_org_prop
  ON public.staff_property_assignments (organization_id, property_id, is_active);

CREATE INDEX IF NOT EXISTS idx_satt_org_date
  ON public.staff_attendance (organization_id, attendance_date DESC, status);

CREATE INDEX IF NOT EXISTS idx_ssa_org_dates
  ON public.staff_shift_assignments (organization_id, effective_from, effective_to)
  WHERE is_active = true;

CREATE INDEX IF NOT EXISTS idx_slr_org_status
  ON public.staff_leave_requests (organization_id, status, start_date DESC);

CREATE INDEX IF NOT EXISTS idx_spay_org_period_status
  ON public.staff_payroll (organization_id, payroll_period_key, status);

CREATE INDEX IF NOT EXISTS idx_ssp_org_date
  ON public.staff_salary_payments (organization_id, payment_date DESC);

CREATE INDEX IF NOT EXISTS idx_sdoc_org_staff
  ON public.staff_documents (organization_id, staff_id)
  WHERE is_archived = false;

CREATE INDEX IF NOT EXISTS idx_spn_org_staff
  ON public.staff_performance_notes (organization_id, staff_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_sal_org_staff_created
  ON public.staff_activity_logs (organization_id, staff_id, created_at DESC);

ALTER TABLE public.notifications
  DROP CONSTRAINT IF EXISTS notifications_category_check;

ALTER TABLE public.notifications
  ADD CONSTRAINT notifications_category_check CHECK (
    category IN (
      'onboarding',
      'business_profile',
      'property',
      'security',
      'rent',
      'payment',
      'expense',
      'staff',
      'booking',
      'complaint',
      'maintenance',
      'announcement'
    )
  );

COMMIT;
