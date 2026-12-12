-- =============================================================================
-- Migration: 0045_phase8_indexes_and_constraints.sql
-- Purpose:   Reporting, ledger, overdue detection, utility reading, and
--            job history indexes for Phase 8 Billing & Rent Management.
-- =============================================================================

BEGIN;

CREATE INDEX IF NOT EXISTS idx_inv_org_status_due
  ON public.invoices (organization_id, status, due_date);

CREATE INDEX IF NOT EXISTS idx_inv_org_prop_period
  ON public.invoices (organization_id, property_id, billing_period_key, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_inv_org_tenant_created
  ON public.invoices (organization_id, tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ii_org_invoice
  ON public.invoice_items (organization_id, invoice_id);

CREATE INDEX IF NOT EXISTS idx_ia_org_invoice_created
  ON public.invoice_adjustments (organization_id, invoice_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_ac_org_period_status
  ON public.additional_charges (organization_id, billing_period_key, status);

CREATE INDEX IF NOT EXISTS idx_ac_org_tenant_period
  ON public.additional_charges (organization_id, tenant_id, billing_period_key)
  WHERE tenant_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_ur_org_meter_date
  ON public.utility_readings (organization_id, meter_id, reading_date DESC, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_bd_org_tenant_status
  ON public.billing_discounts (organization_id, tenant_id, status);

CREATE INDEX IF NOT EXISTS idx_lfr_org_invoice_status
  ON public.late_fee_records (organization_id, invoice_id, status);

CREATE INDEX IF NOT EXISTS idx_igl_org_created
  ON public.invoice_generation_logs (organization_id, created_at DESC);

COMMIT;
