-- =============================================================================
-- Migration: 0026_tenant_documents.sql
-- Purpose:   Create private identity & verification document metadata records
--            for PG tenants with verification audit timestamps and archival support.
-- Rollback:  DROP TABLE IF EXISTS public.tenant_documents;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.tenant_documents (
  id                         UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id            UUID         NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  tenant_id                  UUID         NOT NULL,
  document_type              VARCHAR(40)  NOT NULL,
  document_label             VARCHAR(160) NOT NULL,
  file_path                  VARCHAR(512) NOT NULL,
  mime_type                  VARCHAR(80)  NOT NULL,
  size_bytes                 INTEGER      NOT NULL,
  uploaded_at                TIMESTAMPTZ  NOT NULL DEFAULT now(),
  expiry_date                DATE,
  verification_status        VARCHAR(24)  NOT NULL DEFAULT 'pending',
  verified_by_user_id        UUID         REFERENCES public.users(id) ON DELETE RESTRICT,
  verified_at                TIMESTAMPTZ,
  verification_notes         TEXT,
  replaced_by_document_id    UUID         REFERENCES public.tenant_documents(id) ON DELETE RESTRICT,
  is_archived                BOOLEAN      NOT NULL DEFAULT false,
  archived_at                TIMESTAMPTZ,
  uploaded_by_user_id        UUID         REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at                 TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at                 TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT td_org_tenant_fkey FOREIGN KEY (organization_id, tenant_id)
    REFERENCES public.tenants(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT td_type_check CHECK (
    document_type IN (
      'aadhaar',
      'government_id',
      'passport',
      'driving_licence',
      'college_id',
      'company_id',
      'passport_photo',
      'rental_agreement',
      'other'
    )
  ),
  CONSTRAINT td_verification_status_check CHECK (
    verification_status IN ('pending', 'verified', 'rejected', 'expired')
  ),
  CONSTRAINT td_size_check CHECK (size_bytes > 0)
);

COMMENT ON TABLE public.tenant_documents IS 'Private identity/agreement document references stored in restricted Storage buckets; never expose raw document contents publicly.';

DROP TRIGGER IF EXISTS trg_tenant_documents_updated_at ON public.tenant_documents;
CREATE TRIGGER trg_tenant_documents_updated_at
  BEFORE UPDATE ON public.tenant_documents
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

GRANT SELECT, INSERT, UPDATE, DELETE ON public.tenant_documents TO roomorah_app;

ALTER TABLE public.tenant_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_documents FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS td_tenant_isolation ON public.tenant_documents;
CREATE POLICY td_tenant_isolation ON public.tenant_documents
  USING (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  );

COMMIT;
