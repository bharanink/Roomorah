-- =============================================================================
-- Migration: 0074_phase15_reliability_indexes.sql
-- Purpose:   Additive Phase 15 production reliability and query performance
--            partial indexes for auth lockout lookups, active user-scoped
--            notifications, active refresh sessions, open overdue invoices,
--            open approved/overdue expenses, and expiring bed reservations.
-- Rollback:  DROP INDEX IF EXISTS
--              public.idx_audit_logs_actor_auth_lockout,
--              public.idx_notifications_org_user_active,
--              public.idx_refresh_sessions_expires_active,
--              public.idx_invoices_org_open_due,
--              public.idx_expenses_org_open_due,
--              public.idx_bed_reservations_expiry_open;
-- =============================================================================

BEGIN;

-- Fast lookup for per-account 15-minute failed login lockout enforcement
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_auth_lockout
  ON public.audit_logs (actor_user_id, action, created_at DESC)
  WHERE action IN (
    'AUTH_LOGIN_FAILED',
    'AUTH_LOGIN_LOCKED',
    'AUTH_LOGIN_SUCCEEDED',
    'AUTH_PASSWORD_RESET_COMPLETED'
  );

-- Fast active in-app notification queries across all workspace roles and users
CREATE INDEX IF NOT EXISTS idx_notifications_org_user_active
  ON public.notifications (organization_id, user_id, created_at DESC)
  WHERE resolved_at IS NULL;

-- Fast expired session cleanup without scanning historical revoked sessions
CREATE INDEX IF NOT EXISTS idx_refresh_sessions_expires_active
  ON public.refresh_sessions (expires_at)
  WHERE revoked_at IS NULL;

-- Fast open invoice due-date / overdue billing scans
CREATE INDEX IF NOT EXISTS idx_invoices_org_open_due
  ON public.invoices (organization_id, due_date ASC)
  WHERE status IN ('issued', 'partially_paid', 'overdue');

-- Fast open expense payment and overdue bill alerts
CREATE INDEX IF NOT EXISTS idx_expenses_org_open_due
  ON public.expenses (organization_id, due_date ASC)
  WHERE is_archived = false AND status IN ('approved', 'partially_paid', 'overdue');

-- Fast open bed reservation expiry checks
CREATE INDEX IF NOT EXISTS idx_bed_reservations_expiry_open
  ON public.bed_reservations (organization_id, expiry_date ASC)
  WHERE status IN ('pending', 'confirmed');

COMMIT;
