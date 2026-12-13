-- ============================================================================
-- Search My Vacation — Release 1.7 Foundational Migration
-- Cross-Portal Identity Merge, Unassigned Inbound Leads, Zoho Books Sync,
-- Multi-Tranche Vendor Payables, Raahi Plan Configs & Persistent Document Vault.
-- Safe, additive, and idempotent across Pre-Prod & Production.
-- ============================================================================

-- 1. Extend public.workspace_customers (CRM-17-01, CRM-17-03, CRM-17-07, CRM-17-08)
ALTER TABLE public.workspace_customers
  ADD COLUMN IF NOT EXISTS auth_user_id UUID UNIQUE REFERENCES auth.users(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS zoho_customer_id TEXT,
  ADD COLUMN IF NOT EXISTS marketing_opt_out BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS raahi_tier TEXT,
  ADD COLUMN IF NOT EXISTS raahi_credit_balance NUMERIC(12,2) NOT NULL DEFAULT 0.00;

CREATE INDEX IF NOT EXISTS idx_workspace_customers_auth_user_id
  ON public.workspace_customers (auth_user_id)
  WHERE auth_user_id IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_workspace_customers_zoho_customer_id
  ON public.workspace_customers (zoho_customer_id)
  WHERE zoho_customer_id IS NOT NULL;

-- 2. Extend public.workspace_trips for Zoho Quote/SO/Invoice & 48h Expiry Alerts (CRM-17-08)
ALTER TABLE public.workspace_trips
  ADD COLUMN IF NOT EXISTS quote_expiry_date DATE,
  ADD COLUMN IF NOT EXISTS quote_status TEXT NOT NULL DEFAULT 'Draft',
  ADD COLUMN IF NOT EXISTS quote_48h_reminder_sent_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS zoho_estimate_id TEXT,
  ADD COLUMN IF NOT EXISTS zoho_estimate_number TEXT,
  ADD COLUMN IF NOT EXISTS zoho_salesorder_id TEXT,
  ADD COLUMN IF NOT EXISTS zoho_salesorder_number TEXT,
  ADD COLUMN IF NOT EXISTS zoho_invoice_id TEXT,
  ADD COLUMN IF NOT EXISTS zoho_invoice_number TEXT;

CREATE INDEX IF NOT EXISTS idx_workspace_trips_quote_expiry
  ON public.workspace_trips (quote_expiry_date)
  WHERE quote_expiry_date IS NOT NULL;

-- 3. Extend public.workspace_trip_bookings for Vendor Payables & Zoho PO/Bill (CRM-17-06, CRM-17-08)
ALTER TABLE public.workspace_trip_bookings
  ADD COLUMN IF NOT EXISTS vendor_id UUID REFERENCES public.workspace_vendors(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS contracted_net_cost NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS currency TEXT NOT NULL DEFAULT 'INR',
  ADD COLUMN IF NOT EXISTS inr_equivalent NUMERIC(12,2),
  ADD COLUMN IF NOT EXISTS total_paid_inr NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS balance_payable_inr NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS settlement_status TEXT NOT NULL DEFAULT 'Unpaid',
  ADD COLUMN IF NOT EXISTS zoho_po_id TEXT,
  ADD COLUMN IF NOT EXISTS zoho_po_number TEXT,
  ADD COLUMN IF NOT EXISTS zoho_bill_id TEXT,
  ADD COLUMN IF NOT EXISTS zoho_bill_number TEXT;

ALTER TABLE public.workspace_trip_bookings
  DROP CONSTRAINT IF EXISTS chk_workspace_trip_bookings_settlement_status;
ALTER TABLE public.workspace_trip_bookings
  ADD CONSTRAINT chk_workspace_trip_bookings_settlement_status
  CHECK (settlement_status IN ('Unpaid', 'Partially Paid', 'Settled'));

-- 4. Multi-Tranche Vendor Payouts Ledger: public.workspace_vendor_payouts (CRM-17-06)
CREATE TABLE IF NOT EXISTS public.workspace_vendor_payouts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  booking_id UUID NOT NULL REFERENCES public.workspace_trip_bookings(id) ON DELETE CASCADE,
  trip_id UUID NOT NULL REFERENCES public.workspace_trips(id) ON DELETE CASCADE,
  tranche_label TEXT NOT NULL,
  amount_inr NUMERIC(12,2) NOT NULL CHECK (amount_inr >= 0),
  due_date DATE NOT NULL,
  paid_date DATE,
  payment_mode TEXT CHECK (payment_mode IS NULL OR payment_mode IN ('NEFT/RTGS', 'UPI', 'Card', 'International Wire', 'Cash')),
  utr_reference TEXT,
  payout_status TEXT NOT NULL DEFAULT 'Scheduled' CHECK (payout_status IN ('Scheduled', 'Paid', 'Overdue')),
  recorded_by UUID REFERENCES public.workspace_users(user_id) ON DELETE SET NULL,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_workspace_vendor_payouts_booking
  ON public.workspace_vendor_payouts (booking_id, due_date ASC);

CREATE INDEX IF NOT EXISTS idx_workspace_vendor_payouts_due_status
  ON public.workspace_vendor_payouts (payout_status, due_date ASC);

ALTER TABLE public.workspace_vendor_payouts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.workspace_vendor_payouts FROM anon, public;
GRANT ALL ON public.workspace_vendor_payouts TO authenticated, service_role;

DROP POLICY IF EXISTS workspace_vendor_payouts_finance_policy ON public.workspace_vendor_payouts;
CREATE POLICY workspace_vendor_payouts_finance_policy
  ON public.workspace_vendor_payouts FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_users wu
      WHERE wu.user_id = auth.uid()
        AND wu.deactivated_at IS NULL
        AND wu.role IN ('super_admin', 'administrator', 'privilege_user')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspace_users wu
      WHERE wu.user_id = auth.uid()
        AND wu.deactivated_at IS NULL
        AND wu.role IN ('super_admin', 'administrator', 'privilege_user')
    )
  );

-- 5. Shared Unassigned Inbound Leads Queue: public.inbound_enquiries (CRM-17-01)
CREATE TABLE IF NOT EXISTS public.inbound_enquiries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  source TEXT NOT NULL CHECK (source IN ('journey_passport', 'raahi_explorer', 'raahi_trip_pass', 'contact_enquiry')),
  status TEXT NOT NULL DEFAULT 'Unassigned' CHECK (status IN ('Unassigned', 'Claimed', 'Converted', 'Archived')),
  source_ref_id TEXT,
  customer_account_id UUID REFERENCES public.customer_accounts(id) ON DELETE SET NULL,
  workspace_customer_id UUID REFERENCES public.workspace_customers(id) ON DELETE SET NULL,
  traveller_name TEXT NOT NULL DEFAULT '',
  mobile_e164 TEXT,
  email TEXT,
  destination_summary TEXT NOT NULL DEFAULT '',
  travel_month TEXT,
  stay_category TEXT,
  adults_count INTEGER NOT NULL DEFAULT 2,
  children_count INTEGER NOT NULL DEFAULT 0,
  mood_signals JSONB NOT NULL DEFAULT '[]'::jsonb,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  claimed_by_user_id UUID REFERENCES public.workspace_users(user_id) ON DELETE SET NULL,
  claimed_at TIMESTAMPTZ,
  converted_trip_id UUID REFERENCES public.workspace_trips(id) ON DELETE SET NULL,
  converted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inbound_enquiries_status_created
  ON public.inbound_enquiries (status, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_inbound_enquiries_claimed_by
  ON public.inbound_enquiries (claimed_by_user_id)
  WHERE claimed_by_user_id IS NOT NULL;

ALTER TABLE public.inbound_enquiries ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.inbound_enquiries FROM anon, public;
GRANT ALL ON public.inbound_enquiries TO authenticated, service_role;

DROP POLICY IF EXISTS inbound_enquiries_staff_policy ON public.inbound_enquiries;
CREATE POLICY inbound_enquiries_staff_policy
  ON public.inbound_enquiries FOR ALL TO authenticated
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

-- 6. Configurable Raahi Membership Plan Configs: public.membership_plan_configs (CRM-17-03)
CREATE TABLE IF NOT EXISTS public.membership_plan_configs (
  plan_code TEXT PRIMARY KEY CHECK (plan_code IN ('raahi_explorer', 'raahi_trip_pass', 'raahi_travel_club')),
  display_name TEXT NOT NULL,
  pricing_paused BOOLEAN NOT NULL DEFAULT true,
  price_inr NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  deal_audit_quota INTEGER NOT NULL DEFAULT 0,
  credit_amount_inr NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  min_booking_amount_inr NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  validity_days INTEGER NOT NULL DEFAULT 365,
  is_active BOOLEAN NOT NULL DEFAULT true,
  updated_by UUID REFERENCES public.workspace_users(user_id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.membership_plan_configs (plan_code, display_name, pricing_paused, price_inr, deal_audit_quota, credit_amount_inr, min_booking_amount_inr, validity_days)
VALUES
  ('raahi_explorer', 'Raahi Explorer', true, 0.00, 0, 0.00, 0.00, 365),
  ('raahi_trip_pass', 'Raahi Trip Pass', true, 0.00, 2, 0.00, 50000.00, 180),
  ('raahi_travel_club', 'Raahi Travel Club', true, 0.00, 6, 0.00, 75000.00, 365)
ON CONFLICT (plan_code) DO NOTHING;

ALTER TABLE public.membership_plan_configs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.membership_plan_configs FROM anon, public;
GRANT SELECT ON public.membership_plan_configs TO authenticated;
GRANT ALL ON public.membership_plan_configs TO service_role;

DROP POLICY IF EXISTS membership_plan_configs_read_auth ON public.membership_plan_configs;
CREATE POLICY membership_plan_configs_read_auth
  ON public.membership_plan_configs FOR SELECT TO authenticated
  USING (true);

DROP POLICY IF EXISTS membership_plan_configs_admin_write ON public.membership_plan_configs;
CREATE POLICY membership_plan_configs_admin_write
  ON public.membership_plan_configs FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_users wu
      WHERE wu.user_id = auth.uid()
        AND wu.deactivated_at IS NULL
        AND wu.role IN ('super_admin', 'administrator')
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspace_users wu
      WHERE wu.user_id = auth.uid()
        AND wu.deactivated_at IS NULL
        AND wu.role IN ('super_admin', 'administrator')
    )
  );

-- 7. Zoho Books Sync Queue: public.zoho_sync_queue (CRM-17-08)
CREATE TABLE IF NOT EXISTS public.zoho_sync_queue (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key TEXT NOT NULL UNIQUE,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('contact', 'vendor', 'estimate', 'salesorder', 'invoice', 'customerpayment', 'purchaseorder', 'bill', 'vendorpayment')),
  entity_id UUID NOT NULL,
  trip_id UUID REFERENCES public.workspace_trips(id) ON DELETE CASCADE,
  payload JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'succeeded', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_retry_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_error TEXT,
  zoho_response JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_zoho_sync_queue_status_retry
  ON public.zoho_sync_queue (status, next_retry_at ASC);

ALTER TABLE public.zoho_sync_queue ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.zoho_sync_queue FROM anon, public;
GRANT ALL ON public.zoho_sync_queue TO authenticated, service_role;

DROP POLICY IF EXISTS zoho_sync_queue_staff_policy ON public.zoho_sync_queue;
CREATE POLICY zoho_sync_queue_staff_policy
  ON public.zoho_sync_queue FOR ALL TO authenticated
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

-- 8. Persistent Client Document Vault: public.customer_identity_documents (CRM-17-12)
-- Zero auto-purge: rows persist across trips until explicitly soft-deleted by the client or authorized admin.
CREATE TABLE IF NOT EXISTS public.customer_identity_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.workspace_customers(id) ON DELETE CASCADE,
  companion_id UUID REFERENCES public.workspace_client_companions(id) ON DELETE CASCADE,
  doc_type TEXT NOT NULL CHECK (doc_type IN ('passport', 'aadhaar', 'other')),
  doc_label TEXT NOT NULL DEFAULT '',
  masked_number TEXT NOT NULL DEFAULT '',
  encrypted_number TEXT NOT NULL DEFAULT '',
  storage_path TEXT NOT NULL DEFAULT '',
  expiry_date DATE,
  uploaded_by_role TEXT NOT NULL DEFAULT 'client' CHECK (uploaded_by_role IN ('client', 'advisor')),
  uploaded_by_user_id UUID,
  deleted_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_customer_identity_documents_customer
  ON public.customer_identity_documents (customer_id, created_at DESC)
  WHERE deleted_at IS NULL;

ALTER TABLE public.customer_identity_documents ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_identity_documents FROM anon, public;
GRANT ALL ON public.customer_identity_documents TO authenticated, service_role;

DROP POLICY IF EXISTS customer_identity_documents_self_or_staff ON public.customer_identity_documents;
CREATE POLICY customer_identity_documents_self_or_staff
  ON public.customer_identity_documents FOR ALL TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_customers wc
      WHERE wc.id = customer_identity_documents.customer_id
        AND wc.auth_user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.workspace_users wu
      WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.workspace_customers wc
      WHERE wc.id = customer_identity_documents.customer_id
        AND wc.auth_user_id = auth.uid()
    )
    OR EXISTS (
      SELECT 1 FROM public.workspace_users wu
      WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL
    )
  );
