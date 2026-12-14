-- ============================================================================
-- Search My Vacation — CRM-17-13 (Wave 1): Active Trip & Zoho Books Reconciliation
-- Safe, additive, and idempotent across Pre-Prod & Production.
-- ============================================================================

-- 1. Website Journey / Lead Bridge (public.journey_passport_leads)
ALTER TABLE public.journey_passport_leads
  ADD COLUMN IF NOT EXISTS crm_deal_id UUID REFERENCES public.workspace_trips(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS reconciled_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_journey_passport_leads_unreconciled
  ON public.journey_passport_leads (created_at DESC)
  WHERE crm_deal_id IS NULL;

-- 2. Deal Zoho, Sync Source & RAAHI-02 Two-Bucket Columns (public.workspace_trips)
ALTER TABLE public.workspace_trips
  ADD COLUMN IF NOT EXISTS sync_source TEXT NOT NULL DEFAULT 'crm_native',
  ADD COLUMN IF NOT EXISTS land_journey_total NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS flights_train_total NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS gross_margin_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS gst_amount NUMERIC(12,2) NOT NULL DEFAULT 0.00,
  ADD COLUMN IF NOT EXISTS zoho_estimate_id TEXT,
  ADD COLUMN IF NOT EXISTS zoho_estimate_number TEXT,
  ADD COLUMN IF NOT EXISTS zoho_salesorder_id TEXT,
  ADD COLUMN IF NOT EXISTS zoho_salesorder_number TEXT,
  ADD COLUMN IF NOT EXISTS zoho_invoice_id TEXT,
  ADD COLUMN IF NOT EXISTS zoho_invoice_number TEXT;

ALTER TABLE public.workspace_trips
  DROP CONSTRAINT IF EXISTS chk_workspace_trips_sync_source;
ALTER TABLE public.workspace_trips
  ADD CONSTRAINT chk_workspace_trips_sync_source
  CHECK (sync_source IN ('crm_native', 'reconciliation_import', 'zoho_webhook'));

-- 3. Payment Idempotency (public.workspace_trip_payments)
ALTER TABLE public.workspace_trip_payments
  ADD COLUMN IF NOT EXISTS zoho_payment_id TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_workspace_trip_payments_zoho_payment_id
  ON public.workspace_trip_payments (zoho_payment_id)
  WHERE zoho_payment_id IS NOT NULL;

-- 4. Line-Item Vendor Allocation & Partial Unique Indexes (bookings + payouts)
ALTER TABLE public.workspace_trip_bookings
  ADD COLUMN IF NOT EXISTS zoho_po_line_item_id TEXT,
  ADD COLUMN IF NOT EXISTS zoho_bill_line_item_id TEXT,
  ADD COLUMN IF NOT EXISTS allocation_scope TEXT NOT NULL DEFAULT 'full_document';

ALTER TABLE public.workspace_trip_bookings
  DROP CONSTRAINT IF EXISTS chk_workspace_trip_bookings_alloc_scope;
ALTER TABLE public.workspace_trip_bookings
  ADD CONSTRAINT chk_workspace_trip_bookings_alloc_scope
  CHECK (allocation_scope IN ('full_document', 'line_item_split'));

CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_trip_zoho_bill_line
  ON public.workspace_trip_bookings (trip_id, zoho_bill_line_item_id)
  WHERE zoho_bill_line_item_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_bookings_trip_zoho_po_line
  ON public.workspace_trip_bookings (trip_id, zoho_po_line_item_id)
  WHERE zoho_po_line_item_id IS NOT NULL;

ALTER TABLE public.workspace_vendor_payouts
  ADD COLUMN IF NOT EXISTS zoho_po_id TEXT,
  ADD COLUMN IF NOT EXISTS zoho_po_number TEXT,
  ADD COLUMN IF NOT EXISTS zoho_po_line_item_id TEXT,
  ADD COLUMN IF NOT EXISTS zoho_bill_id TEXT,
  ADD COLUMN IF NOT EXISTS zoho_bill_number TEXT,
  ADD COLUMN IF NOT EXISTS zoho_bill_line_item_id TEXT,
  ADD COLUMN IF NOT EXISTS allocation_scope TEXT NOT NULL DEFAULT 'full_document';

ALTER TABLE public.workspace_vendor_payouts
  DROP CONSTRAINT IF EXISTS chk_workspace_vendor_payouts_alloc_scope;
ALTER TABLE public.workspace_vendor_payouts
  ADD CONSTRAINT chk_workspace_vendor_payouts_alloc_scope
  CHECK (allocation_scope IN ('full_document', 'line_item_split'));

CREATE UNIQUE INDEX IF NOT EXISTS idx_payouts_trip_zoho_bill_line
  ON public.workspace_vendor_payouts (trip_id, zoho_bill_line_item_id)
  WHERE zoho_bill_line_item_id IS NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS idx_payouts_trip_zoho_po_line
  ON public.workspace_vendor_payouts (trip_id, zoho_po_line_item_id)
  WHERE zoho_po_line_item_id IS NOT NULL;

-- 5. Reconciliation Audit Log (public.workspace_reconciliation_runs)
CREATE TABLE IF NOT EXISTS public.workspace_reconciliation_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  run_by UUID REFERENCES public.workspace_users(user_id) ON DELETE SET NULL,
  status TEXT NOT NULL CHECK (status IN ('preview', 'committed')),
  summary_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.workspace_reconciliation_runs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.workspace_reconciliation_runs FROM anon, public;
GRANT ALL ON public.workspace_reconciliation_runs TO authenticated, service_role;

DROP POLICY IF EXISTS workspace_reconciliation_runs_admin_only ON public.workspace_reconciliation_runs;
CREATE POLICY workspace_reconciliation_runs_admin_only
  ON public.workspace_reconciliation_runs FOR ALL TO authenticated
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

-- 6. Unlinked Zoho Webhook Queue (public.zoho_unlinked_webhooks)
CREATE TABLE IF NOT EXISTS public.zoho_unlinked_webhooks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  event_type TEXT NOT NULL,
  zoho_entity_id TEXT,
  zoho_entity_number TEXT,
  payload_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  conflict_reason TEXT NOT NULL DEFAULT 'Unmatched webhook payload',
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'linked', 'ignored')),
  linked_trip_id UUID REFERENCES public.workspace_trips(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.zoho_unlinked_webhooks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.zoho_unlinked_webhooks FROM anon, public;
GRANT ALL ON public.zoho_unlinked_webhooks TO authenticated, service_role;

DROP POLICY IF EXISTS zoho_unlinked_webhooks_admin_only ON public.zoho_unlinked_webhooks;
CREATE POLICY zoho_unlinked_webhooks_admin_only
  ON public.zoho_unlinked_webhooks FOR ALL TO authenticated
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
