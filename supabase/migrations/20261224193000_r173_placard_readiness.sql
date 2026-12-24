BEGIN;

ALTER TABLE public.workspace_trips
  ALTER COLUMN readiness_checklist SET DEFAULT '{"stays_confirmed":false,"transport_assigned":false,"roster_verified":false,"itinerary_exported":false,"payment_settled":false,"voucher_published":false,"placard_sent":false}'::jsonb;

ALTER TABLE public.workspace_trips
  ADD COLUMN IF NOT EXISTS placard_status text NOT NULL DEFAULT 'pending' CHECK (placard_status IN ('pending', 'sent', 'na')),
  ADD COLUMN IF NOT EXISTS placard_snoozed_until timestamptz,
  ADD COLUMN IF NOT EXISTS placard_snooze_count integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS placard_snoozed_by text,
  ADD COLUMN IF NOT EXISTS placard_sent_at timestamptz,
  ADD COLUMN IF NOT EXISTS placard_sent_by text,
  ADD COLUMN IF NOT EXISTS placard_t2_email_sent_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_workspace_trips_placard_due
  ON public.workspace_trips (start_date, placard_status, placard_snoozed_until)
  WHERE deal_stage IN ('Booked/Won', 'In Travel');

-- Backfill terminal and past trips so historical records never trigger surprise popups or emails
UPDATE public.workspace_trips
SET placard_status = 'na',
    placard_t2_email_sent_at = COALESCE(placard_t2_email_sent_at, now())
WHERE deal_stage IN ('Complete', 'Cancelled', 'Lost', 'On Hold')
   OR (start_date IS NOT NULL AND start_date < (now() AT TIME ZONE 'Asia/Kolkata')::date);

COMMIT;
