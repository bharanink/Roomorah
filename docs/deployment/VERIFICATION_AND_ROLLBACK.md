# Roomorah Deployment Verification & Rollback Procedures

This runbook covers pre-deployment checks, post-deployment smoke verification, and non-destructive rollback for Roomorah's ₹0/month hosting stack (**Cloudflare Pages** + **Render Free Web Service** + **Supabase PostgreSQL**).

---

## 1. Pre-Deployment Verification Gate

Run all automated checks locally or in GitHub Actions (`.github/workflows/ci.yml`):

```powershell
pnpm format:check
pnpm typecheck
pnpm lint
pnpm build
pnpm test
pnpm test:seo
pnpm test:e2e
pnpm db:backup:verify
```

For staging/production databases before running pending SQL migrations:

```powershell
$env:DIRECT_URL="<YOUR_SUPABASE_SESSION_OR_DIRECT_URI>"
$env:DATABASE_URL=$env:DIRECT_URL
pnpm db:status
```

---

## 2. Post-Deployment Smoke Verification

After Render (`roomorah-api`) and Cloudflare Pages (`roomorah-web`) finish deploying:

```powershell
pnpm deploy:verify -- --api https://<your-service>.onrender.com --web https://<your-project>.pages.dev
```

Verify manually if debugging cold starts or CORS:

1. `GET https://<your-service>.onrender.com/api/v1/health` (and `/health`) returns `200` with `data.status = "ok"`.
2. `GET https://<your-service>.onrender.com/api/v1/ready` (and `/ready`) returns `200` with `checks.database.status = "up"` and valid `checks.migrations.latestVersion`.
3. `GET https://<your-project>.pages.dev/` returns `200`, loads login flow over HTTPS, sets secure HTTP-only auth cookies + `rmh_csrf` token without console CORS errors.
4. `GET https://<your-project>.pages.dev/robots.txt` and `/sitemap.xml` return `200`.

---

## 3. Rollback Procedures (Zero Data Loss)

### A. Frontend Rollback (Cloudflare Pages)

1. Open **Cloudflare Dashboard → Workers & Pages → `roomorah-web` → Deployments**.
2. Locate the last known healthy deployment and choose **Rollback to this deployment** (takes effect globally within ~15 seconds without rebuilding).
3. If reversing via Git, run `git revert <bad-commit>` on `main` and push.

### B. Backend Rollback (Render Free Web Service)

1. Open **Render Dashboard → `roomorah-api` → Events / Deploys**.
2. Trigger **Rollback to this deploy** on the previous healthy image, or revert the offending commit on `main`.
3. Verify `/api/v1/health` and `/api/v1/ready` return `200` and inspect Render logs by `requestId` for any `500` or `SERVICE_UNAVAILABLE` entries.

### C. Database Rollback (Supabase PostgreSQL)

- **Strict Rule**: Never drop tables or delete production tenant rows during rollback.
- Every SQL migration in `supabase/migrations/*.sql` is additive and carries safe rollback notes in its file header (for example, `0074_phase15_reliability_indexes.sql` drops only its additive `CREATE INDEX IF NOT EXISTS` objects if an index must be rolled back).
- If severe data corruption occurs outside application logic, provision a **new scratch Supabase/PostgreSQL database**, apply SQL migrations (`pnpm db:migrate:apply`), restore from the latest verified logical `pg_dump` export (see [BACKUP_AND_RECOVERY.md](./BACKUP_AND_RECOVERY.md)), verify (`pnpm db:verify`), and switch connection strings after verification.
