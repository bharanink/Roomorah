# Roomorah — Smart PG Management SaaS Platform

> **Smart PG Management. Simplified.**  
> Manage rooms, tenants, rent, payments and everyday PG operations from one simple platform built for Indian Paying Guest owners.

This repository implements **Phases 1–4**: multi-platform monorepo foundation (`web`, `mobile`, `api`), custom authentication, multi-tenancy, PostgreSQL RLS, RBAC, Business Profile & Private Logo Upload, Multi-Property Registration, INR Financial Defaults, 6-Step Organization Onboarding Wizard, and **Owner Dashboard, Property Analytics, Activity Center & Notifications** across English, Tamil, and Hindi.

---

## Monorepo Structure

```text
roomorah/
  apps/
    api/          # Fastify + TypeScript + Prisma REST API (/api/v1)
    web/          # React + Vite + Tailwind CSS public site & design system
    mobile/       # React Native + Expo + Expo Router native mobile app
  packages/
    api-client/   # Shared typed fetch HTTP client
    eslint-config/
    i18n/         # Centralized en / ta / hi translations & INR formatters
    shared-types/ # Shared TypeScript DTOs, RBAC & multi-tenant contracts
    typescript-config/
    validation/   # Shared Zod schemas
  infrastructure/
    docker/       # Dockerfiles and Nginx config
    scripts/      # SQL migration runner (db-migrate.mjs) & local PG runner (local-pg.mjs)
  supabase/
    config.toml   # Supabase project ref (fnaxjakgdhfwljqylppd)
    migrations/   # 0001..0017 SQL-first schema & RLS source of truth
    seed.sql      # Idempotent baseline seed data
  docs/
    architecture/ # Architecture, design system, i18n, and Light/Dark mode guides
    authentication/ # Auth, cookies/CSRF, SecureStore, and recovery flows
    database/     # ER diagram, SQL migrations, Supabase & backup guides
    security/     # PostgreSQL RLS & RBAC role-permission matrix
    api/          # REST API and environment reference
    testing/      # Automated testing and SEO audit guide
    deployment/   # Windows PowerShell, Docker, local DB, and mobile setup
  .github/
    workflows/    # GitHub Actions CI pipeline
```

---

## Quick Start (Windows PowerShell)

### 1. Install Dependencies

```powershell
pnpm install
```

### 2. Configure Environment

```powershell
Copy-Item .env.example .env
```

### 3. Build Shared Packages & Generate Prisma Client

```powershell
pnpm build:packages
pnpm db:generate
```

### 4. Start PostgreSQL (Choose Option A or Option B)

- **Option A (Docker Compose)**:
  ```powershell
  docker compose up -d postgres
  pnpm db:migrate:apply
  pnpm db:seed
  pnpm db:verify
  ```
- **Option B (Non-Docker Local PostgreSQL via PGlite TCP server)**:
  ```powershell
  # In Terminal 1: starts PostgreSQL wire-protocol server on 127.0.0.1:5433
  node infrastructure/scripts/local-pg.mjs

  # In Terminal 2:
  $env:DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:5433/postgres?schema=public&sslmode=disable&connection_limit=1"
  $env:DIRECT_URL=$env:DATABASE_URL
  pnpm db:migrate:apply
  pnpm db:seed
  pnpm db:verify
  ```

### 5. Start Applications

```powershell
# Backend API (http://localhost:4000, Docs at http://localhost:4000/api/v1/docs)
pnpm dev:api

# Web Frontend (http://localhost:5173)
pnpm dev:web

# Mobile App (Expo)
pnpm dev:mobile
```

---

## Verification Commands

```powershell
pnpm typecheck
pnpm lint
pnpm format:check
pnpm test
pnpm test:seo
pnpm build
pnpm test:e2e
```

---

## Documentation Index

- [Architecture, Design System, i18n, Themes & RBAC](docs/architecture/README.md)
- [Backend API & Environment Variables](docs/api/README.md)
- [Testing & SEO Verification Guide](docs/testing/README.md)
- [Setup, Windows PowerShell, Docker, Database & Mobile Guide](docs/deployment/README.md)
