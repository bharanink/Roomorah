-- =============================================================================
-- Migration: 0078_marketplace_enquiries_reviews_referrals.sql
-- Purpose:   Create Marketplace tenant enquiry leads, verified tenant reviews
--            with moderation & reports, and owner referral growth tracking.
-- Rollback:  DROP TABLE IF EXISTS public.owner_referrals, public.pg_review_reports,
--              public.pg_listing_reviews, public.marketplace_enquiries;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.marketplace_enquiries (
  id                      UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id         UUID         NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  listing_id              UUID         NOT NULL,
  property_id             UUID         NOT NULL,
  enquiry_code            VARCHAR(40)  NOT NULL,
  visitor_name            VARCHAR(120) NOT NULL,
  visitor_email           VARCHAR(255) NOT NULL,
  visitor_phone           VARCHAR(32)  NOT NULL,
  preferred_move_in_date  DATE,
  preferred_room_type     VARCHAR(24)  NOT NULL DEFAULT 'any',
  occupants_count         SMALLINT     NOT NULL DEFAULT 1,
  message                 TEXT         NOT NULL,
  status                  VARCHAR(24)  NOT NULL DEFAULT 'new',
  follow_up_notes         TEXT,
  handled_by_user_id      UUID         REFERENCES public.users(id) ON DELETE SET NULL,
  last_contacted_at       TIMESTAMPTZ,
  source_locale           VARCHAR(10)  NOT NULL DEFAULT 'en',
  created_at              TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT marketplace_enquiries_org_code_key UNIQUE (organization_id, enquiry_code),
  CONSTRAINT marketplace_enquiries_org_listing_fkey FOREIGN KEY (organization_id, listing_id)
    REFERENCES public.pg_listings(organization_id, id) ON DELETE CASCADE,
  CONSTRAINT marketplace_enquiries_org_prop_fkey FOREIGN KEY (organization_id, property_id)
    REFERENCES public.properties(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT marketplace_enquiries_room_type_check CHECK (
    preferred_room_type IN ('any', 'single', 'double', 'triple', 'four_sharing', 'dormitory')
  ),
  CONSTRAINT marketplace_enquiries_status_check CHECK (
    status IN ('new', 'contacted', 'visit_scheduled', 'interested', 'converted', 'not_interested', 'closed')
  ),
  CONSTRAINT marketplace_enquiries_occupants_check CHECK (occupants_count >= 1 AND occupants_count <= 20)
);

DROP TRIGGER IF EXISTS trg_marketplace_enquiries_updated_at ON public.marketplace_enquiries;
CREATE TRIGGER trg_marketplace_enquiries_updated_at
  BEFORE UPDATE ON public.marketplace_enquiries
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

CREATE TABLE IF NOT EXISTS public.pg_listing_reviews (
  id                   UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id      UUID         NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  listing_id           UUID         NOT NULL,
  property_id          UUID         NOT NULL,
  tenant_id            UUID         NOT NULL,
  author_user_id       UUID         NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  reviewer_name        VARCHAR(120) NOT NULL,
  rating               SMALLINT     NOT NULL,
  title                VARCHAR(160) NOT NULL,
  comment_text         TEXT         NOT NULL,
  is_verified_stay     BOOLEAN      NOT NULL DEFAULT true,
  status               VARCHAR(24)  NOT NULL DEFAULT 'pending_moderation',
  owner_response       TEXT,
  owner_responded_at   TIMESTAMPTZ,
  moderated_by_user_id UUID         REFERENCES public.users(id) ON DELETE SET NULL,
  moderation_note      TEXT,
  moderated_at         TIMESTAMPTZ,
  report_count         INTEGER      NOT NULL DEFAULT 0,
  edit_count           INTEGER      NOT NULL DEFAULT 0,
  created_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at           TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT pg_reviews_listing_tenant_key UNIQUE (listing_id, tenant_id),
  CONSTRAINT pg_reviews_listing_user_key UNIQUE (listing_id, author_user_id),
  CONSTRAINT pg_reviews_org_listing_fkey FOREIGN KEY (organization_id, listing_id)
    REFERENCES public.pg_listings(organization_id, id) ON DELETE CASCADE,
  CONSTRAINT pg_reviews_org_tenant_fkey FOREIGN KEY (organization_id, tenant_id)
    REFERENCES public.tenants(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT pg_reviews_rating_check CHECK (rating >= 1 AND rating <= 5),
  CONSTRAINT pg_reviews_status_check CHECK (
    status IN ('pending_moderation', 'published', 'rejected', 'flagged')
  )
);

DROP TRIGGER IF EXISTS trg_pg_listing_reviews_updated_at ON public.pg_listing_reviews;
CREATE TRIGGER trg_pg_listing_reviews_updated_at
  BEFORE UPDATE ON public.pg_listing_reviews
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

CREATE TABLE IF NOT EXISTS public.pg_review_reports (
  id                  UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id     UUID        NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  review_id           UUID        NOT NULL REFERENCES public.pg_listing_reviews(id) ON DELETE CASCADE,
  reported_by_user_id UUID        REFERENCES public.users(id) ON DELETE SET NULL,
  reason              TEXT        NOT NULL,
  status              VARCHAR(24) NOT NULL DEFAULT 'open',
  resolved_by_user_id UUID        REFERENCES public.users(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT pg_review_reports_status_check CHECK (status IN ('open', 'resolved', 'dismissed'))
);

CREATE TABLE IF NOT EXISTS public.owner_referrals (
  id                       UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_organization_id UUID         NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  referrer_user_id         UUID         NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  referral_code            VARCHAR(40)  NOT NULL,
  referred_name            VARCHAR(120) NOT NULL,
  referred_email           VARCHAR(255) NOT NULL,
  referred_phone           VARCHAR(32),
  referred_user_id         UUID         REFERENCES public.users(id) ON DELETE SET NULL,
  referred_organization_id UUID         REFERENCES public.organizations(id) ON DELETE SET NULL,
  status                   VARCHAR(24)  NOT NULL DEFAULT 'invited',
  completed_at             TIMESTAMPTZ,
  created_at               TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at               TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT owner_referrals_code_email_key UNIQUE (referral_code, referred_email),
  CONSTRAINT owner_referrals_status_check CHECK (
    status IN ('invited', 'registered', 'listing_published', 'cancelled')
  )
);

DROP TRIGGER IF EXISTS trg_owner_referrals_updated_at ON public.owner_referrals;
CREATE TRIGGER trg_owner_referrals_updated_at
  BEFORE UPDATE ON public.owner_referrals
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

CREATE INDEX IF NOT EXISTS idx_enquiries_org_status_created
  ON public.marketplace_enquiries (organization_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_enquiries_listing_created
  ON public.marketplace_enquiries (listing_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_reviews_listing_status_created
  ON public.pg_listing_reviews (listing_id, status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_referrals_org_created
  ON public.owner_referrals (referrer_organization_id, created_at DESC);

GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.marketplace_enquiries,
  public.pg_listing_reviews,
  public.pg_review_reports,
  public.owner_referrals
TO roomorah_app;

ALTER TABLE public.marketplace_enquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_enquiries FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS marketplace_enquiries_tenant_isolation ON public.marketplace_enquiries;
CREATE POLICY marketplace_enquiries_tenant_isolation ON public.marketplace_enquiries
  USING (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  );

ALTER TABLE public.pg_listing_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pg_listing_reviews FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS pg_listing_reviews_access ON public.pg_listing_reviews;
CREATE POLICY pg_listing_reviews_access ON public.pg_listing_reviews
  USING (
    status = 'published'
    OR organization_id = app.current_organization_id()
    OR author_user_id = app.current_user_id()
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    author_user_id = app.current_user_id()
    OR organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  );

ALTER TABLE public.owner_referrals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.owner_referrals FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS owner_referrals_isolation ON public.owner_referrals;
CREATE POLICY owner_referrals_isolation ON public.owner_referrals
  USING (
    referrer_organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    referrer_organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  );

ALTER TABLE public.pg_review_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pg_review_reports FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS pg_review_reports_isolation ON public.pg_review_reports;
CREATE POLICY pg_review_reports_isolation ON public.pg_review_reports
  USING (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  );

COMMIT;
