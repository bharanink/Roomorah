-- =============================================================================
-- Migration: 0057_expense_payments_and_attachments.sql
-- Purpose:   Create expense_payments (preserving full/partial payment and
--            reversal records) and expense_attachments (private bills/photos).
-- Rollback:  DROP TABLE IF EXISTS public.expense_attachments;
--            DROP TABLE IF EXISTS public.expense_payments;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.expense_payments (
  id               UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id  UUID           NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  expense_id       UUID           NOT NULL,
  property_id      UUID,
  vendor_id        UUID,
  payment_code     VARCHAR(40)    NOT NULL,
  payment_method   VARCHAR(32)    NOT NULL DEFAULT 'bank_transfer',
  currency         CHAR(3)        NOT NULL DEFAULT 'INR',
  amount           NUMERIC(12,2)  NOT NULL,
  payment_date     TIMESTAMPTZ    NOT NULL DEFAULT now(),
  reference_number VARCHAR(160),
  status           VARCHAR(24)    NOT NULL DEFAULT 'completed',
  reversal_reason  TEXT,
  notes            TEXT,
  paid_by_user_id  UUID           REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at       TIMESTAMPTZ    NOT NULL DEFAULT now(),
  updated_at       TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CONSTRAINT ep_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT ep_org_code_key UNIQUE (organization_id, payment_code),
  CONSTRAINT ep_org_expense_fkey FOREIGN KEY (organization_id, expense_id)
    REFERENCES public.expenses(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT ep_org_prop_fkey FOREIGN KEY (organization_id, property_id)
    REFERENCES public.properties(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT ep_org_vendor_fkey FOREIGN KEY (organization_id, vendor_id)
    REFERENCES public.vendors(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT ep_method_check CHECK (
    payment_method IN ('cash', 'upi', 'bank_transfer', 'neft', 'rtgs', 'imps', 'cheque', 'payment_gateway', 'other')
  ),
  CONSTRAINT ep_status_check CHECK (status IN ('completed', 'reversed')),
  CONSTRAINT ep_amount_positive CHECK (amount > 0)
);

CREATE TABLE IF NOT EXISTS public.expense_attachments (
  id                  UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id     UUID          NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  expense_id          UUID          NOT NULL,
  attachment_type     VARCHAR(32)   NOT NULL DEFAULT 'supporting_doc',
  file_name           VARCHAR(255)  NOT NULL,
  mime_type           VARCHAR(64)   NOT NULL,
  size_bytes          INTEGER       NOT NULL,
  storage_path        VARCHAR(512)  NOT NULL,
  is_archived         BOOLEAN       NOT NULL DEFAULT false,
  archived_at         TIMESTAMPTZ,
  uploaded_by_user_id UUID          REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at          TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT eatt_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT eatt_org_expense_fkey FOREIGN KEY (organization_id, expense_id)
    REFERENCES public.expenses(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT eatt_type_check CHECK (
    attachment_type IN (
      'bill_pdf',
      'invoice_image',
      'payment_receipt',
      'maintenance_before_photo',
      'maintenance_after_photo',
      'supporting_doc'
    )
  ),
  CONSTRAINT eatt_size_check CHECK (size_bytes > 0)
);

DROP TRIGGER IF EXISTS trg_expense_payments_updated_at ON public.expense_payments;
CREATE TRIGGER trg_expense_payments_updated_at
  BEFORE UPDATE ON public.expense_payments
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

ALTER TABLE public.expense_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_payments FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS expense_payments_tenant_isolation ON public.expense_payments;
CREATE POLICY expense_payments_tenant_isolation ON public.expense_payments
  USING (app.is_auth_system_context() OR organization_id = app.current_organization_id())
  WITH CHECK (app.is_auth_system_context() OR organization_id = app.current_organization_id());

ALTER TABLE public.expense_attachments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_attachments FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS expense_attachments_tenant_isolation ON public.expense_attachments;
CREATE POLICY expense_attachments_tenant_isolation ON public.expense_attachments
  USING (app.is_auth_system_context() OR organization_id = app.current_organization_id())
  WITH CHECK (app.is_auth_system_context() OR organization_id = app.current_organization_id());

GRANT SELECT, INSERT, UPDATE ON TABLE public.expense_payments TO roomorah_app;
GRANT SELECT, INSERT, UPDATE ON TABLE public.expense_attachments TO roomorah_app;

COMMIT;
