-- Batch 2A: Customer Document Unmask Grants & Audit Event Types
-- NOTE: Created for manual review. Do NOT execute automatically.

CREATE TABLE IF NOT EXISTS public.customer_document_unmask_grants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id UUID NOT NULL REFERENCES public.workspace_customers(id) ON DELETE CASCADE,
  document_id UUID NOT NULL REFERENCES public.customer_identity_documents(id) ON DELETE CASCADE,
  requested_by_user_id UUID NOT NULL,
  requested_by_email TEXT NOT NULL DEFAULT '',
  requested_by_role TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'approved', 'rejected', 'revoked', 'expired', 'consumed')),
  approved_by_user_id UUID,
  approved_by_email TEXT,
  approved_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ,
  revoked_by_user_id UUID,
  revoked_by_email TEXT,
  revoked_at TIMESTAMPTZ,
  revoke_reason TEXT,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_customer_doc_unmask_grants_lookup
  ON public.customer_document_unmask_grants (customer_id, document_id, requested_by_user_id, status, created_at DESC);

ALTER TABLE public.customer_document_unmask_grants ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.customer_document_unmask_grants FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.customer_document_unmask_grants TO service_role;

-- Extend workspace_audit_log_event_type_check with document unmask lifecycle events
ALTER TABLE public.workspace_audit_log
  DROP CONSTRAINT IF EXISTS workspace_audit_log_event_type_check;

ALTER TABLE public.workspace_audit_log
  ADD CONSTRAINT workspace_audit_log_event_type_check
  CHECK (event_type = ANY (ARRAY[
    'created'::text, 'claimed'::text, 'reassigned'::text, 'stage_transition'::text,
    'proposal_version_created'::text, 'proposal_sent'::text, 'vendor_quotation_recorded'::text,
    'record_converted'::text, 'record_closed'::text, 'archived'::text, 'task_created'::text,
    'task_updated'::text, 'trip_basics_updated'::text, 'journey_created'::text,
    'journey_stage_changed'::text, 'journey_stage_stepped_back'::text, 'journey_on_hold'::text,
    'journey_resumed'::text, 'journey_cancelled'::text, 'journey_closed'::text,
    'journey_superseded'::text, 'journey_reassigned'::text, 'journey_archived'::text,
    'journey_service_category_changed'::text, 'journey_contact_changed'::text,
    'journey_template_assigned'::text, 'journey_template_changed'::text, 'journey_legacy_adopted'::text,
    'readiness_item_updated'::text, 'vendor_booking_created'::text, 'vendor_booking_status_changed'::text,
    'vendor_booking_updated'::text, 'document_added'::text, 'document_status_changed'::text,
    'document_updated'::text, 'document_reference_updated'::text, 'change_record_created'::text,
    'activity_logged'::text, 'note_added'::text, 'material_change_started'::text,
    'alert_raised'::text, 'alert_resolved'::text, 'legacy_backfilled'::text,
    'staff_login_otp_dispatched'::text,
    'staff_login_succeeded'::text,
    'staff_login_failed'::text,
    'staff_session_invalidated'::text,
    'pii_unmask_requested'::text,
    'pii_unmask_approved'::text,
    'pii_unmask_succeeded'::text,
    'pii_unmask_failed'::text,
    'pii_unmask_grant_revoked'::text,
    'user_provisioned'::text,
    'user_deactivated'::text,
    'user_reactivated'::text,
    'role_changed'::text,
    'margin_override_requested'::text,
    'margin_override_approved'::text,
    'margin_override_rejected'::text,
    'financial_export_generated'::text
  ]));
