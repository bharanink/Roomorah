# Roomorah Security Testing & Verification Guide

## 1. Automated Security Test Suites

| Test Suite                                                                | Target Coverage                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api/src/phase14.security.test.ts`                                   | Password complexity, forged `alg:none` & tampered JWT rejection, wildcard CORS prohibition, header/filename/host injection sanitization, HTML escaping in transactional emails, Helmet strict CSP & `nosniff`, cross-PG IDOR isolation, SQLi parameterization, SVG-as-PNG magic-byte rejection, PostgreSQL `roomorah_app` RLS isolation, 8-attempt brute-force lockout (`429 TOO_MANY_REQUESTS`), and password reset lockout recovery. |
| `apps/api/src/phase13.deployment.test.ts`                                 | Production env validation (`COOKIE_SAME_SITE=none` requires `COOKIE_SECURE=true`), Swagger UI disablement (`ENABLE_SWAGGER=false`), strict CORS allowlist & rejection, global rate limiting (`429 RATE_LIMITED`) with health probe exemption.                                                                                                                                                                                          |
| `apps/api/src/phase2.integration.test.ts`                                 | Refresh token reuse detection, session revocation, CSRF double-submit header checks, role escalation blocks (`SUPER_ADMIN` / `BUSINESS_OWNER` protection), and core tenant RLS.                                                                                                                                                                                                                                                        |
| `apps/api/src/phase3.integration.test.ts` – `phase12.integration.test.ts` | Per-phase RBAC matrix (`BUSINESS_OWNER`, `PROPERTY_MANAGER`, `ACCOUNTANT`, `WARDEN`, `RECEPTIONIST`, `MAINTENANCE_STAFF`, `TENANT`), multi-property scoping (`403` for unassigned Warden properties), Razorpay webhook HMAC verification, and `security_invoker = true` reporting view RLS.                                                                                                                                            |
| `apps/web/src/phase14.test.tsx` & `phase13.test.tsx`                      | React Query cache clearing on `logout()`, unauthenticated protected route blocks (`/app/reports`), Cloudflare Pages `_headers` / `_redirects`, and zero backend secrets in `webEnv`.                                                                                                                                                                                                                                                   |

## 2. Commands Executed for Phase 14 Verification

```powershell
pnpm format:check
pnpm typecheck
pnpm lint
pnpm build
pnpm test
pnpm test:seo
pnpm db:backup:verify
pnpm test:e2e
pnpm audit --json --prod
```

Every test claim in `SECURITY_AUDIT.md` corresponds directly to executed Vitest, Jest, Playwright, and local PostgreSQL/PGlite runs.
