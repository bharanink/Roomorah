-- =============================================================================
-- Migration: 0051_extend_ledger_for_payments.sql
-- Purpose:   Extend tenant_billing_ledger with Phase 9 payment reconciliation
--            columns (total_refunded, credit_balance, net_collected) and add
--            allow_overpayment_credit to rent_settings without duplicating tables.
-- Rollback:  ALTER TABLE public.tenant_billing_ledger
--              DROP COLUMN IF EXISTS total_refunded,
--              DROP COLUMN IF EXISTS credit_balance,
--              DROP COLUMN IF EXISTS net_collected;
--            ALTER TABLE public.rent_settings
--              DROP COLUMN IF EXISTS allow_overpayment_credit;
-- =============================================================================

BEGIN;

ALTER TABLE public.tenant_billing_ledger
  ADD COLUMN IF NOT EXISTS total_refunded NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS credit_balance NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS net_collected  NUMERIC(12,2) NOT NULL DEFAULT 0.00;

ALTER TABLE public.rent_settings
  ADD COLUMN IF NOT EXISTS allow_overpayment_credit BOOLEAN NOT NULL DEFAULT false;

COMMIT;
