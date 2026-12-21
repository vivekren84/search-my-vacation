-- Release 1.7.2 Milestone 1: Financial Controls, TAN-Gated TCS, Vendor Tax Type,
-- International Passport/PAN Upload Tracking & Cancellation Calculator
-- Additive & idempotent migration.

BEGIN;

-- 1. Workspace Finance Settings (MH-02 margin threshold + MH-03 TAN-gated TCS)
CREATE TABLE IF NOT EXISTS public.workspace_finance_settings (
  id TEXT PRIMARY KEY DEFAULT 'default',
  tcs_enabled BOOLEAN NOT NULL DEFAULT false,
  tan_number TEXT NULL,
  min_margin_alert_pct NUMERIC(5,2) NOT NULL DEFAULT 12.00 CHECK (min_margin_alert_pct >= 0 AND min_margin_alert_pct <= 100),
  updated_by UUID REFERENCES public.workspace_users(user_id) ON DELETE SET NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT chk_workspace_finance_settings_tan_format
    CHECK (tan_number IS NULL OR tan_number ~ '^[A-Z]{4}[0-9]{5}[A-Z]$'),
  CONSTRAINT chk_workspace_finance_settings_tcs_requires_tan
    CHECK (tcs_enabled = false OR tan_number IS NOT NULL)
);

INSERT INTO public.workspace_finance_settings (id, tcs_enabled, tan_number, min_margin_alert_pct)
VALUES ('default', false, NULL, 12.00)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.workspace_finance_settings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.workspace_finance_settings FROM anon, public;
GRANT ALL ON public.workspace_finance_settings TO authenticated, service_role;

DROP POLICY IF EXISTS workspace_finance_settings_admin_policy ON public.workspace_finance_settings;
CREATE POLICY workspace_finance_settings_admin_policy
  ON public.workspace_finance_settings FOR ALL TO authenticated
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

-- 2. Additive TCS & Cancellation columns on workspace_trips (MH-03, MH-04)
ALTER TABLE public.workspace_trips
  ADD COLUMN IF NOT EXISTS tcs_rate NUMERIC(5,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS tcs_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS payer_pan_provided BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS cancellation_net_refund NUMERIC(12,2) NULL;

-- 3. Vendor Tax Type on workspace_trip_bookings (MH-03)
ALTER TABLE public.workspace_trip_bookings
  ADD COLUMN IF NOT EXISTS vendor_tax_type TEXT NOT NULL DEFAULT 'direct_supplier';

ALTER TABLE public.workspace_trip_bookings
  DROP CONSTRAINT IF EXISTS chk_workspace_trip_bookings_vendor_tax_type;
ALTER TABLE public.workspace_trip_bookings
  ADD CONSTRAINT chk_workspace_trip_bookings_vendor_tax_type
  CHECK (vendor_tax_type IN (
    'tour_operator_5_sac_998555',
    'service_fee_18_sac_998552',
    'direct_supplier',
    'foreign_dmc_no_gst'
  ));

-- 4. Document Scope & Trip link on customer_identity_documents (MH-03)
ALTER TABLE public.customer_identity_documents
  ADD COLUMN IF NOT EXISTS document_scope TEXT NOT NULL DEFAULT 'general',
  ADD COLUMN IF NOT EXISTS trip_id UUID REFERENCES public.workspace_trips(id) ON DELETE SET NULL;

-- Allow 'pan' in doc_type if constrained
ALTER TABLE public.customer_identity_documents
  DROP CONSTRAINT IF EXISTS customer_identity_documents_doc_type_check;
ALTER TABLE public.customer_identity_documents
  ADD CONSTRAINT customer_identity_documents_doc_type_check
  CHECK (doc_type IN ('passport', 'aadhaar', 'pan', 'other'));

-- 5. Trip Cancellations & Credit Note Ledger (MH-04)
CREATE TABLE IF NOT EXISTS public.workspace_trip_cancellations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trip_id UUID NOT NULL REFERENCES public.workspace_trips(id) ON DELETE CASCADE,
  departure_date DATE NULL,
  cancellation_date DATE NOT NULL DEFAULT CURRENT_DATE,
  days_before_departure INTEGER NULL,
  gross_booking_value NUMERIC(12,2) NOT NULL DEFAULT 0,
  vendor_recoverable NUMERIC(12,2) NOT NULL DEFAULT 0,
  vendor_penalty NUMERIC(12,2) NOT NULL DEFAULT 0,
  smv_cancellation_fee NUMERIC(12,2) NOT NULL DEFAULT 0,
  gst_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  net_refund_amount NUMERIC(12,2) NOT NULL DEFAULT 0,
  slab_label TEXT NOT NULL DEFAULT '',
  notes TEXT,
  created_by UUID REFERENCES public.workspace_users(user_id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_workspace_trip_cancellations_trip
  ON public.workspace_trip_cancellations (trip_id, created_at DESC);

ALTER TABLE public.workspace_trip_cancellations ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.workspace_trip_cancellations FROM anon, public;
GRANT ALL ON public.workspace_trip_cancellations TO authenticated, service_role;

DROP POLICY IF EXISTS workspace_trip_cancellations_staff_policy ON public.workspace_trip_cancellations;
CREATE POLICY workspace_trip_cancellations_staff_policy
  ON public.workspace_trip_cancellations FOR ALL TO authenticated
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

COMMIT;
