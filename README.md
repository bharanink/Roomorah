# Roomorah — Smart PG Management SaaS Platform

> **Smart PG Management. Simplified.**  
> Manage rooms, tenants, rent, payments and everyday PG operations from one simple platform built for Indian Paying Guest owners.

This repository implements **Phases 1–15**: multi-platform monorepo (`web`, `mobile`, `api`), custom Argon2id/JWT authentication with cookie+CSRF protection, multi-tenancy, PostgreSQL `FORCE ROW LEVEL SECURITY`, RBAC, Business Profile & Private Storage uploads, Multi-Property & Room/Bed Inventory, Tenants, Bed Allocations/Transfers, Billing & Invoices, Offline + Razorpay Payments, Expenses & P&L Accounting, Staff & Payroll, BI Analytics & Exports, Security Hardening, and Production Readiness & Monitoring across English, Tamil, and Hindi.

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
    migrations/   # 0001..0074 SQL-first schema, views & RLS source of truth
    seed.sql      # Idempotent baseline seed data
  docs/
    architecture/ # Architecture, design system, i18n, and Light/Dark mode guides
    authentication/ # Auth, cookies/CSRF, SecureStore, and recovery flows
    database/     # ER diagram, SQL migrations, Supabase & backup guides
    security/     # Phase 14 security audit, fixes, incident response & backup runbooks
    api/          # REST API and environment reference
    testing/      # Automated testing and SEO audit guide
    deployment/   # Cloudflare Pages / Render / Supabase checklist, backups & rollback guides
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
pnpm db:backup:verify
pnpm deploy:verify -- --api http://127.0.0.1:4000 --web http://127.0.0.1:4173
```

---

## Documentation Index

- [Architecture, Design System, i18n, Themes & RBAC](docs/architecture/README.md)
- [Backend API & Environment Variables](docs/api/README.md)
- [Security Audit, Hardening & Incident Response](docs/security/SECURITY_AUDIT.md)
- [Zero-Cost Production Checklist (Cloudflare Pages, Render & Supabase)](docs/deployment/PRODUCTION_CHECKLIST.md)
- [Deployment Verification & Rollback Procedures](docs/deployment/VERIFICATION_AND_ROLLBACK.md)
- [Backup & Disaster Recovery Guide](docs/deployment/BACKUP_AND_RECOVERY.md)
- [Testing & SEO Verification Guide](docs/testing/README.md)
- [Local Startup Guide (Commented PowerShell Commands)](docs/deployment/LOCAL_STARTUP_GUIDE.md)
- [Setup, Windows PowerShell, Docker, Database & Mobile Guide](docs/deployment/README.md)
