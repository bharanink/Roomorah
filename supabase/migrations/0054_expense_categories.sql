-- =============================================================================
-- Migration: 0054_expense_categories.sql
-- Purpose:   Create configurable expense categories and subcategories with
--            system defaults, role-level visibility/permission controls, and RLS.
-- Rollback:  DROP TABLE IF EXISTS public.expense_categories;
-- =============================================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.expense_categories (
  id                 UUID          PRIMARY KEY DEFAULT gen_random_uuid(),
  organization_id    UUID          REFERENCES public.organizations(id) ON DELETE RESTRICT,
  parent_category_id UUID          REFERENCES public.expense_categories(id) ON DELETE RESTRICT,
  category_key       VARCHAR(64)   NOT NULL,
  display_name       VARCHAR(120)  NOT NULL,
  description        TEXT,
  expense_domain     VARCHAR(24)   NOT NULL DEFAULT 'operating',
  is_system          BOOLEAN       NOT NULL DEFAULT false,
  is_active          BOOLEAN       NOT NULL DEFAULT true,
  allowed_role_names TEXT[]        NOT NULL DEFAULT ARRAY[]::TEXT[],
  created_at         TIMESTAMPTZ   NOT NULL DEFAULT now(),
  updated_at         TIMESTAMPTZ   NOT NULL DEFAULT now(),
  CONSTRAINT ec_domain_check CHECK (
    expense_domain IN ('operating', 'utility', 'maintenance', 'salary', 'asset', 'overhead')
  )
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_ec_system_key_unique
  ON public.expense_categories (category_key)
  WHERE organization_id IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_ec_org_key_unique
  ON public.expense_categories (organization_id, category_key)
  WHERE organization_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_ec_org_id_unique
  ON public.expense_categories (organization_id, id)
  WHERE organization_id IS NOT NULL;

DROP TRIGGER IF EXISTS trg_expense_categories_updated_at ON public.expense_categories;
CREATE TRIGGER trg_expense_categories_updated_at
  BEFORE UPDATE ON public.expense_categories
  FOR EACH ROW EXECUTE FUNCTION app.set_updated_at();

INSERT INTO public.expense_categories (
  organization_id,
  category_key,
  display_name,
  description,
  expense_domain,
  is_system,
  is_active
)
VALUES
  (NULL, 'electricity',            'Electricity',            'Power utility bills and DG fuel charges',             'utility',     true, true),
  (NULL, 'water',                  'Water',                  'Municipal water and water tanker expenses',             'utility',     true, true),
  (NULL, 'food_groceries',         'Food & Groceries',       'Mess provisions, vegetables, dairy, and cooking supplies', 'operating', true, true),
  (NULL, 'internet_wifi',          'Internet & Wi-Fi',       'Broadband, leased line, and router subscriptions',      'utility',     true, true),
  (NULL, 'staff_salaries',         'Staff Salaries',         'Monthly warden, cook, housekeeping, and guard pay',     'salary',      true, true),
  (NULL, 'cleaning',               'Cleaning',               'Housekeeping consumables and deep cleaning services',   'operating',   true, true),
  (NULL, 'maintenance',            'Maintenance',            'Preventive and routine building upkeep',                'maintenance', true, true),
  (NULL, 'repairs',                'Repairs',                'Plumbing, electrical, carpentry, and urgent fixes',     'maintenance', true, true),
  (NULL, 'furniture',              'Furniture',              'Beds, wardrobes, study tables, and mattresses',         'asset',       true, true),
  (NULL, 'appliances',             'Appliances',             'Geysers, washing machines, refrigerators, and ACs',       'asset',       true, true),
  (NULL, 'property_rent',          'Property Rent',          'Monthly lease paid to building landlord',               'overhead',    true, true),
  (NULL, 'property_tax',           'Property Tax',           'Municipal property taxes and statutory municipal fees', 'overhead',    true, true),
  (NULL, 'insurance',              'Insurance',              'Building, fire, and liability insurance policies',      'overhead',    true, true),
  (NULL, 'marketing',              'Marketing',              'Listing promotions, signage, and tenant acquisition',   'operating',   true, true),
  (NULL, 'transportation',         'Transportation',         'Local logistics, pickups, and errand conveyance',       'operating',   true, true),
  (NULL, 'software_subscriptions', 'Software Subscriptions', 'PG software, accounting, and Wi-Fi management SaaS',    'overhead',    true, true),
  (NULL, 'miscellaneous',          'Miscellaneous',          'Other verified PG operational outlays',                 'operating',   true, true)
ON CONFLICT DO NOTHING;

ALTER TABLE public.expense_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expense_categories FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS expense_categories_tenant_isolation ON public.expense_categories;
CREATE POLICY expense_categories_tenant_isolation ON public.expense_categories
  USING (
    app.is_auth_system_context()
    OR organization_id IS NULL
    OR organization_id = app.current_organization_id()
  )
  WITH CHECK (
    app.is_auth_system_context()
    OR organization_id = app.current_organization_id()
  );

GRANT SELECT, INSERT, UPDATE ON TABLE public.expense_categories TO roomorah_app;

COMMIT;
