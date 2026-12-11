# Testing & SEO Implementation Guide

## 1. Automated Test Suite Overview

| Package / App          | Framework                               | Command                                   | Scope                                                                                                                                                   |
| ---------------------- | --------------------------------------- | ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@roomorah/i18n`       | Vitest                                  | `pnpm --filter @roomorah/i18n test`       | Dictionary parity (`en`/`ta`/`hi`), Unicode script checks, English fallback, INR/date formatting                                                        |
| `@roomorah/validation` | Vitest                                  | `pnpm --filter @roomorah/validation test` | Contact, login preview, register preview, locale & theme schemas                                                                                        |
| `@roomorah/api-client` | Vitest                                  | `pnpm --filter @roomorah/api-client test` | Request construction, 503 parsing, network/offline & timeout error classification                                                                       |
| `@roomorah/api`        | Vitest + Fastify Inject + PGlite/Prisma | `pnpm --filter @roomorah/api test`        | Health, Ready (DB up & DB down), Version, Contact validation, Invalid env, 404, 500 redaction, Graceful shutdown, Live Prisma migration + seed          |
| `@roomorah/web`        | Vitest + RTL + axe-core                 | `pnpm --filter @roomorah/web test`        | All 12 routes, 404, navigation, Light/Dark persistence, `en`/`ta`/`hi` switching, responsive menu, forms, empty/error/loading states, axe accessibility |
| `@roomorah/web` (SEO)  | Vitest + DOM assertions                 | `pnpm test:seo`                           | Unique titles/descriptions, canonicals, `hreflang`, JSON-LD, heading hierarchy, internal link integrity, `sitemap.xml`, `robots.txt`                    |
| `@roomorah/web` (E2E)  | Playwright                              | `pnpm test:e2e`                           | Real browser rendering, theme reload persistence, language routing, `robots.txt`/`sitemap.xml` HTTP serving                                             |
| `@roomorah/mobile`     | Jest + React Native Testing Library     | `pnpm --filter @roomorah/mobile test`     | App start, navigation, Light/Dark mode, `en`/`ta`/`hi` switching, phone/tablet responsive metrics, loading/error/offline states, API client             |

---

## 2. SEO Implementation Summary

- **Localized Routing & `hreflang`**:
  - English (default / `x-default`): `/`, `/features`, `/pg-management`, `/pricing`, `/about`, `/contact`, `/help`, `/privacy-policy`, `/terms`
  - Tamil: `/ta`, `/ta/features`, etc.
  - Hindi: `/hi`, `/hi/features`, etc.
- **Technical Metadata**: `SeoHead` (`apps/web/src/seo/SeoHead.tsx`) manages unique `<title>`, `<meta name="description">`, `<meta name="robots">` (`noindex` on auth placeholders and 404), `<link rel="canonical">`, Open Graph tags, Twitter tags, and `<link rel="alternate" hreflang=...>`.
- **Structured Data (JSON-LD)**:
  - `Organization` and `SoftwareApplication` (without fabricated ratings) on Homepage.
  - `BreadcrumbList` on secondary public pages.
  - `FAQPage` on Home and Help/FAQ where real FAQ content is visible.
- **Crawl Assets**: `apps/web/public/robots.txt` and `apps/web/public/sitemap.xml` cover all indexable localized URLs.
