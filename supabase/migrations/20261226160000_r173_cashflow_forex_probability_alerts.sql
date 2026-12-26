-- R1.7.3 Enhancement: Cashflow Forex Card, Booking Probability %, 45-Day Quote Alert & Zero-Cost Daily Reminder

BEGIN;

-- 1. Allow 'forex_card' in cashflow_reserves.entry_type
ALTER TABLE public.cashflow_reserves
  DROP CONSTRAINT IF EXISTS cashflow_reserves_entry_type_check;
ALTER TABLE public.cashflow_reserves
  ADD CONSTRAINT cashflow_reserves_entry_type_check
  CHECK (entry_type IN ('fd', 'partner_advance', 'forex_card'));

-- 2. Allow 'trip_forex_covered' in cashflow_overrides.scope
ALTER TABLE public.cashflow_overrides
  DROP CONSTRAINT IF EXISTS cashflow_overrides_scope_check;
ALTER TABLE public.cashflow_overrides
  ADD CONSTRAINT cashflow_overrides_scope_check
  CHECK (
    scope IN (
      'bank_balance',
      'opening_balance',
      'trip_client_due',
      'trip_vendor_due',
      'trip_gst_due',
      'gst_remitted',
      'trip_forex_covered'
    )
  );

-- 3. Add booking_probability & quote/zero-cost alert state columns to workspace_trips
ALTER TABLE public.workspace_trips
  ADD COLUMN IF NOT EXISTS booking_probability INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS quote_45d_alert_done_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS quote_45d_alert_done_by TEXT,
  ADD COLUMN IF NOT EXISTS quote_45d_snoozed_by JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS zero_cost_snoozed_by JSONB NOT NULL DEFAULT '{}'::jsonb,
  ADD COLUMN IF NOT EXISTS prob_unset_alert_ack_by JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.workspace_trips
  DROP CONSTRAINT IF EXISTS workspace_trips_booking_probability_check;
ALTER TABLE public.workspace_trips
  ADD CONSTRAINT workspace_trips_booking_probability_check
  CHECK (booking_probability IN (0, 20, 40, 60, 80, 100));

-- Backfill already-confirmed / in-travel / completed trips to 100%
-- Legacy Column 2 (Curation & Quotes) trips remain 0% so advisors receive the 1-time alert to score them.
UPDATE public.workspace_trips
SET booking_probability = 100
WHERE booking_probability = 0
  AND (
    deal_stage IN ('Booked/Won', 'Confirmed & Booked', 'In Travel', 'In Travel / Active', 'Complete', 'Completed')
    OR trip_status IN ('Confirmed', 'Booked', 'In Progress', 'In Travel', 'Complete', 'Completed')
  );

COMMIT;
