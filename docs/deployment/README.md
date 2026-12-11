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
