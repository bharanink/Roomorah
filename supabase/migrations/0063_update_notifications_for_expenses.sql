-- =============================================================================
-- Migration: 0063_update_notifications_for_expenses.sql
-- Purpose:   Extend notifications_category_check safely to permit 'expense'
--            alerts for upcoming/overdue expense bills and approvals.
-- Rollback:  ALTER TABLE public.notifications DROP CONSTRAINT notifications_category_check;
-- =============================================================================

BEGIN;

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
      'booking',
      'complaint',
      'maintenance',
      'announcement'
    )
  );

COMMIT;
