# Roomorah Phase 14 Security Fixes & Hardening Changelog

All changes below were implemented cleanly without altering business workflows or breaking Phase 1–13 tests.

## Summary of Implemented Fixes

1. **Per-Account Brute-Force Lockout & Timing Parity (`SEC-01`)**
   - Files: [auth.service.ts](file:///d:/Roomorah/apps/api/src/services/auth.service.ts), [security.ts](file:///d:/Roomorah/apps/api/src/lib/security.ts), [errors.ts](file:///d:/Roomorah/apps/api/src/lib/errors.ts)
   - Unknown login emails now perform constant-cost Argon2id dummy verification (`getDummyPasswordHash()`).
   - Accounts with `>= 8` failed logins within 15 minutes (counted since the latest successful login or password reset) are temporarily locked (`429 TOO_MANY_REQUESTS`) and audited via `AUTH_LOGIN_LOCKED`.
   - Completing a single-use password reset revokes all active refresh sessions and clears prior lockout windows.

2. **JWT Header Enforcement (`SEC-05`)**
   - File: [security.ts](file:///d:/Roomorah/apps/api/src/lib/security.ts)
   - `verifyAccessToken()` decodes the JOSE header and rejects tokens unless `alg === 'HS256'` and `typ === 'JWT'` alongside `timingSafeEqual` HMAC-SHA256 validation.

3. **Password Complexity Enforcement (`SEC-07`)**
   - Files: [packages/validation/src/index.ts](file:///d:/Roomorah/packages/validation/src/index.ts), [en.ts](file:///d:/Roomorah/packages/i18n/src/locales/en.ts), [ta.ts](file:///d:/Roomorah/packages/i18n/src/locales/ta.ts), [hi.ts](file:///d:/Roomorah/packages/i18n/src/locales/hi.ts)
   - `passwordPolicySchema` requires 8–128 characters including uppercase letters, lowercase letters, and at least one numeric digit.

4. **Email HTML & Header Injection Prevention (`SEC-02`, `SEC-03`)**
   - Files: [auth.service.ts](file:///d:/Roomorah/apps/api/src/services/auth.service.ts), [email.ts](file:///d:/Roomorah/apps/api/src/lib/email.ts), [security.ts](file:///d:/Roomorah/apps/api/src/lib/security.ts)
   - Escapes HTML entities (`escapeHtml`) for `fullName` in verification and password-reset HTML emails.
   - Strips CR/LF/NUL characters from SMTP subjects (`sanitizeEmailSubject`) and enforces `disableFileAccess: true` & `disableUrlAccess: true` on `SmtpEmailAdapter`.

5. **File Download Header Sanitization & Safe Origin Resolution (`SEC-04`, `SEC-09`)**
   - Files: [storage.ts](file:///d:/Roomorah/apps/api/src/lib/storage.ts), [tenants.routes.ts](file:///d:/Roomorah/apps/api/src/routes/v1/tenants.routes.ts), [accounting.routes.ts](file:///d:/Roomorah/apps/api/src/routes/v1/accounting.routes.ts), [staff.routes.ts](file:///d:/Roomorah/apps/api/src/routes/v1/staff.routes.ts), [payment.routes.ts](file:///d:/Roomorah/apps/api/src/routes/v1/payment.routes.ts)
   - Added `sanitizeDownloadFilename()` and `resolveSafeRequestOrigin()`.
   - Updated payment proof downloads to `Content-Disposition: attachment` with `Cache-Control: private, no-store` and `X-Content-Type-Options: nosniff`.

6. **Production CORS & Strict API Security Headers (`SEC-06`)**
   - Files: [env.ts](file:///d:/Roomorah/apps/api/src/config/env.ts), [app.ts](file:///d:/Roomorah/apps/api/src/app.ts)
   - Rejects `*` inside `CORS_ORIGIN` in `production`.
   - Applies Helmet strict CSP (`defaultSrc: ["'none'"]`, `frameAncestors: ["'none'"]`) when `ENABLE_SWAGGER=false`, plus HTTPS HSTS in `production`.

7. **Frontend Session Cache Hygiene (`SEC-10`)**
   - File: [AuthContext.tsx](file:///d:/Roomorah/apps/web/src/contexts/AuthContext.tsx)
   - Clears TanStack React Query in-memory cache (`queryClient.clear()`) on `logout()`, `logoutAll()`, `switchOrganization()`, and `createOrganization()`.
