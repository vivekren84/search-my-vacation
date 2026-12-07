-- Release 1.6 Milestone 5: Membership Subscriptions, Credit Ledger & CRM Retargeting Outreach
-- Covers SUB-01, CRM-RET-01

CREATE TABLE IF NOT EXISTS public.customer_subscriptions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.customer_accounts(id) ON DELETE CASCADE,
  tier text NOT NULL CHECK (tier IN ('explorer_free', 'blueprint_pass', 'travel_club')),
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('pending_payment', 'active', 'expired', 'cancelled')),
  amount_inr integer NOT NULL DEFAULT 0,
  deal_audit_quota_total integer NOT NULL DEFAULT 0,
  deal_audit_quota_used integer NOT NULL DEFAULT 0,
  valid_from timestamptz NOT NULL DEFAULT now(),
  valid_until timestamptz,
  cashfree_order_id text UNIQUE,
  cashfree_payment_id text,
  gst_invoice_number text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_customer_subscriptions_customer
  ON public.customer_subscriptions (customer_id, created_at DESC);

CREATE TABLE IF NOT EXISTS public.customer_credit_ledger (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES public.customer_accounts(id) ON DELETE CASCADE,
  subscription_id uuid REFERENCES public.customer_subscriptions(id) ON DELETE SET NULL,
  tier text NOT NULL,
  credit_amount_inr integer NOT NULL,
  min_trip_value_inr integer NOT NULL,
  status text NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'redeemed', 'expired')),
  redeemed_trip_id text,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_customer_credit_ledger_customer
  ON public.customer_credit_ledger (customer_id, status, expires_at DESC);

CREATE TABLE IF NOT EXISTS public.crm_retargeting_outreach (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_key text NOT NULL UNIQUE,
  customer_name text NOT NULL,
  mobile_e164 text,
  email text,
  segment_tag text NOT NULL,
  retargeting_reason text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'contacted', 'snoozed_30d', 'do_not_contact')),
  snoozed_until timestamptz,
  last_outreach_channel text,
  last_outreach_by text,
  last_outreach_at timestamptz,
  notes text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_crm_retargeting_status
  ON public.crm_retargeting_outreach (status, updated_at DESC);

ALTER TABLE public.customer_subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_credit_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_retargeting_outreach ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS customer_subscriptions_self_select ON public.customer_subscriptions;
CREATE POLICY customer_subscriptions_self_select ON public.customer_subscriptions
  FOR SELECT TO authenticated
  USING (auth.uid() = customer_id);

DROP POLICY IF EXISTS customer_credit_ledger_self_select ON public.customer_credit_ledger;
CREATE POLICY customer_credit_ledger_self_select ON public.customer_credit_ledger
  FOR SELECT TO authenticated
  USING (auth.uid() = customer_id);
