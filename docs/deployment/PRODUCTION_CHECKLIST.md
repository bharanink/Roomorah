# Roomorah Zero-Cost Production Deployment Checklist (₹0/month)

## 1. Architecture Summary

- **Frontend Hosting**: Cloudflare Pages Free (`https://<project>.pages.dev`) serving `apps/web/dist`
- **Backend Hosting**: Render Free Web Service (`https://<service>.onrender.com`) running Node.js + Fastify (`pnpm --filter @roomorah/api start`)
- **Database & Storage**: Supabase Free (`https://fnaxjakgdhfwljqylppd.supabase.co`, 500 MB Postgres + 1 GB private Storage)
- **Mobile**: Expo Go / EAS Free (`EXPO_PUBLIC_API_BASE_URL=https://<service>.onrender.com`)
- **CI/CD**: GitHub Actions (`ci.yml` + `deploy.yml`) connected to `main`

> **Auth Architecture Note**: Roomorah implements custom application authentication (Argon2id passwords, HTTP-only `rmh_access` / `rmh_refresh` cookies + `rmh_csrf` header, and PostgreSQL `FORCE ROW LEVEL SECURITY` via `roomorah_app`). Do **not** enable public Supabase Auth or duplicate login systems; preserve Roomorah's single auth flow so multi-tenant RBAC and RLS stay consistent.

---

## 2. Supabase Dashboard Setup (`fnaxjakgdhfwljqylppd`)

1. **Database Connection Strings** (Dashboard → **Connect**):
   - Copy the **Session Pooler** URI (or Direct IPv6 URI if supported) -> `DATABASE_URL` (`?sslmode=require&connection_limit=10&connect_timeout=10`) and `DIRECT_URL` (`?sslmode=require`).
   - Apply SQL migrations non-destructively (never reset or wipe existing data):
     ```powershell
     $env:DIRECT_URL="<YOUR_SUPABASE_DIRECT_OR_POOLER_URI>"
     $env:DATABASE_URL=$env:DIRECT_URL
     pnpm db:status
     pnpm db:migrate:apply
     pnpm db:verify
     ```
2. **Private Storage Bucket** (Dashboard → **Storage**):
   - Ensure bucket `roomorah-business-logos` exists and **Public bucket is OFF** (private only).
   - Used for organization-isolated prefixes: `organizations/<orgId>/...` (logos, tenant IDs, expense attachments, staff photos/docs).
   - Copy **Service Role Key** strictly to Render server environment (`SUPABASE_SERVICE_ROLE_KEY`). **Never** place it in Cloudflare Pages or `VITE_*` / `EXPO_PUBLIC_*` vars.
3. **RLS Verification**:
   - Confirm `roomorah_app` exists with non-superuser privileges and `FORCE ROW LEVEL SECURITY` active across tenant tables (verified automatically by `pnpm db:verify` -> `95 tables, 4 reporting views, 116 permissions, 90 RLS tables, 6 Phase 15 reliability indexes`).

---

## 3. Render Free Web Service Setup (`render.yaml`)

1. In Render Dashboard → **New +** → **Blueprint** (or **Web Service** linked to `https://github.com/bharanink/Roomorah.git`, branch `main`).
2. Verify settings match `render.yaml`:
   - **Plan**: `Free`
   - **Region**: `Singapore` (lowest latency to India)
   - **Build Command**: `pnpm install --no-frozen-lockfile && pnpm build:packages && pnpm db:generate && pnpm build:api`
   - **Start Command**: `pnpm --filter @roomorah/api start`
   - **Health Check Path**: `/api/v1/health`
3. Set these **Secret Environment Variables** in Render Dashboard:
   - `DATABASE_URL` = `<Supabase pooler URI with ?sslmode=require&connection_limit=10&connect_timeout=10>`
   - `DIRECT_URL` = `<Supabase session/direct URI with ?sslmode=require>`
   - `JWT_ACCESS_SECRET` = `<randomly generated 48+ character hex/base64 secret>`
   - `SUPABASE_SERVICE_ROLE_KEY` = `<Supabase secret key — backend only>`
   - `CORS_ORIGIN` = `https://<your-pages-project>.pages.dev`
   - `APP_PUBLIC_URL` = `https://<your-pages-project>.pages.dev`
   - `COOKIE_SECURE` = `true`
   - `COOKIE_SAME_SITE` = `none` _(required for HTTPS `.pages.dev` <-> `.onrender.com` cookie auth)_
   - `TRUST_PROXY` = `true`
   - `ENABLE_SWAGGER` = `false`
   - `EMAIL_PROVIDER` = `smtp` (or `none` until SMTP credentials are added), plus `EMAIL_FROM`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`
   - Optional Razorpay (`RAZORPAY_MODE=test`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`)
4. Copy the live service URL (e.g., `https://roomorah-api.onrender.com`) and verify:
   - `GET https://<service>.onrender.com/api/v1/health` -> `200`
   - `GET https://<service>.onrender.com/api/v1/ready` -> `200` (`database: up`)

---

## 4. Cloudflare Pages Setup

1. In Cloudflare Dashboard → **Workers & Pages** → **Create** → **Pages** → **Connect to Git** (`bharanink/Roomorah`, branch `main`).
2. Configure build:
   - **Build command**: `pnpm install --no-frozen-lockfile && pnpm build:packages && pnpm build:web`
   - **Build output directory**: `apps/web/dist`
3. Configure **Environment Variables** (Production & Preview):
   - `NODE_VERSION` = `22`
   - `VITE_API_BASE_URL` = `https://<your-render-service>.onrender.com`
   - `VITE_SITE_URL` = `https://<your-pages-project>.pages.dev`
   - `VITE_APP_NAME` = `Roomorah`
4. Included static routing & security files in `apps/web/public`:
   - `_redirects`: `/* /index.html 200` (SPA deep links & localized `/ta/...`, `/hi/...` routes)
   - `_headers`: `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, immutable asset cache headers.
5. After deploy succeeds, copy the live `https://<project>.pages.dev` URL back into Render's `CORS_ORIGIN` and `APP_PUBLIC_URL` env vars and redeploy Render once.

---

## 5. GitHub CI/CD Secrets & Variables (Optional Auto-CD)

In GitHub Repo → **Settings** → **Secrets and variables** → **Actions**:

- **Variables**:
  - `CLOUDFLARE_PAGES_ENABLED` = `true`
  - `CLOUDFLARE_PAGES_PROJECT` = `<your-pages-project>`
  - `VITE_API_BASE_URL` = `https://<your-render-service>.onrender.com`
  - `VITE_SITE_URL` = `https://<your-pages-project>.pages.dev`
- **Secrets**:
  - `DIRECT_URL` = `<Supabase URI for non-destructive SQL migrations>`
  - `CLOUDFLARE_API_TOKEN` = `<Cloudflare Pages Edit token>`
  - `CLOUDFLARE_ACCOUNT_ID` = `<Cloudflare Account ID>`
  - `RENDER_DEPLOY_HOOK_URL` = `<Render Deploy Hook URL>`

---

## 6. Free-Tier Usage Limitations & Operational Notes

- **Render Free Web Service**: Spins down after 15 minutes of inactivity; the first request takes ~20–45 seconds (handled cleanly by Roomorah's 45s client timeout and localized `BackendWakeBanner`). Ephemeral filesystem resets on every restart/deploy—all uploads go strictly to private Supabase Storage. Free allowance: 750 instance hours/month. Do **not** run artificial ping/keep-alive bots.
- **Supabase Free Tier**: 500 MB Postgres database, 1 GB file storage, pauses project after 7 days of inactivity, **no automated managed backups** (use `BACKUP_AND_RECOVERY.md`).
- **Cloudflare Pages Free Tier**: Unlimited bandwidth/sites, 500 builds/month.

---

## 7. Future Custom Domain & Paid / AWS Migration Path

1. **Custom Domain (`roomorah.in` / `api.roomorah.in`)**:
   - Add custom domain on Cloudflare Pages + custom domain on Render (`api.roomorah.in`), then update `CORS_ORIGIN`, `APP_PUBLIC_URL`, `VITE_API_BASE_URL`, and `VITE_SITE_URL`. If both sit under `*.roomorah.in`, `COOKIE_SAME_SITE` can switch back from `none` to `lax`.
2. **AWS / Dedicated Cloud Upgrade**:
   - Run Fastify API container via `infrastructure/docker/Dockerfile.api` on AWS ECS Fargate / App Runner behind ALB.
   - Host built `apps/web/dist` on Amazon S3 + CloudFront (with CloudFront 404→`/index.html` error response).
   - Migrate Supabase PostgreSQL via `pg_dump` -> Amazon RDS PostgreSQL 16 (`supabase/migrations/*.sql` applies identically without vendor lock-in), and mirror Supabase Storage objects into a private S3 bucket.
