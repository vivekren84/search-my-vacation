-- Release 1.7.2 Milestone 2:
-- MH-01: International-Only 6-Month Passport Validity & Visa Readiness Tracker
-- MH-05: DPDP Rules, 2025 Consent Ledger, Two-Mode Document Vault, 1-Yr Audit Log & 90-Day DSR SLA
-- Additive & idempotent migration.

BEGIN;

-- 1. MH-01: Visa Readiness Tracker columns on workspace_trips (International trips only)
ALTER TABLE public.workspace_trips
  ADD COLUMN IF NOT EXISTS visa_status TEXT NOT NULL DEFAULT 'Not Started',
  ADD COLUMN IF NOT EXISTS visa_appointment_date DATE NULL,
  ADD COLUMN IF NOT EXISTS visa_reminder_enabled BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS visa_notes TEXT NULL;

ALTER TABLE public.workspace_trips
  DROP CONSTRAINT IF EXISTS chk_workspace_trips_visa_status;
ALTER TABLE public.workspace_trips
  ADD CONSTRAINT chk_workspace_trips_visa_status
  CHECK (visa_status IN ('Not Started', 'Docs Collected', 'Submitted', 'Approved', 'Rejected'));

-- 2. MH-05: Standalone DPDP Consent & Notice Ledger
CREATE TABLE IF NOT EXISTS public.consent_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NULL,
  customer_id UUID NULL REFERENCES public.workspace_customers(id) ON DELETE SET NULL,
  purpose TEXT NOT NULL,
  notice_version TEXT NOT NULL DEFAULT 'dpdp-2025-v1',
  action TEXT NOT NULL CHECK (action IN ('granted', 'withdrawn')),
  channel TEXT NOT NULL DEFAULT 'web_portal',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_consent_logs_user_purpose
  ON public.consent_logs (user_id, purpose, created_at DESC);

ALTER TABLE public.consent_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.consent_logs FROM anon, public;
GRANT ALL ON public.consent_logs TO authenticated, service_role;

DROP POLICY IF EXISTS consent_logs_owner_or_admin_policy ON public.consent_logs;
CREATE POLICY consent_logs_owner_or_admin_policy
  ON public.consent_logs FOR ALL TO authenticated
  USING (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.workspace_users wu
      WHERE wu.user_id = auth.uid()
        AND wu.deactivated_at IS NULL
        AND wu.role IN ('super_admin', 'administrator')
    )
  )
  WITH CHECK (
    user_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.workspace_users wu
      WHERE wu.user_id = auth.uid()
        AND wu.deactivated_at IS NULL
        AND wu.role IN ('super_admin', 'administrator')
    )
  );

-- 3. MH-05: Two-Mode Document Vault columns on customer_identity_documents
ALTER TABLE public.customer_identity_documents
  ADD COLUMN IF NOT EXISTS storage_mode TEXT NOT NULL DEFAULT 'single_trip',
  ADD COLUMN IF NOT EXISTS auto_purge_after TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS purged_at TIMESTAMPTZ NULL,
  ADD COLUMN IF NOT EXISTS parental_consent_verified BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE public.customer_identity_documents
  DROP CONSTRAINT IF EXISTS chk_customer_identity_documents_storage_mode;
ALTER TABLE public.customer_identity_documents
  ADD CONSTRAINT chk_customer_identity_documents_storage_mode
  CHECK (storage_mode IN ('single_trip', 'profile_vault'));

-- 4. MH-05: 1-Year Retained Identity Access & Purge Audit Log
CREATE TABLE IF NOT EXISTS public.identity_access_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id UUID NULL,
  actor_role TEXT NOT NULL DEFAULT 'staff',
  document_id UUID NULL REFERENCES public.customer_identity_documents(id) ON DELETE SET NULL,
  action TEXT NOT NULL CHECK (action IN ('reveal', 'download', 'delete', 'purge')),
  reason TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_identity_access_audit_logs_created
  ON public.identity_access_audit_logs (created_at DESC);

ALTER TABLE public.identity_access_audit_logs ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.identity_access_audit_logs FROM anon, public;
GRANT ALL ON public.identity_access_audit_logs TO authenticated, service_role;

DROP POLICY IF EXISTS identity_access_audit_logs_admin_policy ON public.identity_access_audit_logs;
CREATE POLICY identity_access_audit_logs_admin_policy
  ON public.identity_access_audit_logs FOR SELECT TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.workspace_users wu
      WHERE wu.user_id = auth.uid()
        AND wu.deactivated_at IS NULL
        AND wu.role IN ('super_admin', 'administrator')
    )
  );

-- 5. MH-05: DPDP Data Subject Rights (DSR) Tracker with 90-day SLA
CREATE TABLE IF NOT EXISTS public.dsr_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_account_id UUID NULL REFERENCES public.customer_accounts(id) ON DELETE SET NULL,
  request_type TEXT NOT NULL CHECK (request_type IN ('access', 'correction', 'erasure')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'in_review', 'completed', 'rejected')),
  notes TEXT,
  sla_due_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '90 days'),
  resolved_by UUID REFERENCES public.workspace_users(user_id) ON DELETE SET NULL,
  resolved_at TIMESTAMPTZ NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_dsr_requests_status_sla
  ON public.dsr_requests (status, sla_due_at ASC);

ALTER TABLE public.dsr_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.dsr_requests FROM anon, public;
GRANT ALL ON public.dsr_requests TO authenticated, service_role;

DROP POLICY IF EXISTS dsr_requests_admin_or_owner_policy ON public.dsr_requests;
CREATE POLICY dsr_requests_admin_or_owner_policy
  ON public.dsr_requests FOR ALL TO authenticated
  USING (
    customer_account_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.workspace_users wu
      WHERE wu.user_id = auth.uid()
        AND wu.deactivated_at IS NULL
        AND wu.role IN ('super_admin', 'administrator')
    )
  )
  WITH CHECK (
    customer_account_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM public.workspace_users wu
      WHERE wu.user_id = auth.uid()
        AND wu.deactivated_at IS NULL
        AND wu.role IN ('super_admin', 'administrator')
    )
  );

COMMIT;
