-- ============================================================================
-- Search My Vacation — Release 1.6.2 Migration
-- Client & Household Family Data Validations, Relationship Cardinality & Lifecycle Integrity
-- Safe, additive, and idempotent across Pre-Prod & Production.
-- ============================================================================

-- 1. Extend workspace_customers with lifecycle archive flag, DOB & passport fields
ALTER TABLE public.workspace_customers
  ADD COLUMN IF NOT EXISTS is_archived BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS dob DATE,
  ADD COLUMN IF NOT EXISTS passport_number TEXT,
  ADD COLUMN IF NOT EXISTS passport_expiry_date DATE;

ALTER TABLE public.workspace_customers
  DROP CONSTRAINT IF EXISTS chk_workspace_customers_distinct_mobiles;
ALTER TABLE public.workspace_customers
  ADD CONSTRAINT chk_workspace_customers_distinct_mobiles
  CHECK (
    primary_mobile IS NULL
    OR secondary_mobile IS NULL
    OR REGEXP_REPLACE(primary_mobile, '\D', '', 'g') <> REGEXP_REPLACE(secondary_mobile, '\D', '', 'g')
  );

-- 2. Extend customer_accounts with DOB & passport fields for relationship-age sanity checks
ALTER TABLE public.customer_accounts
  ADD COLUMN IF NOT EXISTS dob DATE,
  ADD COLUMN IF NOT EXISTS passport_number TEXT,
  ADD COLUMN IF NOT EXISTS passport_expiry_date DATE;

-- 3. Extend workspace_client_companions with R1.6.2 columns, enum & cardinality indexes
ALTER TABLE public.workspace_client_companions
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS deactivated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS mobile_e164 TEXT,
  ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS dietary_override TEXT,
  ADD COLUMN IF NOT EXISTS mobility_notes TEXT,
  ADD COLUMN IF NOT EXISTS passport_number TEXT,
  ADD COLUMN IF NOT EXISTS passport_expiry_date DATE;

-- Normalize any legacy companion relationship values before applying the controlled enum
UPDATE public.workspace_client_companions
SET relationship = 'extended_companion'
WHERE relationship IN ('friend', 'colleague', 'other')
   OR relationship NOT IN ('spouse', 'child', 'parent', 'parent_in_law', 'sibling', 'grandparent', 'extended_companion');

ALTER TABLE public.workspace_client_companions
  DROP CONSTRAINT IF EXISTS workspace_client_companions_relationship_check;
ALTER TABLE public.workspace_client_companions
  ADD CONSTRAINT workspace_client_companions_relationship_check
  CHECK (relationship IN ('spouse', 'child', 'parent', 'parent_in_law', 'sibling', 'grandparent', 'extended_companion'));

ALTER TABLE public.workspace_client_companions
  DROP CONSTRAINT IF EXISTS chk_workspace_client_companions_dob_bounds;
ALTER TABLE public.workspace_client_companions
  ADD CONSTRAINT chk_workspace_client_companions_dob_bounds
  CHECK (dob IS NULL OR (dob <= CURRENT_DATE AND dob >= (CURRENT_DATE - INTERVAL '115 years')::date));

CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_spouse_per_companion_client
  ON public.workspace_client_companions (client_id)
  WHERE relationship = 'spouse' AND is_active = true;

CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_companion_name_per_client
  ON public.workspace_client_companions (client_id, LOWER(TRIM(REGEXP_REPLACE(full_name, '\s+', ' ', 'g'))))
  WHERE is_active = true;

CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_companion_passport_per_client
  ON public.workspace_client_companions (client_id, UPPER(TRIM(passport_number)))
  WHERE is_active = true AND passport_number IS NOT NULL AND TRIM(passport_number) <> '';

-- 4. Extend customer_family_members (Client Portal) with R1.6.2 columns & cardinality indexes
ALTER TABLE public.customer_family_members
  ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS deactivated_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS dob DATE,
  ADD COLUMN IF NOT EXISTS mobile_e164 TEXT,
  ADD COLUMN IF NOT EXISTS email TEXT,
  ADD COLUMN IF NOT EXISTS dietary_override TEXT,
  ADD COLUMN IF NOT EXISTS mobility_notes TEXT,
  ADD COLUMN IF NOT EXISTS passport_number TEXT,
  ADD COLUMN IF NOT EXISTS passport_expiry_date DATE;

ALTER TABLE public.customer_family_members
  DROP CONSTRAINT IF EXISTS chk_customer_family_members_dob_bounds;
ALTER TABLE public.customer_family_members
  ADD CONSTRAINT chk_customer_family_members_dob_bounds
  CHECK (dob IS NULL OR (dob <= CURRENT_DATE AND dob >= (CURRENT_DATE - INTERVAL '115 years')::date));

CREATE UNIQUE INDEX IF NOT EXISTS idx_one_active_spouse_per_customer_family
  ON public.customer_family_members (customer_id)
  WHERE is_active = true
    AND is_primary_self = false
    AND LOWER(TRIM(relation)) IN ('spouse', 'spouse / partner', 'partner');

CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_family_name_per_customer
  ON public.customer_family_members (customer_id, LOWER(TRIM(REGEXP_REPLACE(full_name, '\s+', ' ', 'g'))))
  WHERE is_active = true AND is_primary_self = false;

CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_active_family_passport_per_customer
  ON public.customer_family_members (customer_id, UPPER(TRIM(passport_number)))
  WHERE is_active = true AND passport_number IS NOT NULL AND TRIM(passport_number) <> '';

-- 5. Client Self-Service Profile & Family Audit Log (R162-05)
CREATE TABLE IF NOT EXISTS public.customer_profile_audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_account_id UUID REFERENCES public.customer_accounts(id) ON DELETE CASCADE,
  workspace_customer_id UUID REFERENCES public.workspace_customers(id) ON DELETE SET NULL,
  event_type TEXT NOT NULL DEFAULT 'CLIENT_PROFILE_UPDATED',
  actor TEXT NOT NULL DEFAULT 'Client Self-Service',
  changed_fields JSONB NOT NULL DEFAULT '{}'::jsonb,
  summary TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_customer_profile_audit_log_customer
  ON public.customer_profile_audit_log (customer_account_id, created_at DESC);

ALTER TABLE public.customer_profile_audit_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_profile_audit_log FROM public, anon;
GRANT ALL ON public.customer_profile_audit_log TO service_role;
