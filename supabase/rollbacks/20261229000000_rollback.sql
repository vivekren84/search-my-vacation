-- Rollback for 20261229000000_batch2a_doc_unmask_grants.sql
-- NOTE: Created for manual review. Do NOT execute automatically.

DROP TABLE IF EXISTS public.customer_document_unmask_grants;

-- NOTE: If workspace_audit_log already contains rows with 'pii_unmask_approved',
-- 'pii_unmask_failed', or 'pii_unmask_grant_revoked', re-adding the prior
-- CHECK constraint below will fail unless those rows are archived/removed first.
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
    'pii_unmask_succeeded'::text,
    'user_provisioned'::text,
    'user_deactivated'::text,
    'user_reactivated'::text,
    'role_changed'::text,
    'margin_override_requested'::text,
    'margin_override_approved'::text,
    'margin_override_rejected'::text,
    'financial_export_generated'::text
  ]));
