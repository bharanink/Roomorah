-- =============================================================================
-- Migration: 0002_authentication_tables.sql
-- Purpose:   Create Roomorah authentication, refresh session, email
--            verification, and password reset token tables.
-- Rollback:  DROP TABLE IF EXISTS public.password_reset_tokens,
--              public.email_verification_tokens, public.refresh_sessions,
--              public.users;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.users (
  id                 UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  full_name          VARCHAR(120) NOT NULL,
  email              VARCHAR(255) NOT NULL,
  normalized_email   VARCHAR(255) NOT NULL,
  phone_number       VARCHAR(32),
  password_hash      TEXT         NOT NULL,
  status             VARCHAR(24)  NOT NULL DEFAULT 'active',
  email_verified_at  TIMESTAMPTZ,
  preferred_language VARCHAR(8)   NOT NULL DEFAULT 'en',
  preferred_theme    VARCHAR(8)   NOT NULL DEFAULT 'light',
  created_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ  NOT NULL DEFAULT now(),
  last_login_at      TIMESTAMPTZ,
  CONSTRAINT users_normalized_email_key UNIQUE (normalized_email),
  CONSTRAINT users_status_check CHECK (status IN ('active', 'disabled', 'suspended')),
  CONSTRAINT users_language_check CHECK (preferred_language IN ('en', 'ta', 'hi')),
  CONSTRAINT users_theme_check CHECK (preferred_theme IN ('light', 'dark'))
);

COMMENT ON TABLE public.users IS 'Roomorah user accounts. Identity is strictly separated from organization ownership.';
COMMENT ON COLUMN public.users.normalized_email IS 'Lowercased, trimmed email used for duplicate prevention and login lookup.';
COMMENT ON COLUMN public.users.password_hash IS 'Argon2id PHC password hash.';

DROP TRIGGER IF EXISTS trg_users_updated_at ON public.users;
CREATE TRIGGER trg_users_updated_at
  BEFORE UPDATE ON public.users
  FOR EACH ROW
  EXECUTE FUNCTION app.set_updated_at();

CREATE TABLE IF NOT EXISTS public.refresh_sessions (
  id                     UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id                UUID         NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  active_organization_id UUID,
  token_hash             VARCHAR(128) NOT NULL,
  user_agent             VARCHAR(512),
  ip_address             VARCHAR(64),
  expires_at             TIMESTAMPTZ  NOT NULL,
  revoked_at             TIMESTAMPTZ,
  created_at             TIMESTAMPTZ  NOT NULL DEFAULT now(),
  last_used_at           TIMESTAMPTZ,
  CONSTRAINT refresh_sessions_token_hash_key UNIQUE (token_hash)
);

COMMENT ON TABLE public.refresh_sessions IS 'Rotating opaque refresh sessions with hashed tokens and active organization context.';

CREATE TABLE IF NOT EXISTS public.email_verification_tokens (
  id          UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID         NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  token_hash  VARCHAR(128) NOT NULL,
  expires_at  TIMESTAMPTZ  NOT NULL,
  used_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT email_verification_tokens_hash_key UNIQUE (token_hash)
);

COMMENT ON TABLE public.email_verification_tokens IS 'Single-use SHA-256 hashed email verification tokens.';

CREATE TABLE IF NOT EXISTS public.password_reset_tokens (
  id          UUID         PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID         NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  token_hash  VARCHAR(128) NOT NULL,
  expires_at  TIMESTAMPTZ  NOT NULL,
  used_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT password_reset_tokens_hash_key UNIQUE (token_hash)
);

COMMENT ON TABLE public.password_reset_tokens IS 'Single-use SHA-256 hashed password recovery tokens.';

COMMIT;
