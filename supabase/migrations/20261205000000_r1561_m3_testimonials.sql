-- Release 1.5.6.1 Milestone 3 (EPIC 6): Automated Google Reviews & Feedback Form Testimonials
-- Governance: Public read strictly for status = 'approved' (zero author_email PII exposure);
--             Full moderation restricted strictly to super_admin.

-- 1. Create public.testimonials table
CREATE TABLE IF NOT EXISTS public.testimonials (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  external_id TEXT UNIQUE NOT NULL,
  source TEXT NOT NULL CHECK (source IN ('google_business', 'google_form', 'manual')),
  author_name TEXT NOT NULL,
  author_email TEXT, -- Internal reference only; never exposed to anon/public
  destination_or_trip TEXT,
  rating INT NOT NULL DEFAULT 5 CHECK (rating >= 1 AND rating <= 5),
  review_text TEXT NOT NULL,
  published_text TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  reviewed_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_testimonials_status ON public.testimonials(status);
CREATE INDEX IF NOT EXISTS idx_testimonials_created_at ON public.testimonials(created_at DESC);

-- 2. Enable Row-Level Security & Column-Level PII Protection
ALTER TABLE public.testimonials ENABLE ROW LEVEL SECURITY;

-- Restrict anon & authenticated from ever reading author_email directly
REVOKE ALL ON public.testimonials FROM anon, authenticated;
GRANT SELECT (
  id,
  external_id,
  source,
  author_name,
  destination_or_trip,
  rating,
  review_text,
  published_text,
  status,
  reviewed_by,
  reviewed_at,
  created_at
) ON public.testimonials TO anon, authenticated;
GRANT ALL ON public.testimonials TO service_role;

DROP POLICY IF EXISTS testimonials_public_approved_select ON public.testimonials;
CREATE POLICY testimonials_public_approved_select
  ON public.testimonials
  FOR SELECT
  TO anon, authenticated
  USING (status = 'approved');

DROP POLICY IF EXISTS testimonials_super_admin_all ON public.testimonials;
CREATE POLICY testimonials_super_admin_all
  ON public.testimonials
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
      FROM public.workspace_users wu
      WHERE wu.user_id = auth.uid()
        AND wu.role = 'super_admin'
        AND wu.deactivated_at IS NULL
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1
      FROM public.workspace_users wu
      WHERE wu.user_id = auth.uid()
        AND wu.role = 'super_admin'
        AND wu.deactivated_at IS NULL
    )
  );

-- Safe public view (explicitly excludes author_email)
CREATE OR REPLACE VIEW public.public_testimonials AS
SELECT
  id,
  source,
  author_name,
  destination_or_trip,
  rating,
  published_text,
  reviewed_at,
  created_at
FROM public.testimonials
WHERE status = 'approved'
ORDER BY COALESCE(reviewed_at, created_at) DESC;

GRANT SELECT ON public.public_testimonials TO anon, authenticated, service_role;

-- 3. Schedule daily Google Business Profile review sync via pg_cron at 03:30 UTC (09:00 IST)
DO $$
DECLARE
  v_project_url TEXT := current_setting('app.settings.supabase_url', true);
  v_service_key TEXT := current_setting('app.settings.service_role_key', true);
BEGIN
  CREATE EXTENSION IF NOT EXISTS pg_cron;
  IF EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_cron') THEN
    IF EXISTS (SELECT 1 FROM cron.job WHERE jobname = 'smv_sync_google_reviews_daily') THEN
      PERFORM cron.unschedule('smv_sync_google_reviews_daily');
    END IF;
    IF v_project_url IS NOT NULL AND v_service_key IS NOT NULL AND EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pg_net') THEN
      PERFORM cron.schedule(
        'smv_sync_google_reviews_daily',
        '30 3 * * *',
        format(
          'SELECT net.http_post(url := %L, headers := %L::jsonb, body := %L::jsonb);',
          v_project_url || '/functions/v1/sync-google-reviews',
          jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || v_service_key)::text,
          '{}'
        )
      );
    END IF;
  END IF;
EXCEPTION WHEN OTHERS THEN
  RAISE NOTICE 'pg_cron scheduling skipped or deferred: %', SQLERRM;
END $$;
