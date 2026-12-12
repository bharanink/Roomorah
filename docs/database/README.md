# Roomorah Database Architecture, SQL-First Migrations & Supabase Guide

## 1. Entity-Relationship (ER) Diagram

```mermaid
erDiagram
  users ||--o{ organizations : owns
  users ||--o{ organization_memberships : holds
  organizations ||--o{ organization_memberships : has
  roles ||--o{ organization_memberships : assigns
  organizations ||--o{ roles : defines_custom
  roles ||--o{ role_permissions : grants
  permissions ||--o{ role_permissions : mapped_to
  users ||--o{ refresh_sessions : creates
  organizations ||--o{ refresh_sessions : active_context
  users ||--o{ email_verification_tokens : verifies
  users ||--o{ password_reset_tokens : resets
  users ||--o{ audit_logs : triggers
  organizations ||--o{ audit_logs : scopes
  organizations ||--o| business_profiles : maintains
  organizations ||--o{ properties : owns
  properties ||--o| property_settings : configures
  organizations ||--o{ property_settings : scopes
  organizations ||--o| organization_preferences : configures
  organizations ||--o| onboarding_progress : tracks
  organizations ||--o{ dashboard_preferences : scopes
  users ||--o{ dashboard_preferences : saves
  properties ||--o{ dashboard_preferences : filters
  organizations ||--o{ notifications : owns
  users ||--o{ notifications : targets
  properties ||--o{ buildings : contains
  buildings ||--o{ floors : contains
  floors ||--o{ rooms : contains
  rooms ||--o{ beds : contains
  rooms ||--o{ room_pricing_history : logs
  beds ||--o{ room_pricing_history : logs
  organizations ||--o{ room_type_pricing_defaults : configures
```

---

## 2. SQL-First Source of Truth

All schema changes live in version-controlled SQL migration files under `supabase/migrations/`:

1. `0001_initial_foundation.sql` — `app` schema, `schema_migrations`, `platform_metadata`, `system_heartbeats`, `app.set_updated_at()`, and transaction-local RLS context functions.
2. `0002_authentication_tables.sql` — `users`, `refresh_sessions`, `email_verification_tokens`, `password_reset_tokens`.
3. `0003_organization_tables.sql` — `organizations`, `organization_memberships`.
4. `0004_rbac_tables.sql` — `roles`, `permissions`, `role_permissions`, FK constraints, 8 system roles, 29 permissions, and role-permission matrix.
5. `0005_security_policies.sql` — Non-owner `roomorah_app` role (`NOBYPASSRLS`), `REVOKE ALL FROM PUBLIC`, `GRANT`s, and `ENABLE` + `FORCE ROW LEVEL SECURITY`.
6. `0006_audit_logs.sql` — Append-only `audit_logs` table (`RESTRICT` on user/org deletion) + RLS.
7. `0007_indexes_and_constraints.sql` — Performance indexes and check constraints.
8. `0008_business_profile.sql` — `business_profiles` table + forced RLS + `roomorah_app` grants.
9. `0009_properties.sql` — `properties` table + unique `(organization_id, property_code)` + composite unique `(organization_id, id)` + forced RLS.
10. `0010_property_settings.sql` — `property_settings` table + composite FK preventing cross-org property linking + forced RLS.
11. `0011_organization_preferences.sql` — `organization_preferences` table (`NUMERIC(12,2)` monetary columns for late fee and security deposit) + forced RLS.
12. `0012_onboarding_progress.sql` — `onboarding_progress` table tracking `current_step`, `completed_steps`, `is_completed`, and `completed_at` + forced RLS.
13. `0013_phase3_rbac_permissions.sql` — Idempotently inserts 9 Phase 3 RBAC permissions (`business_profile.*`, `properties.deactivate`, `property_settings.*`, `organization_preferences.*`, `onboarding.*`) and maps them to system roles.
14. `0014_business_profile_indexes_and_constraints.sql` — Phase 3 search/filter indexes and additional data-integrity constraints.
15. `0015_dashboard_preferences.sql` — Per-user, per-organization persistent property filter & date period preference (`dashboard_preferences`) with composite org-property FK and forced RLS.
16. `0016_notifications.sql` — Persistent organization-scoped actionable `notifications` table (onboarding/profile/property/security alerts + extensible categories for rent, payments, complaints) with deduplicating partial unique index and forced RLS.
17. `0017_phase4_indexes_and_rbac.sql` — Adds `owner_dashboard.view` permission (excluding `TENANT`) and composite performance indexes across `properties`, `audit_logs`, `notifications`, and `dashboard_preferences`.
18. `0018_buildings.sql` — `buildings` table with composite `(organization_id, property_id)` foreign key and forced RLS.
19. `0019_floors.sql` — `floors` table with floor range check (`-5..100`), per-building unique `floor_number`, and forced RLS.
20. `0020_rooms.sql` — `rooms` table with active partial unique index (`upper(room_number)` per building where not archived), `NUMERIC(12,2)` rent/deposit, `amenities TEXT[]`, and forced RLS.
21. `0021_beds.sql` — `beds` table + PostgreSQL trigger `app.enforce_bed_room_constraints()` with `SELECT ... FOR UPDATE` room lock preventing capacity overflow, double assignment, or booking maintenance/inactive beds.
22. `0022_room_pricing_history.sql` — `room_type_pricing_defaults` (org-wide & property override) + immutable `room_pricing_history` audit table with forced RLS.
23. `0023_phase5_rbac_and_indexes.sql` — Adds 8 Phase 5 granular permissions (`buildings.view`, `buildings.manage`, `rooms.create`, `rooms.update`, `rooms.archive`, `beds.manage`, `pricing.manage`, `occupancy.view` -> 47 total) + inventory indexes.

### Strict Rules

- Never modify an already-applied production migration.
- Never run `prisma migrate dev` or `prisma db push` against production.
- Always test new migrations on a clean database and an existing populated database before applying to Supabase.

---

## 3. Obtaining Supabase Connection Strings

In Supabase Dashboard (`fnaxjakgdhfwljqylppd`):

1. Open **Project Settings → Connect** (or the **Connect** button in the top bar).
2. Choose **Session Pooler** (IPv4-compatible) for `DATABASE_URL` when direct IPv6 is unavailable, ensuring `?sslmode=require&connection_limit=10&connect_timeout=10`.
3. Choose **Direct Connection** (or Session Pooler if IPv4-only) for `DIRECT_URL` used by SQL migrations and Prisma introspection.
4. Store both in `.env` locally or in Render/GitHub secret managers—never commit `.env` or share passwords in chat.

---

## 4. PowerShell Developer Workflow & Supabase CLI Commands

### Local SQL-First Scripts (PowerShell)

```powershell
# Inspect pending vs applied migrations
pnpm db:status

# Create a new numbered SQL migration
pnpm db:migrate:create -- add_pg_properties

# Apply pending SQL migrations cleanly
pnpm db:migrate:apply

# Seed idempotent baseline data
pnpm db:seed

# Verify tables, RLS status, roles, and permissions
pnpm db:verify

# Re-generate Prisma Client after updating prisma/schema.prisma
pnpm db:generate
```

### Supabase CLI Workflow

```powershell
# Link project (once)
supabase link --project-ref fnaxjakgdhfwljqylppd

# List remote vs local migration status
supabase migration list

# Create a new SQL migration
supabase migration new add_new_feature

# Review and push pending SQL migrations to Supabase
supabase db push

# Pull schema diff if emergency SQL Editor changes occurred
supabase db pull
```

---

## 5. Prisma Synchronization Guide

1. Author and apply the new SQL migration under `supabase/migrations/000X_<name>.sql`.
2. Update `apps/api/prisma/schema.prisma` to mirror the exact PostgreSQL columns, types, constraints, and relations.
3. Run `pnpm db:generate` and `pnpm typecheck`.
4. Verify with `pnpm db:verify` and integration tests.

---

## 6. Backup and Recovery Instructions

- Enable automated daily backups / Point-in-Time Recovery (PITR) in Supabase Dashboard before launching production tenant data.
- Before applying schema upgrades, take a logical snapshot using `pg_dump --format=custom --no-owner --no-acl "$env:DIRECT_URL" -f roomorah_pre_migration.dump`.
- Every migration file documents reversible rollback statements in its header comment; never execute destructive `DROP` statements without verifying a backup first.
