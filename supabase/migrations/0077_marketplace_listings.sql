-- =============================================================================
-- Migration: 0077_marketplace_listings.sql
-- Purpose:   Public PG Discovery Marketplace tables (pg_listings,
--            pg_listing_photos, marketplace_locations, pg_listing_reports,
--            pg_listing_view_events) linked to properties and rooms/beds.
-- Rollback:  DROP TABLE IF EXISTS public.pg_listing_view_events,
--              public.pg_listing_reports, public.pg_listing_photos,
--              public.pg_listings, public.marketplace_locations;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.pg_listings (
  id                       UUID           PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id          UUID           NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  property_id              UUID           NOT NULL,
  state_slug               VARCHAR(100)   NOT NULL,
  city_slug                VARCHAR(100)   NOT NULL,
  locality_slug            VARCHAR(120)   NOT NULL,
  listing_slug             VARCHAR(160)   NOT NULL,
  full_slug                VARCHAR(500)   NOT NULL,
  title                    VARCHAR(180)   NOT NULL,
  tagline                  VARCHAR(220),
  description              TEXT           NOT NULL,
  pg_type                  VARCHAR(24)    NOT NULL DEFAULT 'co_living',
  address_line             VARCHAR(300)   NOT NULL,
  locality                 VARCHAR(120)   NOT NULL,
  city                     VARCHAR(100)   NOT NULL,
  state                    VARCHAR(100)   NOT NULL,
  pincode                  VARCHAR(20)    NOT NULL,
  landmark                 VARCHAR(160),
  google_maps_url          VARCHAR(512),
  latitude                 NUMERIC(9, 6),
  longitude                NUMERIC(9, 6),
  contact_name             VARCHAR(120)   NOT NULL,
  contact_phone            VARCHAR(32)    NOT NULL,
  contact_whatsapp         VARCHAR(32),
  contact_email            VARCHAR(255),
  monthly_rent_min         NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  monthly_rent_max         NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  security_deposit         NUMERIC(12, 2) NOT NULL DEFAULT 0.00,
  food_included            BOOLEAN        NOT NULL DEFAULT false,
  wifi_available           BOOLEAN        NOT NULL DEFAULT true,
  laundry_available        BOOLEAN        NOT NULL DEFAULT false,
  parking_available        BOOLEAN        NOT NULL DEFAULT false,
  ac_available             BOOLEAN        NOT NULL DEFAULT false,
  attached_bathroom        BOOLEAN        NOT NULL DEFAULT false,
  available_room_types     TEXT[]         NOT NULL DEFAULT '{}',
  facilities               TEXT[]         NOT NULL DEFAULT '{}',
  rules                    TEXT[]         NOT NULL DEFAULT '{}',
  total_beds               INTEGER        NOT NULL DEFAULT 0,
  occupied_beds            INTEGER        NOT NULL DEFAULT 0,
  available_beds           INTEGER        NOT NULL DEFAULT 0,
  room_availability_json   JSONB          NOT NULL DEFAULT '[]'::jsonb,
  availability_updated_at  TIMESTAMPTZ    NOT NULL DEFAULT now(),
  status                   VARCHAR(24)    NOT NULL DEFAULT 'draft',
  moderation_reason        TEXT,
  moderated_by_user_id     UUID           REFERENCES public.users(id) ON DELETE SET NULL,
  moderated_at             TIMESTAMPTZ,
  published_at             TIMESTAMPTZ,
  view_count               INTEGER        NOT NULL DEFAULT 0,
  enquiry_count            INTEGER        NOT NULL DEFAULT 0,
  average_rating           NUMERIC(3, 2)  NOT NULL DEFAULT 0.00,
  review_count             INTEGER        NOT NULL DEFAULT 0,
  source_locale            VARCHAR(10)    NOT NULL DEFAULT 'en',
  created_by_user_id       UUID           NOT NULL REFERENCES public.users(id) ON DELETE RESTRICT,
  created_at               TIMESTAMPTZ    NOT NULL DEFAULT now(),
  updated_at               TIMESTAMPTZ    NOT NULL DEFAULT now(),
  CONSTRAINT pg_listings_org_prop_key UNIQUE (organization_id, property_id),
  CONSTRAINT pg_listings_org_id_key UNIQUE (organization_id, id),
  CONSTRAINT pg_listings_full_slug_key UNIQUE (full_slug),
  CONSTRAINT pg_listings_org_prop_fkey FOREIGN KEY (organization_id, property_id)
    REFERENCES public.properties(organization_id, id) ON DELETE RESTRICT,
  CONSTRAINT pg_listings_type_check CHECK (pg_type IN ('boys', 'girls', 'co_living')),
  CONSTRAINT pg_listings_status_check CHECK (
    status IN ('draft', 'pending_review', 'published', 'rejected', 'suspended')
  ),
  CONSTRAINT pg_listings_rent_check CHECK (
    monthly_rent_min >= 0 AND monthly_rent_max >= monthly_rent_min AND security_deposit >= 0
  ),
  CONSTRAINT pg_listings_beds_check CHECK (
    total_beds >= 0 AND occupied_beds >= 0 AND available_beds >= 0
  )
);

COMMENT ON TABLE public.pg_listings IS 'Public discovery marketplace listings synced with real PG properties, rooms, and bed availability.';

DROP TRIGGER IF EXISTS trg_pg_listings_updated_at ON public.pg_listings;
CREATE TRIGGER trg_pg_listings_updated_at
  BEFORE UPDATE ON public.pg_listings
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

CREATE TABLE IF NOT EXISTS public.pg_listing_photos (
  id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID         NOT NULL REFERENCES public.organizations(id) ON DELETE RESTRICT,
  listing_id      UUID         NOT NULL,
  file_name       VARCHAR(255) NOT NULL,
  mime_type       VARCHAR(100) NOT NULL,
  size_bytes      INTEGER      NOT NULL,
  storage_path    TEXT         NOT NULL,
  alt_text        VARCHAR(200) NOT NULL,
  is_cover        BOOLEAN      NOT NULL DEFAULT false,
  sort_order      SMALLINT     NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT pg_listing_photos_org_listing_fkey FOREIGN KEY (organization_id, listing_id)
    REFERENCES public.pg_listings(organization_id, id) ON DELETE CASCADE,
  CONSTRAINT pg_listing_photos_size_check CHECK (size_bytes > 0 AND size_bytes <= 5242880)
);

CREATE TABLE IF NOT EXISTS public.marketplace_locations (
  id              UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  state_name      VARCHAR(100) NOT NULL,
  state_slug      VARCHAR(100) NOT NULL,
  city_name       VARCHAR(100) NOT NULL,
  city_slug       VARCHAR(100) NOT NULL,
  locality_name   VARCHAR(120),
  locality_slug   VARCHAR(120),
  landmark_name   VARCHAR(160),
  landmark_type   VARCHAR(24)  NOT NULL DEFAULT 'hub',
  seo_title       VARCHAR(180),
  seo_description VARCHAR(320),
  is_active       BOOLEAN      NOT NULL DEFAULT true,
  created_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT marketplace_locations_type_check CHECK (
    landmark_type IN ('it_park', 'college', 'metro', 'hub')
  ),
  CONSTRAINT marketplace_locations_slug_key UNIQUE (state_slug, city_slug, locality_slug, landmark_name)
);

DROP TRIGGER IF EXISTS trg_marketplace_locations_updated_at ON public.marketplace_locations;
CREATE TRIGGER trg_marketplace_locations_updated_at
  BEFORE UPDATE ON public.marketplace_locations
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

CREATE TABLE IF NOT EXISTS public.pg_listing_reports (
  id                  UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  listing_id          UUID         NOT NULL REFERENCES public.pg_listings(id) ON DELETE CASCADE,
  reporter_name       VARCHAR(120) NOT NULL,
  reporter_email      VARCHAR(255) NOT NULL,
  reason              TEXT         NOT NULL,
  status              VARCHAR(24)  NOT NULL DEFAULT 'open',
  resolution_note     TEXT,
  resolved_by_user_id UUID         REFERENCES public.users(id) ON DELETE SET NULL,
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT pg_listing_reports_status_check CHECK (status IN ('open', 'reviewed', 'dismissed'))
);

CREATE TABLE IF NOT EXISTS public.pg_listing_view_events (
  id              UUID        PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id UUID        NOT NULL REFERENCES public.organizations(id) ON DELETE CASCADE,
  listing_id      UUID        NOT NULL REFERENCES public.pg_listings(id) ON DELETE CASCADE,
  view_date       DATE        NOT NULL,
  view_count      INTEGER     NOT NULL DEFAULT 1,
  CONSTRAINT pg_listing_view_events_day_key UNIQUE (listing_id, view_date)
);

-- Indexes for fast public search & filtering
CREATE INDEX IF NOT EXISTS idx_pg_listings_status_city_type
  ON public.pg_listings (status, city_slug, pg_type, monthly_rent_min ASC);

CREATE INDEX IF NOT EXISTS idx_pg_listings_status_locality
  ON public.pg_listings (status, state_slug, city_slug, locality_slug);

CREATE INDEX IF NOT EXISTS idx_pg_listings_pincode
  ON public.pg_listings (pincode) WHERE status = 'published';

CREATE INDEX IF NOT EXISTS idx_pg_listing_photos_listing_order
  ON public.pg_listing_photos (listing_id, is_cover DESC, sort_order ASC);

CREATE INDEX IF NOT EXISTS idx_pg_listing_view_events_org_date
  ON public.pg_listing_view_events (organization_id, view_date DESC);

-- Grants & RLS Policies
GRANT SELECT, INSERT, UPDATE, DELETE ON
  public.pg_listings,
  public.pg_listing_photos,
  public.marketplace_locations,
  public.pg_listing_reports,
  public.pg_listing_view_events
TO roomorah_app;

ALTER TABLE public.pg_listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pg_listings FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS pg_listings_public_and_tenant_access ON public.pg_listings;
CREATE POLICY pg_listings_public_and_tenant_access ON public.pg_listings
  USING (
    status = 'published'
    OR organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  );

ALTER TABLE public.pg_listing_photos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pg_listing_photos FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS pg_listing_photos_access ON public.pg_listing_photos;
CREATE POLICY pg_listing_photos_access ON public.pg_listing_photos
  USING (
    EXISTS (
      SELECT 1 FROM public.pg_listings l
      WHERE l.id = listing_id AND l.status = 'published'
    )
    OR organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  );

ALTER TABLE public.pg_listing_view_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pg_listing_view_events FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS pg_listing_view_events_access ON public.pg_listing_view_events;
CREATE POLICY pg_listing_view_events_access ON public.pg_listing_view_events
  USING (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  )
  WITH CHECK (
    organization_id = app.current_organization_id()
    OR app.is_auth_system_context()
  );

COMMIT;
