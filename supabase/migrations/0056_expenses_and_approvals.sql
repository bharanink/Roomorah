-- =============================================================================
-- Migration: 0056_expenses_and_approvals.sql
-- Purpose:   Create expense_approval_rules, expenses, and expense_approvals
--            tables with strict decimal precision, segregation-of-duties rules,
--            and forced RLS.
-- Rollback:  DROP TABLE IF EXISTS public.expense_approvals;
--            DROP TABLE IF EXISTS public.expenses;
--            DROP TABLE IF EXISTS public.expense_approval_rules;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.expense_approval_rules (
  id                           UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id              UUID           NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  property_id                  UUID,
  rule_name                    VARCHAR(120)   NOT NULL DEFAULT 'Default Expense Approval Policy',
  single_level_max_amount      NUMERIC(12,2)  NOT NULL DEFAULT 5000.00,
  multi_level_threshold_amount NUMERIC(12,2)  NOT NULL DEFAULT 15000.00,
  enforce_segregation_of_duties BOOLEAN       NOT NULL DEFAULT true,
  manager_approval_enabled     BOOLEAN        NOT NULL DEFAULT true,
  is_active                    BOOLEAN        NOT NULL DEFAULT true,
  updated_by_user_id           UUID           REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at                   TIMESTAMPTZ    NOT NULL DEFAULT now(),
  updated_at                   TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CONSTRAINT ear_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT ear_org_prop_fkey FOREIGN KEY (organization_id, property_id)
    REFERENCES public.properties(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT ear_thresholds_check CHECK (
    single_level_max_amount >= 0 AND multi_level_threshold_amount >= single_level_max_amount
  )
);

CREATE TABLE IF NOT EXISTS public.expenses (
  id                   UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id      UUID           NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  property_id          UUID,
  category_id          UUID           NOT NULL REFERENCES public.expense_categories(id) ON DELETE RESTRICT,
  subcategory_id       UUID           REFERENCES public.expense_categories(id) ON DELETE RESTRICT,
  vendor_id            UUID,
  expense_code         VARCHAR(40)    NOT NULL,
  idempotency_key      VARCHAR(160),
  recurring_expense_id UUID,
  title                VARCHAR(180)   NOT NULL,
  description          TEXT,
  expense_type         VARCHAR(24)    NOT NULL DEFAULT 'operating',
  currency             CHAR(3)        NOT NULL DEFAULT 'INR',
  amount               NUMERIC(12,2)  NOT NULL,
  paid_amount          NUMERIC(12,2)  NOT NULL DEFAULT 0.00,
  balance_due          NUMERIC(12,2)  NOT NULL DEFAULT 0.00,
  payment_method       VARCHAR(32),
  expense_date         DATE           NOT NULL,
  due_date             DATE,
  status               VARCHAR(24)    NOT NULL DEFAULT 'draft',
  approval_stage       VARCHAR(24)    NOT NULL DEFAULT 'none',
  reference_number     VARCHAR(160),
  billing_period_key   VARCHAR(32),
  utility_provider     VARCHAR(160),
  utility_meter_id     UUID,
  notes                TEXT,
  is_archived          BOOLEAN        NOT NULL DEFAULT false,
  archived_at          TIMESTAMPTZ,
  created_by_user_id   UUID           REFERENCES public.users(id) ON DELETE RESTRICT,
  approved_by_user_id  UUID           REFERENCES public.users(id) ON DELETE RESTRICT,
  approved_at          TIMESTAMPTZ,
  rejected_by_user_id  UUID           REFERENCES public.users(id) ON DELETE RESTRICT,
  rejected_at          TIMESTAMPTZ,
  rejection_reason     TEXT,
  created_at           TIMESTAMPTZ    NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CONSTRAINT exp_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT exp_org_code_key UNIQUE (organization_id, expense_code),
  CONSTRAINT exp_org_prop_fkey FOREIGN KEY (organization_id, property_id)
    REFERENCES public.properties(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT exp_org_vendor_fkey FOREIGN KEY (organization_id, vendor_id)
    REFERENCES public.vendors(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT exp_org_meter_fkey FOREIGN KEY (organization_id, utility_meter_id)
    REFERENCES public.utility_meters(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT exp_type_check CHECK (
    expense_type IN ('operating', 'utility', 'maintenance', 'salary', 'asset')
  ),
  CONSTRAINT exp_method_check CHECK (
    payment_method IS NULL OR payment_method IN (
      'cash', 'upi', 'bank_transfer', 'neft', 'rtgs', 'imps', 'cheque', 'payment_gateway', 'other'
    )
  ),
  CONSTRAINT exp_status_check CHECK (
    status IN ('draft', 'pending_approval', 'approved', 'paid', 'partially_paid', 'overdue', 'cancelled', 'rejected', 'archived')
  ),
  CONSTRAINT exp_approval_stage_check CHECK (
    approval_stage IN ('none', 'pending_l1', 'pending_l2', 'approved', 'rejected')
  ),
  CONSTRAINT exp_amount_positive CHECK (amount > 0),
  CONSTRAINT exp_paid_bounds CHECK (paid_amount >= 0 AND paid_amount <= amount),
  CONSTRAINT exp_balance_bounds CHECK (balance_due >= 0 AND balance_due <= amount)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_exp_org_idemp_unique
  ON public.expenses (organization_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_exp_org_recurring_date_unique
  ON public.expenses (organization_id, recurring_expense_id, expense_date)
  WHERE recurring_expense_id IS NOT NULL AND status <> 'cancelled';

CREATE TABLE IF NOT EXISTS public.expense_approvals (
  id             UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID        NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  expense_id     UUID         NOT NULL,
  approval_level SMALLINT     NOT NULL DEFAULT 1,
  decision       VARCHAR(24)  NOT NULL,
  comments       TEXT,
  actor_user_id  UUID         REFERENCES public.users(id) ON DELETE RESTRICT,
  decided_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
  created_at     TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT ea_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT ea_org_expense_fkey FOREIGN KEY (organization_id, expense_id)
    REFERENCES public.expenses(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT ea_decision_check CHECK (decision IN ('pending', 'approved', 'rejected')),
  CONSTRAINT ea_level_check CHECK (approval_level IN (1, 2))
);

DROP TRIGGER IF EXISTS trg_expense_approval_rules_updated_at ON public.expense_approval_rules;
CREATE TRIGGER trg_expense_approval_rules_updated_at
  BEFORE UPDATE ON public.expense_approval_rules
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

DROP TRIGGER IF EXISTS trg_expenses_updated_at ON public.expenses;
CREATE TRIGGER trg_expenses_updated_at
  BEFORE UPDATE ON public.expenses
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

ALTER TABLE public.expense_approval_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_approval_rules FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS expense_approval_rules_tenant_isolation ON public.expense_approval_rules;
CREATE POLICY expense_approval_rules_tenant_isolation ON public.expense_approval_rules
  USING (app.is_auth_system_context() OR organization_id = app.current_organization_id())
  WITH CHECK (app.is_auth_system_context() OR organization_id = app.current_organization_id());

ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS expenses_tenant_isolation ON public.expenses;
CREATE POLICY expenses_tenant_isolation ON public.expenses
  USING (app.is_auth_system_context() OR organization_id = app.current_organization_id())
  WITH CHECK (app.is_auth_system_context() OR organization_id = app.current_organization_id());

ALTER TABLE public.expense_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_approvals FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS expense_approvals_tenant_isolation ON public.expense_approvals;
CREATE POLICY expense_approvals_tenant_isolation ON public.expense_approvals
  USING (app.is_auth_system_context() OR organization_id = app.current_organization_id())
  WITH CHECK (app.is_auth_system_context() OR organization_id = app.current_organization_id());

GRANT SELECT, INSERT, UPDATE ON TABLE public.expense_approval_rules TO roomorah_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.expenses TO roomorah_app;
GRANT SELECT, INSERT ON TABLE public.expense_approvals TO roomorah_app;

COMMIT;
