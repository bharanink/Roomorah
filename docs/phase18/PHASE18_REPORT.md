# Roomorah — Phase 18 Completion Report

## Subscription Management, SaaS Monetisation & Payment Automation

## 1. SaaS Architecture & Subscription Engine Overview

Phase 18 turns Roomorah into a multi-tenant SaaS subscription platform while preserving every Phase 1–17 feature cleanly:

- **Zero-Friction Free Plan Onboarding**: Newly registered PG owners and newly created organizations are automatically assigned the active **Free Plan** (`ensureFreeSubscriptionInTx` in `auth.service.ts` and `organization.service.ts`, plus self-healing fallback on subscription dashboard load) without requiring a credit card or blocking property onboarding.
- **Super Admin Configurable Tiers (`public.subscription_plans`)**: Seeded with **Free Plan** (`₹0`), **Starter Plan** (`₹499/mo`, `₹4,990/yr`), **Professional Plan** (`₹1,499/mo`, `₹14,990/yr`), and **Enterprise Plan** (`₹3,999/mo`, `₹39,990/yr`), with dynamic GST rate, resource caps (`max_properties`, `max_rooms`, `max_beds`, `max_tenants`, `max_staff_accounts`), grace period days, and feature flags managed directly in `/app/admin/subscriptions`.
- **Promotional Discounts (`public.promotional_coupons`)**: Percentage (`WELCOME20` seeded at 20% off with ₹1,000 cap) and fixed INR coupons with minimum order, plan scoping, validity dates, and redemption limits.

---

## 2. Razorpay Checkout, Webhook Security & Idempotency

- **Checkout Order Creation (`POST /api/v1/subscriptions/checkout`)**: Calculates prices server-side from database plan pricing + validated coupon discount + Indian GST (`9% CGST + 9% SGST`), never trusting client prices, supports UPI / Card / Net Banking / Wallet preferences, and enforces request `idempotencyKey`.
- **Server-Side Signature Verification (`POST /api/v1/subscriptions/payments/verify`)**: Verifies HMAC-SHA256 via `RazorpayAdapter.verifyPaymentSignature`, validates transaction ownership for the active organization, marks invoice paid, increments coupon usage, activates/extends subscription validity atomically, and handles duplicate verify requests idempotently.
- **Raw-Body Webhook Receiver (`POST /api/v1/webhooks/razorpay/subscriptions`)**: Uses an isolated Fastify raw-Buffer content parser verifying `x-razorpay-signature` (`401` on invalid/missing signature), handles `payment.captured`, `order.paid`, and `payment.failed`, and deduplicates duplicate replays cleanly (`webhook_event_id` + `gateway_payment_id` unique constraints).

---

## 3. Automated Lifecycle, Expiry Grace & Data Preservation

- **Scheduled & On-Demand Evaluation (`SubscriptionService.runScheduledSubscriptionTick` + `billing-scheduler.ts`)**:
  - Emits in-app renewal reminder notifications (`7d`, `3d`, `1d`) prior to expiry.
  - Applies scheduled downgrades (`pending_plan_id`) or end-of-period cancellations (`cancel_at_period_end`) cleanly when periods end.
  - Moves overdue paid plans into configurable **Grace Period** (`grace_period_days`) before transitioning to `expired`.
  - **Strict Data Preservation**: Expired or cancelled accounts retain read access to PG properties, historical operational records, and GST invoice downloads cleanly, allowing immediate renewal or Free Plan switch without data loss.

---

## 4. Indian GST Tax Invoices & PDF Download

- Every paid checkout creates a snapshot `subscription_invoices` row (`SUB-YYYY-XXXXXXXX`) with organization/business name, email snapshot, plan name, billing cycle/period, subtotal, discount, taxable value, `CGST (9%)`, `SGST (9%)`, total GST, status, and payment reference.
- `GET /api/v1/subscriptions/invoices/:invoiceId/pdf` generates `%PDF-1.4` tax invoices via `apps/api/src/lib/subscription-pdf.ts`.

---

## 5. Owner Dashboard, Live Pricing Page, Mobile & Super Admin SaaS Console

- **Owner Subscription Page (`apps/web/src/pages/workspace/OwnerSubscriptionPage.tsx`)**: `/app/subscription` renders current plan status, start/expiry dates, remaining days, live property/room/bed/tenant/staff usage progress bars, coupon preview calculator, Razorpay verification flow, upgrade/downgrade/renew/cancel actions, GST invoice PDF downloads, and gateway transaction logs.
- **Public Pricing Sync (`apps/web/src/pages/PricingPage.tsx`)**: `/pricing` loads active public plans from `/api/v1/subscriptions/plans` with seamless static fallback when offline.
- **Super Admin SaaS Console (`apps/web/src/pages/workspace/SuperAdminSubscriptionsPage.tsx`)**: `/app/admin/subscriptions` (`subscriptions.admin` `SUPER_ADMIN` permission) displays real PostgreSQL MRR, ARR, owner/property counts, free vs paid breakdown, collected revenue, failed payments, conversion rate %, plus full CRUD/controls for plans, promotional coupons, manual subscription extensions, and verified Razorpay refunds.
- **Expo Mobile Screen (`apps/mobile/app/subscription/index.tsx`)**: Native `/subscription` route for plan inspection, monthly/yearly toggling, resource usage viewing, and UPI Razorpay checkout initiation.

---

## 6. Database Schema & SQL Migrations

- **[0080_subscription_plans_and_coupons.sql](../../supabase/migrations/0080_subscription_plans_and_coupons.sql)**: `subscription_plans` and `promotional_coupons` tables + RLS policies.
- **[0081_owner_subscriptions_invoices_and_transactions.sql](../../supabase/migrations/0081_owner_subscriptions_invoices_and_transactions.sql)**: `owner_subscriptions`, `subscription_invoices`, `payment_transactions`, `subscription_usage`, `subscription_events` with `FORCE ROW LEVEL SECURITY` tenant isolation + `roomorah_app` grants.
- **[0082_subscription_seed_rbac_and_notifications.sql](../../supabase/migrations/0082_subscription_seed_rbac_and_notifications.sql)**: Adds `'subscription'` notification category, `subscriptions.view` / `subscriptions.manage` / `subscriptions.admin` permissions (`127` total), Free/Starter/Professional/Enterprise seeded plans, `WELCOME20` coupon, and existing organization backfill.
- Synchronized **[schema.prisma](../../apps/api/prisma/schema.prisma)** (`SubscriptionPlan`, `PromotionalCoupon`, `OwnerSubscription`, `SubscriptionInvoice`, `SaasPaymentTransaction`, `SubscriptionUsage`, `SubscriptionEvent`).

---

## 7. API Endpoints Implemented (`/api/v1`)

Registered in [subscriptions.routes.ts](../../apps/api/src/routes/v1/subscriptions.routes.ts):

- **Webhook & Public**: `POST /webhooks/razorpay/subscriptions`, `GET /subscriptions/plans`.
- **Owner / Tenant-Scoped**: `GET /subscriptions/current`, `POST /subscriptions/coupons/preview`, `POST /subscriptions/checkout`, `POST /subscriptions/payments/verify`, `POST /subscriptions/payments/fail`, `POST /subscriptions/renew`, `POST /subscriptions/downgrade`, `POST /subscriptions/cancel`, `GET /subscriptions/invoices`, `GET /subscriptions/invoices/:invoiceId`, `GET /subscriptions/invoices/:invoiceId/pdf`.
- **Super Admin (`subscriptions.admin`)**: `GET /subscriptions/admin/analytics`, `GET /subscriptions/admin/plans`, `POST /subscriptions/admin/plans`, `PATCH /subscriptions/admin/plans/:planId`, `GET /subscriptions/admin/subscriptions`, `POST /subscriptions/admin/subscriptions/:subscriptionId/extend`, `GET /subscriptions/admin/coupons`, `POST /subscriptions/admin/coupons`, `PATCH /subscriptions/admin/coupons/:couponId`, `GET /subscriptions/admin/transactions`, `POST /subscriptions/admin/transactions/:transactionId/refund`.

---

## 8. Verified Automated Test & Security Results

| Check                   | Command                                                   | Verified Result                                                                                                                       |
| ----------------------- | --------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Workspace Build         | `pnpm build`                                              | Passed (`9/9` buildable packages exited `0`; Web dist rebuilt cleanly after all source edits via `pnpm --filter @roomorah/web build`) |
| TypeScript Strict Check | `pnpm typecheck`                                          | Passed (`9/9` packages exited `0`)                                                                                                    |
| ESLint Check            | `pnpm lint`                                               | Passed (`0` errors across all packages; 2 pre-existing hook warnings)                                                                 |
| Prettier Format Check   | `pnpm format:check`                                       | Passed across all matched files                                                                                                       |
| Shared Packages Tests   | `pnpm --filter "./packages/*" test`                       | Passed (`api-client`: `15/15`, `validation`: `15/15`, `i18n`: `7/7`)                                                                  |
| Web Unit & UI Tests     | `pnpm --filter @roomorah/web test`                        | Passed (`19` test files, `50/50` tests including `phase18.test.tsx`)                                                                  |
| SEO Quality Suite       | `pnpm test:seo`                                           | Passed (`4/4` tests)                                                                                                                  |
| Expo Mobile Tests       | `pnpm --filter @roomorah/mobile test`                     | Passed (`21/21` tests including Phase 18 Subscription screen)                                                                         |
| Expo Config Check       | `pnpm --filter @roomorah/mobile validate:expo`            | Passed (`sdkVersion: 52.0.0`, `ios`/`android`/`web`)                                                                                  |
| Full Fastify API Suite  | `pnpm --filter @roomorah/api test`                        | Passed (`19` test files, `48/48` tests including `phase18.integration.test.ts` & `db.integration.test.ts`)                            |
| Playwright E2E Suite    | `pnpm test:e2e`                                           | Passed (`10/10` Chromium E2E tests including `e2e/phase18.subscriptions.spec.ts` desktop & 375px mobile)                              |
| DB Backup & Restore     | `pnpm db:backup:verify`                                   | Passed (`restoredTables: 115`, `restoredViews: 4`, `restoredPermissions: 127`)                                                        |
| Web Bundle Secret Scan  | PowerShell `Select-String` on `apps/web/dist/assets/*.js` | Passed (`0` matches for secrets)                                                                                                      |

---

## 9. Deployment Readiness Reference

See [SAAS_BILLING_DEPLOYMENT.md](../deployment/SAAS_BILLING_DEPLOYMENT.md) for production environment separation (`RAZORPAY_MODE=test` vs `live`), SQL migration execution order (`0080`–`0082`), and Razorpay webhook URL setup.
