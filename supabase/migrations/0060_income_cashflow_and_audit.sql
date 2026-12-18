-- =============================================================================
-- Migration: 0060_income_cashflow_and_audit.sql
-- Purpose:   Create other_income_records, cash_flow_accounts, and
--            expense_audit_history tables with NUMERIC(12,2) and forced RLS.
-- Rollback:  DROP TABLE IF EXISTS public.expense_audit_history;
--            DROP TABLE IF EXISTS public.cash_flow_accounts;
--            DROP TABLE IF EXISTS public.other_income_records;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.other_income_records (
  id                  UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id     UUID           NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  property_id         UUID,
  income_code         VARCHAR(40)    NOT NULL,
  income_category     VARCHAR(40)    NOT NULL DEFAULT 'miscellaneous',
  title               VARCHAR(180)   NOT NULL,
  description         TEXT,
  currency            CHAR(3)        NOT NULL DEFAULT 'INR',
  amount              NUMERIC(12,2)  NOT NULL,
  received_date       DATE           NOT NULL,
  payment_method      VARCHAR(32)    NOT NULL DEFAULT 'cash',
  reference_number    VARCHAR(160),
  status              VARCHAR(24)    NOT NULL DEFAULT 'confirmed',
  reversal_reason     TEXT,
  notes               TEXT,
  recorded_by_user_id UUID           REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at          TIMESTAMPTZ    NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CONSTRAINT oir_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT oir_org_code_key UNIQUE (organization_id, income_code),
  CONSTRAINT oir_org_prop_fkey FOREIGN KEY (organization_id, property_id)
    REFERENCES public.properties(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT oir_category_check CHECK (
    income_category IN (
      'security_deposit_forfeit',
      'laundry_extra',
      'vending',
      'parking',
      'late_fee_manual',
      'miscellaneous'
    )
  ),
  CONSTRAINT oir_method_check CHECK (
    payment_method IN ('cash', 'upi', 'bank_transfer', 'neft', 'rtgs', 'imps', 'cheque', 'payment_gateway', 'other')
  ),
  CONSTRAINT oir_status_check CHECK (status IN ('confirmed', 'reversed')),
  CONSTRAINT oir_amount_positive CHECK (amount > 0)
);

CREATE TABLE IF NOT EXISTS public.cash_flow_accounts (
  id                   UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id      UUID           NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  property_id          UUID,
  account_name         VARCHAR(120)   NOT NULL DEFAULT 'Primary Operating Account',
  currency             CHAR(3)        NOT NULL DEFAULT 'INR',
  opening_balance      NUMERIC(12,2)  NOT NULL DEFAULT 0.00,
  opening_balance_date DATE           NOT NULL DEFAULT CURRENT_DATE,
  notes                TEXT,
  created_at           TIMESTAMPTZ    NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CONSTRAINT cfa_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT cfa_org_prop_fkey FOREIGN KEY (organization_id, property_id)
    REFERENCES public.properties(organization_id, id) ON DELETE RESTRICT
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_cfa_org_scope_unique
  ON public.cash_flow_accounts (organization_id, COALESCE(property_id, '00000000-0000-0000-0000-000000000000'::uuid));

CREATE TABLE IF NOT EXISTS public.expense_audit_history (
  id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID         NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  expense_id      UUID,
  entity_type     VARCHAR(40)  NOT NULL,
  entity_id       UUID         NOT NULL,
  action          VARCHAR(64)  NOT NULL,
  previous_state  JSONB        NOT NULL DEFAULT '{}'::jsonb,
  new_state       JSONB        NOT NULL DEFAULT '{}'::jsonb,
  actor_user_id   UUID         REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT eah_org_expense_fkey FOREIGN KEY (organization_id, expense_id)
    REFERENCES public.expenses(organization_id, id) ON DELETE RESTRICT
);

DROP TRIGGER IF EXISTS trg_other_income_records_updated_at ON public.other_income_records;
CREATE TRIGGER trg_other_income_records_updated_at
  BEFORE UPDATE ON public.other_income_records
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

DROP TRIGGER IF EXISTS trg_cash_flow_accounts_updated_at ON public.cash_flow_accounts;
CREATE TRIGGER trg_cash_flow_accounts_updated_at
  BEFORE UPDATE ON public.cash_flow_accounts
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

ALTER TABLE public.other_income_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.other_income_records FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS other_income_records_tenant_isolation ON public.other_income_records;
CREATE POLICY other_income_records_tenant_isolation ON public.other_income_records
  USING (app.is_auth_system_context() OR organization_id = app.current_organization_id())
  WITH CHECK (app.is_auth_system_context() OR organization_id = app.current_organization_id());

ALTER TABLE public.cash_flow_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_flow_accounts FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cash_flow_accounts_tenant_isolation ON public.cash_flow_accounts;
CREATE POLICY cash_flow_accounts_tenant_isolation ON public.cash_flow_accounts
  USING (app.is_auth_system_context() OR organization_id = app.current_organization_id())
  WITH CHECK (app.is_auth_system_context() OR organization_id = app.current_organization_id());

ALTER TABLE public.expense_audit_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_audit_history FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS expense_audit_history_tenant_isolation ON public.expense_audit_history;
CREATE POLICY expense_audit_history_tenant_isolation ON public.expense_audit_history
  USING (app.is_auth_system_context() OR organization_id = app.current_organization_id())
  WITH CHECK (app.is_auth_system_context() OR organization_id = app.current_organization_id());

GRANT SELECT, INSERT, UPDATE ON TABLE public.other_income_records TO roomorah_app;
GRANT SELECT, INSERT, UPDATE ON TABLE public.cash_flow_accounts TO roomorah_app;
GRANT SELECT, INSERT ON TABLE public.expense_audit_history TO roomorah_app;

COMMIT;
