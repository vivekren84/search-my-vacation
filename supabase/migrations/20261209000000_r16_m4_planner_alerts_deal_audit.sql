-- Release 1.6 Milestone 4: Annual Vacation Planner, Seasonal Window Alerts & Deal Audit
-- Covers RAAHI-03, ACCT-06, RAAHI-04

CREATE TABLE IF NOT EXISTS public.raahi_annual_plans (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.customer_accounts(id) ON DELETE CASCADE,
  plan_year integer NOT NULL DEFAULT 2027,
  title text NOT NULL DEFAULT 'Annual Travel Calendar',
  breaks jsonb NOT NULL DEFAULT '[]'::jsonb,
  shared_with_designer boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_raahi_annual_plans_customer
  ON public.raahi_annual_plans (customer_id, plan_year DESC);

CREATE TABLE IF NOT EXISTS public.customer_alert_preferences (
  customer_id uuid PRIMARY KEY REFERENCES public.customer_accounts(id) ON DELETE CASCADE,
  seasonal_notes_opt_in boolean NOT NULL DEFAULT false,
  window_alerts_opt_in boolean NOT NULL DEFAULT false,
  preferred_clusters jsonb NOT NULL DEFAULT '[]'::jsonb,
  dnd_unsubscribed boolean NOT NULL DEFAULT false,
  unsubscribe_token text NOT NULL UNIQUE,
  consent_updated_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.deal_audit_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.customer_accounts(id) ON DELETE CASCADE,
  destination_name text NOT NULL,
  quoted_price_text text NOT NULL DEFAULT '',
  quote_url text NOT NULL DEFAULT '',
  quote_summary text NOT NULL DEFAULT '',
  travel_month text NOT NULL DEFAULT '',
  nights integer NOT NULL DEFAULT 5,
  selected_member_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_review', 'completed')),
  scorecard jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_deal_audit_requests_customer
  ON public.deal_audit_requests (customer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_deal_audit_requests_status
  ON public.deal_audit_requests (status, created_at DESC);

ALTER TABLE public.raahi_annual_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_alert_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deal_audit_requests ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS raahi_annual_plans_self_all ON public.raahi_annual_plans;
CREATE POLICY raahi_annual_plans_self_all ON public.raahi_annual_plans
  FOR ALL TO authenticated
  USING (auth.uid() = customer_id)
  WITH CHECK (auth.uid() = customer_id);

DROP POLICY IF EXISTS customer_alert_prefs_self_all ON public.customer_alert_preferences;
CREATE POLICY customer_alert_prefs_self_all ON public.customer_alert_preferences
  FOR ALL TO authenticated
  USING (auth.uid() = customer_id)
  WITH CHECK (auth.uid() = customer_id);

DROP POLICY IF EXISTS deal_audit_requests_self_select ON public.deal_audit_requests;
CREATE POLICY deal_audit_requests_self_select ON public.deal_audit_requests
  FOR SELECT TO authenticated
  USING (auth.uid() = customer_id);

DROP POLICY IF EXISTS deal_audit_requests_self_insert ON public.deal_audit_requests;
CREATE POLICY deal_audit_requests_self_insert ON public.deal_audit_requests
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = customer_id);
