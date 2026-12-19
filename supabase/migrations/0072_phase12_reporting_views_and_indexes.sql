-- =============================================================================
-- Migration: 0072_phase12_reporting_views_and_indexes.sql
-- Purpose:   Create security_invoker reporting SQL views and composite
--            reporting indexes over existing Phase 3-11 tables without creating
--            duplicate business data tables. Respects Supabase/PostgreSQL RLS.
-- Rollback:  DROP VIEW IF EXISTS public.v_report_staff_property_summary;
--            DROP VIEW IF EXISTS public.v_report_tenant_financial_status;
--            DROP VIEW IF EXISTS public.v_report_property_financial_monthly;
--            DROP VIEW IF EXISTS public.v_report_property_inventory_summary;
-- =============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- Composite indexes tailored for Phase 12 date-range, property & status BI
-- ---------------------------------------------------------------------------

CREATE INDEX IF NOT EXISTS idx_inv_org_prop_date_status
  ON public.invoices (organization_id, property_id, invoice_date DESC, status);

CREATE INDEX IF NOT EXISTS idx_pay_org_prop_date_status_method
  ON public.payments (organization_id, property_id, payment_date DESC, status, payment_method);

CREATE INDEX IF NOT EXISTS idx_pref_org_date_status
  ON public.payment_refunds (organization_id, refund_date DESC, status);

CREATE INDEX IF NOT EXISTS idx_exp_org_prop_date_status_type
  ON public.expenses (organization_id, property_id, expense_date DESC, status, expense_type);

CREATE INDEX IF NOT EXISTS idx_oir_org_prop_date_status
  ON public.other_income_records (organization_id, property_id, received_date DESC, status);

CREATE INDEX IF NOT EXISTS idx_tenants_org_prop_status_reg
  ON public.tenants (organization_id, property_id, status, registered_at DESC);

CREATE INDEX IF NOT EXISTS idx_ba_org_prop_status_dates
  ON public.bed_allocations (organization_id, property_id, status, start_date, actual_checkout_at);

CREATE INDEX IF NOT EXISTS idx_satt_org_prop_date_status
  ON public.staff_attendance (organization_id, property_id, attendance_date DESC, status);

CREATE INDEX IF NOT EXISTS idx_spay_org_prop_period_status
  ON public.staff_payroll (organization_id, property_id, payroll_period_key, status);

-- ---------------------------------------------------------------------------
-- PostgreSQL security_invoker reporting views (inherit caller RLS cleanly)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE VIEW public.v_report_property_inventory_summary
WITH (security_invoker = true)
AS
SELECT
  p.organization_id,
  p.id AS property_id,
  p.property_name,
  p.property_code,
  p.city,
  p.status AS property_status,
  COUNT(DISTINCT r.id) FILTER (WHERE r.status <> 'archived')::int AS total_rooms,
  COUNT(DISTINCT r.id) FILTER (WHERE r.status = 'active')::int AS active_rooms,
  COUNT(b.id)::int AS total_beds,
  COUNT(b.id) FILTER (WHERE b.status = 'occupied')::int AS occupied_beds,
  COUNT(b.id) FILTER (WHERE b.status = 'available')::int AS vacant_beds,
  COUNT(b.id) FILTER (WHERE b.status = 'reserved')::int AS reserved_beds,
  COUNT(b.id) FILTER (WHERE b.status = 'maintenance')::int AS maintenance_beds,
  COUNT(b.id) FILTER (WHERE b.status = 'inactive')::int AS inactive_beds,
  CASE
    WHEN COUNT(b.id) = 0 THEN 0.0::numeric(5,1)
    ELSE ROUND((COUNT(b.id) FILTER (WHERE b.status = 'occupied')::numeric * 100.0) / COUNT(b.id)::numeric, 1)::numeric(5,1)
  END AS occupancy_percentage
FROM public.properties p
LEFT JOIN public.rooms r
  ON r.organization_id = p.organization_id AND r.property_id = p.id
LEFT JOIN public.beds b
  ON b.organization_id = p.organization_id AND b.room_id = r.id
GROUP BY p.organization_id, p.id, p.property_name, p.property_code, p.city, p.status;

CREATE OR REPLACE VIEW public.v_report_property_financial_monthly
WITH (security_invoker = true)
AS
WITH month_prop AS (
  SELECT organization_id, property_id, to_char(invoice_date, 'YYYY-MM') AS month_key
  FROM public.invoices
  UNION
  SELECT organization_id, property_id, to_char((payment_date AT TIME ZONE 'Asia/Kolkata'), 'YYYY-MM') AS month_key
  FROM public.payments
  UNION
  SELECT organization_id, property_id, to_char(expense_date, 'YYYY-MM') AS month_key
  FROM public.expenses
  WHERE property_id IS NOT NULL
  UNION
  SELECT organization_id, property_id, to_char(received_date, 'YYYY-MM') AS month_key
  FROM public.other_income_records
  WHERE property_id IS NOT NULL
),
inv_agg AS (
  SELECT
    organization_id,
    property_id,
    to_char(invoice_date, 'YYYY-MM') AS month_key,
    SUM(total_amount)::numeric(12,2) AS billed_amount,
    SUM(balance_due)::numeric(12,2) AS pending_amount
  FROM public.invoices
  WHERE status NOT IN ('draft', 'cancelled', 'void')
  GROUP BY organization_id, property_id, to_char(invoice_date, 'YYYY-MM')
),
pay_agg AS (
  SELECT
    organization_id,
    property_id,
    to_char((payment_date AT TIME ZONE 'Asia/Kolkata'), 'YYYY-MM') AS month_key,
    SUM(amount)::numeric(12,2) AS collected_gross
  FROM public.payments
  WHERE status IN ('successful', 'partially_refunded', 'refunded')
  GROUP BY organization_id, property_id, to_char((payment_date AT TIME ZONE 'Asia/Kolkata'), 'YYYY-MM')
),
ref_agg AS (
  SELECT
    rf.organization_id,
    p.property_id,
    to_char((rf.refund_date AT TIME ZONE 'Asia/Kolkata'), 'YYYY-MM') AS month_key,
    SUM(rf.amount)::numeric(12,2) AS refunded_amount
  FROM public.payment_refunds rf
  JOIN public.payments p
    ON p.organization_id = rf.organization_id AND p.id = rf.payment_id
  WHERE rf.status = 'completed'
  GROUP BY rf.organization_id, p.property_id, to_char((rf.refund_date AT TIME ZONE 'Asia/Kolkata'), 'YYYY-MM')
),
inc_agg AS (
  SELECT
    organization_id,
    property_id,
    to_char(received_date, 'YYYY-MM') AS month_key,
    SUM(amount)::numeric(12,2) AS other_income_amount
  FROM public.other_income_records
  WHERE status = 'confirmed' AND property_id IS NOT NULL
  GROUP BY organization_id, property_id, to_char(received_date, 'YYYY-MM')
),
exp_agg AS (
  SELECT
    organization_id,
    property_id,
    to_char(expense_date, 'YYYY-MM') AS month_key,
    SUM(amount)::numeric(12,2) AS approved_expenses,
    SUM(paid_amount)::numeric(12,2) AS paid_expenses
  FROM public.expenses
  WHERE status IN ('approved', 'partially_paid', 'paid', 'overdue')
    AND is_archived = false
    AND property_id IS NOT NULL
  GROUP BY organization_id, property_id, to_char(expense_date, 'YYYY-MM')
)
SELECT
  mp.organization_id,
  mp.property_id,
  mp.month_key,
  COALESCE(i.billed_amount, 0.00)::numeric(12,2) AS billed_amount,
  COALESCE(i.pending_amount, 0.00)::numeric(12,2) AS pending_amount,
  COALESCE(py.collected_gross, 0.00)::numeric(12,2) AS collected_gross,
  COALESCE(rf.refunded_amount, 0.00)::numeric(12,2) AS refunded_amount,
  GREATEST(0.00, COALESCE(py.collected_gross, 0.00) - COALESCE(rf.refunded_amount, 0.00))::numeric(12,2) AS collected_net,
  COALESCE(inc.other_income_amount, 0.00)::numeric(12,2) AS other_income_amount,
  COALESCE(ex.approved_expenses, 0.00)::numeric(12,2) AS approved_expenses,
  COALESCE(ex.paid_expenses, 0.00)::numeric(12,2) AS paid_expenses
FROM month_prop mp
LEFT JOIN inv_agg i USING (organization_id, property_id, month_key)
LEFT JOIN pay_agg py USING (organization_id, property_id, month_key)
LEFT JOIN ref_agg rf USING (organization_id, property_id, month_key)
LEFT JOIN inc_agg inc USING (organization_id, property_id, month_key)
LEFT JOIN exp_agg ex USING (organization_id, property_id, month_key);

CREATE OR REPLACE VIEW public.v_report_tenant_financial_status
WITH (security_invoker = true)
AS
SELECT
  t.organization_id,
  t.id AS tenant_id,
  t.tenant_code,
  t.full_name,
  t.phone_number,
  t.property_id,
  t.status AS tenant_status,
  t.registered_at,
  COUNT(DISTINCT ba.id) FILTER (WHERE ba.status = 'checked_in')::int AS active_allocations_count,
  COALESCE(l.total_billed, 0.00)::numeric(12,2) AS total_billed,
  COALESCE(l.net_collected, 0.00)::numeric(12,2) AS net_collected,
  COALESCE(l.outstanding_amount, 0.00)::numeric(12,2) AS outstanding_amount,
  COALESCE(l.overdue_invoices, 0)::int AS overdue_invoices_count
FROM public.tenants t
LEFT JOIN public.bed_allocations ba
  ON ba.organization_id = t.organization_id AND ba.tenant_id = t.id
LEFT JOIN public.tenant_billing_ledger l
  ON l.organization_id = t.organization_id AND l.tenant_id = t.id
GROUP BY
  t.organization_id,
  t.id,
  t.tenant_code,
  t.full_name,
  t.phone_number,
  t.property_id,
  t.status,
  t.registered_at,
  l.total_billed,
  l.net_collected,
  l.outstanding_amount,
  l.overdue_invoices;

CREATE OR REPLACE VIEW public.v_report_staff_property_summary
WITH (security_invoker = true)
AS
SELECT
  p.organization_id,
  p.id AS property_id,
  p.property_name,
  p.property_code,
  COUNT(DISTINCT spa.staff_id) FILTER (WHERE spa.is_active = true AND s.is_deleted = false)::int AS assigned_staff_count,
  COUNT(DISTINCT spa.staff_id) FILTER (
    WHERE spa.is_active = true AND s.is_deleted = false AND s.employment_status = 'active'
  )::int AS active_staff_count,
  COUNT(DISTINCT spa.staff_id) FILTER (
    WHERE spa.is_active = true AND s.is_deleted = false AND s.employment_status = 'on_leave'
  )::int AS on_leave_staff_count
FROM public.properties p
LEFT JOIN public.staff_property_assignments spa
  ON spa.organization_id = p.organization_id AND spa.property_id = p.id
LEFT JOIN public.staff s
  ON s.organization_id = spa.organization_id AND s.id = spa.staff_id
GROUP BY p.organization_id, p.id, p.property_name, p.property_code;

GRANT SELECT ON public.v_report_property_inventory_summary TO roomorah_app;
GRANT SELECT ON public.v_report_property_financial_monthly TO roomorah_app;
GRANT SELECT ON public.v_report_tenant_financial_status TO roomorah_app;
GRANT SELECT ON public.v_report_staff_property_summary TO roomorah_app;

COMMIT;
