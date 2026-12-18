-- =============================================================================
-- Roomorah Idempotent Seed Data (supabase/seed.sql)
-- Re-applies platform metadata and ensures system RBAC definitions exist.
-- =============================================================================

INSERT INTO public.platform_metadata (key, value, description)
VALUES
  ('platform.name', 'Roomorah', 'Canonical SaaS platform name'),
  ('platform.phase', 'phase-10-expenses-accounting-management', 'Active implementation phase'),
  ('platform.default_locale', 'en', 'Default fallback language code'),
  ('platform.supported_locales', 'en,ta,hi', 'Initial supported Indian market languages'),
  ('platform.multi_tenant_isolation', 'rls_and_backend_enforced', 'Organization-scoped isolation with PostgreSQL RLS + Fastify')
ON CONFLICT (key) DO UPDATE SET
  value       = EXCLUDED.value,
  description = EXCLUDED.description;
