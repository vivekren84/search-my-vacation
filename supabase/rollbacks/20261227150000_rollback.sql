-- ============================================================================
-- Rollback for 20261227150000_batch0_rls_hardening_and_mutual_exclusion.sql
-- Restores prior SMV Inventory 09 definitions (with Override 2 anti-recursion)
-- ============================================================================

BEGIN;

-- 1. Drop mutual-exclusion triggers & function
DROP TRIGGER IF EXISTS trg_workspace_users_mutual_exclusion ON public.workspace_users;
DROP TRIGGER IF EXISTS trg_customer_accounts_mutual_exclusion ON public.customer_accounts;
DROP FUNCTION IF EXISTS public.fn_enforce_staff_customer_mutual_exclusion();

-- 2. Restore original helper functions
CREATE OR REPLACE FUNCTION public.workspace_current_user_role()
RETURNS text LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  select role from public.workspace_users where user_id = auth.uid();
$function$;

CREATE OR REPLACE FUNCTION public.workspace_can_edit_journey(p_journey_id uuid)
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $function$
  select exists (
    select 1 from public.workspace_journeys j
    join public.workspace_users u on u.user_id = auth.uid()
    where j.id = p_journey_id and u.deactivated_at is null and j.adoption_status = 'adopted'
      and j.archived_at is null and j.outcome is null and j.stage <> 'journey_closed'
      and (j.owner_id = u.user_id or u.role = 'administrator')
  );
$function$;

-- 3. Drop ALL policies created by forward migration (before dropping helper functions)
DROP POLICY IF EXISTS workspace_users_select_own ON public.workspace_users;
DROP POLICY IF EXISTS workspace_users_select_administrator ON public.workspace_users;
DROP POLICY IF EXISTS workspace_notifications_select_own ON public.workspace_notifications;
DROP POLICY IF EXISTS workspace_notifications_insert_staff ON public.workspace_notifications;
DROP POLICY IF EXISTS workspace_notifications_update_own ON public.workspace_notifications;
DROP POLICY IF EXISTS workspace_tasks_select_staff ON public.workspace_tasks;
DROP POLICY IF EXISTS workspace_tasks_insert_staff ON public.workspace_tasks;
DROP POLICY IF EXISTS workspace_tasks_update_assignee_or_creator ON public.workspace_tasks;
DROP POLICY IF EXISTS workspace_vendors_select_staff ON public.workspace_vendors;
DROP POLICY IF EXISTS workspace_vendors_insert_privilege ON public.workspace_vendors;
DROP POLICY IF EXISTS workspace_vendors_update_privilege ON public.workspace_vendors;
DROP POLICY IF EXISTS workspace_vendors_delete_super_admin ON public.workspace_vendors;
DROP POLICY IF EXISTS workspace_audit_log_select_admin ON public.workspace_audit_log;
DROP POLICY IF EXISTS workspace_audit_log_insert_staff ON public.workspace_audit_log;
DROP POLICY IF EXISTS workspace_trip_events_select_staff ON public.workspace_trip_events;
DROP POLICY IF EXISTS workspace_trip_events_insert_staff ON public.workspace_trip_events;
DROP POLICY IF EXISTS workspace_trip_financial_approvals_select ON public.workspace_trip_financial_approvals;
DROP POLICY IF EXISTS workspace_trip_financial_approvals_insert ON public.workspace_trip_financial_approvals;
DROP POLICY IF EXISTS workspace_trip_financial_approvals_update_priv ON public.workspace_trip_financial_approvals;
DROP POLICY IF EXISTS workspace_margin_overrides_privilege_all ON public.workspace_margin_overrides;
DROP POLICY IF EXISTS destinations_staff_write ON public.destinations;
DROP POLICY IF EXISTS portal_login_banners_staff_write ON public.portal_login_banners;
DROP POLICY IF EXISTS customer_identity_documents_self_or_staff ON public.customer_identity_documents;
DROP POLICY IF EXISTS testimonials_super_admin_all ON public.testimonials;
DROP POLICY IF EXISTS membership_plan_configs_admin_write ON public.membership_plan_configs;
DROP POLICY IF EXISTS workspace_vendor_payouts_finance_policy ON public.workspace_vendor_payouts;
DROP POLICY IF EXISTS inbound_enquiries_staff_policy ON public.inbound_enquiries;
DROP POLICY IF EXISTS zoho_sync_queue_staff_policy ON public.zoho_sync_queue;
DROP POLICY IF EXISTS workspace_reconciliation_runs_admin_only ON public.workspace_reconciliation_runs;
DROP POLICY IF EXISTS zoho_unlinked_webhooks_admin_only ON public.zoho_unlinked_webhooks;
DROP POLICY IF EXISTS workspace_finance_settings_admin_policy ON public.workspace_finance_settings;
DROP POLICY IF EXISTS workspace_trip_cancellations_staff_policy ON public.workspace_trip_cancellations;
DROP POLICY IF EXISTS consent_logs_owner_or_admin_policy ON public.consent_logs;
DROP POLICY IF EXISTS identity_access_audit_logs_admin_policy ON public.identity_access_audit_logs;
DROP POLICY IF EXISTS dsr_requests_admin_or_owner_policy ON public.dsr_requests;
DROP POLICY IF EXISTS workspace_trip_amendments_staff_policy ON public.workspace_trip_amendments;
DROP POLICY IF EXISTS workspace_trip_fx_quotes_staff_policy ON public.workspace_trip_fx_quotes;
DROP POLICY IF EXISTS workspace_quote_versions_staff_policy ON public.workspace_quote_versions;
DROP POLICY IF EXISTS workspace_feedback_logs_staff_policy ON public.workspace_feedback_logs;

-- 4. Restore 23 consolidated workspace_* tables + 4 cashflow tables
DO $$
DECLARE tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'workspace_client_activities', 'workspace_client_companions', 'workspace_client_documents',
    'workspace_client_tags', 'workspace_corporate_contacts', 'workspace_customers',
    'workspace_itineraries', 'workspace_itinerary_days', 'workspace_itinerary_segments',
    'workspace_journey_planning_records', 'workspace_journeys', 'workspace_operational_alerts',
    'workspace_planning_activities', 'workspace_proposal_versions', 'workspace_proposals',
    'workspace_segment_vouchers', 'workspace_trip_bookings', 'workspace_trip_companions',
    'workspace_trip_documents', 'workspace_trip_payments', 'workspace_trip_pipeline',
    'workspace_trips', 'workspace_vendor_quotations'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_active_staff_all', tbl);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (true) WITH CHECK (true)', tbl || '_staff_policy', tbl);
  END LOOP;

  FOREACH tbl IN ARRAY ARRAY['cashflow_expenses', 'cashflow_reserves', 'cashflow_overrides', 'cashflow_snapshots'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_select', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_write', tbl);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role IN (''super_admin'',''administrator'')))', tbl || '_select', tbl);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role = ''super_admin'')) WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role = ''super_admin''))', tbl || '_write', tbl);
  END LOOP;
END $$;

DROP POLICY IF EXISTS cashflow_comments_select ON public.cashflow_comments;
DROP POLICY IF EXISTS cashflow_comments_insert ON public.cashflow_comments;
DROP POLICY IF EXISTS cashflow_comments_update ON public.cashflow_comments;
CREATE POLICY cashflow_comments_select ON public.cashflow_comments FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role IN ('super_admin', 'administrator')));
CREATE POLICY cashflow_comments_insert ON public.cashflow_comments FOR INSERT TO authenticated WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role IN ('super_admin', 'administrator')));
CREATE POLICY cashflow_comments_update ON public.cashflow_comments FOR UPDATE TO authenticated USING (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role IN ('super_admin', 'administrator'))) WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role IN ('super_admin', 'administrator')));

-- 5. Restore prior staff, content, vendor, audit, task, notification, and ALL 15 policies
-- (Override 2: use workspace_current_user_role() on 3 policies to avoid 42P17 recursion)
CREATE POLICY workspace_users_select_own ON public.workspace_users FOR SELECT TO authenticated USING (user_id = auth.uid());

CREATE POLICY workspace_users_select_administrator ON public.workspace_users
  FOR SELECT TO authenticated
  USING (workspace_current_user_role() = 'administrator'::text);

CREATE POLICY workspace_notifications_select_own ON public.workspace_notifications
  FOR SELECT TO authenticated
  USING ((recipient_user_id = auth.uid()) OR (workspace_current_user_role() = 'administrator'::text));

CREATE POLICY workspace_notifications_insert_authenticated ON public.workspace_notifications FOR INSERT TO authenticated WITH CHECK (true);
CREATE POLICY workspace_notifications_update_own ON public.workspace_notifications FOR UPDATE TO authenticated USING (recipient_user_id = auth.uid()) WITH CHECK (recipient_user_id = auth.uid());
CREATE POLICY workspace_tasks_select_authenticated ON public.workspace_tasks FOR SELECT TO authenticated USING (true);
CREATE POLICY workspace_tasks_insert_authenticated ON public.workspace_tasks FOR INSERT TO authenticated WITH CHECK (created_by_user_id = auth.uid());

CREATE POLICY workspace_tasks_update_assignee_or_creator ON public.workspace_tasks
  FOR UPDATE TO authenticated
  USING ((assigned_to_user_id = auth.uid()) OR (created_by_user_id = auth.uid()) OR (workspace_current_user_role() = 'administrator'::text))
  WITH CHECK ((assigned_to_user_id = auth.uid()) OR (created_by_user_id = auth.uid()) OR (workspace_current_user_role() = 'administrator'::text));

CREATE POLICY workspace_vendors_select_policy ON public.workspace_vendors FOR SELECT TO authenticated, service_role USING (true);
CREATE POLICY workspace_vendors_insert_policy ON public.workspace_vendors FOR INSERT TO authenticated, service_role WITH CHECK (current_setting('request.jwt.claim.role', true) = 'service_role' OR auth.uid() IS NULL OR EXISTS (SELECT 1 FROM public.workspace_users WHERE user_id = auth.uid() AND role IN ('super_admin', 'administrator', 'privilege_user')));
CREATE POLICY workspace_vendors_update_policy ON public.workspace_vendors FOR UPDATE TO authenticated, service_role USING (current_setting('request.jwt.claim.role', true) = 'service_role' OR auth.uid() IS NULL OR EXISTS (SELECT 1 FROM public.workspace_users WHERE user_id = auth.uid() AND role IN ('super_admin', 'administrator', 'privilege_user'))) WITH CHECK (current_setting('request.jwt.claim.role', true) = 'service_role' OR auth.uid() IS NULL OR EXISTS (SELECT 1 FROM public.workspace_users WHERE user_id = auth.uid() AND role IN ('super_admin', 'administrator', 'privilege_user')));
CREATE POLICY workspace_vendors_delete_policy ON public.workspace_vendors FOR DELETE TO authenticated, service_role USING (current_setting('request.jwt.claim.role', true) = 'service_role' OR auth.uid() IS NULL OR EXISTS (SELECT 1 FROM public.workspace_users WHERE user_id = auth.uid() AND role = 'super_admin'));
CREATE POLICY workspace_audit_log_select_authenticated ON public.workspace_audit_log FOR SELECT TO authenticated USING (true);
CREATE POLICY workspace_audit_log_insert_own ON public.workspace_audit_log FOR INSERT TO authenticated WITH CHECK (actor_id = auth.uid());
CREATE POLICY workspace_trip_events_select_policy ON public.workspace_trip_events FOR SELECT TO authenticated, service_role USING (true);
CREATE POLICY workspace_trip_events_insert_policy ON public.workspace_trip_events FOR INSERT TO authenticated, service_role WITH CHECK (true);
CREATE POLICY workspace_trip_financial_approvals_staff_policy ON public.workspace_trip_financial_approvals FOR ALL TO authenticated, service_role USING (true) WITH CHECK (true);
CREATE POLICY workspace_margin_overrides_staff_all ON public.workspace_margin_overrides FOR ALL TO authenticated, service_role USING (true) WITH CHECK (true);
CREATE POLICY destinations_staff_write ON public.destinations FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY portal_login_banners_staff_write ON public.portal_login_banners FOR ALL TO authenticated USING (true) WITH CHECK (true);
CREATE POLICY testimonials_super_admin_all ON public.testimonials FOR ALL TO authenticated USING (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role = 'super_admin')) WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role = 'super_admin'));
CREATE POLICY customer_identity_documents_self_or_staff ON public.customer_identity_documents FOR ALL TO authenticated USING (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL) OR EXISTS (SELECT 1 FROM public.workspace_customers wc WHERE wc.id = customer_id AND wc.auth_user_id = auth.uid())) WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL) OR EXISTS (SELECT 1 FROM public.workspace_customers wc WHERE wc.id = customer_id AND wc.auth_user_id = auth.uid()));

CREATE POLICY membership_plan_configs_admin_write ON public.membership_plan_configs FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role IN ('super_admin', 'administrator')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role IN ('super_admin', 'administrator')));

CREATE POLICY workspace_vendor_payouts_finance_policy ON public.workspace_vendor_payouts FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role IN ('super_admin', 'administrator', 'privilege_user')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role IN ('super_admin', 'administrator', 'privilege_user')));

CREATE POLICY inbound_enquiries_staff_policy ON public.inbound_enquiries FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL));

CREATE POLICY zoho_sync_queue_staff_policy ON public.zoho_sync_queue FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL));

CREATE POLICY workspace_reconciliation_runs_admin_only ON public.workspace_reconciliation_runs FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role IN ('super_admin', 'administrator')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role IN ('super_admin', 'administrator')));

CREATE POLICY zoho_unlinked_webhooks_admin_only ON public.zoho_unlinked_webhooks FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role IN ('super_admin', 'administrator')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role IN ('super_admin', 'administrator')));

CREATE POLICY workspace_finance_settings_admin_policy ON public.workspace_finance_settings FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role IN ('super_admin', 'administrator')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role IN ('super_admin', 'administrator')));

CREATE POLICY workspace_trip_cancellations_staff_policy ON public.workspace_trip_cancellations FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role IN ('super_admin', 'administrator', 'privilege_user')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role IN ('super_admin', 'administrator', 'privilege_user')));

CREATE POLICY consent_logs_owner_or_admin_policy ON public.consent_logs FOR ALL TO authenticated
  USING (user_id = auth.uid() OR EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role IN ('super_admin', 'administrator')))
  WITH CHECK (user_id = auth.uid() OR EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role IN ('super_admin', 'administrator')));

CREATE POLICY identity_access_audit_logs_admin_policy ON public.identity_access_audit_logs FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role IN ('super_admin', 'administrator')));

CREATE POLICY dsr_requests_admin_or_owner_policy ON public.dsr_requests FOR ALL TO authenticated
  USING (customer_account_id = auth.uid() OR EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role IN ('super_admin', 'administrator')))
  WITH CHECK (customer_account_id = auth.uid() OR EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role IN ('super_admin', 'administrator')));

CREATE POLICY workspace_trip_amendments_staff_policy ON public.workspace_trip_amendments FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL));

CREATE POLICY workspace_trip_fx_quotes_staff_policy ON public.workspace_trip_fx_quotes FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL));

CREATE POLICY workspace_quote_versions_staff_policy ON public.workspace_quote_versions FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL));

CREATE POLICY workspace_feedback_logs_staff_policy ON public.workspace_feedback_logs FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL));

-- 6. Safe to drop helper functions now that zero policies depend on them
DROP FUNCTION IF EXISTS public.fn_has_staff_role(TEXT[]);
DROP FUNCTION IF EXISTS public.fn_is_active_staff();

COMMIT;
