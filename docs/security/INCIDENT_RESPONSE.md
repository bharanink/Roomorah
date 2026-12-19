# Roomorah Security Incident Response Runbook

## 1. Severity Classification

- **SEV-1 (Critical)**: Confirmed cross-tenant data exposure, leaked `SUPABASE_SERVICE_ROLE_KEY` / `DATABASE_URL` / `JWT_ACCESS_SECRET` / Razorpay secrets, or active unauthorized administrative access.
- **SEV-2 (High)**: Sustained brute-force or credential-stuffing attack, compromised staff/owner account, or unauthorized file download token leak.
- **SEV-3 (Medium)**: Elevated `429` rate-limiting alerts, failed webhook HMAC checks, or dependency advisory requiring patch scheduling.

## 2. Immediate Containment Actions

1. **Compromised User Account or Staff Termination**:
   - Disable membership (`status = 'inactive'`) or user status, and trigger `POST /api/v1/auth/logout-all` (or revoke rows in `public.refresh_sessions` where `user_id = <id>`).
   - Issue password reset if legitimate owner requires recovery; all sessions revoke atomically upon completion.
2. **Suspected `JWT_ACCESS_SECRET` Exposure**:
   - Generate a fresh 48+ byte random secret and update `JWT_ACCESS_SECRET` in Render Dashboard.
   - Restart Render service: all existing short-lived (15 min) access tokens immediately invalidate; revoke active `refresh_sessions` in PostgreSQL to force full re-authentication.
3. **Suspected `SUPABASE_SERVICE_ROLE_KEY` or Database Password Exposure**:
   - Rotate DB password and Supabase Service Role Key in Supabase Dashboard (**Project Settings → Database / API**).
   - Update `DATABASE_URL`, `DIRECT_URL`, and `SUPABASE_SERVICE_ROLE_KEY` in Render Dashboard & GitHub Secrets immediately.
4. **Suspected `RAZORPAY_WEBHOOK_SECRET` / `RAZORPAY_KEY_SECRET` Exposure**:
   - Rotate keys in Razorpay Dashboard, update Render env vars, and inspect `public.payment_gateway_events` & `public.audit_logs` for unverified records.

## 3. Forensic Investigation

- Inspect immutable `public.audit_logs` (filtered by `organization_id`, `actor_user_id`, `action` such as `AUTH_LOGIN_LOCKED`, `MEMBER_ROLE_UPDATED`, `REPORT_EXPORTED`, `PAYMENT_REFUNDED`, and `ip_address`) and `public.staff_activity_logs` / `public.expense_audit_history`.
- Retain exported forensic snapshots offline before running remediation updates.

## 4. Recovery & Post-Incident Review

- Verify schema & RLS state (`pnpm db:verify`), run `pnpm test`, rotate affected signed URL secrets, and update audit findings in `docs/security/SECURITY_AUDIT.md`.
