-- =============================================================================
-- Migration: 0059_maintenance_and_salary_expenses.sql
-- Purpose:   Create maintenance_requests, maintenance_expenses (linked to rooms,
--            beds, vendors & expenses), and staff_salary_expenses (restricted pay
--            expense records linked cleanly to expenses) with forced RLS.
-- Rollback:  DROP TABLE IF EXISTS public.staff_salary_expenses;
--            DROP TABLE IF EXISTS public.maintenance_expenses;
--            DROP TABLE IF EXISTS public.maintenance_requests;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.maintenance_requests (
  id                   UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id      UUID           NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  property_id          UUID           NOT NULL,
  room_id              UUID,
  bed_id               UUID,
  vendor_id            UUID,
  request_code         VARCHAR(40)    NOT NULL,
  title                VARCHAR(180)   NOT NULL,
  description          TEXT,
  maintenance_category VARCHAR(32)    NOT NULL DEFAULT 'other',
  priority             VARCHAR(16)    NOT NULL DEFAULT 'medium',
  estimated_cost       NUMERIC(12,2)  NOT NULL DEFAULT 0.00,
  actual_cost          NUMERIC(12,2),
  status               VARCHAR(24)    NOT NULL DEFAULT 'open',
  requested_date       DATE           NOT NULL DEFAULT CURRENT_DATE,
  completion_date      DATE,
  reported_by_user_id  UUID           REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at           TIMESTAMPTZ    NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CONSTRAINT mr_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT mr_org_code_key UNIQUE (organization_id, request_code),
  CONSTRAINT mr_org_prop_fkey FOREIGN KEY (organization_id, property_id)
    REFERENCES public.properties(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT mr_org_room_fkey FOREIGN KEY (organization_id, property_id, room_id)
    REFERENCES public.rooms(organization_id, property_id, id) ON DELETE RESTRICT,
  CONSTRAINT mr_org_bed_fkey FOREIGN KEY (organization_id, bed_id)
    REFERENCES public.beds(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT mr_org_vendor_fkey FOREIGN KEY (organization_id, vendor_id)
    REFERENCES public.vendors(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT mr_category_check CHECK (
    maintenance_category IN (
      'furniture', 'beds', 'mattresses', 'fans', 'ac', 'plumbing', 'electrical', 'appliances', 'structural', 'other'
    )
  ),
  CONSTRAINT mr_priority_check CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  CONSTRAINT mr_status_check CHECK (status IN ('open', 'in_progress', 'completed', 'cancelled')),
  CONSTRAINT mr_cost_bounds CHECK (estimated_cost >= 0 AND (actual_cost IS NULL OR actual_cost >= 0))
);

CREATE TABLE IF NOT EXISTS public.maintenance_expenses (
  id                     UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id        UUID           NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  maintenance_request_id UUID           NOT NULL,
  expense_id             UUID           NOT NULL,
  property_id            UUID           NOT NULL,
  room_id                UUID,
  bed_id                 UUID,
  asset_type             VARCHAR(64)    NOT NULL DEFAULT 'general',
  estimated_cost         NUMERIC(12,2)  NOT NULL DEFAULT 0.00,
  actual_cost            NUMERIC(12,2)  NOT NULL,
  completion_date        DATE,
  notes                  TEXT,
  created_at             TIMESTAMPTZ    NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CONSTRAINT me_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT me_org_mr_fkey FOREIGN KEY (organization_id, maintenance_request_id)
    REFERENCES public.maintenance_requests(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT me_org_exp_fkey FOREIGN KEY (organization_id, expense_id)
    REFERENCES public.expenses(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT me_org_prop_fkey FOREIGN KEY (organization_id, property_id)
    REFERENCES public.properties(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT me_org_room_fkey FOREIGN KEY (organization_id, property_id, room_id)
    REFERENCES public.rooms(organization_id, property_id, id) ON DELETE RESTRICT,
  CONSTRAINT me_org_bed_fkey FOREIGN KEY (organization_id, bed_id)
    REFERENCES public.beds(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT me_cost_bounds CHECK (estimated_cost >= 0 AND actual_cost >= 0)
);

CREATE TABLE IF NOT EXISTS public.staff_salary_expenses (
  id                 UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id    UUID           NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  property_id        UUID,
  expense_id         UUID,
  salary_code        VARCHAR(40)    NOT NULL,
  employee_reference VARCHAR(64)    NOT NULL,
  employee_name      VARCHAR(160)   NOT NULL,
  role_label         VARCHAR(80)    NOT NULL,
  salary_period_key  VARCHAR(32)    NOT NULL,
  currency           CHAR(3)        NOT NULL DEFAULT 'INR',
  base_salary        NUMERIC(12,2)  NOT NULL,
  allowances         NUMERIC(12,2)  NOT NULL DEFAULT 0.00,
  deductions         NUMERIC(12,2)  NOT NULL DEFAULT 0.00,
  net_payable        NUMERIC(12,2)  NOT NULL,
  payment_status     VARCHAR(24)    NOT NULL DEFAULT 'pending',
  payment_date       DATE,
  reference_number   VARCHAR(160),
  notes              TEXT,
  created_by_user_id UUID           REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at         TIMESTAMPTZ    NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CONSTRAINT sse_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT sse_org_code_key UNIQUE (organization_id, salary_code),
  CONSTRAINT sse_org_prop_fkey FOREIGN KEY (organization_id, property_id)
    REFERENCES public.properties(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT sse_org_exp_fkey FOREIGN KEY (organization_id, expense_id)
    REFERENCES public.expenses(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT sse_status_check CHECK (
    payment_status IN ('pending', 'approved', 'paid', 'partially_paid', 'cancelled')
  ),
  CONSTRAINT sse_amounts_check CHECK (
    base_salary >= 0 AND allowances >= 0 AND deductions >= 0 AND net_payable >= 0
  )
);

DROP TRIGGER IF EXISTS trg_maintenance_requests_updated_at ON public.maintenance_requests;
CREATE TRIGGER trg_maintenance_requests_updated_at
  BEFORE UPDATE ON public.maintenance_requests
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

DROP TRIGGER IF EXISTS trg_maintenance_expenses_updated_at ON public.maintenance_expenses;
CREATE TRIGGER trg_maintenance_expenses_updated_at
  BEFORE UPDATE ON public.maintenance_expenses
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

DROP TRIGGER IF EXISTS trg_staff_salary_expenses_updated_at ON public.staff_salary_expenses;
CREATE TRIGGER trg_staff_salary_expenses_updated_at
  BEFORE UPDATE ON public.staff_salary_expenses
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

ALTER TABLE public.maintenance_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.maintenance_requests FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS maintenance_requests_tenant_isolation ON public.maintenance_requests;
CREATE POLICY maintenance_requests_tenant_isolation ON public.maintenance_requests
  USING (app.is_auth_system_context() OR organization_id = app.current_organization_id())
  WITH CHECK (app.is_auth_system_context() OR organization_id = app.current_organization_id());

ALTER TABLE public.maintenance_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.maintenance_expenses FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS maintenance_expenses_tenant_isolation ON public.maintenance_expenses;
CREATE POLICY maintenance_expenses_tenant_isolation ON public.maintenance_expenses
  USING (app.is_auth_system_context() OR organization_id = app.current_organization_id())
  WITH CHECK (app.is_auth_system_context() OR organization_id = app.current_organization_id());

ALTER TABLE public.staff_salary_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_salary_expenses FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_salary_expenses_tenant_isolation ON public.staff_salary_expenses;
CREATE POLICY staff_salary_expenses_tenant_isolation ON public.staff_salary_expenses
  USING (app.is_auth_system_context() OR organization_id = app.current_organization_id())
  WITH CHECK (app.is_auth_system_context() OR organization_id = app.current_organization_id());

GRANT SELECT, INSERT, UPDATE ON TABLE public.maintenance_requests TO roomorah_app;
GRANT SELECT, INSERT, UPDATE ON TABLE public.maintenance_expenses TO roomorah_app;
GRANT SELECT, INSERT, UPDATE ON TABLE public.staff_salary_expenses TO roomorah_app;

COMMIT;
