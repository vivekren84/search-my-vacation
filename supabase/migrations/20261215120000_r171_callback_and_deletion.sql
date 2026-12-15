-- ============================================================================
-- Search My Vacation — R1.7.1 Milestone 2: Callback Requests & Account Closure
-- Safe, additive, and idempotent across Pre-Prod & Production.
-- ============================================================================

-- 1. Allow 'callback_request' in inbound_enquiries.source CHECK constraint (R171-10)
ALTER TABLE public.inbound_enquiries
  DROP CONSTRAINT IF EXISTS inbound_enquiries_source_check;

ALTER TABLE public.inbound_enquiries
  ADD CONSTRAINT inbound_enquiries_source_check
  CHECK (source IN ('journey_passport', 'raahi_explorer', 'raahi_trip_pass', 'contact_enquiry', 'callback_request'));

-- 2. Track client account closure / deletion requests on customer_accounts (R171-01)
ALTER TABLE public.customer_accounts
  ADD COLUMN IF NOT EXISTS account_deletion_status TEXT NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS account_deletion_requested_at TIMESTAMPTZ;

ALTER TABLE public.customer_accounts
  DROP CONSTRAINT IF EXISTS chk_customer_accounts_deletion_status;

ALTER TABLE public.customer_accounts
  ADD CONSTRAINT chk_customer_accounts_deletion_status
  CHECK (account_deletion_status IN ('none', 'pending', 'revoked', 'completed'));

CREATE INDEX IF NOT EXISTS idx_customer_accounts_deletion_pending
  ON public.customer_accounts (account_deletion_requested_at DESC)
  WHERE account_deletion_status = 'pending';
