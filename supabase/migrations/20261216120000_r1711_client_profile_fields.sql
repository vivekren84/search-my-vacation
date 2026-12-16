-- ============================================================================
-- Search My Vacation — R1.7.1.1 Milestone 2: Client Profile & Change Requests
-- Safe, additive, and idempotent across Pre-Prod & Production.
-- ============================================================================

-- 1. Extended Client Demographics & Departure City (customer_accounts + workspace_customers)
ALTER TABLE public.customer_accounts
  ADD COLUMN IF NOT EXISTS date_of_birth DATE,
  ADD COLUMN IF NOT EXISTS gender TEXT,
  ADD COLUMN IF NOT EXISTS city_of_residence TEXT,
  ADD COLUMN IF NOT EXISTS state_of_residence TEXT,
  ADD COLUMN IF NOT EXISTS preferred_departure_city TEXT;

ALTER TABLE public.workspace_customers
  ADD COLUMN IF NOT EXISTS date_of_birth DATE,
  ADD COLUMN IF NOT EXISTS gender TEXT,
  ADD COLUMN IF NOT EXISTS city_of_residence TEXT,
  ADD COLUMN IF NOT EXISTS state_of_residence TEXT,
  ADD COLUMN IF NOT EXISTS preferred_departure_city TEXT;

-- 2. Read-Only Identifier Change Requests (Email / Verified Mobile -> CRM-17-09)
CREATE TABLE IF NOT EXISTS public.customer_identifier_change_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.customer_accounts(id) ON DELETE CASCADE,
  field_type TEXT NOT NULL CHECK (field_type IN ('email', 'mobile')),
  current_value TEXT NOT NULL DEFAULT '',
  requested_value TEXT NOT NULL,
  reason TEXT,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'completed', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_customer_id_change_req_pending
  ON public.customer_identifier_change_requests (customer_id, field_type, status)
  WHERE status = 'pending';

ALTER TABLE public.customer_identifier_change_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_identifier_change_requests FROM anon, public;
GRANT ALL ON public.customer_identifier_change_requests TO authenticated, service_role;

DROP POLICY IF EXISTS customer_id_change_req_staff_policy ON public.customer_identifier_change_requests;
CREATE POLICY customer_id_change_req_staff_policy
  ON public.customer_identifier_change_requests FOR ALL TO service_role
  USING (true) WITH CHECK (true);
