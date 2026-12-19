# Setup, Windows PowerShell, Database, Docker & Mobile Guide

## 1. Prerequisites

- **Node.js** `>= 20.11` (tested with `v22.12.0`)
- **pnpm** `>= 9.0` (`corepack enable` or `npm install -g pnpm`)
- **PostgreSQL 16+** (via Docker Compose **or** native Windows installer **or** the built-in non-Docker local PostgreSQL runner)

---

## 2. Windows PowerShell Setup Guide

```powershell
# 1. Clone or open the workspace
Set-Location d:\Roomorah

# 2. Install workspace dependencies
pnpm install

# 3. Create environment file
Copy-Item .env.example .env

# 4. Build shared workspace packages
pnpm build:packages

# 5. Generate Prisma Client
pnpm db:generate
```

---

## 3. Database Setup & Migrations

### Option A: Using Docker Compose (Recommended when Docker is installed)

```powershell
docker compose up -d postgres
pnpm db:migrate:apply
pnpm db:seed
pnpm db:verify
```

### Option B: Without Docker (Built-in Local PostgreSQL Runner)

If Docker or system PostgreSQL is not installed on your machine, Roomorah includes a zero-install local PostgreSQL wire-protocol server (`infrastructure/scripts/local-pg.mjs`) powered by PGlite:

```powershell
# Terminal 1: Start local PostgreSQL on 127.0.0.1:5433
node infrastructure/scripts/local-pg.mjs

# Terminal 2: Run SQL-first migrations, seed, and schema verification
$env:DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:5433/postgres?schema=public&sslmode=disable&connection_limit=1"
$env:DIRECT_URL=$env:DATABASE_URL
pnpm db:migrate:apply
pnpm db:seed
pnpm db:verify
```

### Option C: Full Stack with Docker Compose

```powershell
docker compose up --build
```

- Web: `http://localhost:8080`
- API: `http://localhost:4000/api/v1/health`
- Swagger Docs: `http://localhost:4000/api/v1/docs`

---

## 4. Running Each Application Locally (PowerShell)

```powershell
# Backend API
pnpm dev:api

# Web Frontend
pnpm dev:web

# Mobile App (Expo)
pnpm dev:mobile
```

---

## 5. Mobile Development Guide (Expo)

1. Ensure `EXPO_PUBLIC_API_BASE_URL` points to your reachable LAN IP when testing on a physical Android/iOS device (e.g. `http://192.168.1.10:4000`).
2. Start Expo:
   ```powershell
   pnpm --filter @roomorah/mobile start
   ```
3. Press `a` for Android emulator, `i` for iOS simulator (macOS), or scan the QR code in **Expo Go**.
4. Validate Expo configuration:
   ```powershell
   pnpm --filter @roomorah/mobile validate:expo
   ```

---

## 6. Supabase Storage & Free-Tier Considerations

1. In Supabase Dashboard (`fnaxjakgdhfwljqylppd`) → **Storage**, create a **private** bucket named `roomorah-business-logos` (do **not** enable public bucket access).
2. Configure server-only backend environment variables in Render (never expose `SUPABASE_SERVICE_ROLE_KEY` to Cloudflare Pages or Expo):
   - `STORAGE_PROVIDER=supabase`
   - `SUPABASE_URL=https://fnaxjakgdhfwljqylppd.supabase.co`
   - `SUPABASE_STORAGE_BUCKET=roomorah-business-logos`
   - `SUPABASE_SERVICE_ROLE_KEY=<service-role-key-from-supabase-dashboard>`
3. **Free-Tier Architecture & Limitations**:
   - **Supabase Free Tier**: 500 MB database, 1 GB file storage, paused after 7 days of inactivity. Keep logos `<= 2 MB` (`PNG`, `JPEG`, `WebP`) and perform regular logical backups (`pg_dump`) + storage exports before exceeding free quotas.
   - **Render Free Web Service**: Spins down after idle periods (cold-start latency on first request). Keep connection pool sizes modest (`connection_limit=10`).
   - **Cloudflare Pages Free Tier**: Hosts static Vite bundle globally without commercial uptime SLA; use `VITE_API_BASE_URL` pointing to your Fastify origin.

---

## 7. Phase 13–15 Deployment, Local Startup & Verification Guides

- [Local Startup Guide (Commented Step-by-Step PowerShell Commands)](./LOCAL_STARTUP_GUIDE.md)
- [Deployment Verification & Rollback Procedures](./VERIFICATION_AND_ROLLBACK.md)
- [Production Deployment Checklist (Cloudflare Pages, Render Free, Supabase, GitHub CD & AWS Migration)](./PRODUCTION_CHECKLIST.md)
- [Backup & Disaster Recovery Guide + Restore Testing](./BACKUP_AND_RECOVERY.md)
- Render Blueprint: `render.yaml`
- GitHub Workflows: `.github/workflows/ci.yml` & `.github/workflows/deploy.yml`
- Cloudflare Pages Static Routing & Security Headers: `apps/web/public/_redirects` & `apps/web/public/_headers`
- Logical Backup & Scratch Restore Verification: `pnpm db:backup:verify`
