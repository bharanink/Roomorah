# Roomorah Backend API & Environment Reference

## 1. API Design & Conventions

- **Base Prefix**: `/api/v1`
- **Documentation UI**: `GET /api/v1/docs` (Swagger UI)
- **OpenAPI Spec JSON**: `GET /api/v1/docs/json`
- **Request Tracing**: Every request accepts or generates an `X-Request-Id` header echoed in responses and included in `meta.requestId`.

### Standard Response Envelope

Success:

```json
{
  "success": true,
  "data": {},
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-12-11T15:00:00.000Z",
    "version": "0.1.0"
  }
}
```

Error:

```json
{
  "success": false,
  "error": {
    "code": "SERVICE_UNAVAILABLE",
    "message": "Human-readable safe error message"
  },
  "meta": {
    "requestId": "uuid",
    "timestamp": "2026-12-11T15:00:00.000Z",
    "version": "0.1.0"
  }
}
```

Internal exceptions never expose stack traces, credentials, or database connection details.

---

## 2. API Endpoints (`/api/v1`)

| Method   | Path                                                                  | Description                                                                                | Auth / Scope                  |
| -------- | --------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ | ----------------------------- |
| `GET`    | `/api/v1/health`                                                      | Liveness check                                                                             | Public                        |
| `GET`    | `/api/v1/ready`                                                       | Readiness check verifying live PostgreSQL connectivity (`SELECT 1`)                        | Public                        |
| `GET`    | `/api/v1/version`                                                     | Service version metadata                                                                   | Public                        |
| `POST`   | `/api/v1/contact`                                                     | Public PG operator contact inquiry                                                         | Public                        |
| `POST`   | `/api/v1/auth/register`                                               | Register user + first PG org + `BUSINESS_OWNER` role                                       | Public                        |
| `POST`   | `/api/v1/auth/login`                                                  | Sign in (Web HttpOnly cookies / Mobile tokens)                                             | Public                        |
| `POST`   | `/api/v1/auth/logout`                                                 | Revoke current refresh session                                                             | Cookie/Bearer + CSRF          |
| `POST`   | `/api/v1/auth/logout-all`                                             | Revoke all active user sessions                                                            | Authenticated + CSRF          |
| `POST`   | `/api/v1/auth/refresh`                                                | Rotate refresh token & issue new access token                                              | Refresh Token + CSRF          |
| `GET`    | `/api/v1/auth/me`                                                     | Active user profile, organizations, active workspace & permissions                         | Authenticated                 |
| `POST`   | `/api/v1/auth/forgot-password`                                        | Request single-use password reset token                                                    | Public                        |
| `POST`   | `/api/v1/auth/reset-password`                                         | Reset password & revoke all active sessions                                                | Public (Token)                |
| `POST`   | `/api/v1/auth/verify-email`                                           | Verify email with single-use token                                                         | Public (Token)                |
| `POST`   | `/api/v1/auth/resend-verification`                                    | Resend email verification token                                                            | Auth or Email + CSRF          |
| `POST`   | `/api/v1/organizations`                                               | Create a new PG organization                                                               | Authenticated + CSRF          |
| `GET`    | `/api/v1/organizations`                                               | List user's active organizations                                                           | Authenticated                 |
| `GET`    | `/api/v1/organizations/:organizationId`                               | Get active organization (`organization.view`)                                              | Active Tenant + RBAC          |
| `PATCH`  | `/api/v1/organizations/:organizationId`                               | Update active organization (`organization.update`)                                         | Active Tenant + RBAC + CSRF   |
| `POST`   | `/api/v1/organizations/:organizationId/switch`                        | Switch session active organization                                                         | Authenticated Member + CSRF   |
| `GET`    | `/api/v1/organizations/:organizationId/members`                       | List org members (`users.view`)                                                            | Active Tenant + RBAC          |
| `GET`    | `/api/v1/organizations/:organizationId/members/me`                    | Get active role & permissions                                                              | Active Tenant                 |
| `GET`    | `/api/v1/organizations/:organizationId/roles`                         | List available org roles                                                                   | Active Tenant + RBAC          |
| `GET`    | `/api/v1/organizations/:organizationId/permissions`                   | List platform permissions                                                                  | Active Tenant + RBAC          |
| `PATCH`  | `/api/v1/organizations/:organizationId/members/:membershipId/role`    | Update member role (`users.manage`, audited)                                               | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/business-profile`                                            | Get active organization business profile (`business_profile.view`)                         | Active Tenant + RBAC          |
| `POST`   | `/api/v1/business-profile`                                            | Create business profile (`business_profile.manage`, audited)                               | Active Tenant + RBAC + CSRF   |
| `PATCH`  | `/api/v1/business-profile`                                            | Update business profile (`business_profile.manage`, audited)                               | Active Tenant + RBAC + CSRF   |
| `POST`   | `/api/v1/business-profile/logo`                                       | Upload/replace logo (`PNG`/`JPEG`/`WebP` <= 2 MB, magic bytes)                             | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/business-profile/logo`                                       | Stream private organization logo (`business_profile.view`)                                 | Active Tenant + RBAC          |
| `DELETE` | `/api/v1/business-profile/logo`                                       | Delete business logo (`business_profile.manage`, audited)                                  | Active Tenant + RBAC + CSRF   |
| `POST`   | `/api/v1/properties`                                                  | Register PG property (`properties.create`, audited)                                        | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/properties`                                                  | List/search/filter org PG properties (`properties.view`)                                   | Active Tenant + RBAC          |
| `GET`    | `/api/v1/properties/:propertyId`                                      | View PG property details (`properties.view`)                                               | Active Tenant + RBAC          |
| `PATCH`  | `/api/v1/properties/:propertyId`                                      | Update PG property (`properties.update`, audited)                                          | Active Tenant + RBAC + CSRF   |
| `PATCH`  | `/api/v1/properties/:propertyId/status`                               | Change property status (`properties.deactivate`, audited)                                  | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/properties/:propertyId/settings`                             | Get property operational settings (`property_settings.view`)                               | Active Tenant + RBAC          |
| `PUT`    | `/api/v1/properties/:propertyId/settings`                             | Save property operational settings (`property_settings.manage`)                            | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/organization-preferences`                                    | Get INR financial defaults (`organization_preferences.view`)                               | Active Tenant + RBAC          |
| `PUT`    | `/api/v1/organization-preferences`                                    | Save INR financial defaults (`organization_preferences.manage`)                            | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/onboarding`                                                  | Get 6-step onboarding progress & summary (`onboarding.view`)                               | Active Tenant + RBAC          |
| `PUT`    | `/api/v1/onboarding/progress`                                         | Persist onboarding step progress (`onboarding.manage`)                                     | Active Tenant + RBAC + CSRF   |
| `POST`   | `/api/v1/onboarding/complete`                                         | Validate & complete onboarding (`onboarding.manage`, audited)                              | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/dashboard/overview`                                          | Owner dashboard KPIs, distribution, financials, activity & alerts                          | `owner_dashboard.view`        |
| `GET`    | `/api/v1/dashboard/kpis`                                              | Property KPIs & future-phase metric readiness                                              | `owner_dashboard.view`        |
| `GET`    | `/api/v1/dashboard/properties`                                        | Filterable, searchable, sortable, paginated PG properties overview                         | `owner_dashboard.view`        |
| `GET`    | `/api/v1/dashboard/activity`                                          | Paginated & sanitized audited activity log                                                 | `owner_dashboard.view`        |
| `GET`    | `/api/v1/dashboard/notifications`                                     | Active organization/user alerts and unread counts                                          | `owner_dashboard.view`        |
| `PATCH`  | `/api/v1/dashboard/notifications/:notificationId/read`                | Mark single notification read in PostgreSQL                                                | `owner_dashboard.view`+CSRF   |
| `POST`   | `/api/v1/dashboard/notifications/read-all`                            | Mark all active notifications read                                                         | `owner_dashboard.view`+CSRF   |
| `GET`    | `/api/v1/dashboard/analytics`                                         | Property distribution, comparison & future analytics placeholders                          | `owner_dashboard.view`        |
| `GET`    | `/api/v1/dashboard/analytics/property-distribution`                   | Breakdown by status, accommodation category, city & type                                   | `owner_dashboard.view`        |
| `GET`    | `/api/v1/dashboard/analytics/financial`                               | Rent analytics readiness (redacted if missing financial view perm)                         | Financial View RBAC           |
| `GET`    | `/api/v1/dashboard/analytics/occupancy`                               | Live occupancy inventory summary endpoint                                                  | `rooms.view`/`occupancy.view` |
| `PUT`    | `/api/v1/dashboard/preferences`                                       | Save persistent selected property filter and default date period                           | `owner_dashboard.view`+CSRF   |
| `GET`    | `/api/v1/buildings`                                                   | List PG buildings (optional `propertyId` filter)                                           | `buildings.view`/`rooms.view` |
| `POST`   | `/api/v1/buildings`                                                   | Create building under property (`buildings.manage`, audited)                               | Active Tenant + RBAC + CSRF   |
| `PATCH`  | `/api/v1/buildings/:buildingId`                                       | Update or archive building (`buildings.manage`, audited)                                   | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/floors`                                                      | List floors (`propertyId`/`buildingId` filters)                                            | `buildings.view`/`rooms.view` |
| `POST`   | `/api/v1/floors`                                                      | Create floor in building (`buildings.manage`, audited)                                     | Active Tenant + RBAC + CSRF   |
| `PATCH`  | `/api/v1/floors/:floorId`                                             | Update or archive floor (`buildings.manage`, audited)                                      | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/rooms`                                                       | Search, filter, sort & paginate PG rooms (`rooms.view`)                                    | Active Tenant + RBAC          |
| `POST`   | `/api/v1/rooms`                                                       | Create room + optional initial beds (`rooms.create`, audited)                              | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/rooms/:roomId`                                               | Room details with beds & pricing history (`rooms.view`)                                    | Active Tenant + RBAC          |
| `PATCH`  | `/api/v1/rooms/:roomId`                                               | Update room details/capacity/pricing (`rooms.update`+`pricing.manage`)                     | Active Tenant + RBAC + CSRF   |
| `PATCH`  | `/api/v1/rooms/:roomId/status`                                        | Update room status or archive (`rooms.update`/`rooms.archive`)                             | Active Tenant + RBAC + CSRF   |
| `POST`   | `/api/v1/rooms/:roomId/images`                                        | Upload private room photo PNG/JPEG/WebP <= 2MB (`rooms.update`)                            | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/rooms/:roomId/images/:imageId`                               | Stream private room photo (`rooms.view`)                                                   | Active Tenant + RBAC          |
| `DELETE` | `/api/v1/rooms/:roomId/images/:imageId`                               | Delete private room photo (`rooms.update`)                                                 | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/beds`                                                        | List/filter/paginate individual beds (`rooms.view`)                                        | Active Tenant + RBAC          |
| `POST`   | `/api/v1/beds`                                                        | Add bed enforcing max capacity (`beds.manage`, audited)                                    | Active Tenant + RBAC + CSRF   |
| `PATCH`  | `/api/v1/beds/:bedId`                                                 | Update bed details or rent (`beds.manage`+`pricing.manage`)                                | Active Tenant + RBAC + CSRF   |
| `PATCH`  | `/api/v1/beds/:bedId/status`                                          | Atomic row-locked bed status update (`beds.manage`, audited)                               | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/occupancy/summary`                                           | Live calculated room & bed availability summary (`occupancy.view`)                         | Active Tenant + RBAC          |
| `GET`    | `/api/v1/pricing/defaults`                                            | List room-type pricing defaults (`rooms.view`/`pricing.manage`)                            | Active Tenant + RBAC          |
| `PUT`    | `/api/v1/pricing/defaults`                                            | Upsert room-type pricing default + optional bulk apply (`pricing.manage`)                  | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/pricing/history`                                             | Paginated immutable pricing audit history (`rooms.view`/`pricing.manage`)                  | Active Tenant + RBAC          |
| `GET`    | `/api/v1/tenants/summary`                                             | Live tenant counts & document verification summary (`tenants.view`)                        | Active Tenant + RBAC          |
| `GET`    | `/api/v1/tenants/export`                                              | Export filtered tenant directory as CSV or PDF (`tenants.export`)                          | Active Tenant + RBAC          |
| `GET`    | `/api/v1/tenants`                                                     | Search, filter, sort & paginate tenant directory (`tenants.view`)                          | Active Tenant + RBAC          |
| `POST`   | `/api/v1/tenants`                                                     | Register tenant, emergency contacts & guardians (`tenants.create`)                         | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/tenants/:id`                                                 | Detailed tenant profile, contacts, docs, notes & history (`tenants.view`)                  | Active Tenant + RBAC          |
| `PATCH`  | `/api/v1/tenants/:id`                                                 | Update tenant personal details, contacts & guardians (`tenants.update`)                    | Active Tenant + RBAC + CSRF   |
| `PATCH`  | `/api/v1/tenants/:id/status`                                          | Update tenant status / blacklist with reason (`tenants.status.update`)                     | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/tenants/:id/history`                                         | Status transitions, document events, stay history & timeline                               | Active Tenant + RBAC          |
| `POST`   | `/api/v1/tenants/:id/photo`                                           | Upload private tenant profile photo (`tenants.update`)                                     | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/tenants/:id/photo`                                           | Stream private tenant profile photo (`tenants.view`)                                       | Active Tenant + RBAC          |
| `DELETE` | `/api/v1/tenants/:id/photo`                                           | Remove tenant profile photo (`tenants.update`)                                             | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/tenants/:id/documents`                                       | List tenant identity/verification documents (`tenants.documents.view`)                     | Active Tenant + RBAC          |
| `POST`   | `/api/v1/tenants/:id/documents`                                       | Upload private document PDF/PNG/JPEG/WebP <= 5MB (`tenants.documents.manage`)              | Active Tenant + RBAC + CSRF   |
| `POST`   | `/api/v1/tenants/:id/documents/:documentId/replace`                   | Replace document and archive previous version (`tenants.documents.manage`)                 | Active Tenant + RBAC + CSRF   |
| `PATCH`  | `/api/v1/tenants/:id/documents/:documentId/verify`                    | Verify or reject uploaded document (`tenants.documents.manage`)                            | Active Tenant + RBAC + CSRF   |
| `POST`   | `/api/v1/tenants/:id/documents/:documentId/signed-url`                | Issue short-lived HMAC-signed download URL (`tenants.documents.view`)                      | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/tenants/:id/documents/:documentId/download`                  | Download private document via signed token or authenticated session                        | Signed Token OR RBAC          |
| `DELETE` | `/api/v1/tenants/:id/documents/:documentId`                           | Archive tenant document while preserving history (`tenants.documents.manage`)              | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/tenants/:id/notes`                                           | List private internal staff notes (`tenants.view`/`tenants.notes.manage`)                  | Active Tenant + RBAC          |
| `POST`   | `/api/v1/tenants/:id/notes`                                           | Create private staff note (`tenants.notes.manage`)                                         | Active Tenant + RBAC + CSRF   |
| `PATCH`  | `/api/v1/tenants/:id/notes/:noteId`                                   | Edit private staff note (`tenants.notes.manage`)                                           | Active Tenant + RBAC + CSRF   |
| `DELETE` | `/api/v1/tenants/:id/notes/:noteId`                                   | Delete private staff note (`tenants.notes.manage`)                                         | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/tenants/summary`                                             | Live tenant counts & document verification summary (`tenants.view`)                        | Active Tenant + RBAC          |
| `GET`    | `/api/v1/tenants/export`                                              | Export filtered tenant directory as CSV or PDF (`tenants.export`)                          | Active Tenant + RBAC          |
| `GET`    | `/api/v1/tenants`                                                     | Search, filter, sort & paginate tenant directory (`tenants.view`)                          | Active Tenant + RBAC          |
| `POST`   | `/api/v1/tenants`                                                     | Register tenant, emergency contacts & guardians (`tenants.create`)                         | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/tenants/:id`                                                 | Detailed tenant profile, contacts, docs, notes & history (`tenants.view`)                  | Active Tenant + RBAC          |
| `PATCH`  | `/api/v1/tenants/:id`                                                 | Update tenant personal details, contacts & guardians (`tenants.update`)                    | Active Tenant + RBAC + CSRF   |
| `PATCH`  | `/api/v1/tenants/:id/status`                                          | Update tenant status / blacklist with reason (`tenants.status.update`)                     | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/tenants/:id/history`                                         | Status transitions, document events, stay history & timeline                               | Active Tenant + RBAC          |
| `POST`   | `/api/v1/tenants/:id/photo`                                           | Upload private tenant profile photo (`tenants.update`)                                     | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/tenants/:id/photo`                                           | Stream private tenant profile photo (`tenants.view`)                                       | Active Tenant + RBAC          |
| `DELETE` | `/api/v1/tenants/:id/photo`                                           | Remove tenant profile photo (`tenants.update`)                                             | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/tenants/:id/documents`                                       | List tenant identity/verification documents (`tenants.documents.view`)                     | Active Tenant + RBAC          |
| `POST`   | `/api/v1/tenants/:id/documents`                                       | Upload private document PDF/PNG/JPEG/WebP <= 5MB (`tenants.documents.manage`)              | Active Tenant + RBAC + CSRF   |
| `POST`   | `/api/v1/tenants/:id/documents/:documentId/replace`                   | Replace document and archive previous version (`tenants.documents.manage`)                 | Active Tenant + RBAC + CSRF   |
| `PATCH`  | `/api/v1/tenants/:id/documents/:documentId/verify`                    | Verify or reject uploaded document (`tenants.documents.manage`)                            | Active Tenant + RBAC + CSRF   |
| `POST`   | `/api/v1/tenants/:id/documents/:documentId/signed-url`                | Issue short-lived HMAC-signed download URL (`tenants.documents.view`)                      | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/tenants/:id/documents/:documentId/download`                  | Download private document via signed token or authenticated session                        | Signed Token OR RBAC          |
| `DELETE` | `/api/v1/tenants/:id/documents/:documentId`                           | Archive tenant document while preserving history (`tenants.documents.manage`)              | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/tenants/:id/notes`                                           | List private internal staff notes (`tenants.view`/`tenants.notes.manage`)                  | Active Tenant + RBAC          |
| `POST`   | `/api/v1/tenants/:id/notes`                                           | Create private staff note (`tenants.notes.manage`)                                         | Active Tenant + RBAC + CSRF   |
| `PATCH`  | `/api/v1/tenants/:id/notes/:noteId`                                   | Edit private staff note (`tenants.notes.manage`)                                           | Active Tenant + RBAC + CSRF   |
| `DELETE` | `/api/v1/tenants/:id/notes/:noteId`                                   | Delete private staff note (`tenants.notes.manage`)                                         | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/allocations`                                                 | List bed allocations with filters, pagination & summary (`allocations.view`)               | Active Tenant + RBAC          |
| `POST`   | `/api/v1/allocations`                                                 | Allocate available bed to active tenant (`allocations.create`)                             | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/allocations/:allocationId`                                   | Full allocation detail, inspections, transfers & history (`allocations.view`)              | Active Tenant + RBAC          |
| `PATCH`  | `/api/v1/allocations/:allocationId`                                   | Update allocation dates, agreed rent or notes (`allocations.update`)                       | Active Tenant + RBAC + CSRF   |
| `POST`   | `/api/v1/allocations/:allocationId/cancel`                            | Cancel reserved/confirmed allocation (`allocations.cancel`)                                | Active Tenant + RBAC + CSRF   |
| `POST`   | `/api/v1/allocations/:allocationId/check-in`                          | Complete check-in checklist and occupy bed (`allocations.checkin`)                         | Active Tenant + RBAC + CSRF   |
| `POST`   | `/api/v1/allocations/:allocationId/check-out`                         | Complete check-out handover and free/maintain bed (`allocations.checkout`)                 | Active Tenant + RBAC + CSRF   |
| `POST`   | `/api/v1/allocations/:allocationId/transfer`                          | Transfer checked-in tenant across rooms/properties (`allocations.transfer`)                | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/reservations`                                                | List future reservations with auto-expiry (`allocations.view` / `reservations.manage`)     | Active Tenant + RBAC          |
| `POST`   | `/api/v1/reservations`                                                | Reserve bed without payment transactions (`reservations.manage`)                           | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/reservations/:reservationId`                                 | Get bed reservation details (`allocations.view` / `reservations.manage`)                   | Active Tenant + RBAC          |
| `PATCH`  | `/api/v1/reservations/:reservationId`                                 | Confirm or update reservation (`reservations.manage`)                                      | Active Tenant + RBAC + CSRF   |
| `POST`   | `/api/v1/reservations/:reservationId/cancel`                          | Cancel reservation with reason (`reservations.manage` / `allocations.cancel`)              | Active Tenant + RBAC + CSRF   |
| `POST`   | `/api/v1/reservations/:reservationId/convert`                         | Convert reservation to confirmed allocation (`reservations.manage` + `allocations.create`) | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/availability`                                                | Live bed slots, upcoming check-ins/outs & movement metrics                                 | Active Tenant + RBAC          |
| `GET`    | `/api/v1/availability/calendar`                                       | Daily/weekly/monthly bed availability grid                                                 | Active Tenant + RBAC          |
| `GET`    | `/api/v1/tenants/:tenantId/allocations`                               | Current allocation, stays, reservations & transfers for tenant                             | Active Tenant + RBAC          |
| `GET`    | `/api/v1/properties/:propertyId/occupancy`                            | Property-scoped occupancy summary and bed availability                                     | Active Tenant + RBAC          |
| `GET`    | `/api/v1/rent/settings`                                               | Fetch hierarchical rent config, effective setting & revision log                           | Active Tenant + RBAC          |
| `PUT`    | `/api/v1/rent/settings`                                               | Upsert org/property/room/bed/allocation rent config (`billing.settings.manage`)            | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/billing/cycles` / `PUT /api/v1/billing/cycles`               | List or save calendar/fixed-date/custom billing cycle schedules                            | Active Tenant + RBAC + CSRF   |
| `POST`   | `/api/v1/billing/generate` & `/api/v1/billing/generate/bulk`          | Generate idempotent single or bulk rent invoices with proration & charges                  | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/billing/jobs` / `POST /api/v1/billing/jobs/:id/retry`        | Inspect batch billing generation logs and retry safely                                     | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/billing/invoices` & `/api/v1/billing/invoices/:id`           | List/filter invoices or load full invoice details, items & ledger                          | Active Tenant + RBAC          |
| `GET`    | `/api/v1/billing/invoices/:id/pdf`                                    | Download `%PDF-1.4` invoice document                                                       | Active Tenant + RBAC          |
| `POST`   | `/api/v1/billing/invoices/:id/issue` / `cancel` / `adjust`            | Issue draft invoice, cancel/void with reason, or apply credit/debit adjustment             | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/billing/charges` / `POST` / `PATCH` / `DELETE`               | Manage additional one-time/recurring charges and categories                                | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/utilities/meters` / `readings` / `charges` & `POST`          | Register meters, record monotonic readings, and split utility charges                      | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/billing/discounts` / `POST /api/v1/billing/discounts`        | Manage approved discounts bounded by organization caps                                     | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/billing/late-fees` / `policies` / `POST` / `:id/waive`       | Configure late fee policies, evaluate overdue invoices, and waive late fees                | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/tenants/:id/ledger`                                          | Reconciled tenant billing ledger, invoices, adjustments & late fees                        | Active Tenant + RBAC          |
| `GET`    | `/api/v1/billing/reports/summary` & `/api/v1/billing/reports/monthly` | Live billed, outstanding, overdue, property revenue & category reports                     | Active Tenant + RBAC          |
| `GET`    | `/api/v1/allocations`                                                 | List bed allocations with filters, pagination & summary (`allocations.view`)               | Active Tenant + RBAC          |
| `POST`   | `/api/v1/allocations`                                                 | Allocate available bed to active tenant (`allocations.create`)                             | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/allocations/:allocationId`                                   | Full allocation detail, inspections, transfers & history (`allocations.view`)              | Active Tenant + RBAC          |
| `PATCH`  | `/api/v1/allocations/:allocationId`                                   | Update allocation dates, agreed rent or notes (`allocations.update`)                       | Active Tenant + RBAC + CSRF   |
| `POST`   | `/api/v1/allocations/:allocationId/cancel`                            | Cancel reserved/confirmed allocation (`allocations.cancel`)                                | Active Tenant + RBAC + CSRF   |
| `POST`   | `/api/v1/allocations/:allocationId/check-in`                          | Complete check-in checklist and occupy bed (`allocations.checkin`)                         | Active Tenant + RBAC + CSRF   |
| `POST`   | `/api/v1/allocations/:allocationId/check-out`                         | Complete check-out handover and free/maintain bed (`allocations.checkout`)                 | Active Tenant + RBAC + CSRF   |
| `POST`   | `/api/v1/allocations/:allocationId/transfer`                          | Transfer checked-in tenant across rooms/properties (`allocations.transfer`)                | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/reservations`                                                | List future reservations with auto-expiry (`allocations.view` / `reservations.manage`)     | Active Tenant + RBAC          |
| `POST`   | `/api/v1/reservations`                                                | Reserve bed without payment transactions (`reservations.manage`)                           | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/reservations/:reservationId`                                 | Get bed reservation details (`allocations.view` / `reservations.manage`)                   | Active Tenant + RBAC          |
| `PATCH`  | `/api/v1/reservations/:reservationId`                                 | Confirm or update reservation (`reservations.manage`)                                      | Active Tenant + RBAC + CSRF   |
| `POST`   | `/api/v1/reservations/:reservationId/cancel`                          | Cancel reservation with reason (`reservations.manage` / `allocations.cancel`)              | Active Tenant + RBAC + CSRF   |
| `POST`   | `/api/v1/reservations/:reservationId/convert`                         | Convert reservation to confirmed allocation (`reservations.manage` + `allocations.create`) | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/availability`                                                | Live bed slots, upcoming check-ins/outs & movement metrics                                 | Active Tenant + RBAC          |
| `GET`    | `/api/v1/availability/calendar`                                       | Daily/weekly/monthly bed availability grid                                                 | Active Tenant + RBAC          |
| `GET`    | `/api/v1/tenants/:tenantId/allocations`                               | Current allocation, stays, reservations & transfers for tenant                             | Active Tenant + RBAC          |
| `GET`    | `/api/v1/properties/:propertyId/occupancy`                            | Property-scoped occupancy summary and bed availability                                     | Active Tenant + RBAC          |
| `GET`    | `/api/v1/rent/settings`                                               | Fetch hierarchical rent config, effective setting & revision log                           | Active Tenant + RBAC          |
| `PUT`    | `/api/v1/rent/settings`                                               | Upsert org/property/room/bed/allocation rent config (`billing.settings.manage`)            | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/billing/cycles` / `PUT /api/v1/billing/cycles`               | List or save calendar/fixed-date/custom billing cycle schedules                            | Active Tenant + RBAC + CSRF   |
| `POST`   | `/api/v1/billing/generate` & `/api/v1/billing/generate/bulk`          | Generate idempotent single or bulk rent invoices with proration & charges                  | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/billing/jobs` / `POST /api/v1/billing/jobs/:id/retry`        | Inspect batch billing generation logs and retry safely                                     | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/billing/invoices` & `/api/v1/billing/invoices/:id`           | List/filter invoices or load full invoice details, items & ledger                          | Active Tenant + RBAC          |
| `GET`    | `/api/v1/billing/invoices/:id/pdf`                                    | Download `%PDF-1.4` invoice document                                                       | Active Tenant + RBAC          |
| `POST`   | `/api/v1/billing/invoices/:id/issue` / `cancel` / `adjust`            | Issue draft invoice, cancel/void with reason, or apply credit/debit adjustment             | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/billing/charges` / `POST` / `PATCH` / `DELETE`               | Manage additional one-time/recurring charges and categories                                | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/utilities/meters` / `readings` / `charges` & `POST`          | Register meters, record monotonic readings, and split utility charges                      | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/billing/discounts` / `POST /api/v1/billing/discounts`        | Manage approved discounts bounded by organization caps                                     | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/billing/late-fees` / `policies` / `POST` / `:id/waive`       | Configure late fee policies, evaluate overdue invoices, and waive late fees                | Active Tenant + RBAC + CSRF   |
| `GET`    | `/api/v1/tenants/:id/ledger`                                          | Reconciled tenant billing ledger, invoices, adjustments & late fees                        | Active Tenant + RBAC          |
| `GET`    | `/api/v1/billing/reports/summary` & `/api/v1/billing/reports/monthly` | Live billed, outstanding, overdue, property revenue & category reports                     | Active Tenant + RBAC          |

---

## 3. Environment Variable Reference

| Variable                               | Required     | Default                                       | Description                                                                          |
| -------------------------------------- | ------------ | --------------------------------------------- | ------------------------------------------------------------------------------------ |
| `NODE_ENV`                             | No           | `development`                                 | `development` \| `test` \| `production`                                              |
| `API_HOST`                             | No           | `0.0.0.0`                                     | Fastify bind host                                                                    |
| `API_PORT`                             | No           | `4000`                                        | Fastify TCP port (`1`-`65535`)                                                       |
| `API_VERSION`                          | No           | `0.1.0`                                       | Version returned in API metadata                                                     |
| `LOG_LEVEL`                            | No           | `info`                                        | Pino log level (`fatal`..`silent`)                                                   |
| `CORS_ORIGIN`                          | No           | `http://localhost:5173,http://localhost:8081` | Comma-separated allowed origins                                                      |
| `DATABASE_URL`                         | **Yes**      | —                                             | Runtime PostgreSQL connection URI (Supabase Session Pooler with `?sslmode=require`)  |
| `DIRECT_URL`                           | No           | —                                             | Direct/migration PostgreSQL connection URI used by SQL migrations & Prisma           |
| `SUPABASE_URL`                         | No           | `https://fnaxjakgdhfwljqylppd.supabase.co`    | Supabase project URL reference                                                       |
| `DB_APP_ROLE`                          | No           | —                                             | Optional non-owner role (`roomorah_app`) activated via `SET LOCAL ROLE`              |
| `JWT_ACCESS_SECRET`                    | Prod **Yes** | Dev fallback                                  | 32+ char HS256 signing secret for short-lived access tokens                          |
| `ACCESS_TOKEN_TTL_SECONDS`             | No           | `900`                                         | Access token lifetime in seconds                                                     |
| `REFRESH_TOKEN_TTL_DAYS`               | No           | `30`                                          | Refresh session lifetime in days                                                     |
| `COOKIE_SECURE`                        | No           | `NODE_ENV=production`                         | Whether auth cookies require HTTPS                                                   |
| `COOKIE_SAME_SITE`                     | No           | `lax`                                         | `lax` \| `strict` \| `none`                                                          |
| `EMAIL_PROVIDER`                       | No           | `local`                                       | `local` \| `smtp` \| `none`                                                          |
| `EMAIL_FROM`                           | No           | `Roomorah <no-reply@roomorah.in>`             | Sender header for verification/reset emails                                          |
| `SMTP_HOST` / `PORT` / `USER` / `PASS` | Cond.        | —                                             | SMTP credentials when `EMAIL_PROVIDER=smtp`                                          |
| `APP_PUBLIC_URL`                       | No           | `http://localhost:5173`                       | Base web URL used inside verification/reset links                                    |
| `STORAGE_PROVIDER`                     | No           | `local`                                       | `local` \| `memory` \| `supabase` private storage adapter                            |
| `SUPABASE_STORAGE_BUCKET`              | No           | `roomorah-business-logos`                     | Private Supabase Storage bucket for business logos                                   |
| `SUPABASE_SERVICE_ROLE_KEY`            | Cond.        | —                                             | Server-only Supabase key for `STORAGE_PROVIDER=supabase` uploads (never client-side) |
| `VITE_API_BASE_URL`                    | No           | `http://localhost:4000`                       | API base URL used by Vite web app                                                    |
| `VITE_SITE_URL`                        | No           | `https://roomorah.in`                         | Canonical site URL for SEO metadata                                                  |
| `EXPO_PUBLIC_API_BASE_URL`             | No           | `http://localhost:4000`                       | API base URL used by Expo mobile app                                                 |

Invalid environment configurations throw `EnvValidationError` and terminate startup safely.

## Phase 9 Payment, Receipt, Refund, Reconciliation & Reminder Endpoints (`/api/v1`)

- `POST /api/v1/payments`, `GET /api/v1/payments`, `GET /api/v1/payments/:id`, `POST /api/v1/payments/:id/reverse`
- `POST /api/v1/payments/:id/proof`, `GET /api/v1/payments/:id/proof`
- `POST /api/v1/payments/razorpay/order`, `POST /api/v1/payments/razorpay/verify`
- `POST /api/v1/webhooks/razorpay` (encapsulated raw-body `Buffer` parser with mandatory `x-razorpay-signature` HMAC-SHA256 verification and `provider_event_id` idempotency)
- `GET /api/v1/payments/:id/receipt`, `GET /api/v1/payments/:id/receipt/pdf`, `GET /api/v1/receipts`, `GET /api/v1/receipts/:id`, `GET /api/v1/receipts/:id/pdf`
- `POST /api/v1/payments/:id/refunds`, `GET /api/v1/refunds`, `GET /api/v1/refunds/:id`
- `GET /api/v1/payments/reconciliation`, `POST /api/v1/payments/reconciliation`, `GET /api/v1/payments/unmatched`
- `GET /api/v1/tenants/:id/payment-ledger`, `GET /api/v1/payments/reports/summary`, `GET /api/v1/payments/reports/collections`
- `GET /api/v1/payment-reminders`, `POST /api/v1/payment-reminders`, `POST /api/v1/payment-reminders/dispatch`, `GET /api/v1/payment-reminders/history`

## Phase 10 Expenses, Vendors, Recurring Jobs, Maintenance, Salaries & Accounting Endpoints (`/api/v1`)

- `GET|POST /api/v1/expense-categories`, `PATCH /api/v1/expense-categories/:id`
- `GET|POST /api/v1/vendors`, `GET /api/v1/vendors/export`, `GET|PATCH /api/v1/vendors/:id`, `GET /api/v1/vendors/:id/expenses`
- `GET|PUT /api/v1/expenses/approval-rules`
- `GET /api/v1/expenses/export` (`csv` / `pdf`), `GET|POST /api/v1/expenses`, `GET|PATCH|DELETE /api/v1/expenses/:id`
- `POST /api/v1/expenses/:id/approve`, `POST /api/v1/expenses/:id/reject`, `POST /api/v1/expenses/:id/mark-paid`, `POST /api/v1/expenses/:id/archive`
- `POST /api/v1/expenses/:id/attachments`, `POST /api/v1/expenses/:id/attachments/:attachmentId/signed-url`, `GET /api/v1/expenses/:id/attachments/:attachmentId/download`
- `GET|POST /api/v1/recurring-expenses`, `PATCH /api/v1/recurring-expenses/:id`, `POST /api/v1/recurring-expenses/run`
- `GET|POST /api/v1/maintenance`, `PATCH /api/v1/maintenance/:id`
- `GET|POST /api/v1/salary-expenses` (restricted to `BUSINESS_OWNER`, `SUPER_ADMIN`, `ACCOUNTANT`)
- `GET|POST /api/v1/accounting/other-income`, `GET|PUT /api/v1/accounting/cash-flow/account`
- `GET /api/v1/accounting/reports/summary`, `/profit-loss`, `/cash-flow`, `/property`, `/expenses`, `/export/pdf`, `GET /api/v1/accounting/jobs/logs`

## Phase 11 Staff, Attendance, Shifts, Leave, Payroll, Payments & Documents Endpoints (`/api/v1`)

- `GET /api/v1/staff/dashboard` (property-scoped KPI summary, also embedded as `staffSummary` on `GET /api/v1/dashboard/overview`)
- `GET|POST /api/v1/staff/roles`, `PATCH /api/v1/staff/roles/:id` (system + custom staff designations)
- `GET|POST /api/v1/staff`, `GET|PATCH /api/v1/staff/:id`, `PATCH /api/v1/staff/:id/status`, `POST|GET /api/v1/staff/:id/photo` (private photo upload & retrieval with `Cache-Control: private, no-store`)
- `GET|POST /api/v1/staff/attendance` (daily attendance marking with duplicate date prevention & summary reports)
- `GET|POST /api/v1/staff/shifts`, `PATCH /api/v1/staff/shifts/:id`, `POST /api/v1/staff/shifts/assignments`
- `GET|POST /api/v1/staff/leaves`, `POST /api/v1/staff/leaves/:id/review` (atomic balance deduction on approval)
- `GET|PUT /api/v1/staff/salary-structures` (upserts active structure & appends immutable `staff_salary_revisions`)
- `GET /api/v1/staff/payroll`, `POST /api/v1/staff/payroll/generate`, `POST /api/v1/staff/payroll/:id/approve`, `GET /api/v1/staff/payroll/:id/slip` (`%PDF-1.4` salary slip)
- `GET /api/v1/staff/salary-payments`, `POST /api/v1/staff/payroll/:id/payments` (row-locked `FOR UPDATE` settlement + optional Phase 10 `expenses` cash-flow sync)
- `POST /api/v1/staff/:id/documents`, `POST /api/v1/staff/:id/documents/:documentId/signed-url`, `GET /api/v1/staff/:id/documents/:documentId/download`, `GET /api/v1/staff/:id/documents/:documentId`, `POST /api/v1/staff/:id/documents/:documentId/archive`
- `POST /api/v1/staff/:id/notes` (performance/commendation/warning notes & activity timeline logging)

## Phase 12 Reports, Analytics & Business Intelligence Endpoints (`/api/v1`)

- `GET /api/v1/reports/overview` (Business Overview KPIs across properties, rooms, beds, occupancy %, active tenants, collected vs accrued income, pending rent, approved/paid expenses, net operating profit & net cash balance; supports `preset=today|this_week|this_month|last_month|this_year|custom`, `fromDate`, `toDate`, `propertyId`)
- `GET /api/v1/reports/revenue` (Revenue Analytics with `granularity=daily|weekly|monthly|annual`, equal-span previous-period comparison, property share & payment-method breakdowns)
- `GET /api/v1/reports/payments` (Payment Analytics: collected, pending, overdue, partial, advance credits, refunds deducted, collection %, status breakdown, property breakdown & paginated `tenantReports`)
- `GET /api/v1/reports/occupancy` (Occupancy Analytics: available/occupied/vacant/reserved/maintenance/inactive beds, occupancy %, property breakdown, paginated room breakdown & historical monthly check-in/out occupancy trends)
- `GET /api/v1/reports/expenses` (Expense Analytics: approved/paid/payable totals grouped by electricity, water, maintenance, food, staff & other categories, plus category, property & monthly trends)
- `GET /api/v1/reports/financial` (Financial Reports: separates cash collections from accrual billed income, computes Net Operating Income & Cash Operating Surplus, property profitability, monthly summaries & paginated `outstandingRentItems`)
- `GET /api/v1/reports/tenants` (Tenant BI Reports: active/inactive/pending counts, new registrations, check-in/out counts & history feed, property distribution & paginated tenant rows with financial balance redaction when caller lacks financial permission)
- `GET /api/v1/reports/staff` (Staff BI Reports: headcount, attendance & monthly trends, leave summaries, property distribution & RBAC-gated payroll/salary payment totals)
- `GET /api/v1/reports/export` (Branded PDF `%PDF-1.4`, OOXML Excel `.xlsx`, and formula-safe `.csv` export across any report section with `REPORT_EXPORTED` audit log)
