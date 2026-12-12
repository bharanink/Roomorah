-- =============================================================================
-- Migration: 0030_phase6_indexes_and_constraints.sql
-- Purpose:   Create Phase 6 composite search, filter, sort, and child lookup
--            indexes across tenants, contacts, guardians, documents, notes,
--            and status history tables.
-- Rollback:  DROP INDEX IF EXISTS idx_tenants_org_status_registered,
--              idx_tenants_org_prop_status, idx_tenants_org_name,
--              idx_tec_org_tenant, idx_tg_org_tenant, idx_td_org_tenant_archived,
--              idx_tn_org_tenant_created, idx_tsh_org_tenant_created;
-- =============================================================================

BEGIN;

CREATE INDEX IF NOT EXISTS idx_tenants_org_status_registered
  ON public.tenants (organization_id, status, registered_at DESC);

CREATE INDEX IF NOT EXISTS idx_tenants_org_prop_status
  ON public.tenants (organization_id, property_id, status);

CREATE INDEX IF NOT EXISTS idx_tenants_org_name
  ON public.tenants (organization_id, full_name);

CREATE INDEX IF NOT EXISTS idx_tec_org_tenant
  ON public.tenant_emergency_contacts (organization_id, tenant_id);

CREATE INDEX IF NOT EXISTS idx_tg_org_tenant
  ON public.tenant_guardians (organization_id, tenant_id);

CREATE INDEX IF NOT EXISTS idx_td_org_tenant_archived
  ON public.tenant_documents (organization_id, tenant_id, is_archived, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_tn_org_tenant_created
  ON public.tenant_notes (organization_id, tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_tsh_org_tenant_created
  ON public.tenant_status_history (organization_id, tenant_id, created_at DESC);

COMMIT;
