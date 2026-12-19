-- =============================================================================
-- Migration: 0069_staff_documents_notes_logs.sql
-- Purpose:   Create private staff document storage metadata, performance notes,
--            and immutable staff activity/employment history logs with RLS.
-- Rollback:  DROP TABLE IF EXISTS public.staff_activity_logs, public.staff_performance_notes, public.staff_documents;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.staff_documents (
  id                     UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id        UUID         NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  staff_id               UUID         NOT NULL,
  document_type          VARCHAR(32)  NOT NULL,
  title                  VARCHAR(160) NOT NULL,
  document_number_masked VARCHAR(64),
  storage_path           TEXT         NOT NULL,
  file_name              VARCHAR(255) NOT NULL,
  mime_type              VARCHAR(100) NOT NULL,
  size_bytes             INTEGER      NOT NULL,
  expiry_date            DATE,
  is_archived            BOOLEAN      NOT NULL DEFAULT false,
  uploaded_by_user_id    UUID         REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at             TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at             TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT sdoc_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT sdoc_org_staff_fkey FOREIGN KEY (organization_id, staff_id)
    REFERENCES public.staff(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT sdoc_type_check CHECK (
    document_type IN ('identity', 'contract', 'certificate', 'other')
  ),
  CONSTRAINT sdoc_size_check CHECK (size_bytes > 0)
);

CREATE TABLE IF NOT EXISTS public.staff_performance_notes (
  id                 UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id    UUID        NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  staff_id           UUID        NOT NULL,
  note_type          VARCHAR(24) NOT NULL DEFAULT 'performance',
  rating             SMALLINT,
  note_content       TEXT        NOT NULL,
  created_by_user_id UUID        REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT spn_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT spn_org_staff_fkey FOREIGN KEY (organization_id, staff_id)
    REFERENCES public.staff(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT spn_type_check CHECK (
    note_type IN ('performance', 'commendation', 'warning', 'general')
  ),
  CONSTRAINT spn_rating_check CHECK (rating IS NULL OR (rating >= 1 AND rating <= 5))
);

CREATE TABLE IF NOT EXISTS public.staff_activity_logs (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID        NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  staff_id        UUID        NOT NULL,
  action          VARCHAR(64) NOT NULL,
  entity_type     VARCHAR(40) NOT NULL,
  entity_id       UUID        NOT NULL,
  previous_state  JSONB       NOT NULL DEFAULT '{}'::jsonb,
  new_state       JSONB       NOT NULL DEFAULT '{}'::jsonb,
  actor_user_id   UUID        REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT sal_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT sal_org_staff_fkey FOREIGN KEY (organization_id, staff_id)
    REFERENCES public.staff(organization_id, id) ON DELETE RESTRICT
);

DROP TRIGGER IF EXISTS trg_staff_documents_updated_at ON public.staff_documents;
CREATE TRIGGER trg_staff_documents_updated_at
  BEFORE UPDATE ON public.staff_documents
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

DROP TRIGGER IF EXISTS trg_staff_performance_notes_updated_at ON public.staff_performance_notes;
CREATE TRIGGER trg_staff_performance_notes_updated_at
  BEFORE UPDATE ON public.staff_performance_notes
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

ALTER TABLE public.staff_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_documents FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_documents_tenant_isolation ON public.staff_documents;
CREATE POLICY staff_documents_tenant_isolation ON public.staff_documents
  USING (app.is_auth_system_context() OR organization_id = app.current_organization_id())
  WITH CHECK (app.is_auth_system_context() OR organization_id = app.current_organization_id());

ALTER TABLE public.staff_performance_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_performance_notes FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_performance_notes_tenant_isolation ON public.staff_performance_notes;
CREATE POLICY staff_performance_notes_tenant_isolation ON public.staff_performance_notes
  USING (app.is_auth_system_context() OR organization_id = app.current_organization_id())
  WITH CHECK (app.is_auth_system_context() OR organization_id = app.current_organization_id());

ALTER TABLE public.staff_activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.staff_activity_logs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS staff_activity_logs_tenant_isolation ON public.staff_activity_logs;
CREATE POLICY staff_activity_logs_tenant_isolation ON public.staff_activity_logs
  USING (app.is_auth_system_context() OR organization_id = app.current_organization_id())
  WITH CHECK (app.is_auth_system_context() OR organization_id = app.current_organization_id());

GRANT SELECT, INSERT, UPDATE ON TABLE public.staff_documents TO roomorah_app;
GRANT SELECT, INSERT, UPDATE ON TABLE public.staff_performance_notes TO roomorah_app;
GRANT SELECT, INSERT ON TABLE public.staff_activity_logs TO roomorah_app;

COMMIT;
