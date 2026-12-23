import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..', '..');
const migrationsDir = path.join(rootDir, 'supabase', 'migrations');
const seedFilePath = path.join(rootDir, 'supabase', 'seed.sql');
const apiPackageJson = path.join(rootDir, 'apps', 'api', 'package.json');
const require = createRequire(apiPackageJson);

const { Client } = require('pg');

function getMigrationFiles() {
  if (!existsSync(migrationsDir)) return [];
  return readdirSync(migrationsDir)
    .filter((file) => /^\d{4}_.+\.sql$/.test(file))
    .sort();
}

function sha256(content) {
  return createHash('sha256').update(content, 'utf8').digest('hex');
}

function getConnectionString() {
  const url = process.env.DIRECT_URL || process.env.DATABASE_URL;
  if (!url) {
    throw new Error('DIRECT_URL or DATABASE_URL environment variable is required.');
  }
  return url;
}

async function withPgClient(fn) {
  const client = new Client({ connectionString: getConnectionString() });
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end();
  }
}

async function ensureMigrationsTable(client) {
  await client.query(`
    CREATE TABLE IF NOT EXISTS public.schema_migrations (
      version    VARCHAR(128) PRIMARY KEY,
      checksum   VARCHAR(64)  NOT NULL,
      applied_at TIMESTAMPTZ  NOT NULL DEFAULT now()
    );
  `);
}

async function cmdCreate(nameArg) {
  if (!nameArg) {
    throw new Error('Usage: pnpm db:migrate:create -- <migration_name>');
  }
  const safeName = nameArg
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!safeName) {
    throw new Error('Migration name must contain alphanumeric characters.');
  }
  const existing = getMigrationFiles();
  const lastNum = existing.length > 0 ? Number(existing[existing.length - 1].slice(0, 4)) : 0;
  const nextPrefix = String(lastNum + 1).padStart(4, '0');
  const fileName = `${nextPrefix}_${safeName}.sql`;
  const targetPath = path.join(migrationsDir, fileName);
  const template = `-- =============================================================================
-- Migration: ${fileName}
-- Purpose:   Describe the database schema change here.
-- Rollback:  Document safe rollback SQL statements here.
-- =============================================================================

BEGIN;

-- Write additive, non-destructive SQL changes here.

COMMIT;
`;
  writeFileSync(targetPath, template, 'utf8');
  console.log(`Created SQL migration: supabase/migrations/${fileName}`);
}

async function cmdStatus() {
  const files = getMigrationFiles();
  await withPgClient(async (client) => {
    await ensureMigrationsTable(client);
    const { rows } = await client.query(
      'SELECT version, checksum, applied_at FROM public.schema_migrations ORDER BY version ASC',
    );
    const appliedMap = new Map(rows.map((r) => [r.version, r]));
    console.log('Migration Status:');
    for (const file of files) {
      const content = readFileSync(path.join(migrationsDir, file), 'utf8');
      const currentHash = sha256(content);
      const record = appliedMap.get(file);
      if (!record) {
        console.log(`  [PENDING] ${file}`);
      } else if (record.checksum !== currentHash) {
        console.log(`  [DRIFT!]  ${file} (checksum mismatch with applied migration)`);
      } else {
        console.log(`  [APPLIED] ${file} (${new Date(record.applied_at).toISOString()})`);
      }
    }
  });
}

async function cmdApply() {
  const files = getMigrationFiles();
  await withPgClient(async (client) => {
    await ensureMigrationsTable(client);
    const { rows } = await client.query(
      'SELECT version, checksum FROM public.schema_migrations ORDER BY version ASC',
    );
    const appliedMap = new Map(rows.map((r) => [r.version, r.checksum]));

    let appliedCount = 0;
    for (const file of files) {
      const sql = readFileSync(path.join(migrationsDir, file), 'utf8');
      const hash = sha256(sql);
      const existingHash = appliedMap.get(file);
      if (existingHash) {
        if (existingHash !== hash) {
          throw new Error(
            `Refusing to continue: applied migration ${file} was modified after application.`,
          );
        }
        continue;
      }

      console.log(`Applying ${file}...`);
      await client.query(sql);
      await client.query(
        'INSERT INTO public.schema_migrations (version, checksum) VALUES ($1, $2)',
        [file, hash],
      );
      appliedCount += 1;
    }

    console.log(
      appliedCount === 0
        ? 'Database is up to date. No pending SQL migrations.'
        : `Successfully applied ${appliedCount} SQL migration(s).`,
    );
  });
}

async function cmdSeed() {
  const sql = readFileSync(seedFilePath, 'utf8');
  await withPgClient(async (client) => {
    await client.query(sql);
    console.log('Executed supabase/seed.sql successfully.');
  });
}

async function cmdVerify() {
  const expectedTables = [
    'schema_migrations',
    'platform_metadata',
    'system_heartbeats',
    'users',
    'refresh_sessions',
    'email_verification_tokens',
    'password_reset_tokens',
    'organizations',
    'organization_memberships',
    'roles',
    'permissions',
    'role_permissions',
    'audit_logs',
    'business_profiles',
    'properties',
    'property_settings',
    'organization_preferences',
    'onboarding_progress',
    'dashboard_preferences',
    'notifications',
    'buildings',
    'floors',
    'rooms',
    'beds',
    'room_type_pricing_defaults',
    'room_pricing_history',
    'tenants',
    'tenant_emergency_contacts',
    'tenant_guardians',
    'tenant_documents',
    'tenant_notes',
    'tenant_status_history',
    'bed_allocations',
    'bed_reservations',
    'tenant_checkin_records',
    'tenant_checkout_records',
    'bed_transfer_history',
    'allocation_history',
    'rent_settings',
    'rent_revision_history',
    'billing_cycles',
    'invoices',
    'invoice_items',
    'invoice_adjustments',
    'additional_charge_categories',
    'additional_charges',
    'utility_meters',
    'utility_readings',
    'utility_charge_allocations',
    'billing_discounts',
    'late_fee_policies',
    'late_fee_records',
    'tenant_billing_ledger',
    'invoice_generation_logs',
    'payments',
    'payment_allocations',
    'payment_gateway_orders',
    'payment_gateway_events',
    'payment_receipts',
    'payment_refunds',
    'payment_reversals',
    'payment_reconciliation_records',
    'payment_reminders',
    'payment_reminder_logs',
    'expense_categories',
    'vendors',
    'expense_approval_rules',
    'expenses',
    'expense_approvals',
    'expense_payments',
    'expense_attachments',
    'recurring_expenses',
    'accounting_job_logs',
    'maintenance_requests',
    'maintenance_expenses',
    'staff_salary_expenses',
    'other_income_records',
    'cash_flow_accounts',
    'expense_audit_history',
    'staff_roles',
    'staff',
    'staff_property_assignments',
    'staff_attendance',
    'staff_shifts',
    'staff_shift_assignments',
    'staff_leave_balances',
    'staff_leave_requests',
    'staff_salary_structures',
    'staff_salary_revisions',
    'staff_payroll',
    'staff_payroll_items',
    'staff_salary_payments',
    'staff_documents',
    'staff_performance_notes',
    'staff_activity_logs',
    'complaints',
    'complaint_comments',
    'complaint_attachments',
    'complaint_status_history',
    'pg_listings',
    'pg_listing_photos',
    'marketplace_locations',
    'pg_listing_reports',
    'pg_listing_view_events',
    'marketplace_enquiries',
    'pg_listing_reviews',
    'pg_review_reports',
    'owner_referrals',
  ];

  await withPgClient(async (client) => {
    const tablesRes = await client.query(
      `SELECT tablename, rowsecurity FROM pg_tables WHERE schemaname = 'public'`,
    );
    const tableMap = new Map(tablesRes.rows.map((r) => [r.tablename, r.rowsecurity]));
    for (const table of expectedTables) {
      if (!tableMap.has(table)) {
        throw new Error(`Missing expected table: public.${table}`);
      }
    }

    const rlsRequired = [
      'users',
      'refresh_sessions',
      'email_verification_tokens',
      'password_reset_tokens',
      'organizations',
      'organization_memberships',
      'roles',
      'audit_logs',
      'business_profiles',
      'properties',
      'property_settings',
      'organization_preferences',
      'onboarding_progress',
      'dashboard_preferences',
      'notifications',
      'buildings',
      'floors',
      'rooms',
      'beds',
      'room_type_pricing_defaults',
      'room_pricing_history',
      'tenants',
      'tenant_emergency_contacts',
      'tenant_guardians',
      'tenant_documents',
      'tenant_notes',
      'tenant_status_history',
      'bed_allocations',
      'bed_reservations',
      'tenant_checkin_records',
      'tenant_checkout_records',
      'bed_transfer_history',
      'allocation_history',
      'rent_settings',
      'rent_revision_history',
      'billing_cycles',
      'invoices',
      'invoice_items',
      'invoice_adjustments',
      'additional_charge_categories',
      'additional_charges',
      'utility_meters',
      'utility_readings',
      'utility_charge_allocations',
      'billing_discounts',
      'late_fee_policies',
      'late_fee_records',
      'tenant_billing_ledger',
      'invoice_generation_logs',
      'payments',
      'payment_allocations',
      'payment_gateway_orders',
      'payment_gateway_events',
      'payment_receipts',
      'payment_refunds',
      'payment_reversals',
      'payment_reconciliation_records',
      'payment_reminders',
      'payment_reminder_logs',
      'expense_categories',
      'vendors',
      'expense_approval_rules',
      'expenses',
      'expense_approvals',
      'expense_payments',
      'expense_attachments',
      'recurring_expenses',
      'accounting_job_logs',
      'maintenance_requests',
      'maintenance_expenses',
      'staff_salary_expenses',
      'other_income_records',
      'cash_flow_accounts',
      'expense_audit_history',
      'staff_roles',
      'staff',
      'staff_property_assignments',
      'staff_attendance',
      'staff_shifts',
      'staff_shift_assignments',
      'staff_leave_balances',
      'staff_leave_requests',
      'staff_salary_structures',
      'staff_salary_revisions',
      'staff_payroll',
      'staff_payroll_items',
      'staff_salary_payments',
      'staff_documents',
      'staff_performance_notes',
      'staff_activity_logs',
      'complaints',
      'complaint_comments',
      'complaint_attachments',
      'complaint_status_history',
      'pg_listings',
      'pg_listing_photos',
      'pg_listing_view_events',
      'marketplace_enquiries',
      'pg_listing_reviews',
      'pg_review_reports',
      'owner_referrals',
    ];
    for (const table of rlsRequired) {
      if (!tableMap.get(table)) {
        throw new Error(`RLS is not enabled on public.${table}`);
      }
    }

    const rolesCount = await client.query(
      'SELECT COUNT(*)::int AS cnt FROM public.roles WHERE is_system_role = true',
    );
    const permsCount = await client.query('SELECT COUNT(*)::int AS cnt FROM public.permissions');
    const expectedViews = [
      'v_report_property_inventory_summary',
      'v_report_property_financial_monthly',
      'v_report_tenant_financial_status',
      'v_report_staff_property_summary',
    ];
    const viewRes = await client.query(
      "SELECT viewname FROM pg_views WHERE schemaname = 'public' ORDER BY viewname",
    );
    const existingViews = new Set(viewRes.rows.map((r) => r.viewname));
    for (const v of expectedViews) {
      if (!existingViews.has(v)) {
        throw new Error(`Missing expected PostgreSQL reporting view: public.${v}`);
      }
    }
    const expectedReliabilityIndexes = [
      'idx_audit_logs_actor_auth_lockout',
      'idx_notifications_org_user_active',
      'idx_refresh_sessions_expires_active',
      'idx_invoices_org_open_due',
      'idx_expenses_org_open_due',
      'idx_bed_reservations_expiry_open',
    ];
    const indexRes = await client.query(
      "SELECT indexname FROM pg_indexes WHERE schemaname = 'public' AND indexname = ANY($1::text[])",
      [expectedReliabilityIndexes],
    );
    if (indexRes.rows.length !== expectedReliabilityIndexes.length) {
      const foundIdx = new Set(indexRes.rows.map((r) => r.indexname));
      const missingIdx = expectedReliabilityIndexes.filter((name) => !foundIdx.has(name));
      throw new Error(`Missing expected Phase 15 reliability indexes: ${missingIdx.join(', ')}`);
    }

    console.log(
      `Schema verification passed: ${expectedTables.length} tables, ${expectedViews.length} reporting views, ${rolesCount.rows[0].cnt} system roles, ${permsCount.rows[0].cnt} permissions, RLS active on ${rlsRequired.length} tables, ${expectedReliabilityIndexes.length} Phase 15 reliability indexes.`,
    );
  });
}

const [, , command, arg] = process.argv;

try {
  switch (command) {
    case 'create':
      await cmdCreate(arg);
      break;
    case 'status':
      await cmdStatus();
      break;
    case 'apply':
      await cmdApply();
      break;
    case 'seed':
      await cmdSeed();
      break;
    case 'verify':
      await cmdVerify();
      break;
    default:
      console.error(
        'Usage: node infrastructure/scripts/db-migrate.mjs <status|create <name>|apply|seed|verify>',
      );
      process.exit(1);
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
