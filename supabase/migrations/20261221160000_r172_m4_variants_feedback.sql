-- Release 1.7.2 Milestone 4:
-- NH-02: Multi-Option Quote Variants (Option A vs Option B) & Immutable Version Diffs
-- NH-06: Automated Post-Trip Feedback & Review Routing (48h post-completion, idempotent)
-- Additive & idempotent migration.

BEGIN;

-- 1. NH-02: Immutable Quote Revision Snapshots with Multi-Option Tiers
CREATE TABLE IF NOT EXISTS public.workspace_quote_versions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.workspace_trips(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL CHECK (version_number >= 1),
  travel_dates_label TEXT NULL,
  pax_summary TEXT NULL,
  options_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  diff_summary TEXT NOT NULL DEFAULT 'Initial quote snapshot',
  created_by UUID REFERENCES public.workspace_users(user_id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT uq_workspace_quote_versions_trip_ver UNIQUE (trip_id, version_number)
);

CREATE INDEX IF NOT EXISTS idx_workspace_quote_versions_trip
  ON public.workspace_quote_versions (trip_id, version_number DESC);

ALTER TABLE public.workspace_quote_versions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.workspace_quote_versions FROM anon, public;
GRANT ALL ON public.workspace_quote_versions TO authenticated, service_role;

DROP POLICY IF EXISTS workspace_quote_versions_staff_policy ON public.workspace_quote_versions;
CREATE POLICY workspace_quote_versions_staff_policy
  ON public.workspace_quote_versions FOR ALL TO authenticated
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

-- 2. NH-06: Post-Trip Feedback Idempotency & Rating columns on workspace_trips
ALTER TABLE public.workspace_trips
  ADD COLUMN IF NOT EXISTS feedback_prompt_sent_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS feedback_rating INTEGER NULL,
  ADD COLUMN IF NOT EXISTS feedback_comment TEXT NULL,
  ADD COLUMN IF NOT EXISTS feedback_submitted_at TIMESTAMPTZ NULL;

ALTER TABLE public.workspace_trips
  DROP CONSTRAINT IF EXISTS chk_workspace_trips_feedback_rating;
ALTER TABLE public.workspace_trips
  ADD CONSTRAINT chk_workspace_trips_feedback_rating
  CHECK (feedback_rating IS NULL OR (feedback_rating >= 1 AND feedback_rating <= 5));

-- 3. NH-06: Post-Trip Feedback Routing Ledger
CREATE TABLE IF NOT EXISTS public.workspace_feedback_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.workspace_trips(id) ON DELETE CASCADE,
  customer_id UUID NULL REFERENCES public.workspace_customers(id) ON DELETE SET NULL,
  rating INTEGER NOT NULL CHECK (rating >= 1 AND rating <= 5),
  comment TEXT NULL,
  routing_target TEXT NOT NULL CHECK (routing_target IN ('google_reviews', 'private_recovery_task')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_workspace_feedback_logs_trip
  ON public.workspace_feedback_logs (trip_id, created_at DESC);

ALTER TABLE public.workspace_feedback_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.workspace_feedback_logs FROM anon, public;
GRANT ALL ON public.workspace_feedback_logs TO authenticated, service_role;

DROP POLICY IF EXISTS workspace_feedback_logs_staff_policy ON public.workspace_feedback_logs;
CREATE POLICY workspace_feedback_logs_staff_policy
  ON public.workspace_feedback_logs FOR ALL TO authenticated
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
