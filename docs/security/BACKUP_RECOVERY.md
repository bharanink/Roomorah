# Roomorah Backup & Disaster Recovery Procedure

See also [../deployment/BACKUP_AND_RECOVERY.md](../deployment/BACKUP_AND_RECOVERY.md).

## 1. Recovery Objectives & Free-Tier Reality

- Supabase Free Tier does **not** run automatic daily snapshots or Point-in-Time Recovery (PITR).
- Recovery relies on version-controlled SQL migrations (`supabase/migrations/0001..0073.sql`) + scheduled manual `pg_dump` logical backups + object-storage mirrors for `organizations/<orgId>/...` assets.

## 2. Database Backup Procedure

1. Before any migration or weekly checkpoint, export both schema+data and data-only snapshots using PostgreSQL 16 `pg_dump` against `$DIRECT_URL`:
   ```powershell
   pg_dump "$env:DIRECT_URL" --format=custom --no-owner --no-privileges --file="roomorah-prod-$(Get-Date -Format yyyyMMdd).dump"
   ```
2. Encrypt backup archives at rest locally or in cold object storage; **never commit `.dump` or `.sql` customer data files to Git**.

## 3. Storage Backup Procedure (`roomorah-business-logos`)

- Enumerate database paths across `business_profiles.logo_path`, `room_images.file_path`, `tenant_documents.file_path`, `payments.proof_file_path`, `expense_attachments.file_path`, and `staff_documents.file_path` (plus `staff.photo_path`).
- Mirror private bucket objects using backend-only Supabase Storage REST credentials (`SUPABASE_SERVICE_ROLE_KEY`).

## 4. Restoration & Verification in Separate Environment

1. Never test restores directly on production. Use a separate scratch database or local runner (`pnpm db:backup:verify`).
2. Automated verification script ([backup-verify.mjs](file:///d:/Roomorah/infrastructure/scripts/backup-verify.mjs)):
   - Initializes a fresh database with all SQL migrations, exports a transactional logical snapshot, restores into a clean scratch database, and asserts `95` tables, `4` reporting views, `116` RBAC permissions, and tenant user data integrity.
