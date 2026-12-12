# Roomorah Architecture, Design System & Core Foundations

## 1. Architecture Overview

Roomorah follows a **modular monolith** architecture inside a `pnpm` workspace monorepo. Shared business contracts (`@roomorah/shared-types`), input validation (`@roomorah/validation`), translations (`@roomorah/i18n`), and HTTP client logic (`@roomorah/api-client`) live in `packages/` so web, mobile, and backend never duplicate core validation or type contracts.

### Technology Decisions

| Layer        | Choice                                                                            | Rationale                                                                                 |
| ------------ | --------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Web Frontend | React 18, Vite, Tailwind CSS, React Router, TanStack Query, React Hook Form + Zod | Fast builds, strict TypeScript ergonomics, clean routing, accessible component primitives |
| Mobile App   | React Native, Expo, Expo Router                                                   | Genuine native UI navigation and controls (never a WebView wrapper)                       |
| Backend API  | Node.js, Fastify 5, Zod, Pino, Swagger/OpenAPI                                    | High-throughput HTTP server, native Pino structured logging, clean plugin lifecycle       |
| Database     | PostgreSQL + Prisma ORM                                                           | Relational multi-tenant integrity, version-controlled SQL migrations                      |
| Testing      | Vitest, Fastify Inject, React Testing Library, Jest, Playwright, axe-core         | Full-pyramid verification across API, web, SEO, accessibility, and mobile                 |

---

## 2. Folder Structure Explanation

- `apps/api`: Fastify REST API (`/api/v1/*`), Prisma schema/migrations/seeds, service layer.
- `apps/web`: Public marketing & onboarding foundation website (12 pages), reusable design system (`src/components/ui/`), SEO head & sitemap, light/dark mode, localized routes (`/`, `/ta/*`, `/hi/*`).
- `apps/mobile`: Expo Router native app with splash screen, welcome/home/login/register screens, native light/dark theme tokens, and `en`/`ta`/`hi` switcher.
- `packages/shared-types`: API response envelopes, system DTOs, RBAC & organization membership type contracts.
- `packages/validation`: Zod validation schemas shared between web forms, mobile forms, and Fastify API routes.
- `packages/api-client`: Fetch-based client with timeout (`AbortController`) and structured `ApiClientError` (`network`, `timeout`, `http`, `parse`).
- `packages/i18n`: Translation dictionaries (`en`, `ta`, `hi`), English fallback engine, and Indian locale currency/date/number formatters.

---

## 3. Light & Dark Mode Guide

Roomorah supports **strictly two appearance modes**: `light` and `dark`.

- **Web**: Managed by `ThemeProvider` (`apps/web/src/contexts/ThemeContext.tsx`) using CSS custom properties in `apps/web/src/styles/tokens.css` and Tailwind `darkMode: 'class'`. Persisted in `localStorage` under `roomorah-theme`, with an inline `<script>` in `index.html` to prevent flash of unstyled content on reload.
- **Mobile**: Managed by `MobileThemeProvider` (`apps/mobile/src/contexts/MobileThemeContext.tsx`) using `mobileTokens.light` and `mobileTokens.dark` (`apps/mobile/src/theme/tokens.ts`), persisted via `AsyncStorage`.

---

## 4. Multilingual Implementation Guide (`en`, `ta`, `hi`)

- Dictionaries reside in `packages/i18n/src/locales/{en,ta,hi}.ts`.
- All UI components consume translation keys via `t(key, params?)`—never hardcoded interface strings.
- Missing keys automatically fall back to English (`en`).
- Tamil (`Noto Sans Tamil`) and Hindi (`Noto Sans Devanagari`) fonts are loaded for clean Unicode rendering on the web, while native OS Tamil/Devanagari fonts are used on mobile.
- Indian Rupee (`₹`) currency, numbering (`1,25,000`), and dates use `Intl.NumberFormat` / `Intl.DateTimeFormat` with `en-IN`, `ta-IN`, and `hi-IN`.
- Extensibility: add a new locale file in `packages/i18n/src/locales/`, register its metadata in `SUPPORTED_LOCALES`, and mount its route prefix in `apps/web/src/App.tsx`.

---

## 5. Future RBAC & Multi-Tenant Architecture (Phase 2+)

Phase 1 establishes the non-negotiable architectural boundaries for Phase 2+:

1. **Separated Identity & Organization**: A `User` represents a person; an `Organization` represents a PG business. A single user may belong to multiple organizations via `OrganizationMembership`.
2. **Organization-Scoped Isolation**: Every business record (`Property`, `Floor`, `Room`, `Bed`, `Tenant`, `Booking`, `RentInvoice`, `Payment`, `Expense`) must carry `organizationId`. All queries and mutations must filter by the verified organization context on the backend—never on the frontend.
3. **Explicit Permissions**: Roles do not grant cross-organization access. Navigation visibility reflects permissions, and every sensitive API endpoint enforces server-side permission checks.
4. **Planned Roles** (`PlatformRole` in `@roomorah/shared-types`):
   - `SUPER_ADMIN`
   - `BUSINESS_OWNER`
   - `PROPERTY_MANAGER`
   - `ACCOUNTANT`
   - `WARDEN`
   - `RECEPTIONIST`
   - `MAINTENANCE_STAFF`
   - `TENANT`

---

## 6. Owner Dashboard Architecture (Phase 4)

- **Server-First Aggregation (`DashboardService`)**: `/api/v1/dashboard/*` aggregates active organization KPIs, distribution metrics, audited activity, and actionable notifications inside transaction-local PostgreSQL RLS context (`roomorah_app`), eliminating N+1 queries and avoiding unpaginated tenant dumps.
- **KPI Metric Availability**:
  - **Live Today**: `total_properties`, `active_properties`, `inactive_properties` (computed directly from `public.properties`) plus **Phase 5 live room & bed availability KPIs** (`total_rooms`, `total_beds`, `occupied_beds`, `vacant_beds`, `occupancy_percentage`, computed dynamically from `public.rooms` and `public.beds`).
  - **Deferred Phases (Never Fabricated)**: Expected Rent (Phase 8), Rent Collected / Pending Rent / Collection Rate (Phase 9), and Expenses / Net Balance (Phase 10) return `availability: 'pending_phase'` with `value: null` and explanatory phase badges in UI.
- **Persistent Property Filter**: `public.dashboard_preferences` stores per-user, per-organization `selected_property_id` and `default_period` (`7d`, `30d`, `3m`, `6m`, `12m`, `custom`). Ownership of `selectedPropertyId` is verified server-side on every read/write; filtering never escalates or crosses organization context.
- **RBAC Enforcement**: `TENANT` accounts are blocked from `/api/v1/dashboard/*` (`403 Forbidden`) and the Owner Dashboard UI. Staff without `organization_preferences.view`, `reports.view`, `rent.view`, or `payments.view` see operational property data with financial blocks redacted (`permitted: false`).
  - `TENANT`
