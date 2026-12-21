-- Release 1.7.2 Milestone 3:
-- MH-06: On-Trip Quick Sheet & Amendment Ledger (inside existing Kanban cards)
-- NH-01A: Vendor Google Drive Rate-Card PDF Link & Validity Badge
-- NH-01B: Trip-Specific FX Costing Sheet
-- Additive & idempotent migration.

BEGIN;

-- 1. NH-01A: Link-only Rate-Card fields on workspace_vendors (zero duplicate room/meal table)
ALTER TABLE public.workspace_vendors
  ADD COLUMN IF NOT EXISTS rate_card_url TEXT NULL,
  ADD COLUMN IF NOT EXISTS valid_from DATE NULL,
  ADD COLUMN IF NOT EXISTS valid_to DATE NULL,
  ADD COLUMN IF NOT EXISTS last_verified_date DATE NULL;

-- 2. MH-06: Emergency contact verified flag on workspace_trips
ALTER TABLE public.workspace_trips
  ADD COLUMN IF NOT EXISTS emergency_contact_verified BOOLEAN NOT NULL DEFAULT false;

-- 3. MH-06: On-Trip Amendments / Incidents (feeds MH-02 Trip P&L & Variance)
CREATE TABLE IF NOT EXISTS public.workspace_trip_amendments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.workspace_trips(id) ON DELETE CASCADE,
  incident_type TEXT NOT NULL DEFAULT 'On-Trip Amendment',
  description TEXT NOT NULL,
  cost_delta_inr NUMERIC(12,2) NOT NULL DEFAULT 0,
  logged_by UUID REFERENCES public.workspace_users(user_id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_workspace_trip_amendments_trip
  ON public.workspace_trip_amendments (trip_id, created_at DESC);

ALTER TABLE public.workspace_trip_amendments ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.workspace_trip_amendments FROM anon, public;
GRANT ALL ON public.workspace_trip_amendments TO authenticated, service_role;

DROP POLICY IF EXISTS workspace_trip_amendments_staff_policy ON public.workspace_trip_amendments;
CREATE POLICY workspace_trip_amendments_staff_policy
  ON public.workspace_trip_amendments FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_users wu
      WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspace_users wu
      WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL
    )
  );

-- 4. NH-01B: Trip-Specific FX Costing Sheet (Dynamic Hotels & Intl DMCs)
CREATE TABLE IF NOT EXISTS public.workspace_trip_fx_quotes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.workspace_trips(id) ON DELETE CASCADE,
  vendor_name TEXT NOT NULL,
  currency TEXT NOT NULL DEFAULT 'USD',
  foreign_amount NUMERIC(12,2) NOT NULL CHECK (foreign_amount >= 0),
  spot_rate NUMERIC(12,4) NOT NULL CHECK (spot_rate > 0),
  buffer_pct NUMERIC(5,2) NOT NULL DEFAULT 2.00 CHECK (buffer_pct >= 0 AND buffer_pct <= 25),
  expiry_date DATE NULL,
  inr_cost NUMERIC(12,2) NOT NULL CHECK (inr_cost >= 0),
  notes TEXT NULL,
  created_by UUID REFERENCES public.workspace_users(user_id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_workspace_trip_fx_quotes_trip
  ON public.workspace_trip_fx_quotes (trip_id, created_at DESC);

ALTER TABLE public.workspace_trip_fx_quotes ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.workspace_trip_fx_quotes FROM anon, public;
GRANT ALL ON public.workspace_trip_fx_quotes TO authenticated, service_role;

DROP POLICY IF EXISTS workspace_trip_fx_quotes_staff_policy ON public.workspace_trip_fx_quotes;
CREATE POLICY workspace_trip_fx_quotes_staff_policy
  ON public.workspace_trip_fx_quotes FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_users wu
      WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspace_users wu
      WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL
    )
  );

COMMIT;
