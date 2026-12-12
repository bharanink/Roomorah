# Roomorah Security, RLS Design & RBAC Matrix

## 1. Defense-in-Depth PostgreSQL Row-Level Security (RLS)

Roomorah enforces multi-tenant isolation at **both** the Fastify repository layer and PostgreSQL RLS:

- **Non-Owner Application Role**: `roomorah_app` (`NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`, `NOBYPASSRLS`).
- **Forced RLS**: `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` are enabled on `users`, `refresh_sessions`, `email_verification_tokens`, `password_reset_tokens`, `organizations`, `organization_memberships`, `roles`, `audit_logs`, `business_profiles`, `properties`, `property_settings`, `organization_preferences`, `onboarding_progress`, `dashboard_preferences`, and `notifications`.
- **Transaction-Local Tenant Context**:
  - Every tenant-scoped database operation executes inside `withTenantContext(prisma, dbAppRole, { userId, organizationId }, ...)`.
  - Sets `SET LOCAL ROLE roomorah_app` and `SELECT set_config('app.current_user_id', ..., true), set_config('app.current_organization_id', ..., true)`.
  - `is_local = true` guarantees PostgreSQL clears the variables on `COMMIT` or `ROLLBACK` before returning the pooled connection.
  - Missing tenant context evaluates `app.current_organization_id()` to `NULL`, denying all reads and writes by default.

---

## 2. RBAC Role-Permission Matrix

| Role                | Scope & Summary                               | Key Permissions                                                                                                                                                                                                                                                                                                                                   |
| ------------------- | --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SUPER_ADMIN`       | Platform operator (never publicly assignable) | All 39 permissions                                                                                                                                                                                                                                                                                                                                |
| `BUSINESS_OWNER`    | PG business owner                             | All 39 permissions inside owned organization                                                                                                                                                                                                                                                                                                      |
| `PROPERTY_MANAGER`  | Daily property & operations lead              | `owner_dashboard.view`, `dashboard.view`, `organization.view`, `users.view`, `users.invite`, `business_profile.*`, `properties.*`, `property_settings.*`, `organization_preferences.view`, `onboarding.*`, `rooms.*`, `tenants.*`, `bookings.*`, `rent.*`, `payments.*`, `expenses.*`, `staff.*`, `complaints.*`, `reports.view`, `settings.view` |
| `ACCOUNTANT`        | Rent, payments & financial reporting          | `owner_dashboard.view`, `dashboard.view`, `organization.view`, `business_profile.view`, `properties.view`, `property_settings.view`, `organization_preferences.view`, `tenants.view`, `rent.*`, `payments.*`, `expenses.*`, `reports.*`                                                                                                           |
| `WARDEN`            | On-site rooms, residents & complaints         | `owner_dashboard.view`, `dashboard.view`, `organization.view`, `properties.view`, `property_settings.*`, `rooms.*`, `tenants.*`, `bookings.view`, `complaints.*` (no financial overview/analytics)                                                                                                                                                |
| `RECEPTIONIST`      | Front-desk inquiries, onboarding & bookings   | `owner_dashboard.view`, `dashboard.view`, `organization.view`, `business_profile.view`, `properties.view`, `property_settings.view`, `rooms.view`, `tenants.*`, `bookings.*`, `payments.view`, `complaints.view`                                                                                                                                  |
| `MAINTENANCE_STAFF` | Room repairs & complaint resolution           | `owner_dashboard.view`, `dashboard.view`, `properties.view`, `property_settings.view`, `rooms.view`, `complaints.*` (no financial overview/analytics)                                                                                                                                                                                             |
| `TENANT`            | Resident self-service                         | `dashboard.view`, `rent.view`, `payments.view`, `complaints.*` (**blocked** from `owner_dashboard.view` and `/api/v1/dashboard/*`)                                                                                                                                                                                                                |

### Private Storage & Anti-Escalation Rules

- Business logos are validated via file magic bytes (`PNG`, `JPEG`, `WebP`, `<= 2 MB`), stored under strict `organizations/{organizationId}/logo/` paths in a private bucket (`roomorah-business-logos`), and streamed only through authenticated `/api/v1/business-profile/logo` responses with `Cache-Control: private, no-store`.
- Receptionists, accountants, wardens, maintenance staff, and tenants cannot mutate business profiles, financial defaults, or deactivate properties (`403 Forbidden`).

- `SUPER_ADMIN` cannot be assigned through organization APIs.
- Only `BUSINESS_OWNER` can assign or modify `BUSINESS_OWNER` memberships.
- Primary organization owner (`organizations.owner_id`) cannot be demoted away from `BUSINESS_OWNER`.
- Every role change writes an immutable row to `public.audit_logs`.
