-- =============================================================================
-- Migration: 0067_staff_leave_management.sql
-- Purpose:   Create annual leave balance tracking and leave approval workflow
--            requests (casual, sick, emergency, unpaid) with tenant isolation.
-- Rollback:  DROP TABLE IF EXISTS public.staff_leave_requests, public.staff_leave_balances;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.staff_leave_balances (
  id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID         NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  staff_id        UUID         NOT NULL,
  leave_year      INTEGER      NOT NULL,
  leave_type      VARCHAR(24)  NOT NULL,
  allocated_days  NUMERIC(5,1) NOT NULL DEFAULT 12.0,
  used_days       NUMERIC(5,1) NOT NULL DEFAULT 0.0,
  remaining_days  NUMERIC(5,1) NOT NULL DEFAULT 12.0,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT slb_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT slb_org_staff_year_type_unique UNIQUE (organization_id, staff_id, leave_year, leave_type),
  CONSTRAINT slb_org_staff_fkey FOREIGN KEY (organization_id, staff_id)
    REFERENCES public.staff(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT slb_leave_type_check CHECK (
    leave_type IN ('casual', 'sick', 'emergency', 'unpaid')
  ),
  CONSTRAINT slb_days_check CHECK (
    allocated_days >= 0 AND used_days >= 0 AND remaining_days >= 0
  )
);

CREATE TABLE IF NOT EXISTS public.staff_leave_requests (
  id                  UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id     UUID         NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  staff_id            UUID         NOT NULL,
  property_id         UUID,
  request_code        VARCHAR(40)  NOT NULL,
  leave_type          VARCHAR(24)  NOT NULL,
  start_date          DATE         NOT NULL,
  end_date            DATE         NOT NULL,
  total_days          NUMERIC(5,1) NOT NULL,
  reason              TEXT         NOT NULL,
  status              VARCHAR(24)  NOT NULL DEFAULT 'pending',
  requested_by_user_id UUID        REFERENCES public.users(id) ON DELETE RESTRICT,
  reviewed_by_user_id UUID         REFERENCES public.users(id) ON DELETE RESTRICT,
  reviewed_at         TIMESTAMPTZ,
  approval_comments   TEXT,
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT slr_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT slr_org_code_key UNIQUE (organization_id, request_code),
  CONSTRAINT slr_org_staff_fkey FOREIGN KEY (organization_id, staff_id)
    REFERENCES public.staff(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT slr_org_prop_fkey FOREIGN KEY (organization_id, property_id)
    REFERENCES public.properties(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT slr_leave_type_check CHECK (
    leave_type IN ('casual', 'sick', 'emergency', 'unpaid')
  ),
  CONSTRAINT slr_status_check CHECK (
    status IN ('pending', 'approved', 'rejected', 'cancelled')
  ),
  CONSTRAINT slr_dates_check CHECK (end_date >= start_date AND total_days > 0)
);

DROP TRIGGER IF EXISTS trg_staff_leave_balances_updated_at ON public.staff_leave_balances;
CREATE TRIGGER trg_staff_leave_balances_updated_at
  BEFORE UPDATE ON public.staff_leave_balances
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

DROP TRIGGER IF EXISTS trg_staff_leave_requests_updated_at ON public.staff_leave_requests;
CREATE TRIGGER trg_staff_leave_requests_updated_at
  BEFORE UPDATE ON public.staff_leave_requests
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

ALTER TABLE public.staff_leave_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_leave_balances FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_leave_balances_tenant_isolation ON public.staff_leave_balances;
CREATE POLICY staff_leave_balances_tenant_isolation ON public.staff_leave_balances
  USING (app.is_auth_system_context() OR organization_id = app.current_organization_id())
  WITH CHECK (app.is_auth_system_context() OR organization_id = app.current_organization_id());

ALTER TABLE public.staff_leave_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_leave_requests FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_leave_requests_tenant_isolation ON public.staff_leave_requests;
CREATE POLICY staff_leave_requests_tenant_isolation ON public.staff_leave_requests
  USING (app.is_auth_system_context() OR organization_id = app.current_organization_id())
  WITH CHECK (app.is_auth_system_context() OR organization_id = app.current_organization_id());

GRANT SELECT, INSERT, UPDATE ON TABLE public.staff_leave_balances TO roomorah_app;
GRANT SELECT, INSERT, UPDATE ON TABLE public.staff_leave_requests TO roomorah_app;

COMMIT;
