# Testing & SEO Implementation Guide

## 1. Automated Test Suite Overview

| Package / App          | Framework                               | Command                                   | Scope                                                                                                                                                                                                                                                              |
| ---------------------- | --------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `@roomorah/i18n`       | Vitest                                  | `pnpm --filter @roomorah/i18n test`       | Dictionary parity (`en`/`ta`/`hi`), Unicode script checks, English fallback, INR/date formatting                                                                                                                                                                   |
| `@roomorah/validation` | Vitest                                  | `pnpm --filter @roomorah/validation test` | Contact, registration, login, password reset, email verification, organization, role update, locale & theme schemas                                                                                                                                                |
| `@roomorah/api-client` | Vitest                                  | `pnpm --filter @roomorah/api-client test` | Bearer & cookie/CSRF transport headers, 503 parsing, network/offline & timeout error classification                                                                                                                                                                |
| `@roomorah/api`        | Vitest + Fastify Inject + PGlite/Prisma | `pnpm --filter @roomorah/api test`        | Health, Ready, Version, SQL migrations `0001`–`0017`, PostgreSQL RLS (`roomorah_app`), auth/CSRF/recovery, RBAC (`TENANT` dashboard deny & financial hiding), Phase 3 business/property/onboarding & Phase 4 owner dashboard/KPIs/analytics/activity/notifications |
| `@roomorah/web`        | Vitest + RTL + axe-core                 | `pnpm --filter @roomorah/web test`        | Public routes, 404, auth forms, protected routes, 6-step onboarding, business profile & logo, properties, owner dashboard KPIs/filters/financials/activity/notifications, RBAC restrictions, Light/Dark, `en`/`ta`/`hi`, axe accessibility                         |
| `@roomorah/web` (SEO)  | Vitest + DOM assertions                 | `pnpm test:seo`                           | Unique titles/descriptions, canonicals, `hreflang`, JSON-LD, heading hierarchy, internal link integrity, `sitemap.xml`, `robots.txt`                                                                                                                               |
| `@roomorah/web` (E2E)  | Playwright                              | `pnpm test:e2e`                           | Real browser rendering, theme reload persistence, language routing, `robots.txt`/`sitemap.xml` HTTP serving                                                                                                                                                        |
| `@roomorah/mobile`     | Jest + React Native Testing Library     | `pnpm --filter @roomorah/mobile test`     | App start, navigation, registration/login, `expo-secure-store` tokens, session restore, logout, onboarding, properties, Phase 4 owner dashboard KPIs/filters/alerts/activity & TENANT RBAC, Light/Dark, `en`/`ta`/`hi`                                             |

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
