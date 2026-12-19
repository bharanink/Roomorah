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
  properties ||--o{ tenants : registers
  tenants ||--o{ tenant_emergency_contacts : lists
  tenants ||--o{ tenant_guardians : lists
  tenants ||--o{ tenant_documents : provides
  tenants ||--o{ tenant_notes : attaches
  tenants ||--o{ tenant_status_history : audits
  beds ||--o{ bed_allocations : assigned_in
  tenants ||--o{ bed_allocations : holds
  beds ||--o{ bed_reservations : reserved_in
  tenants ||--o{ bed_reservations : reserves
  bed_allocations ||--o| tenant_checkin_records : records_checkin
  bed_allocations ||--o| tenant_checkout_records : records_checkout
  bed_allocations ||--o{ bed_transfer_history : transfers
  bed_allocations ||--o{ allocation_history : audits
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
24. `0024_tenants.sql` — `tenants` directory with auto-generated `tenant_code`, gender/status constraints, partial active uniqueness on phone & normalized email, composite org-property FK, and forced RLS.
25. `0025_tenant_contacts_and_guardians.sql` — `tenant_emergency_contacts` and `tenant_guardians` with composite `(organization_id, tenant_id)` foreign keys and forced RLS.
26. `0026_tenant_documents.sql` — `tenant_documents` tracking verification status, verifier, expiry date, archival replacement links, and private storage paths with forced RLS.
27. `0027_tenant_notes.sql` — `tenant_notes` for private staff notes per tenant with forced RLS.
28. `0028_tenant_status_history.sql` — Immutable `tenant_status_history` audit ledger (`pending`, `active`, `inactive`, `blacklisted`, `archived`) with forced RLS.
29. `0029_phase6_rbac_permissions.sql` — Adds 8 Phase 6 granular permissions (`tenants.create`, `tenants.update`, `tenants.archive`, `tenants.status.update`, `tenants.documents.view`, `tenants.documents.manage`, `tenants.notes.manage`, `tenants.export` -> 55 total) across roles.
30. `0030_phase6_indexes_and_constraints.sql` — Composite search, status/date filter, and child lookup indexes across all 6 tenant tables.
31. `0031_bed_allocations.sql` — Adds composite uniqueness on `beds`, creates `bed_allocations` with single-open-allocation partial unique indexes per bed/tenant, row-locked trigger `app.enforce_bed_allocation_integrity()`, and forced RLS.
32. `0032_bed_reservations.sql` — Creates `bed_reservations` with `app.enforce_bed_reservation_no_overlap()` using PostgreSQL `daterange` overlap prevention against open allocations and reservations, plus forced RLS.
33. `0033_checkin_and_checkout_records.sql` — Immutable `tenant_checkin_records` and `tenant_checkout_records` handover/inspection tables with composite FKs and forced RLS.
34. `0034_bed_transfer_history.sql` — Immutable `bed_transfer_history` ledger capturing old/new property/room/bed, rents, effective date, and transfer reason with forced RLS.
35. `0035_allocation_history.sql` — Immutable `allocation_history` lifecycle audit log for allocations and reservations with forced RLS.
36. `0036_phase7_rbac_permissions.sql` — Adds 9 Phase 7 permissions (`allocations.view`, `allocations.create`, `allocations.update`, `allocations.cancel`, `allocations.checkin`, `allocations.checkout`, `allocations.transfer`, `reservations.manage`, `allocations.history.view` -> 64 total).
37. `0037_phase7_indexes_and_constraints.sql` — Composite indexes for calendar queries, active stays, expiring reservations, and transfer history.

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

---

## 7. Phase 8 Schema Summary (Rent, Billing Cycles, Invoices, Utilities & Ledgers)

Migrations `0038`–`0045` add 16 SQL-first tables (`54` total tables, `49` RLS-enforced tables, `74` RBAC permissions):

- `rent_settings` & `rent_revision_history`: Hierarchical rent, proration method (`actual_days` / `fixed_30`), tax, discount limits, and revision log without altering Phase 7 allocation pricing.
- `billing_cycles`, `invoices`, `invoice_items`, `invoice_adjustments`: Immutable invoice snapshots, idempotency unique index `(organization_id, idempotency_key)`, partial billing-period uniqueness preventing duplicate active billing, and controlled credit/debit adjustments.
- `additional_charge_categories` & `additional_charges`: 9 seeded system charge categories (`electricity`, `water`, `food`, `laundry`, `wifi`, `maintenance`, `cleaning`, `parking`, `other`) plus organization custom categories.
- `utility_meters`, `utility_readings`, `utility_charge_allocations`: Monotonic meter check constraint (`ur_readings_monotonic_check`) blocking lower readings unless flagged `is_correction`, plus equal/per-bed/custom shared utility distributions.
- `billing_discounts`, `late_fee_policies`, `late_fee_records`, `tenant_billing_ledger`, `invoice_generation_logs`: Bounded discounts, duplicate-safe late fee evaluation `(organization_id, invoice_id, fee_type, applied_for_date)` + waivers, reconciled tenant ledger totals, and batch job retry tracking.

### Phase 9 Tables & Payment Migrations (`0046`–`0053`)

- `0046_payments_and_allocations.sql`: Creates `payments` (9 payment methods, confirmed/pending/failed/reversed/refund statuses, `idempotency_key` + `gateway_payment_id` + non-reversed method/ref partial unique indexes, private `proof_path`) and `payment_allocations` (item-level allocation tracking), enforcing `FORCE ROW LEVEL SECURITY`.
- `0047_gateway_orders_and_events.sql`: Creates `payment_gateway_orders` (unique `gateway_order_id`, Razorpay test/live mode tracking) and `payment_gateway_events` (`(provider, provider_event_id)` webhook deduplication).
- `0048_receipts_refunds_reversals.sql`: Creates `payment_receipts` (immutable receipt snapshots + `is_correction` / `superseded_by_receipt_id` reversal chain), `payment_refunds` (full/partial gateway & offline refunds), and `payment_reversals`.
- `0049_payment_reconciliation_records.sql`: Creates `payment_reconciliation_records` (`razorpay_settlement`, `upi_utr`, `bank_statement`, `manual` matching & discrepancy amounts).
- `0050_payment_reminders.sql`: Creates `payment_reminders` (configurable schedules, channels, tenant opt-outs) and `payment_reminder_logs` (`(organization_id, dedup_key)` deduplication).
- `0051_extend_ledger_for_payments.sql`: Adds `total_refunded`, `credit_balance`, `net_collected` on `tenant_billing_ledger`, and `allow_overpayment_credit` on `rent_settings`.
- `0052_phase9_rbac_permissions.sql` & `0053_phase9_indexes_and_constraints.sql`: Seeds 9 granular Phase 9 permissions (`83` total) and reporting/reconciliation indexes (`64` tables total, `59` RLS tables).

### Phase 10 Tables & Expenses / Accounting Migrations (`0054`–`0064`)

- `0054_expense_categories.sql`: Creates `expense_categories` (17 seeded PG operational categories with hierarchy & `allowed_role_names` RBAC scoping + forced RLS).
- `0055_vendors.sql`: Creates `vendors` (`vendor_code`, GSTIN, JSONB `payment_details` protected by `vendors.payment_details.view` + forced RLS).
- `0056_expenses_and_approvals.sql`: Creates `expense_approval_rules`, `expenses` (`idx_exp_org_idemp_unique` & `idx_exp_org_recurring_date_unique`), and `expense_approvals` (Level 1 / Level 2 escalation & SoD support).
- `0057_expense_payments_and_attachments.sql`: Creates `expense_payments` (multi-settlement tracking) and `expense_attachments` (private storage paths).
- `0058_recurring_expenses_and_jobs.sql`: Creates `recurring_expenses` and `accounting_job_logs` (`ajl_org_run_key` schedule deduplication).
- `0059_maintenance_and_salary_expenses.sql`: Creates `maintenance_requests`, `maintenance_expenses`, and strictly RBAC-restricted `staff_salary_expenses` with composite tenant-scoped FKs.
- `0060_income_cashflow_and_audit.sql`: Creates `other_income_records`, `cash_flow_accounts`, and immutable `expense_audit_history`.
- `0061_phase10_rbac_permissions.sql`: Adds 15 granular Phase 10 permissions (`98` total RBAC permissions).
- `0062_phase10_indexes_and_constraints.sql`, `0063_update_notifications_for_expenses.sql`, `0064_draft_expense_audit_unlink.sql`: Adds reporting indexes, `'expense'` notification category, and draft audit unlink privilege (`79` total tables, `74` RLS-enforced tables).

### Phase 11 Tables & Staff / Payroll Migrations (`0065`–`0071`)

- `0065_staff_and_roles.sql`: Creates `staff_roles` (with 5 seeded system roles: `warden`, `cook`, `cleaner`, `security`, `manager`), `staff` (`staff_code`, private `photo_path`, bank/UPI JSONB, employment lifecycle), and `staff_property_assignments` with composite tenant FKs and forced RLS.
- `0066_staff_attendance_and_shifts.sql`: Creates `staff_attendance` (`satt_org_staff_date_unique`), `staff_shifts`, and `staff_shift_assignments` with PostgreSQL trigger `app.enforce_staff_shift_no_overlap()` preventing overlapping active shift windows, plus forced RLS.
- `0067_staff_leave_management.sql`: Creates `staff_leave_balances` (annual balance tracking by leave type) and `staff_leave_requests` (`casual`, `sick`, `emergency`, `unpaid`) with atomic approval balance updates and forced RLS.
- `0068_staff_salary_structures_and_payroll.sql`: Creates `staff_salary_structures`, immutable `staff_salary_revisions`, `staff_payroll` (`idx_spay_unique_active_period` deduplicating non-cancelled runs per employee & month), `staff_payroll_items`, and `staff_salary_payments` (supporting partial payments and optional linking to Phase 10 `expenses`) with forced RLS.
- `0069_staff_documents_notes_logs.sql`: Creates `staff_documents` (private storage paths), `staff_performance_notes`, and immutable `staff_activity_logs` with forced RLS.
- `0070_phase11_rbac_permissions.sql` & `0071_phase11_indexes_and_constraints.sql`: Seeds 14 granular Phase 11 `staff.*` permissions (`112` total RBAC permissions), reporting indexes, and adds `'staff'` notification category (`95` total tables, `90` RLS-enforced tables).

### Phase 12 Reporting Views, Indexes & Granular BI Permissions (`0072`–`0073`)

- `0072_phase12_reporting_views_and_indexes.sql`: Adds 9 composite BI reporting indexes (payments, refunds, invoices, expenses, allocations, utility readings, staff attendance) and 4 SQL `WITH (security_invoker = true)` reporting views (`v_report_property_inventory_summary`, `v_report_property_financial_monthly`, `v_report_tenant_financial_status`, `v_report_staff_property_summary`) with `GRANT SELECT ... TO roomorah_app`, reusing existing Phases 3–11 tables with zero duplicate business tables and full PostgreSQL RLS inheritance.
- `0073_phase12_rbac_permissions.sql`: Seeds 4 granular BI module permissions (`reports.financial.view`, `reports.occupancy.view`, `reports.tenants.view`, `reports.staff.view`) alongside `reports.view` and `reports.export` (`116` total RBAC permissions, `95` tables, `90` RLS-enforced tables, `4` reporting views).
