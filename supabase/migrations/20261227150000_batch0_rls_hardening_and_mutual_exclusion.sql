-- ============================================================================
-- Batch 0B: Pre-Mobile RLS Hardening, Consolidation, (select auth.uid())
-- Optimization, and Client != Staff Mutual Exclusion
-- ============================================================================

BEGIN;

-- 1. Sync view security_invoker in repo migrations
ALTER VIEW public.workspace_travellers SET (security_invoker = true);

-- 2. Harden helper functions with (select auth.uid()) & explicit EXECUTE grants
CREATE OR REPLACE FUNCTION public.fn_is_active_staff()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.workspace_users wu
    WHERE wu.user_id = (select auth.uid())
      AND wu.deactivated_at IS NULL
  );
$$;
REVOKE ALL ON FUNCTION public.fn_is_active_staff() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_is_active_staff() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.fn_has_staff_role(allowed_roles TEXT[])
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.workspace_users wu
    WHERE wu.user_id = (select auth.uid())
      AND wu.deactivated_at IS NULL
      AND wu.role = ANY(allowed_roles)
  );
$$;
REVOKE ALL ON FUNCTION public.fn_has_staff_role(TEXT[]) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.fn_has_staff_role(TEXT[]) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.workspace_current_user_role()
RETURNS TEXT
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT role FROM public.workspace_users
  WHERE user_id = (select auth.uid())
    AND deactivated_at IS NULL;
$$;
REVOKE ALL ON FUNCTION public.workspace_current_user_role() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.workspace_current_user_role() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.workspace_can_edit_journey(p_journey_id uuid)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.workspace_journeys j
    JOIN public.workspace_users u ON u.user_id = (select auth.uid())
    WHERE j.id = p_journey_id
      AND u.deactivated_at IS NULL
      AND j.adoption_status = 'adopted'
      AND j.archived_at IS NULL
      AND j.outcome IS NULL
      AND j.stage <> 'journey_closed'
      AND (j.owner_id = u.user_id OR u.role IN ('super_admin', 'administrator'))
  );
$$;
REVOKE ALL ON FUNCTION public.workspace_can_edit_journey(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.workspace_can_edit_journey(uuid) TO authenticated, service_role;

-- 3. workspace_users (rewrite auth.uid() + add 'super_admin')
DROP POLICY IF EXISTS workspace_users_select_own ON public.workspace_users;
CREATE POLICY workspace_users_select_own ON public.workspace_users
  FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()) AND deactivated_at IS NULL);

DROP POLICY IF EXISTS workspace_users_select_administrator ON public.workspace_users;
CREATE POLICY workspace_users_select_administrator ON public.workspace_users
  FOR SELECT TO authenticated
  USING (public.fn_has_staff_role(ARRAY['super_admin', 'administrator']));

-- 4. workspace_notifications (drop open insert, add 'super_admin', wrap auth.uid())
DROP POLICY IF EXISTS workspace_notifications_select_own ON public.workspace_notifications;
CREATE POLICY workspace_notifications_select_own ON public.workspace_notifications
  FOR SELECT TO authenticated
  USING (
    public.fn_is_active_staff()
    AND (
      recipient_user_id = (select auth.uid())
      OR public.fn_has_staff_role(ARRAY['super_admin', 'administrator'])
    )
  );

DROP POLICY IF EXISTS workspace_notifications_insert_authenticated ON public.workspace_notifications;
CREATE POLICY workspace_notifications_insert_staff ON public.workspace_notifications
  FOR INSERT TO authenticated
  WITH CHECK (public.fn_is_active_staff());

DROP POLICY IF EXISTS workspace_notifications_update_own ON public.workspace_notifications;
CREATE POLICY workspace_notifications_update_own ON public.workspace_notifications
  FOR UPDATE TO authenticated
  USING (public.fn_is_active_staff() AND recipient_user_id = (select auth.uid()))
  WITH CHECK (public.fn_is_active_staff() AND recipient_user_id = (select auth.uid()));

-- 5. workspace_tasks (drop open select/insert, fix assigned_to_user_id / created_by_user_id, add 'super_admin')
DROP POLICY IF EXISTS workspace_tasks_select_authenticated ON public.workspace_tasks;
CREATE POLICY workspace_tasks_select_staff ON public.workspace_tasks
  FOR SELECT TO authenticated
  USING (public.fn_is_active_staff());

DROP POLICY IF EXISTS workspace_tasks_insert_authenticated ON public.workspace_tasks;
CREATE POLICY workspace_tasks_insert_staff ON public.workspace_tasks
  FOR INSERT TO authenticated
  WITH CHECK (public.fn_is_active_staff() AND created_by_user_id = (select auth.uid()));

DROP POLICY IF EXISTS workspace_tasks_update_assignee_or_creator ON public.workspace_tasks;
CREATE POLICY workspace_tasks_update_assignee_or_creator ON public.workspace_tasks
  FOR UPDATE TO authenticated
  USING (
    public.fn_is_active_staff()
    AND (
      assigned_to_user_id = (select auth.uid())
      OR created_by_user_id = (select auth.uid())
      OR public.fn_has_staff_role(ARRAY['super_admin', 'administrator'])
    )
  )
  WITH CHECK (
    public.fn_is_active_staff()
    AND (
      assigned_to_user_id = (select auth.uid())
      OR created_by_user_id = (select auth.uid())
      OR public.fn_has_staff_role(ARRAY['super_admin', 'administrator'])
    )
  );

-- 6. workspace_vendors (drop ALL 7+ overlapping policies, remove auth.uid() IS NULL)
DROP POLICY IF EXISTS workspace_vendors_staff_policy ON public.workspace_vendors;
DROP POLICY IF EXISTS workspace_vendors_staff_all ON public.workspace_vendors;
DROP POLICY IF EXISTS workspace_vendors_select_policy ON public.workspace_vendors;
DROP POLICY IF EXISTS workspace_vendors_select_authenticated ON public.workspace_vendors;
DROP POLICY IF EXISTS workspace_vendors_insert_policy ON public.workspace_vendors;
DROP POLICY IF EXISTS workspace_vendors_insert_authenticated ON public.workspace_vendors;
DROP POLICY IF EXISTS workspace_vendors_update_policy ON public.workspace_vendors;
DROP POLICY IF EXISTS workspace_vendors_update_authenticated ON public.workspace_vendors;
DROP POLICY IF EXISTS workspace_vendors_delete_policy ON public.workspace_vendors;

CREATE POLICY workspace_vendors_select_staff ON public.workspace_vendors
  FOR SELECT TO authenticated
  USING (public.fn_is_active_staff());

CREATE POLICY workspace_vendors_insert_privilege ON public.workspace_vendors
  FOR INSERT TO authenticated
  WITH CHECK (public.fn_has_staff_role(ARRAY['super_admin', 'administrator', 'privilege_user']));

CREATE POLICY workspace_vendors_update_privilege ON public.workspace_vendors
  FOR UPDATE TO authenticated
  USING (public.fn_has_staff_role(ARRAY['super_admin', 'administrator', 'privilege_user']))
  WITH CHECK (public.fn_has_staff_role(ARRAY['super_admin', 'administrator', 'privilege_user']));

CREATE POLICY workspace_vendors_delete_super_admin ON public.workspace_vendors
  FOR DELETE TO authenticated
  USING (public.fn_has_staff_role(ARRAY['super_admin']));

-- 7. workspace_audit_log & workspace_trip_events
DROP POLICY IF EXISTS workspace_audit_log_staff_all ON public.workspace_audit_log;
DROP POLICY IF EXISTS workspace_audit_log_select_authenticated ON public.workspace_audit_log;
DROP POLICY IF EXISTS workspace_audit_log_insert_own ON public.workspace_audit_log;
CREATE POLICY workspace_audit_log_select_admin ON public.workspace_audit_log
  FOR SELECT TO authenticated
  USING (public.fn_has_staff_role(ARRAY['super_admin', 'administrator']));
CREATE POLICY workspace_audit_log_insert_staff ON public.workspace_audit_log
  FOR INSERT TO authenticated
  WITH CHECK (public.fn_is_active_staff() AND actor_id = (select auth.uid()));

DROP POLICY IF EXISTS workspace_trip_events_select_policy ON public.workspace_trip_events;
DROP POLICY IF EXISTS workspace_trip_events_insert_policy ON public.workspace_trip_events;
CREATE POLICY workspace_trip_events_select_staff ON public.workspace_trip_events
  FOR SELECT TO authenticated
  USING (public.fn_is_active_staff());
CREATE POLICY workspace_trip_events_insert_staff ON public.workspace_trip_events
  FOR INSERT TO authenticated
  WITH CHECK (public.fn_is_active_staff());

-- 8. workspace_trip_financial_approvals & workspace_margin_overrides
DROP POLICY IF EXISTS workspace_trip_financial_approvals_staff_policy ON public.workspace_trip_financial_approvals;
DROP POLICY IF EXISTS workspace_trip_financial_approvals_staff_all ON public.workspace_trip_financial_approvals;
CREATE POLICY workspace_trip_financial_approvals_select ON public.workspace_trip_financial_approvals
  FOR SELECT TO authenticated
  USING (public.fn_is_active_staff());
CREATE POLICY workspace_trip_financial_approvals_insert ON public.workspace_trip_financial_approvals
  FOR INSERT TO authenticated
  WITH CHECK (public.fn_is_active_staff());
CREATE POLICY workspace_trip_financial_approvals_update_priv ON public.workspace_trip_financial_approvals
  FOR UPDATE TO authenticated
  USING (public.fn_has_staff_role(ARRAY['super_admin', 'administrator', 'privilege_user']))
  WITH CHECK (public.fn_has_staff_role(ARRAY['super_admin', 'administrator', 'privilege_user']));

DROP POLICY IF EXISTS workspace_margin_overrides_staff_all ON public.workspace_margin_overrides;
CREATE POLICY workspace_margin_overrides_privilege_all ON public.workspace_margin_overrides
  FOR ALL TO authenticated
  USING (public.fn_has_staff_role(ARRAY['super_admin', 'administrator', 'privilege_user']))
  WITH CHECK (public.fn_has_staff_role(ARRAY['super_admin', 'administrator', 'privilege_user']));

-- 9. Public content write locks
DROP POLICY IF EXISTS destinations_staff_write ON public.destinations;
CREATE POLICY destinations_staff_write ON public.destinations
  FOR ALL TO authenticated
  USING (public.fn_has_staff_role(ARRAY['super_admin', 'administrator']))
  WITH CHECK (public.fn_has_staff_role(ARRAY['super_admin', 'administrator']));

DROP POLICY IF EXISTS portal_login_banners_staff_write ON public.portal_login_banners;
CREATE POLICY portal_login_banners_staff_write ON public.portal_login_banners
  FOR ALL TO authenticated
  USING (public.fn_has_staff_role(ARRAY['super_admin', 'administrator']))
  WITH CHECK (public.fn_has_staff_role(ARRAY['super_admin', 'administrator']));

-- 10. Drop ALL 22 missed + legacy open policies across 23 workspace_* tables & consolidate
DO $$
DECLARE
  tbl TEXT;
  staff_tables TEXT[] := ARRAY[
    'workspace_client_activities', 'workspace_client_companions', 'workspace_client_documents',
    'workspace_client_tags', 'workspace_corporate_contacts', 'workspace_customers',
    'workspace_itineraries', 'workspace_itinerary_days', 'workspace_itinerary_segments',
    'workspace_journey_planning_records', 'workspace_journeys', 'workspace_operational_alerts',
    'workspace_planning_activities', 'workspace_proposal_versions', 'workspace_proposals',
    'workspace_segment_vouchers', 'workspace_trip_bookings', 'workspace_trip_companions',
    'workspace_trip_documents', 'workspace_trip_payments', 'workspace_trip_pipeline',
    'workspace_trips', 'workspace_vendor_quotations'
  ];
  sfx TEXT;
  suffixes TEXT[] := ARRAY[
    '_staff_policy', '_staff_all', '_authenticated',
    '_select_authenticated', '_insert_authenticated', '_update_authenticated', '_delete_authenticated'
  ];
BEGIN
  FOREACH tbl IN ARRAY staff_tables LOOP
    FOREACH sfx IN ARRAY suffixes LOOP
      EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || sfx, tbl);
    END LOOP;
    EXECUTE format(
      'CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (public.fn_is_active_staff()) WITH CHECK (public.fn_is_active_staff())',
      tbl || '_active_staff_all', tbl
    );
  END LOOP;
END $$;

-- 11. Wrap auth.uid() in (select auth.uid()) across ALL remaining policies (zero behavior change)
-- 11a. Cashflow (R1.7.3)
DO $$
DECLARE tbl TEXT;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['cashflow_expenses', 'cashflow_reserves', 'cashflow_overrides', 'cashflow_snapshots'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_select', tbl);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR SELECT TO authenticated USING (public.fn_has_staff_role(ARRAY[''super_admin'',''administrator'']))', tbl || '_select', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I ON public.%I', tbl || '_write', tbl);
    EXECUTE format('CREATE POLICY %I ON public.%I FOR ALL TO authenticated USING (public.fn_has_staff_role(ARRAY[''super_admin''])) WITH CHECK (public.fn_has_staff_role(ARRAY[''super_admin'']))', tbl || '_write', tbl);
  END LOOP;
END $$;

DROP POLICY IF EXISTS cashflow_comments_select ON public.cashflow_comments;
CREATE POLICY cashflow_comments_select ON public.cashflow_comments
  FOR SELECT TO authenticated
  USING (public.fn_has_staff_role(ARRAY['super_admin', 'administrator']));

DROP POLICY IF EXISTS cashflow_comments_insert ON public.cashflow_comments;
CREATE POLICY cashflow_comments_insert ON public.cashflow_comments
  FOR INSERT TO authenticated
  WITH CHECK (public.fn_has_staff_role(ARRAY['super_admin', 'administrator']));

DROP POLICY IF EXISTS cashflow_comments_update ON public.cashflow_comments;
CREATE POLICY cashflow_comments_update ON public.cashflow_comments
  FOR UPDATE TO authenticated
  USING (public.fn_has_staff_role(ARRAY['super_admin', 'administrator']))
  WITH CHECK (public.fn_has_staff_role(ARRAY['super_admin', 'administrator']));

-- 11b. Customer Self-Policies (behavior 100% preserved)
DROP POLICY IF EXISTS customer_accounts_self_select ON public.customer_accounts;
CREATE POLICY customer_accounts_self_select ON public.customer_accounts
  FOR SELECT TO authenticated USING (id = (select auth.uid()));

DROP POLICY IF EXISTS customer_accounts_self_update ON public.customer_accounts;
CREATE POLICY customer_accounts_self_update ON public.customer_accounts
  FOR UPDATE TO authenticated USING (id = (select auth.uid())) WITH CHECK (id = (select auth.uid()));

DROP POLICY IF EXISTS customer_accounts_self_delete ON public.customer_accounts;
CREATE POLICY customer_accounts_self_delete ON public.customer_accounts
  FOR DELETE TO authenticated USING (id = (select auth.uid()));

DROP POLICY IF EXISTS customer_family_prefs_self_all ON public.customer_family_preferences;
CREATE POLICY customer_family_prefs_self_all ON public.customer_family_preferences
  FOR ALL TO authenticated USING ((select auth.uid()) = customer_id) WITH CHECK ((select auth.uid()) = customer_id);

DROP POLICY IF EXISTS customer_wishlists_self_all ON public.customer_wishlists;
CREATE POLICY customer_wishlists_self_all ON public.customer_wishlists
  FOR ALL TO authenticated USING ((select auth.uid()) = customer_id) WITH CHECK ((select auth.uid()) = customer_id);

DROP POLICY IF EXISTS customer_family_members_self_all ON public.customer_family_members;
CREATE POLICY customer_family_members_self_all ON public.customer_family_members
  FOR ALL TO authenticated USING ((select auth.uid()) = customer_id) WITH CHECK ((select auth.uid()) = customer_id);

DROP POLICY IF EXISTS family_decision_boards_self_all ON public.family_decision_boards;
CREATE POLICY family_decision_boards_self_all ON public.family_decision_boards
  FOR ALL TO authenticated USING ((select auth.uid()) = customer_id) WITH CHECK ((select auth.uid()) = customer_id);

DROP POLICY IF EXISTS raahi_saved_plans_self_all ON public.raahi_saved_plans;
CREATE POLICY raahi_saved_plans_self_all ON public.raahi_saved_plans
  FOR ALL TO authenticated USING ((select auth.uid()) = customer_id) WITH CHECK ((select auth.uid()) = customer_id);

DROP POLICY IF EXISTS raahi_preference_signals_self_all ON public.raahi_preference_signals;
CREATE POLICY raahi_preference_signals_self_all ON public.raahi_preference_signals
  FOR ALL TO authenticated USING ((select auth.uid()) = customer_id) WITH CHECK ((select auth.uid()) = customer_id);

DROP POLICY IF EXISTS raahi_annual_plans_self_all ON public.raahi_annual_plans;
CREATE POLICY raahi_annual_plans_self_all ON public.raahi_annual_plans
  FOR ALL TO authenticated USING ((select auth.uid()) = customer_id) WITH CHECK ((select auth.uid()) = customer_id);

DROP POLICY IF EXISTS customer_alert_prefs_self_all ON public.customer_alert_preferences;
CREATE POLICY customer_alert_prefs_self_all ON public.customer_alert_preferences
  FOR ALL TO authenticated USING ((select auth.uid()) = customer_id) WITH CHECK ((select auth.uid()) = customer_id);

DROP POLICY IF EXISTS deal_audit_requests_self_select ON public.deal_audit_requests;
CREATE POLICY deal_audit_requests_self_select ON public.deal_audit_requests
  FOR SELECT TO authenticated USING ((select auth.uid()) = customer_id);

DROP POLICY IF EXISTS deal_audit_requests_self_insert ON public.deal_audit_requests;
CREATE POLICY deal_audit_requests_self_insert ON public.deal_audit_requests
  FOR INSERT TO authenticated WITH CHECK ((select auth.uid()) = customer_id);

DROP POLICY IF EXISTS customer_subscriptions_self_select ON public.customer_subscriptions;
CREATE POLICY customer_subscriptions_self_select ON public.customer_subscriptions
  FOR SELECT TO authenticated USING ((select auth.uid()) = customer_id);

DROP POLICY IF EXISTS customer_credit_ledger_self_select ON public.customer_credit_ledger;
CREATE POLICY customer_credit_ledger_self_select ON public.customer_credit_ledger
  FOR SELECT TO authenticated USING ((select auth.uid()) = customer_id);

DROP POLICY IF EXISTS customer_identity_documents_self_or_staff ON public.customer_identity_documents;
CREATE POLICY customer_identity_documents_self_or_staff ON public.customer_identity_documents
  FOR ALL TO authenticated
  USING (
    public.fn_is_active_staff()
    OR EXISTS (
      SELECT 1 FROM public.workspace_customers wc
      WHERE wc.id = customer_id AND wc.auth_user_id = (select auth.uid())
    )
  )
  WITH CHECK (
    public.fn_is_active_staff()
    OR EXISTS (
      SELECT 1 FROM public.workspace_customers wc
      WHERE wc.id = customer_id AND wc.auth_user_id = (select auth.uid())
    )
  );

-- 11c. R1.5.6.1–R1.7.2 Staff, Catalog & DPDP Policies
DROP POLICY IF EXISTS testimonials_super_admin_all ON public.testimonials;
CREATE POLICY testimonials_super_admin_all ON public.testimonials
  FOR ALL TO authenticated
  USING (public.fn_has_staff_role(ARRAY['super_admin']))
  WITH CHECK (public.fn_has_staff_role(ARRAY['super_admin']));

DROP POLICY IF EXISTS membership_plan_configs_admin_write ON public.membership_plan_configs;
CREATE POLICY membership_plan_configs_admin_write ON public.membership_plan_configs
  FOR ALL TO authenticated
  USING (public.fn_has_staff_role(ARRAY['super_admin', 'administrator']))
  WITH CHECK (public.fn_has_staff_role(ARRAY['super_admin', 'administrator']));

DROP POLICY IF EXISTS workspace_vendor_payouts_finance_policy ON public.workspace_vendor_payouts;
CREATE POLICY workspace_vendor_payouts_finance_policy ON public.workspace_vendor_payouts
  FOR ALL TO authenticated
  USING (public.fn_has_staff_role(ARRAY['super_admin', 'administrator', 'privilege_user']))
  WITH CHECK (public.fn_has_staff_role(ARRAY['super_admin', 'administrator', 'privilege_user']));

DROP POLICY IF EXISTS inbound_enquiries_staff_policy ON public.inbound_enquiries;
CREATE POLICY inbound_enquiries_staff_policy ON public.inbound_enquiries
  FOR ALL TO authenticated
  USING (public.fn_is_active_staff())
  WITH CHECK (public.fn_is_active_staff());

DROP POLICY IF EXISTS zoho_sync_queue_staff_policy ON public.zoho_sync_queue;
CREATE POLICY zoho_sync_queue_staff_policy ON public.zoho_sync_queue
  FOR ALL TO authenticated
  USING (public.fn_is_active_staff())
  WITH CHECK (public.fn_is_active_staff());

DROP POLICY IF EXISTS workspace_reconciliation_runs_admin_only ON public.workspace_reconciliation_runs;
CREATE POLICY workspace_reconciliation_runs_admin_only ON public.workspace_reconciliation_runs
  FOR ALL TO authenticated
  USING (public.fn_has_staff_role(ARRAY['super_admin', 'administrator']))
  WITH CHECK (public.fn_has_staff_role(ARRAY['super_admin', 'administrator']));

DROP POLICY IF EXISTS zoho_unlinked_webhooks_admin_only ON public.zoho_unlinked_webhooks;
CREATE POLICY zoho_unlinked_webhooks_admin_only ON public.zoho_unlinked_webhooks
  FOR ALL TO authenticated
  USING (public.fn_has_staff_role(ARRAY['super_admin', 'administrator']))
  WITH CHECK (public.fn_has_staff_role(ARRAY['super_admin', 'administrator']));

DROP POLICY IF EXISTS workspace_finance_settings_admin_policy ON public.workspace_finance_settings;
CREATE POLICY workspace_finance_settings_admin_policy ON public.workspace_finance_settings
  FOR ALL TO authenticated
  USING (public.fn_has_staff_role(ARRAY['super_admin', 'administrator']))
  WITH CHECK (public.fn_has_staff_role(ARRAY['super_admin', 'administrator']));

DROP POLICY IF EXISTS workspace_trip_cancellations_staff_policy ON public.workspace_trip_cancellations;
CREATE POLICY workspace_trip_cancellations_staff_policy ON public.workspace_trip_cancellations
  FOR ALL TO authenticated
  USING (public.fn_has_staff_role(ARRAY['super_admin', 'administrator', 'privilege_user']))
  WITH CHECK (public.fn_has_staff_role(ARRAY['super_admin', 'administrator', 'privilege_user']));

DROP POLICY IF EXISTS consent_logs_owner_or_admin_policy ON public.consent_logs;
CREATE POLICY consent_logs_owner_or_admin_policy ON public.consent_logs
  FOR ALL TO authenticated
  USING (user_id = (select auth.uid()) OR public.fn_has_staff_role(ARRAY['super_admin', 'administrator']))
  WITH CHECK (user_id = (select auth.uid()) OR public.fn_has_staff_role(ARRAY['super_admin', 'administrator']));

DROP POLICY IF EXISTS identity_access_audit_logs_admin_policy ON public.identity_access_audit_logs;
CREATE POLICY identity_access_audit_logs_admin_policy ON public.identity_access_audit_logs
  FOR SELECT TO authenticated
  USING (public.fn_has_staff_role(ARRAY['super_admin', 'administrator']));

DROP POLICY IF EXISTS dsr_requests_admin_or_owner_policy ON public.dsr_requests;
CREATE POLICY dsr_requests_admin_or_owner_policy ON public.dsr_requests
  FOR ALL TO authenticated
  USING (public.fn_has_staff_role(ARRAY['super_admin', 'administrator']) OR customer_account_id = (select auth.uid()))
  WITH CHECK (public.fn_has_staff_role(ARRAY['super_admin', 'administrator']) OR customer_account_id = (select auth.uid()));

DROP POLICY IF EXISTS workspace_trip_amendments_staff_policy ON public.workspace_trip_amendments;
CREATE POLICY workspace_trip_amendments_staff_policy ON public.workspace_trip_amendments
  FOR ALL TO authenticated USING (public.fn_is_active_staff()) WITH CHECK (public.fn_is_active_staff());

DROP POLICY IF EXISTS workspace_trip_fx_quotes_staff_policy ON public.workspace_trip_fx_quotes;
CREATE POLICY workspace_trip_fx_quotes_staff_policy ON public.workspace_trip_fx_quotes
  FOR ALL TO authenticated USING (public.fn_is_active_staff()) WITH CHECK (public.fn_is_active_staff());

DROP POLICY IF EXISTS workspace_quote_versions_staff_policy ON public.workspace_quote_versions;
CREATE POLICY workspace_quote_versions_staff_policy ON public.workspace_quote_versions
  FOR ALL TO authenticated USING (public.fn_is_active_staff()) WITH CHECK (public.fn_is_active_staff());

DROP POLICY IF EXISTS workspace_feedback_logs_staff_policy ON public.workspace_feedback_logs;
CREATE POLICY workspace_feedback_logs_staff_policy ON public.workspace_feedback_logs
  FOR ALL TO authenticated USING (public.fn_is_active_staff()) WITH CHECK (public.fn_is_active_staff());

-- 11d. Override 1: 8 workspace_journey_* Policies (Verbatim)
DROP POLICY IF EXISTS workspace_journey_activities_insert ON public.workspace_journey_activities;
CREATE POLICY workspace_journey_activities_insert ON public.workspace_journey_activities
  FOR INSERT TO authenticated
  WITH CHECK (public.workspace_can_edit_journey(journey_id) AND (author_user_id = (select auth.uid())));

DROP POLICY IF EXISTS workspace_journey_documents_insert ON public.workspace_journey_documents;
CREATE POLICY workspace_journey_documents_insert ON public.workspace_journey_documents
  FOR INSERT TO authenticated
  WITH CHECK (public.workspace_can_edit_journey(journey_id) AND (created_by = (select auth.uid())));

DROP POLICY IF EXISTS workspace_journey_documents_update ON public.workspace_journey_documents;
CREATE POLICY workspace_journey_documents_update ON public.workspace_journey_documents
  FOR UPDATE TO authenticated
  USING (public.workspace_can_edit_journey(journey_id))
  WITH CHECK (public.workspace_can_edit_journey(journey_id) AND (updated_by = (select auth.uid())));

DROP POLICY IF EXISTS workspace_journey_operational_contacts_update ON public.workspace_journey_operational_contacts;
CREATE POLICY workspace_journey_operational_contacts_update ON public.workspace_journey_operational_contacts
  FOR UPDATE TO authenticated
  USING (public.workspace_can_edit_journey(journey_id))
  WITH CHECK (public.workspace_can_edit_journey(journey_id) AND (updated_by = (select auth.uid())));

DROP POLICY IF EXISTS workspace_journey_readiness_items_insert ON public.workspace_journey_readiness_items;
CREATE POLICY workspace_journey_readiness_items_insert ON public.workspace_journey_readiness_items
  FOR INSERT TO authenticated
  WITH CHECK (
    public.workspace_can_edit_journey(journey_id)
    AND (created_by = (select auth.uid()))
    AND (source = 'manual'::text)
    AND (item_kind = 'manual'::text)
  );

DROP POLICY IF EXISTS workspace_journey_readiness_items_update ON public.workspace_journey_readiness_items;
CREATE POLICY workspace_journey_readiness_items_update ON public.workspace_journey_readiness_items
  FOR UPDATE TO authenticated
  USING (
    public.workspace_can_edit_journey(journey_id)
    AND (superseded_at IS NULL)
    AND (item_kind = 'manual'::text)
  )
  WITH CHECK (public.workspace_can_edit_journey(journey_id) AND (status_changed_by = (select auth.uid())));

DROP POLICY IF EXISTS workspace_journey_vendor_bookings_insert ON public.workspace_journey_vendor_bookings;
CREATE POLICY workspace_journey_vendor_bookings_insert ON public.workspace_journey_vendor_bookings
  FOR INSERT TO authenticated
  WITH CHECK (
    public.workspace_can_edit_journey(journey_id)
    AND (created_by = (select auth.uid()))
    AND (status = 'draft'::text)
  );

DROP POLICY IF EXISTS workspace_journey_vendor_bookings_update ON public.workspace_journey_vendor_bookings;
CREATE POLICY workspace_journey_vendor_bookings_update ON public.workspace_journey_vendor_bookings
  FOR UPDATE TO authenticated
  USING (public.workspace_can_edit_journey(journey_id) AND (status <> 'cancelled'::text))
  WITH CHECK (public.workspace_can_edit_journey(journey_id) AND (updated_by = (select auth.uid())));

-- 12. DB-Level Client != Staff Mutual Exclusion Trigger (NULL-safe)
CREATE OR REPLACE FUNCTION public.fn_enforce_staff_customer_mutual_exclusion()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_email TEXT;
  v_mobile TEXT;
BEGIN
  IF TG_TABLE_NAME = 'workspace_users' THEN
    IF NEW.deactivated_at IS NOT NULL THEN RETURN NEW; END IF;
    SELECT NULLIF(lower(trim(email)), '') INTO v_email FROM auth.users WHERE id = NEW.user_id;
    v_mobile := NULLIF(trim(COALESCE(NEW.registered_mobile, '')), '');

    IF EXISTS (
      SELECT 1 FROM public.customer_accounts ca
      WHERE ca.account_deletion_status IS DISTINCT FROM 'completed'
        AND ((v_email IS NOT NULL AND lower(trim(ca.email)) = v_email)
          OR (v_mobile IS NOT NULL AND NULLIF(trim(COALESCE(ca.mobile_e164, '')), '') = v_mobile))
    ) THEN
      RAISE EXCEPTION 'mutual_exclusion_violation: Email or mobile already belongs to a customer_accounts record.';
    END IF;

  ELSIF TG_TABLE_NAME = 'customer_accounts' THEN
    IF NEW.account_deletion_status = 'completed' THEN RETURN NEW; END IF;
    v_email := NULLIF(lower(trim(COALESCE(NEW.email, ''))), '');
    v_mobile := NULLIF(trim(COALESCE(NEW.mobile_e164, '')), '');

    IF EXISTS (
      SELECT 1 FROM public.workspace_users wu
      JOIN auth.users au ON au.id = wu.user_id
      WHERE wu.deactivated_at IS NULL
        AND ((v_email IS NOT NULL AND lower(trim(au.email)) = v_email)
          OR (v_mobile IS NOT NULL AND NULLIF(trim(COALESCE(wu.registered_mobile, '')), '') = v_mobile))
    ) THEN
      RAISE EXCEPTION 'mutual_exclusion_violation: Email or mobile belongs to an active workspace_users staff account.';
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_enforce_staff_customer_mutual_exclusion() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_workspace_users_mutual_exclusion ON public.workspace_users;
CREATE TRIGGER trg_workspace_users_mutual_exclusion
  BEFORE INSERT OR UPDATE ON public.workspace_users
  FOR EACH ROW EXECUTE FUNCTION public.fn_enforce_staff_customer_mutual_exclusion();

DROP TRIGGER IF EXISTS trg_customer_accounts_mutual_exclusion ON public.customer_accounts;
CREATE TRIGGER trg_customer_accounts_mutual_exclusion
  BEFORE INSERT OR UPDATE ON public.customer_accounts
  FOR EACH ROW EXECUTE FUNCTION public.fn_enforce_staff_customer_mutual_exclusion();

COMMIT;
