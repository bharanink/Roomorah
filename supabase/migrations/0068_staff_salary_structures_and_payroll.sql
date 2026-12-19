-- =============================================================================
-- Migration: 0068_staff_salary_structures_and_payroll.sql
-- Purpose:   Create salary structures with immutable revision history, attendance-
--            computed monthly payroll (duplicate-safe per staff & period),
--            line items, and salary payments tracking (supporting partials).
-- Rollback:  DROP TABLE IF EXISTS public.staff_salary_payments, public.staff_payroll_items,
--            public.staff_payroll, public.staff_salary_revisions, public.staff_salary_structures;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.staff_salary_structures (
  id                 UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id    UUID          NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  staff_id           UUID          NOT NULL,
  currency           CHAR(3)       NOT NULL DEFAULT 'INR',
  basic_salary       NUMERIC(12,2) NOT NULL,
  allowances         NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  bonuses            NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  deductions         NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  net_monthly_salary NUMERIC(12,2) NOT NULL,
  effective_from     DATE          NOT NULL DEFAULT CURRENT_DATE,
  is_active          BOOLEAN       NOT NULL DEFAULT true,
  notes              TEXT,
  created_by_user_id UUID          REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at         TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT sss_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT sss_org_staff_fkey FOREIGN KEY (organization_id, staff_id)
    REFERENCES public.staff(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT sss_amounts_check CHECK (
    basic_salary >= 0 AND allowances >= 0 AND bonuses >= 0
    AND deductions >= 0 AND net_monthly_salary >= 0
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_sss_one_active_per_staff
  ON public.staff_salary_structures (organization_id, staff_id)
  WHERE is_active = true;

CREATE TABLE IF NOT EXISTS public.staff_salary_revisions (
  id                  UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id     UUID          NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  staff_id            UUID          NOT NULL,
  salary_structure_id UUID          NOT NULL,
  previous_basic      NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  new_basic           NUMERIC(12,2) NOT NULL,
  previous_allowances NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  new_allowances      NUMERIC(12,2) NOT NULL,
  previous_bonuses    NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  new_bonuses         NUMERIC(12,2) NOT NULL,
  previous_deductions NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  new_deductions      NUMERIC(12,2) NOT NULL,
  previous_net        NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  new_net             NUMERIC(12,2) NOT NULL,
  revision_reason     TEXT          NOT NULL,
  effective_from      DATE          NOT NULL,
  changed_by_user_id  UUID          REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at          TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT ssr_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT ssr_org_staff_fkey FOREIGN KEY (organization_id, staff_id)
    REFERENCES public.staff(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT ssr_org_struct_fkey FOREIGN KEY (organization_id, salary_structure_id)
    REFERENCES public.staff_salary_structures(organization_id, id) ON DELETE RESTRICT
);

CREATE TABLE IF NOT EXISTS public.staff_payroll (
  id                   UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id      UUID          NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  staff_id             UUID          NOT NULL,
  property_id          UUID,
  salary_structure_id  UUID,
  payroll_code         VARCHAR(40)   NOT NULL,
  payroll_period_key   VARCHAR(32)   NOT NULL,
  period_start         DATE          NOT NULL,
  period_end           DATE          NOT NULL,
  currency             CHAR(3)       NOT NULL DEFAULT 'INR',
  working_days         INTEGER       NOT NULL,
  present_days         NUMERIC(5,1)  NOT NULL DEFAULT 0.0,
  half_days            NUMERIC(5,1)  NOT NULL DEFAULT 0.0,
  absent_days          NUMERIC(5,1)  NOT NULL DEFAULT 0.0,
  unpaid_leave_days    NUMERIC(5,1)  NOT NULL DEFAULT 0.0,
  paid_leave_days      NUMERIC(5,1)  NOT NULL DEFAULT 0.0,
  basic_amount         NUMERIC(12,2) NOT NULL,
  allowances_amount    NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  bonuses_amount       NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  gross_earnings       NUMERIC(12,2) NOT NULL,
  attendance_deduction NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  other_deductions     NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  net_payable          NUMERIC(12,2) NOT NULL,
  paid_amount          NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  balance_due          NUMERIC(12,2) NOT NULL,
  status               VARCHAR(24)   NOT NULL DEFAULT 'draft',
  notes                TEXT,
  generated_by_user_id UUID          REFERENCES public.users(id) ON DELETE RESTRICT,
  approved_by_user_id  UUID          REFERENCES public.users(id) ON DELETE RESTRICT,
  approved_at          TIMESTAMPTZ,
  created_at           TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT spay_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT spay_org_code_key UNIQUE (organization_id, payroll_code),
  CONSTRAINT spay_org_staff_fkey FOREIGN KEY (organization_id, staff_id)
    REFERENCES public.staff(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT spay_org_prop_fkey FOREIGN KEY (organization_id, property_id)
    REFERENCES public.properties(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT spay_org_struct_fkey FOREIGN KEY (organization_id, salary_structure_id)
    REFERENCES public.staff_salary_structures(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT spay_status_check CHECK (
    status IN ('draft', 'approved', 'partially_paid', 'paid', 'cancelled')
  ),
  CONSTRAINT spay_amounts_check CHECK (
    net_payable >= 0 AND paid_amount >= 0 AND balance_due >= 0 AND working_days >= 1
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_spay_unique_active_period
  ON public.staff_payroll (organization_id, staff_id, payroll_period_key)
  WHERE status <> 'cancelled';

CREATE TABLE IF NOT EXISTS public.staff_payroll_items (
  id              UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID          NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  payroll_id      UUID          NOT NULL,
  item_type       VARCHAR(32)   NOT NULL,
  label           VARCHAR(160)  NOT NULL,
  amount          NUMERIC(12,2) NOT NULL,
  created_at      TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT spi_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT spi_org_payroll_fkey FOREIGN KEY (organization_id, payroll_id)
    REFERENCES public.staff_payroll(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT spi_type_check CHECK (
    item_type IN ('earning', 'deduction', 'attendance_adjustment')
  ),
  CONSTRAINT spi_amount_check CHECK (amount >= 0)
);

CREATE TABLE IF NOT EXISTS public.staff_salary_payments (
  id                    UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id       UUID          NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  payroll_id            UUID          NOT NULL,
  staff_id              UUID          NOT NULL,
  property_id           UUID,
  expense_id            UUID,
  payment_code          VARCHAR(40)   NOT NULL,
  currency              CHAR(3)       NOT NULL DEFAULT 'INR',
  amount                NUMERIC(12,2) NOT NULL,
  payment_method        VARCHAR(32)   NOT NULL,
  payment_date          DATE          NOT NULL,
  transaction_reference VARCHAR(160),
  notes                 TEXT,
  paid_by_user_id       UUID          REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at            TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT ssp_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT ssp_org_code_key UNIQUE (organization_id, payment_code),
  CONSTRAINT ssp_org_payroll_fkey FOREIGN KEY (organization_id, payroll_id)
    REFERENCES public.staff_payroll(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT ssp_org_staff_fkey FOREIGN KEY (organization_id, staff_id)
    REFERENCES public.staff(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT ssp_org_prop_fkey FOREIGN KEY (organization_id, property_id)
    REFERENCES public.properties(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT ssp_org_exp_fkey FOREIGN KEY (organization_id, expense_id)
    REFERENCES public.expenses(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT ssp_method_check CHECK (
    payment_method IN ('cash', 'upi', 'bank_transfer', 'neft', 'rtgs', 'imps', 'cheque', 'payment_gateway', 'other')
  ),
  CONSTRAINT ssp_amount_check CHECK (amount > 0)
);

DROP TRIGGER IF EXISTS trg_staff_salary_structures_updated_at ON public.staff_salary_structures;
CREATE TRIGGER trg_staff_salary_structures_updated_at
  BEFORE UPDATE ON public.staff_salary_structures
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

DROP TRIGGER IF EXISTS trg_staff_payroll_updated_at ON public.staff_payroll;
CREATE TRIGGER trg_staff_payroll_updated_at
  BEFORE UPDATE ON public.staff_payroll
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

ALTER TABLE public.staff_salary_structures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_salary_structures FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_salary_structures_tenant_isolation ON public.staff_salary_structures;
CREATE POLICY staff_salary_structures_tenant_isolation ON public.staff_salary_structures
  USING (app.is_auth_system_context() OR organization_id = app.current_organization_id())
  WITH CHECK (app.is_auth_system_context() OR organization_id = app.current_organization_id());

ALTER TABLE public.staff_salary_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_salary_revisions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_salary_revisions_tenant_isolation ON public.staff_salary_revisions;
CREATE POLICY staff_salary_revisions_tenant_isolation ON public.staff_salary_revisions
  USING (app.is_auth_system_context() OR organization_id = app.current_organization_id())
  WITH CHECK (app.is_auth_system_context() OR organization_id = app.current_organization_id());

ALTER TABLE public.staff_payroll ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_payroll FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_payroll_tenant_isolation ON public.staff_payroll;
CREATE POLICY staff_payroll_tenant_isolation ON public.staff_payroll
  USING (app.is_auth_system_context() OR organization_id = app.current_organization_id())
  WITH CHECK (app.is_auth_system_context() OR organization_id = app.current_organization_id());

ALTER TABLE public.staff_payroll_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_payroll_items FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_payroll_items_tenant_isolation ON public.staff_payroll_items;
CREATE POLICY staff_payroll_items_tenant_isolation ON public.staff_payroll_items
  USING (app.is_auth_system_context() OR organization_id = app.current_organization_id())
  WITH CHECK (app.is_auth_system_context() OR organization_id = app.current_organization_id());

ALTER TABLE public.staff_salary_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_salary_payments FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_salary_payments_tenant_isolation ON public.staff_salary_payments;
CREATE POLICY staff_salary_payments_tenant_isolation ON public.staff_salary_payments
  USING (app.is_auth_system_context() OR organization_id = app.current_organization_id())
  WITH CHECK (app.is_auth_system_context() OR organization_id = app.current_organization_id());

GRANT SELECT, INSERT, UPDATE ON TABLE public.staff_salary_structures TO roomorah_app;
GRANT SELECT, INSERT ON TABLE public.staff_salary_revisions TO roomorah_app;
GRANT SELECT, INSERT, UPDATE ON TABLE public.staff_payroll TO roomorah_app;
GRANT SELECT, INSERT ON TABLE public.staff_payroll_items TO roomorah_app;
GRANT SELECT, INSERT ON TABLE public.staff_salary_payments TO roomorah_app;

COMMIT;
