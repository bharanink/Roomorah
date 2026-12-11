# Roomorah Authentication & Multi-Tenancy Flow

## 1. Custom Authentication Architecture (No Supabase Auth)

Roomorah implements its own authentication inside Fastify (`apps/api`) backed by Supabase PostgreSQL:

```mermaid
sequenceDiagram
  participant Client as Web / Expo Mobile
  participant API as Fastify API (/api/v1)
  participant DB as PostgreSQL (RLS + Prisma)
  participant Mail as EmailAdapter

  Client->>API: POST /auth/register (fullName, email, password, acceptTerms)
  API->>API: Normalize email + Argon2id hash
  API->>DB: Single Transaction: Create User + Org + Membership (BUSINESS_OWNER) + VerifyToken + RefreshSession + AuditLog
  API->>Mail: Send verification email (local test adapter or SMTP)
  API-->>Client: 201 Session (Web: HttpOnly cookies + CSRF cookie | Mobile: Bearer accessToken + refreshToken)
```

---

## 2. Token Storage & Transport Strategy

- **Web Browser**:
  - `rmh_access` (`HttpOnly`, `SameSite=Lax`, `Secure` in production) — short-lived HS256 access token (15 min default).
  - `rmh_refresh` (`HttpOnly`, `Path=/api/v1/auth`, `SameSite=Lax`) — rotating opaque 32-byte refresh token (hashed with SHA-256 in `refresh_sessions`).
  - `rmh_csrf` (double-submit CSRF token) — required as `X-CSRF-Token` header on all cookie-authenticated state-changing requests.
  - Zero tokens stored in `localStorage`.
- **Expo Mobile**:
  - Sends `X-Client-Type: mobile` and receives `tokens: { accessToken, refreshToken }`.
  - Stores tokens in native encrypted storage via `expo-secure-store`.
  - Authenticates API calls using `Authorization: Bearer <accessToken>`.

---

## 3. Refresh Token Rotation & Reuse Detection

- Every `POST /api/v1/auth/refresh` revokes the presented `refresh_sessions` row and issues a new rotated refresh token.
- If a previously revoked refresh token is presented again, Fastify **revokes every active refresh session for that user**, logs `AUTH_REFRESH_REUSE_DETECTED` to `audit_logs`, and returns `401`.

---

## 4. Password Recovery & Email Verification

- Tokens are 32-byte cryptographically random values stored only as SHA-256 hashes in `password_reset_tokens` (1h TTL) and `email_verification_tokens` (24h TTL).
- Tokens are strictly single-use (`used_at` marked atomically).
- Completing password reset revokes all active `refresh_sessions` for the user.
- `EmailAdapter` uses `InMemoryEmailAdapter` in `development`/`test` and `SmtpEmailAdapter` when configured in `production`; in `production` without SMTP configured, `UnconfiguredEmailAdapter` fails explicitly (`503`) rather than pretending an email was sent.

---

## 5. Multi-Tenancy Isolation

- A `User` may belong to multiple `Organization`s through `OrganizationMembership`.
- Active organization context (`active_organization_id`) is bound to the authenticated session (`refresh_sessions` + signed access token `orgId`).
- Tenant-scoped routes under `/api/v1/organizations/:organizationId/*` verify:
  1. Authenticated user identity and active session.
  2. `request.auth.activeOrganizationId === organizationId`.
  3. Active `OrganizationMembership` + active `Organization` status.
  4. Explicit RBAC permission key check.
  5. PostgreSQL transaction-local RLS context (`withTenantContext`).
