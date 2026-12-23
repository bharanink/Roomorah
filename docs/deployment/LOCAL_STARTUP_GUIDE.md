# Roomorah Local Startup Guide (Windows PowerShell)

Complete step-by-step instructions and commented commands to run the entire **Roomorah** stack locally (**PostgreSQL**, **Fastify API**, **React Web**, and optional **Expo Mobile**).

---

## 0. Fastest Method — One-File Executable Launcher (`start-local.bat`)

Roomorah includes a single executable Windows batch script at the repository root: [start-local.bat](../../start-local.bat).

It automatically creates `.env` if missing, builds workspace packages, generates the Prisma Client, starts the built-in local PostgreSQL server (`127.0.0.1:5433`), applies all SQL migrations (`0001..0074`), runs `pnpm db:verify`, launches the Fastify API (`http://localhost:4000`) and React Web app (`http://localhost:5173`), waits for `/api/v1/ready`, and opens your browser.

```powershell
# Double-click start-local.bat in File Explorer, OR run from PowerShell / CMD:
.\start-local.bat

# Also launch the Expo Mobile Metro bundler alongside DB + API + Web:
.\start-local.bat --mobile

# Start DB + API + Web without opening a browser tab automatically:
.\start-local.bat --no-browser

# Verify packages, Prisma client, and local DB schema without keeping servers open:
.\start-local.bat --verify-only

# View all supported launcher options:
.\start-local.bat --help
```

> **How to stop after running `start-local.bat`**: Close the opened **Roomorah Local DB**, **Roomorah API**, and **Roomorah Web** terminal windows (or press `Ctrl+C` inside each window).

---

## 1. Manual Setup — One-Time Prerequisites & Workspace Setup

Run these once from the repository root (`d:\Roomorah`):

```powershell
# Move into the Roomorah repository folder
Set-Location d:\Roomorah

# Install all monorepo workspace dependencies via pnpm
pnpm install

# Create your local environment config file from the safe template
Copy-Item .env.example .env

# Build internal workspace packages (@roomorah/shared-types, i18n, validation, api-client)
pnpm build:packages

# Generate the TypeScript Prisma Client matching prisma/schema.prisma
pnpm db:generate
```

---

## 2. Option A — Quickest Local Startup (Zero Docker, Built-in PGlite PostgreSQL)

Use this option if you do not want to run Docker Desktop or a system PostgreSQL service. Open separate PowerShell terminals inside `d:\Roomorah`:

### Terminal 1 — Start Local PostgreSQL Server (`127.0.0.1:5433`)

```powershell
# Starts an embedded persistent PostgreSQL wire-protocol server backed by .pglite/roomorah-local
node infrastructure/scripts/local-pg.mjs
```

> Keep Terminal 1 open while working. Press `Ctrl+C` when finished to flush and stop the local database cleanly.

### Terminal 2 — Apply SQL Migrations & Start Fastify API (`http://localhost:4000`)

```powershell
# Point this terminal session at the local PGlite PostgreSQL server (no SSL needed locally)
$env:DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:5433/postgres?schema=public&sslmode=disable&connection_limit=1&pgbouncer=true"
$env:DIRECT_URL=$env:DATABASE_URL

# Apply all pending SQL migrations (0001..0074), seed platform metadata, and verify RLS + indexes
pnpm db:migrate:apply
pnpm db:seed
pnpm db:verify

# Start the Fastify REST API in hot-reload mode on http://localhost:4000
pnpm dev:api
```

### Terminal 3 — Start React Web Frontend (`http://localhost:5173`)

```powershell
# Starts Vite dev server targeting http://localhost:4000 by default
pnpm dev:web
```

### Terminal 4 — Start Expo Mobile App _(Optional)_

```powershell
# Starts Expo CLI (press 'a' for Android emulator or scan the QR code in Expo Go)
pnpm dev:mobile
```

> **Physical Phone Tip**: Mobile devices cannot reach `localhost`. Set `EXPO_PUBLIC_API_BASE_URL=http://<YOUR_PC_LAN_IP>:4000` in `.env` (for example `http://192.168.1.10:4000`) before starting Expo, and add that origin to `CORS_ORIGIN` if needed.

---

## 3. Option B — Using Docker PostgreSQL + Local App Dev Servers

If you prefer Docker for PostgreSQL 16 (`127.0.0.1:5432`):

```powershell
# 1. Start PostgreSQL 16 container in background and wait until healthy
docker compose up -d postgres

# 2. Configure connection string in PowerShell (matches docker-compose.yml credentials)
$env:DATABASE_URL="postgresql://roomorah:roomorah_dev_password@localhost:5432/roomorah?schema=public"
$env:DIRECT_URL=$env:DATABASE_URL

# 3. Apply SQL migrations, seed baseline metadata, and verify tables + views + RLS
pnpm db:migrate:apply
pnpm db:seed
pnpm db:verify

# 4. Run API, Web, and Mobile in separate terminals:
pnpm dev:api      # Terminal A -> http://localhost:4000
pnpm dev:web      # Terminal B -> http://localhost:5173
pnpm dev:mobile   # Terminal C -> Expo Metro bundler
```

---

## 4. Option C — Full Stack in Docker Compose (`http://localhost:8080`)

Run PostgreSQL, Fastify API, and Nginx-hosted Web together in containers:

```powershell
# Build and start postgres, api, and web containers
docker compose up --build

# Or run detached in the background:
# docker compose up -d --build
```

- **Web App**: `http://localhost:8080`
- **API Health**: `http://localhost:4000/api/v1/health`
- **API Readiness**: `http://localhost:4000/api/v1/ready`

_(If running Docker API for the first time against a fresh Postgres volume, run `pnpm db:migrate:apply`, `pnpm db:seed`, and `pnpm db:verify` using `localhost:5432`.)_

---

## 5. Verify Local Services & Create Your First PG Owner Account

1. Check API health & DB readiness in another terminal:
   ```powershell
   # Verify /api/v1/health, /api/v1/ready, and /api/v1/version live endpoints
   pnpm deploy:verify -- --api http://127.0.0.1:4000
   ```
2. Open the local web app in your browser:
   - **Public Home**: `http://localhost:5173`
   - **API Swagger Docs** _(dev only)_: `http://localhost:4000/api/v1/docs`
   - **Register First Owner**: `http://localhost:5173/register`
     - `pnpm db:seed` seeds system roles, 116 RBAC permissions, and platform metadata without creating hardcoded user passwords.
     - Register a new PG owner account at `/register` using a strong password (`8+` characters containing uppercase, lowercase, and at least one number).

---

## 6. How to Stop Everything Cleanly

```powershell
# In dev terminals (local-pg.mjs, dev:api, dev:web, dev:mobile):
# Press Ctrl+C in each terminal window.

# If using Docker Compose:
docker compose down
```
