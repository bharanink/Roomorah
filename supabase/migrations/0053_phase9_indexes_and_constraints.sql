-- =============================================================================
-- Migration: 0053_phase9_indexes_and_constraints.sql
-- Purpose:   Performance indexes for Phase 9 payment history, reporting,
--            reconciliation, gateway events, and reminder dispatch logs.
-- =============================================================================

BEGIN;

CREATE INDEX IF NOT EXISTS idx_pay_org_status_date
  ON public.payments (organization_id, status, payment_date DESC);

CREATE INDEX IF NOT EXISTS idx_pay_org_tenant_date
  ON public.payments (organization_id, tenant_id, payment_date DESC);

CREATE INDEX IF NOT EXISTS idx_pay_org_invoice_status
  ON public.payments (organization_id, invoice_id, status);

CREATE INDEX IF NOT EXISTS idx_pay_org_prop_method_date
  ON public.payments (organization_id, property_id, payment_method, payment_date DESC);

CREATE INDEX IF NOT EXISTS idx_pa_org_invoice
  ON public.payment_allocations (organization_id, invoice_id);

CREATE INDEX IF NOT EXISTS idx_pgo_org_invoice_status
  ON public.payment_gateway_orders (organization_id, invoice_id, status);

CREATE INDEX IF NOT EXISTS idx_pge_org_created
  ON public.payment_gateway_events (organization_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_pr_org_tenant_created
  ON public.payment_receipts (organization_id, tenant_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_pref_org_payment_created
  ON public.payment_refunds (organization_id, payment_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_prr_org_status_created
  ON public.payment_reconciliation_records (organization_id, reconciliation_status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_prl_org_sent
  ON public.payment_reminder_logs (organization_id, sent_at DESC);

COMMIT;
