# Roomorah Backup & Disaster Recovery Guide (Supabase Free Tier)

> **Important**: Supabase Free Tier does **not** include automatic daily backups or Point-in-Time Recovery (PITR). You must execute and verify manual logical exports before schema changes or weekly production checkpoints. Never assume backups exist unless tested against a separate environment.

## 1. Automated Scratch Restore Verification (Built-in)

Verify that all 73 SQL migrations and logical snapshots restore cleanly into a separate fresh PostgreSQL database:

```powershell
pnpm db:backup:verify
```

This runs `infrastructure/scripts/backup-verify.mjs`, exports data from an initialized source database into `.pglite/backup-verify/roomorah-logical-snapshot.sql`, restores into a fresh scratch database, and verifies 95 tables, 4 reporting views, 116 RBAC permissions, and sample tenant data round-trip.

## 2. Manual Production Database Export (`pg_dump`)

Using PostgreSQL 16 client tools (`pg_dump`):

```powershell
# Full logical custom-format dump (schema + data)
pg_dump "$env:DIRECT_URL" --format=custom --no-owner --no-privileges --file="roomorah-backup-$(Get-Date -Format yyyyMMdd-HHmm).dump"

# Data-only SQL snapshot (for restoring into a pre-migrated scratch/new project)
pg_dump "$env:DIRECT_URL" --data-only --column-inserts --schema=public --exclude-table=public.schema_migrations --file="roomorah-data-$(Get-Date -Format yyyyMMdd-HHmm).sql"
```

## 3. Restoring to a Separate Development / Recovery Database

1. Provision a new scratch PostgreSQL database (`DEV_RESTORE_DIRECT_URL`). **Never restore over live production without an explicit snapshot first.**
2. Apply Roomorah SQL migrations first so roles, functions, triggers, and RLS policies exist:
   ```powershell
   $env:DIRECT_URL="<DEV_RESTORE_DIRECT_URL>"
   $env:DATABASE_URL=$env:DIRECT_URL
   pnpm db:migrate:apply
   ```
3. Restore custom dump or data snapshot:
   ```powershell
   pg_restore --dbname="$env:DIRECT_URL" --data-only --disable-triggers "roomorah-backup-YYYYMMDD-HHMM.dump"
   pnpm db:verify
   ```

## 4. Private Storage Bucket Backup (`roomorah-business-logos`)

All logos, tenant KYC documents, expense bills, and staff documents live under `organizations/<orgId>/...` in the private Supabase Storage bucket. Back them up via Supabase Storage S3/REST API using your server-side `SUPABASE_SERVICE_ROLE_KEY` into encrypted offline storage, mirroring object keys (`organizations/<orgId>/...`) stored in PostgreSQL (`business_profiles.logo_path`, `tenant_documents.file_path`, `expense_attachments.file_path`, `staff_documents.file_path`).
