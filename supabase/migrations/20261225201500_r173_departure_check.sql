-- R1.7.3 Minor Update: Last-Day Guest Departure Check for Concierge Radar
-- Adds DB-backed departure confirmation & 3-hour shared snooze columns on public.workspace_trips.

BEGIN;

ALTER TABLE public.workspace_trips
  ADD COLUMN IF NOT EXISTS guest_departed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS guest_departed_by TEXT,
  ADD COLUMN IF NOT EXISTS departure_check_snoozed_until TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS departure_check_snooze_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS departure_check_snoozed_by TEXT;

CREATE INDEX IF NOT EXISTS idx_workspace_trips_departure_due
  ON public.workspace_trips (end_date, deal_stage)
  WHERE guest_departed_at IS NULL AND is_archived = false;

COMMIT;
