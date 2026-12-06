-- Release 1.6 Milestone 1: Customer Accounts, Family Preferences & Auth OTPs
-- Strictly isolated from Staff (workspace_users) and Journey Passport OTP (BOUND-01).

CREATE TABLE IF NOT EXISTS public.customer_accounts (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  full_name text NOT NULL DEFAULT '',
  email text NOT NULL UNIQUE,
  mobile_e164 text UNIQUE,
  mobile_verified_at timestamptz,
  email_verified_at timestamptz,
  auth_provider text NOT NULL DEFAULT 'password_otp' CHECK (auth_provider IN ('password_otp', 'google')),
  profile_completed boolean NOT NULL DEFAULT false,
  crm_customer_code text,
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  last_draft_route text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_customer_accounts_email_lower
  ON public.customer_accounts (lower(email));

CREATE INDEX IF NOT EXISTS idx_customer_accounts_mobile
  ON public.customer_accounts (mobile_e164)
  WHERE mobile_e164 IS NOT NULL;

CREATE TABLE IF NOT EXISTS public.customer_family_preferences (
  customer_id uuid PRIMARY KEY REFERENCES public.customer_accounts(id) ON DELETE CASCADE,
  default_party_type text NOT NULL DEFAULT 'Family',
  adults_count integer NOT NULL DEFAULT 2 CHECK (adults_count >= 1 AND adults_count <= 30),
  children_count integer NOT NULL DEFAULT 0 CHECK (children_count >= 0 AND children_count <= 20),
  seniors_count integer NOT NULL DEFAULT 0 CHECK (seniors_count >= 0 AND seniors_count <= 20),
  dietary_notes text NOT NULL DEFAULT '',
  mobility_accessibility_notes text NOT NULL DEFAULT '',
  comfort_tier text NOT NULL DEFAULT 'Curated Comfort',
  pace_preference text NOT NULL DEFAULT 'Balanced',
  consent_personalization boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.customer_auth_otps (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  channel text NOT NULL CHECK (channel IN ('sms', 'email')),
  target text NOT NULL,
  purpose text NOT NULL CHECK (purpose IN ('register', 'login', 'forgot_password', 'complete_mobile')),
  code_hash text NOT NULL,
  expires_at timestamptz NOT NULL,
  attempts integer NOT NULL DEFAULT 0,
  verified_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_customer_auth_otps_lookup
  ON public.customer_auth_otps (channel, target, purpose, created_at DESC);

ALTER TABLE public.customer_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_family_preferences ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_auth_otps ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS customer_accounts_self_select ON public.customer_accounts;
CREATE POLICY customer_accounts_self_select ON public.customer_accounts
  FOR SELECT TO authenticated
  USING (auth.uid() = id);

DROP POLICY IF EXISTS customer_accounts_self_update ON public.customer_accounts;
CREATE POLICY customer_accounts_self_update ON public.customer_accounts
  FOR UPDATE TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS customer_accounts_self_delete ON public.customer_accounts;
CREATE POLICY customer_accounts_self_delete ON public.customer_accounts
  FOR DELETE TO authenticated
  USING (auth.uid() = id);

DROP POLICY IF EXISTS customer_family_prefs_self_all ON public.customer_family_preferences;
CREATE POLICY customer_family_prefs_self_all ON public.customer_family_preferences
  FOR ALL TO authenticated
  USING (auth.uid() = customer_id)
  WITH CHECK (auth.uid() = customer_id);
