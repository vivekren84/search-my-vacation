-- Release 1.6 Milestone 3: Raahi Saved TripFit Plans & Consented Preference Signals
-- Covers RAAHI-01, V-02, V-04, AI-04 (Cost bands RAAHI-02 deferred to end of R1.6)

CREATE TABLE IF NOT EXISTS public.raahi_saved_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.customer_accounts(id) ON DELETE CASCADE,
  title text NOT NULL,
  moods jsonb NOT NULL DEFAULT '[]'::jsonb,
  departure_city text NOT NULL DEFAULT 'Chennai',
  travel_month text NOT NULL DEFAULT 'December',
  nights integer NOT NULL DEFAULT 5,
  selected_member_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  ranked_results jsonb NOT NULL DEFAULT '[]'::jsonb,
  selected_destination_slug text,
  designer_review_notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_raahi_saved_plans_customer
  ON public.raahi_saved_plans (customer_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.raahi_preference_signals (
  customer_id uuid PRIMARY KEY REFERENCES public.customer_accounts(id) ON DELETE CASCADE,
  preferred_moods jsonb NOT NULL DEFAULT '[]'::jsonb,
  preferred_destinations jsonb NOT NULL DEFAULT '[]'::jsonb,
  preferred_pace text NOT NULL DEFAULT 'Balanced',
  updated_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.raahi_saved_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.raahi_preference_signals ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS raahi_saved_plans_self_all ON public.raahi_saved_plans;
CREATE POLICY raahi_saved_plans_self_all ON public.raahi_saved_plans
  FOR ALL TO authenticated
  USING (auth.uid() = customer_id)
  WITH CHECK (auth.uid() = customer_id);

DROP POLICY IF EXISTS raahi_preference_signals_self_all ON public.raahi_preference_signals;
CREATE POLICY raahi_preference_signals_self_all ON public.raahi_preference_signals
  FOR ALL TO authenticated
  USING (auth.uid() = customer_id)
  WITH CHECK (auth.uid() = customer_id);
