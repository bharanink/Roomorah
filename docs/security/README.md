# Roomorah Security, RLS Design & RBAC Matrix

## 1. Defense-in-Depth PostgreSQL Row-Level Security (RLS)

Roomorah enforces multi-tenant isolation at **both** the Fastify repository layer and PostgreSQL RLS:

- **Non-Owner Application Role**: `roomorah_app` (`NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`, `NOBYPASSRLS`).
- **Forced RLS**: `ALTER TABLE ... ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` are enabled on `users`, `refresh_sessions`, `email_verification_tokens`, `password_reset_tokens`, `organizations`, `organization_memberships`, `roles`, and `audit_logs`.
- **Transaction-Local Tenant Context**:
  - Every tenant-scoped database operation executes inside `withTenantContext(prisma, dbAppRole, { userId, organizationId }, ...)`.
  - Sets `SET LOCAL ROLE roomorah_app` and `SELECT set_config('app.current_user_id', ..., true), set_config('app.current_organization_id', ..., true)`.
  - `is_local = true` guarantees PostgreSQL clears the variables on `COMMIT` or `ROLLBACK` before returning the pooled connection.
  - Missing tenant context evaluates `app.current_organization_id()` to `NULL`, denying all reads and writes by default.

---

## 2. RBAC Role-Permission Matrix

| Role                | Scope & Summary                               | Key Permissions                                                                                                                                                                                                             |
| ------------------- | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `SUPER_ADMIN`       | Platform operator (never publicly assignable) | All 29 permissions                                                                                                                                                                                                          |
| `BUSINESS_OWNER`    | PG business owner                             | All 29 permissions inside owned organization                                                                                                                                                                                |
| `PROPERTY_MANAGER`  | Daily property & operations lead              | `dashboard.view`, `organization.view`, `users.view`, `users.invite`, `properties.*`, `rooms.*`, `tenants.*`, `bookings.*`, `rent.*`, `payments.*`, `expenses.*`, `staff.*`, `complaints.*`, `reports.view`, `settings.view` |
| `ACCOUNTANT`        | Rent, payments & financial reporting          | `dashboard.view`, `organization.view`, `properties.view`, `tenants.view`, `rent.*`, `payments.*`, `expenses.*`, `reports.*`                                                                                                 |
| `WARDEN`            | On-site rooms, residents & complaints         | `dashboard.view`, `organization.view`, `properties.view`, `rooms.*`, `tenants.*`, `bookings.view`, `complaints.*`                                                                                                           |
| `RECEPTIONIST`      | Front-desk inquiries, onboarding & bookings   | `dashboard.view`, `organization.view`, `properties.view`, `rooms.view`, `tenants.*`, `bookings.*`, `payments.view`, `complaints.view`                                                                                       |
| `MAINTENANCE_STAFF` | Room repairs & complaint resolution           | `dashboard.view`, `properties.view`, `rooms.view`, `complaints.*`                                                                                                                                                           |
| `TENANT`            | Resident self-service                         | `dashboard.view`, `rent.view`, `payments.view`, `complaints.*`                                                                                                                                                              |

### Anti-Escalation Rules

- `SUPER_ADMIN` cannot be assigned through organization APIs.
- Only `BUSINESS_OWNER` can assign or modify `BUSINESS_OWNER` memberships.
- Primary organization owner (`organizations.owner_id`) cannot be demoted away from `BUSINESS_OWNER`.
- Every role change writes an immutable row to `public.audit_logs`.
