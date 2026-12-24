BEGIN;

CREATE TABLE IF NOT EXISTS public.cashflow_expenses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fy_code text NOT NULL,
  item_name text NOT NULL,
  entry_mode text NOT NULL DEFAULT 'flat' CHECK (entry_mode IN ('recurring', 'flat')),
  monthly_rate numeric(12,2),
  months_remaining integer,
  amount_inr numeric(12,2) NOT NULL DEFAULT 0,
  actual_paid_inr numeric(12,2) NOT NULL DEFAULT 0,
  notes text,
  created_by text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.cashflow_reserves (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fy_code text NOT NULL,
  entry_type text NOT NULL CHECK (entry_type IN ('fd', 'partner_advance')),
  partner_name text,
  amount_inr numeric(12,2) NOT NULL DEFAULT 0,
  notes text,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.cashflow_overrides (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fy_code text NOT NULL,
  scope text NOT NULL CHECK (
    scope IN (
      'bank_balance',
      'opening_balance',
      'trip_client_due',
      'trip_vendor_due',
      'trip_gst_due',
      'gst_remitted'
    )
  ),
  target_key text NOT NULL,
  synced_value_inr numeric(12,2) NOT NULL DEFAULT 0,
  override_value_inr numeric(12,2) NOT NULL DEFAULT 0,
  is_active boolean NOT NULL DEFAULT true,
  updated_by text,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (fy_code, scope, target_key)
);

CREATE TABLE IF NOT EXISTS public.cashflow_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fy_code text NOT NULL,
  entity_type text NOT NULL CHECK (entity_type IN ('expense', 'reserve', 'trip')),
  entity_id text NOT NULL,
  parent_comment_id uuid REFERENCES public.cashflow_comments(id) ON DELETE CASCADE,
  author_email text NOT NULL,
  author_role text NOT NULL CHECK (author_role IN ('super_admin', 'administrator')),
  body text NOT NULL,
  is_resolved boolean NOT NULL DEFAULT false,
  resolved_by text,
  resolved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.cashflow_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fy_code text NOT NULL,
  label text NOT NULL,
  snapshot_payload jsonb NOT NULL,
  created_by text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.cashflow_expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cashflow_reserves ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cashflow_overrides ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cashflow_comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cashflow_snapshots ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS cashflow_expenses_select ON public.cashflow_expenses;
DROP POLICY IF EXISTS cashflow_expenses_write ON public.cashflow_expenses;
CREATE POLICY cashflow_expenses_select ON public.cashflow_expenses FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role IN ('super_admin', 'administrator')));
CREATE POLICY cashflow_expenses_write ON public.cashflow_expenses FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role = 'super_admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role = 'super_admin'));

DROP POLICY IF EXISTS cashflow_reserves_select ON public.cashflow_reserves;
DROP POLICY IF EXISTS cashflow_reserves_write ON public.cashflow_reserves;
CREATE POLICY cashflow_reserves_select ON public.cashflow_reserves FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role IN ('super_admin', 'administrator')));
CREATE POLICY cashflow_reserves_write ON public.cashflow_reserves FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role = 'super_admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role = 'super_admin'));

DROP POLICY IF EXISTS cashflow_overrides_select ON public.cashflow_overrides;
DROP POLICY IF EXISTS cashflow_overrides_write ON public.cashflow_overrides;
CREATE POLICY cashflow_overrides_select ON public.cashflow_overrides FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role IN ('super_admin', 'administrator')));
CREATE POLICY cashflow_overrides_write ON public.cashflow_overrides FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role = 'super_admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role = 'super_admin'));

DROP POLICY IF EXISTS cashflow_snapshots_select ON public.cashflow_snapshots;
DROP POLICY IF EXISTS cashflow_snapshots_write ON public.cashflow_snapshots;
CREATE POLICY cashflow_snapshots_select ON public.cashflow_snapshots FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role IN ('super_admin', 'administrator')));
CREATE POLICY cashflow_snapshots_write ON public.cashflow_snapshots FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role = 'super_admin'))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role = 'super_admin'));

DROP POLICY IF EXISTS cashflow_comments_select ON public.cashflow_comments;
DROP POLICY IF EXISTS cashflow_comments_insert ON public.cashflow_comments;
DROP POLICY IF EXISTS cashflow_comments_update ON public.cashflow_comments;
CREATE POLICY cashflow_comments_select ON public.cashflow_comments FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role IN ('super_admin', 'administrator')));
CREATE POLICY cashflow_comments_insert ON public.cashflow_comments FOR INSERT TO authenticated
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role IN ('super_admin', 'administrator')));
CREATE POLICY cashflow_comments_update ON public.cashflow_comments FOR UPDATE TO authenticated
  USING (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role IN ('super_admin', 'administrator')))
  WITH CHECK (EXISTS (SELECT 1 FROM public.workspace_users wu WHERE wu.user_id = auth.uid() AND wu.deactivated_at IS NULL AND wu.role IN ('super_admin', 'administrator')));

COMMIT;
