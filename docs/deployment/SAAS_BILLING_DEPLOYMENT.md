# Roomorah SaaS Billing, Razorpay Subscriptions & Production Deployment Guide

## 1. Environment Separation (Development / Sandbox vs Live Production)

Roomorah separates payment gateway environments using backend-only environment variables (`apps/api/src/config/env.ts`). Never expose `RAZORPAY_KEY_SECRET`, `RAZORPAY_WEBHOOK_SECRET`, or `SUPABASE_SERVICE_ROLE_KEY` to `apps/web` or `apps/mobile`.

| Variable                  | Sandbox / Development                           | Live Production (Render API)                |
| ------------------------- | ----------------------------------------------- | ------------------------------------------- |
| `RAZORPAY_MODE`           | `test`                                          | `live`                                      |
| `RAZORPAY_KEY_ID`         | `rzp_test_...` (or local `TestRazorpayAdapter`) | `rzp_live_...`                              |
| `RAZORPAY_KEY_SECRET`     | Test secret in local `.env`                     | Live secret in Render Environment           |
| `RAZORPAY_WEBHOOK_SECRET` | Test webhook secret                             | Live webhook secret from Razorpay Dashboard |

---

## 2. Production SQL Database Rollout (Supabase PostgreSQL)

Apply Phase 18 SQL-first migrations in order against your target database before starting the updated backend:

1. `supabase/migrations/0080_subscription_plans_and_coupons.sql`
2. `supabase/migrations/0081_owner_subscriptions_invoices_and_transactions.sql`
3. `supabase/migrations/0082_subscription_seed_rbac_and_notifications.sql`

Verify:

- `115` public tables exist (`public.subscription_plans`, `public.promotional_coupons`, `public.owner_subscriptions`, `public.subscription_invoices`, `public.payment_transactions`, `public.subscription_usage`, `public.subscription_events`).
- `127` RBAC permissions exist including `subscriptions.view`, `subscriptions.manage`, and `subscriptions.admin`.
- Existing organizations receive default active **Free Plan** rows without blocking access.

---

## 3. Razorpay Webhook Deployment Setup

1. Open **Razorpay Dashboard -> Developers -> Webhooks -> Add New Webhook**.
2. Set Webhook URL to:
   `https://<your-render-api-domain>/api/v1/webhooks/razorpay/subscriptions`
3. Subscribe to events:
   - `payment.captured`
   - `order.paid`
   - `payment.failed`
4. Copy the webhook signing secret into Render `RAZORPAY_WEBHOOK_SECRET`.
5. Roomorah verifies raw-body HMAC-SHA256 (`x-razorpay-signature`) and deduplicates by both `x-razorpay-event-id` (`webhook_event_id` unique constraint) and `gateway_payment_id` before activating any subscription.

---

## 4. Monitoring, Backups & Automated Lifecycle Jobs

- **Lifecycle Scheduler**: `apps/api/src/services/billing-scheduler.ts` invokes `SubscriptionService.runScheduledSubscriptionTick()` hourly (`NODE_ENV !== 'test'`), emitting approaching-expiration reminders (`7d`, `3d`, `1d`), transitioning expired paid subscriptions cleanly into `grace_period` (`gracePeriodDays`), then into `expired` while preserving all owner PG data and GST invoice PDF exports.
- **Logical Snapshot Verification**: Run `pnpm db:backup:verify` to validate clean migration + data restore (`115` tables, `4` views, `127` permissions).
