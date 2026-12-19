-- =============================================================================
-- Migration: 0066_staff_attendance_and_shifts.sql
-- Purpose:   Create daily employee attendance tracking (duplicate-safe per staff
--            and date) and configurable shift definitions/assignments with trigger
--            enforcement preventing overlapping conflicting shift assignments.
-- Rollback:  DROP TRIGGER IF EXISTS trg_enforce_staff_shift_no_overlap ON public.staff_shift_assignments;
--            DROP FUNCTION IF EXISTS app.enforce_staff_shift_no_overlap();
--            DROP TABLE IF EXISTS public.staff_shift_assignments, public.staff_shifts, public.staff_attendance;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.staff_attendance (
  id                UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id   UUID        NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  staff_id          UUID        NOT NULL,
  property_id       UUID,
  attendance_date   DATE        NOT NULL,
  status            VARCHAR(24) NOT NULL,
  check_in_at       TIMESTAMPTZ,
  check_out_at      TIMESTAMPTZ,
  work_minutes      INTEGER     NOT NULL DEFAULT 0,
  notes             TEXT,
  marked_by_user_id UUID        REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT satt_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT satt_org_staff_date_unique UNIQUE (organization_id, staff_id, attendance_date),
  CONSTRAINT satt_org_staff_fkey FOREIGN KEY (organization_id, staff_id)
    REFERENCES public.staff(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT satt_org_prop_fkey FOREIGN KEY (organization_id, property_id)
    REFERENCES public.properties(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT satt_status_check CHECK (
    status IN ('present', 'absent', 'half_day', 'late', 'on_leave', 'holiday')
  ),
  CONSTRAINT satt_minutes_check CHECK (work_minutes >= 0 AND work_minutes <= 1440)
);

CREATE TABLE IF NOT EXISTS public.staff_shifts (
  id               UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  UUID         NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  property_id      UUID,
  shift_code       VARCHAR(40)  NOT NULL,
  shift_name       VARCHAR(120) NOT NULL,
  shift_type       VARCHAR(24)  NOT NULL,
  start_time       VARCHAR(5)   NOT NULL,
  end_time         VARCHAR(5)   NOT NULL,
  crosses_midnight BOOLEAN      NOT NULL DEFAULT false,
  description      TEXT,
  is_active        BOOLEAN      NOT NULL DEFAULT true,
  created_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT ssh_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT ssh_org_code_key UNIQUE (organization_id, shift_code),
  CONSTRAINT ssh_org_prop_fkey FOREIGN KEY (organization_id, property_id)
    REFERENCES public.properties(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT ssh_type_check CHECK (
    shift_type IN ('morning', 'evening', 'night', 'custom')
  ),
  CONSTRAINT ssh_start_fmt CHECK (start_time ~ '^\d{2}:\d{2}$'),
  CONSTRAINT ssh_end_fmt CHECK (end_time ~ '^\d{2}:\d{2}$')
);

CREATE TABLE IF NOT EXISTS public.staff_shift_assignments (
  id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id     UUID        NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  staff_id            UUID        NOT NULL,
  shift_id            UUID        NOT NULL,
  property_id         UUID,
  effective_from      DATE        NOT NULL,
  effective_to        DATE,
  is_active           BOOLEAN     NOT NULL DEFAULT true,
  notes               TEXT,
  assigned_by_user_id UUID        REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT ssa_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT ssa_org_staff_fkey FOREIGN KEY (organization_id, staff_id)
    REFERENCES public.staff(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT ssa_org_shift_fkey FOREIGN KEY (organization_id, shift_id)
    REFERENCES public.staff_shifts(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT ssa_org_prop_fkey FOREIGN KEY (organization_id, property_id)
    REFERENCES public.properties(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT ssa_dates_check CHECK (effective_to IS NULL OR effective_to >= effective_from)
);

CREATE OR REPLACE FUNCTION app.enforce_staff_shift_no_overlap()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
DECLARE
  v_new_start INTEGER;
  v_new_end   INTEGER;
  v_new_cross BOOLEAN;
  v_conflict  BOOLEAN;
BEGIN
  IF NEW.is_active IS NOT TRUE THEN
    RETURN NEW;
  END IF;

  SELECT
    (split_part(start_time, ':', 1)::int * 60 + split_part(start_time, ':', 2)::int),
    (split_part(end_time, ':', 1)::int * 60 + split_part(end_time, ':', 2)::int),
    crosses_midnight
  INTO v_new_start, v_new_end, v_new_cross
  FROM public.staff_shifts
  WHERE organization_id = NEW.organization_id AND id = NEW.shift_id;

  IF v_new_cross OR v_new_end <= v_new_start THEN
    v_new_end := v_new_end + 1440;
  END IF;

  SELECT EXISTS (
    SELECT 1
    FROM public.staff_shift_assignments a
    JOIN public.staff_shifts s
      ON s.organization_id = a.organization_id AND s.id = a.shift_id
    WHERE a.organization_id = NEW.organization_id
      AND a.staff_id = NEW.staff_id
      AND a.is_active = true
      AND a.id <> NEW.id
      AND daterange(a.effective_from, COALESCE(a.effective_to, '9999-12-31'::date), '[]')
          && daterange(NEW.effective_from, COALESCE(NEW.effective_to, '9999-12-31'::date), '[]')
      AND (
        (
          (split_part(s.start_time, ':', 1)::int * 60 + split_part(s.start_time, ':', 2)::int)
          < v_new_end
        )
        AND (
          (
            CASE
              WHEN s.crosses_midnight
                OR (split_part(s.end_time, ':', 1)::int * 60 + split_part(s.end_time, ':', 2)::int)
                   <= (split_part(s.start_time, ':', 1)::int * 60 + split_part(s.start_time, ':', 2)::int)
              THEN (split_part(s.end_time, ':', 1)::int * 60 + split_part(s.end_time, ':', 2)::int) + 1440
              ELSE (split_part(s.end_time, ':', 1)::int * 60 + split_part(s.end_time, ':', 2)::int)
            END
          ) > v_new_start
        )
      )
  ) INTO v_conflict;

  IF v_conflict THEN
    RAISE EXCEPTION 'Conflicting overlapping shift assignment exists for this staff member';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_enforce_staff_shift_no_overlap ON public.staff_shift_assignments;
CREATE TRIGGER trg_enforce_staff_shift_no_overlap
  BEFORE INSERT OR UPDATE ON public.staff_shift_assignments
  FOR EACH ROW EXECUTE FUNCTION app.enforce_staff_shift_no_overlap();

DROP TRIGGER IF EXISTS trg_staff_attendance_updated_at ON public.staff_attendance;
CREATE TRIGGER trg_staff_attendance_updated_at
  BEFORE UPDATE ON public.staff_attendance
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

DROP TRIGGER IF EXISTS trg_staff_shifts_updated_at ON public.staff_shifts;
CREATE TRIGGER trg_staff_shifts_updated_at
  BEFORE UPDATE ON public.staff_shifts
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

DROP TRIGGER IF EXISTS trg_staff_shift_assignments_updated_at ON public.staff_shift_assignments;
CREATE TRIGGER trg_staff_shift_assignments_updated_at
  BEFORE UPDATE ON public.staff_shift_assignments
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

ALTER TABLE public.staff_attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_attendance FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_attendance_tenant_isolation ON public.staff_attendance;
CREATE POLICY staff_attendance_tenant_isolation ON public.staff_attendance
  USING (app.is_auth_system_context() OR organization_id = app.current_organization_id())
  WITH CHECK (app.is_auth_system_context() OR organization_id = app.current_organization_id());

ALTER TABLE public.staff_shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_shifts FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_shifts_tenant_isolation ON public.staff_shifts;
CREATE POLICY staff_shifts_tenant_isolation ON public.staff_shifts
  USING (app.is_auth_system_context() OR organization_id = app.current_organization_id())
  WITH CHECK (app.is_auth_system_context() OR organization_id = app.current_organization_id());

ALTER TABLE public.staff_shift_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_shift_assignments FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_shift_assignments_tenant_isolation ON public.staff_shift_assignments;
CREATE POLICY staff_shift_assignments_tenant_isolation ON public.staff_shift_assignments
  USING (app.is_auth_system_context() OR organization_id = app.current_organization_id())
  WITH CHECK (app.is_auth_system_context() OR organization_id = app.current_organization_id());

GRANT SELECT, INSERT, UPDATE ON TABLE public.staff_attendance TO roomorah_app;
GRANT SELECT, INSERT, UPDATE ON TABLE public.staff_shifts TO roomorah_app;
GRANT SELECT, INSERT, UPDATE ON TABLE public.staff_shift_assignments TO roomorah_app;

COMMIT;
