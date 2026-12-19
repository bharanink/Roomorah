-- =============================================================================
-- Migration: 0075_complaints_management.sql
-- Purpose:   Create complete PG Complaints Management schema (complaints,
--            complaint_comments, complaint_attachments, complaint_status_history)
--            with strict organization_id isolation, composite FKs, and forced RLS.
-- Rollback:  DROP TABLE IF EXISTS public.complaint_status_history,
--              public.complaint_attachments, public.complaint_comments,
--              public.complaints;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.complaints (
  id                  UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id     UUID         NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  property_id         UUID,
  room_id             UUID,
  bed_id              UUID,
  tenant_id           UUID,
  reported_by_user_id UUID         NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  complaint_code      VARCHAR(40)  NOT NULL,
  category            VARCHAR(40)  NOT NULL,
  title               VARCHAR(180) NOT NULL,
  description         TEXT         NOT NULL,
  priority            VARCHAR(20)  NOT NULL DEFAULT 'medium',
  status              VARCHAR(24)  NOT NULL DEFAULT 'submitted',
  owner_response      TEXT,
  resolved_at         TIMESTAMPTZ,
  resolved_by_user_id UUID         REFERENCES public.users(id) ON DELETE RESTRICT,
  reopened_count      INTEGER      NOT NULL DEFAULT 0,
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT complaints_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT complaints_org_code_key UNIQUE (organization_id, complaint_code),
  CONSTRAINT complaints_org_prop_fkey FOREIGN KEY (organization_id, property_id)
    REFERENCES public.properties(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT complaints_org_tenant_fkey FOREIGN KEY (organization_id, tenant_id)
    REFERENCES public.tenants(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT complaints_category_check CHECK (
    category IN (
      'water_problems',
      'electricity_problems',
      'wifi_internet',
      'food_quality',
      'room_cleaning',
      'bathroom_plumbing',
      'maintenance',
      'security',
      'other'
    )
  ),
  CONSTRAINT complaints_priority_check CHECK (
    priority IN ('low', 'medium', 'high', 'urgent')
  ),
  CONSTRAINT complaints_status_check CHECK (
    status IN ('submitted', 'acknowledged', 'in_progress', 'resolved', 'reopened')
  ),
  CONSTRAINT complaints_reopened_count_check CHECK (reopened_count >= 0)
);

COMMENT ON TABLE public.complaints IS 'Organization-isolated PG tenant & operational complaints with workflow history.';

DROP TRIGGER IF EXISTS trg_complaints_updated_at ON public.complaints;
CREATE TRIGGER trg_complaints_updated_at
  BEFORE UPDATE ON public.complaints
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

CREATE TABLE IF NOT EXISTS public.complaint_comments (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID        NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  complaint_id    UUID        NOT NULL,
  author_user_id  UUID        NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  author_role     VARCHAR(24) NOT NULL,
  comment_text    TEXT        NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT complaint_comments_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT complaint_comments_org_comp_fkey FOREIGN KEY (organization_id, complaint_id)
    REFERENCES public.complaints(organization_id, id) ON DELETE CASCADE,
  CONSTRAINT complaint_comments_author_role_check CHECK (
    author_role IN ('tenant', 'owner_staff')
  )
);

DROP TRIGGER IF EXISTS trg_complaint_comments_updated_at ON public.complaint_comments;
CREATE TRIGGER trg_complaint_comments_updated_at
  BEFORE UPDATE ON public.complaint_comments
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

CREATE TABLE IF NOT EXISTS public.complaint_attachments (
  id                  UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id     UUID         NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  complaint_id        UUID         NOT NULL,
  uploaded_by_user_id UUID         NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  file_name           VARCHAR(255) NOT NULL,
  mime_type           VARCHAR(100) NOT NULL,
  size_bytes          INTEGER      NOT NULL,
  storage_path        TEXT         NOT NULL,
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT complaint_attachments_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT complaint_attachments_org_comp_fkey FOREIGN KEY (organization_id, complaint_id)
    REFERENCES public.complaints(organization_id, id) ON DELETE CASCADE,
  CONSTRAINT complaint_attachments_size_check CHECK (size_bytes > 0 AND size_bytes <= 6291456)
);

CREATE TABLE IF NOT EXISTS public.complaint_status_history (
  id                 UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id    UUID        NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  complaint_id       UUID        NOT NULL,
  previous_status    VARCHAR(24),
  new_status         VARCHAR(24) NOT NULL,
  changed_by_user_id UUID        NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  note               TEXT,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT complaint_history_org_comp_fkey FOREIGN KEY (organization_id, complaint_id)
    REFERENCES public.complaints(organization_id, id) ON DELETE CASCADE,
  CONSTRAINT complaint_history_new_status_check CHECK (
    new_status IN ('submitted', 'acknowledged', 'in_progress', 'resolved', 'reopened')
  )
);

CREATE INDEX IF NOT EXISTS idx_complaints_org_status_created
  ON public.complaints (organization_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_complaints_org_cat_prio
  ON public.complaints (organization_id, category, priority, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_complaints_org_reporter
  ON public.complaints (organization_id, reported_by_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_complaints_org_tenant
  ON public.complaints (organization_id, tenant_id, created_at DESC)
  WHERE tenant_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_complaint_comments_comp_created
  ON public.complaint_comments (organization_id, complaint_id, created_at ASC);

CREATE INDEX IF NOT EXISTS idx_complaint_attachments_comp
  ON public.complaint_attachments (organization_id, complaint_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_complaint_history_comp_created
  ON public.complaint_status_history (organization_id, complaint_id, created_at ASC);

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.complaints,
  public.complaint_comments,
  public.complaint_attachments,
  public.complaint_status_history
TO roomorah_app;

ALTER TABLE public.complaints ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.complaints FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS complaints_tenant_isolation ON public.complaints;
CREATE POLICY complaints_tenant_isolation ON public.complaints
  USING (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  );

ALTER TABLE public.complaint_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.complaint_comments FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS complaint_comments_tenant_isolation ON public.complaint_comments;
CREATE POLICY complaint_comments_tenant_isolation ON public.complaint_comments
  USING (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  );

ALTER TABLE public.complaint_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.complaint_attachments FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS complaint_attachments_tenant_isolation ON public.complaint_attachments;
CREATE POLICY complaint_attachments_tenant_isolation ON public.complaint_attachments
  USING (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  );

ALTER TABLE public.complaint_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.complaint_status_history FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS complaint_status_history_tenant_isolation ON public.complaint_status_history;
CREATE POLICY complaint_status_history_tenant_isolation ON public.complaint_status_history
  USING (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  );

COMMIT;
