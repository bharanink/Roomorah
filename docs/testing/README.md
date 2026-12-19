# Testing & SEO Implementation Guide

## 1. Automated Test Suite Overview

| Package / App          | Framework                               | Command                                   | Scope                                                                                                                                                                                                                                                                                                  |
| ---------------------- | --------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `@roomorah/i18n`       | Vitest                                  | `pnpm --filter @roomorah/i18n test`       | Dictionary parity (`en`/`ta`/`hi`), Unicode script checks, English fallback, INR/date formatting                                                                                                                                                                                                       |
| `@roomorah/validation` | Vitest                                  | `pnpm --filter @roomorah/validation test` | Contact, registration, login, password reset, email verification, organization, role update, locale & theme schemas                                                                                                                                                                                    |
| `@roomorah/api-client` | Vitest                                  | `pnpm --filter @roomorah/api-client test` | Bearer & cookie/CSRF transport headers, 503 parsing, network/offline & timeout error classification                                                                                                                                                                                                    |
| `@roomorah/api`        | Vitest + Fastify Inject + PGlite/Prisma | `pnpm --filter @roomorah/api test`        | Health, Ready, Version, SQL migrations `0001`–`0030`, PostgreSQL RLS (`roomorah_app`), auth/CSRF/recovery, granular RBAC, Phase 3 business/property/onboarding, Phase 4 owner dashboard, Phase 5 rooms/beds/pricing/concurrency & Phase 6 tenant directory/documents/signed URLs/notes/CSV+PDF exports |
| `@roomorah/web`        | Vitest + RTL + axe-core                 | `pnpm --filter @roomorah/web test`        | Public routes, 404, auth forms, protected routes, 6-step onboarding, business profile & logo, properties, owner dashboard, Phase 5 rooms/beds/structures/pricing, Phase 6 tenant directory/wizard/profile/documents/notes, Light/Dark, `en`/`ta`/`hi`, axe accessibility                               |
| `@roomorah/web` (SEO)  | Vitest + DOM assertions                 | `pnpm test:seo`                           | Unique titles/descriptions, canonicals, `hreflang`, JSON-LD, heading hierarchy, internal link integrity, `sitemap.xml`, `robots.txt`                                                                                                                                                                   |
| `@roomorah/web` (E2E)  | Playwright                              | `pnpm test:e2e`                           | Real browser rendering, theme reload persistence, language routing, `robots.txt`/`sitemap.xml` HTTP serving                                                                                                                                                                                            |
| `@roomorah/mobile`     | Jest + React Native Testing Library     | `pnpm --filter @roomorah/mobile test`     | App start, navigation, registration/login, `expo-secure-store` tokens, session restore, logout, onboarding, properties, Phase 4 owner dashboard, Phase 5 native rooms/structures/beds, Phase 6 native tenant directory/registration/profile/notes, Light/Dark, `en`/`ta`/`hi`                          |

---

## 2. SQL Migration & RLS Testing Workflow (PowerShell)

```powershell
# 1. Start an isolated local PostgreSQL instance
node infrastructure/scripts/local-pg.mjs

# 2. Run SQL migration lifecycle checks
$env:DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:5433/postgres?schema=public&sslmode=disable&connection_limit=1"
$env:DIRECT_URL=$env:DATABASE_URL
pnpm db:status
pnpm db:migrate:apply
pnpm db:seed
pnpm db:verify
```

---

## 3. SEO Implementation Summary

- **Localized Routing & `hreflang`**:
  - English (default / `x-default`): `/`, `/features`, `/pg-management`, `/pricing`, `/about`, `/contact`, `/help`, `/privacy-policy`, `/terms`
  - Tamil: `/ta`, `/ta/features`, etc.
  - Hindi: `/hi`, `/hi/features`, etc.
- **Technical Metadata**: `SeoHead` (`apps/web/src/seo/SeoHead.tsx`) manages unique `<title>`, `<meta name="description">`, `<meta name="robots">` (`noindex` on auth & workspace routes and 404), `<link rel="canonical">`, Open Graph tags, Twitter tags, and `<link rel="alternate" hreflang=...>`.
- **Structured Data (JSON-LD)**:
  - `Organization` and `SoftwareApplication` (without fabricated ratings) on Homepage.
  - `BreadcrumbList` on secondary public pages.
  - `FAQPage` on Home and Help/FAQ where real FAQ content is visible.
- **Crawl Assets**: `apps/web/public/robots.txt` and `apps/web/public/sitemap.xml` cover all indexable localized URLs.
- **Phase 7 Allocation, Check-in/Check-out & Transfer Tests**: `apps/api/src/phase7.integration.test.ts` verifies clean DB upgrades (`0001..0030` -> `0031..0037`), concurrent allocation race safety (`[201, 409]`), reservation `daterange` overlaps and auto-expiry, check-in checklists, check-out maintenance transitions, cross-property transfers preserving agreed rent, availability calendar views, Dashboard/Tenant integration, RBAC (`Receptionist`, `Accountant`, `Maintenance Staff`, `Tenant`), and PostgreSQL `roomorah_app` RLS across all 6 Phase 7 tables. Frontend & Mobile suites (`apps/web/src/phase7.test.tsx`, `apps/mobile/src/__tests__/mobile.test.tsx`) verify the 4-step wizard, calendar views, check-in/out modals, and RBAC route guards.
- **Phase 8 Rent Management & Billing Tests**: `apps/api/src/phase8.integration.test.ts` verifies integer-paise arithmetic, leap-year calendar cycles, proration across check-ins & transfers without overlap, idempotent single & bulk generation + job retry, monotonic meter checks & utility splitting, bounded discounts, duplicate-safe late fees & waivers, `%PDF-1.4` invoice generation, credit/debit adjustments, reconciled ledgers, Dashboard/Tenant integration, RBAC, and `roomorah_app` RLS across all Phase 8 tables. Web & Mobile tests (`apps/web/src/phase8.test.tsx`, `apps/mobile/src/__tests__/mobile.test.tsx`) cover the Rent Dashboard, Invoice Directory/Detail, Charges/Utilities, and Rent Config flows.

- **Phase 9 Payment Tracking, Gateway, Receipts, Refunds & Reminders Tests**: `apps/api/src/phase9.integration.test.ts` verifies clean `0046`–`0053` migration upgrade, partial payment splits, idempotency & duplicate reference guards, overpayment blocking + `FOR UPDATE` concurrency race, private payment proof uploads, `%PDF-1.4` receipts, reversal + correction receipts, Razorpay order creation + HMAC verification + tampered signature rejection + raw-body webhook HMAC verification + out-of-order & duplicate webhook safety, partial & gateway refunds + over-refund guard, reconciliation, summary reports, multi-channel deduplicated reminders + opt-outs, Dashboard/Tenant integration, RBAC, and `roomorah_app` RLS across all 10 Phase 9 tables. Web (`apps/web/src/phase9.test.tsx`) and native Expo mobile (`apps/mobile/src/__tests__/mobile.test.tsx`) suites cover payment dashboard KPIs, offline collection, receipts, refunds, and reversals.
- **Phase 10 Expenses, Vendors, Approvals, Maintenance, Salaries & Accounting Tests**: `apps/api/src/phase10.integration.test.ts` verifies clean `0054`–`0064` migration upgrade, 17 seeded categories + role-restricted custom categories, vendor payment-detail RBAC masking, multi-level SoD approval escalation, partial settlements + overpayment block + draft delete vs archival, CSV/`%PDF-1.4` exports, private attachment magic-byte checks + HMAC-signed download URLs, recurring expense idempotency & scheduler job logs, room/bed maintenance & linked repairs, restricted staff salary expenses, non-rent income + opening balances + transparent Accrual vs Cash P&L + Cash Flow reconciliation, Phase 4 Dashboard live integration, RBAC, and `roomorah_app` forced RLS across all 15 Phase 10 tables. Web (`apps/web/src/phase10.test.tsx`) and native Expo mobile (`apps/mobile/src/__tests__/mobile.test.tsx`) suites cover Expenses Hub, Add Expense, Vendors, P&L & Cash Flow reports, Expense Detail approval, and live Dashboard expenses.
- **Phase 11 Staff, Attendance, Shifts, Leave, Payroll, Payments & Documents Tests**: `apps/api/src/phase11.integration.test.ts` verifies clean `0065`–`0071` migration upgrade, seeded & custom `staff_roles`, multi-property Staff CRUD + status lifecycle + private photo upload/streaming, property-scoped cross-property RBAC blocking (`403` for Warden outside assigned properties) & bank/salary masking, attendance deduplication (`409`) & summary reports, shift overlap prevention via service + PostgreSQL `app.enforce_staff_shift_no_overlap()` trigger, atomic leave approval balance deductions, immutable salary revisions without altering historical payrolls, integer-paise monthly payroll computation (attendance + unpaid leave without double-counting), duplicate payroll blocking (`409`), `%PDF-1.4` salary slips, `FOR UPDATE` partial/full salary payments + Phase 10 `expenses` ledger sync, private document magic-byte checks + HMAC-signed download URLs (`Cache-Control: private, no-store`), Owner Dashboard `staffSummary` integration, `TENANT` `403` block, and `roomorah_app` forced RLS across all 16 Phase 11 tables. Web (`apps/web/src/phase11.test.tsx`) and native Expo mobile (`apps/mobile/src/__tests__/mobile.test.tsx`) suites verify Staff Hub tabs, leave approvals, payroll approval, staff profile, notes, and documents.
