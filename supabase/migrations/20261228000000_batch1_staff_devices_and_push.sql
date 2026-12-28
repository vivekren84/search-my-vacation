-- ============================================================================
-- Batch 1: Staff Devices, Push Tokens, Dispatch Log & Cron Lease Locks
-- Target: PreProd (pkfdunyeaqdvvklutgon) first -> Production (jbsefolhlfkplawiuvlu)
-- ============================================================================

BEGIN;

-- 1. Staff Devices Registry (2-device mobile cap, fixed 24h login_at, instant revocation)
CREATE TABLE IF NOT EXISTS public.staff_devices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.workspace_users(user_id) ON DELETE CASCADE,
  supabase_session_id UUID NOT NULL UNIQUE,
  device_install_id TEXT NOT NULL,
  platform TEXT NOT NULL CHECK (platform IN ('android', 'ios', 'web')),
  device_model TEXT,
  os_version TEXT,
  app_version TEXT,
  login_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_active_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  revoked_at TIMESTAMPTZ,
  revoked_by UUID REFERENCES public.workspace_users(user_id) ON DELETE SET NULL,
  revoke_reason TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_staff_devices_mobile_lra
  ON public.staff_devices (user_id, platform, last_active_at, login_at)
  WHERE revoked_at IS NULL AND platform IN ('android', 'ios');

CREATE INDEX IF NOT EXISTS idx_staff_devices_install_active
  ON public.staff_devices (user_id, device_install_id)
  WHERE revoked_at IS NULL;

ALTER TABLE public.staff_devices ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.staff_devices FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.staff_devices TO authenticated;
GRANT ALL ON public.staff_devices TO service_role;

CREATE POLICY staff_devices_select_own_or_super_admin ON public.staff_devices
  FOR SELECT TO authenticated
  USING (
    (user_id = (select auth.uid()) AND public.fn_is_active_staff())
    OR public.fn_has_staff_role(ARRAY['super_admin'])
  );

-- 2. Expo / FCM Push Tokens (SELECT-only for authenticated; writes via service_role APIs)
CREATE TABLE IF NOT EXISTS public.device_push_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.workspace_users(user_id) ON DELETE CASCADE,
  device_id UUID NOT NULL REFERENCES public.staff_devices(id) ON DELETE CASCADE,
  expo_push_token TEXT NOT NULL UNIQUE,
  platform TEXT NOT NULL CHECK (platform IN ('android', 'ios')),
  is_active BOOLEAN NOT NULL DEFAULT true,
  last_error TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_device_push_tokens_user_active
  ON public.device_push_tokens (user_id)
  WHERE is_active = true;

ALTER TABLE public.device_push_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.device_push_tokens FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.device_push_tokens TO authenticated;
GRANT ALL ON public.device_push_tokens TO service_role;

CREATE POLICY device_push_tokens_owner_or_super_admin ON public.device_push_tokens
  FOR SELECT TO authenticated
  USING (
    (user_id = (select auth.uid()) AND public.fn_is_active_staff())
    OR public.fn_has_staff_role(ARRAY['super_admin'])
  );

-- 3. Push Alert Dispatch & Receipt Log (per-device tracking + quiet-hours digest)
CREATE TABLE IF NOT EXISTS public.push_alert_dispatch_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  alert_key TEXT NOT NULL UNIQUE,
  alert_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  recipient_user_id UUID NOT NULL REFERENCES public.workspace_users(user_id) ON DELETE CASCADE,
  device_token_id UUID REFERENCES public.device_push_tokens(id) ON DELETE SET NULL,
  priority TEXT NOT NULL CHECK (priority IN ('emergency', 'standard')),
  channel_id TEXT NOT NULL CHECK (channel_id IN ('urgent_travel_v1', 'standard_ops_v1')),
  safe_title TEXT NOT NULL,
  safe_body TEXT NOT NULL,
  deep_link_data JSONB NOT NULL DEFAULT '{}'::jsonb,
  status TEXT NOT NULL CHECK (status IN ('sent', 'queued_quiet_hours', 'digest_sent', 'failed', 'suppressed_revoked')),
  expo_ticket_id TEXT,
  receipt_checked_at TIMESTAMPTZ,
  receipt_status TEXT,
  last_error TEXT,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_push_dispatch_quiet_queue
  ON public.push_alert_dispatch_log (recipient_user_id, created_at)
  WHERE status = 'queued_quiet_hours';

CREATE INDEX IF NOT EXISTS idx_push_dispatch_pending_receipts
  ON public.push_alert_dispatch_log (sent_at)
  WHERE status = 'sent' AND expo_ticket_id IS NOT NULL AND receipt_checked_at IS NULL;

ALTER TABLE public.push_alert_dispatch_log ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.push_alert_dispatch_log FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.push_alert_dispatch_log TO authenticated;
GRANT ALL ON public.push_alert_dispatch_log TO service_role;

CREATE POLICY push_alert_dispatch_log_super_admin_select ON public.push_alert_dispatch_log
  FOR SELECT TO authenticated
  USING (public.fn_has_staff_role(ARRAY['super_admin']));

-- 4. Cron Table Lease Lock (PgBouncer transaction-pooling safe)
CREATE TABLE IF NOT EXISTS public.cron_job_locks (
  job_name TEXT PRIMARY KEY,
  locked_until TIMESTAMPTZ NOT NULL,
  locked_by TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.cron_job_locks ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.cron_job_locks FROM PUBLIC, anon, authenticated;
GRANT ALL ON public.cron_job_locks TO service_role;

CREATE OR REPLACE FUNCTION public.fn_acquire_cron_lease(
  p_job_name TEXT,
  p_ttl_seconds INT,
  p_owner TEXT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_acquired BOOLEAN := false;
BEGIN
  INSERT INTO public.cron_job_locks (job_name, locked_until, locked_by, updated_at)
  VALUES (
    p_job_name,
    now() + make_interval(secs => GREATEST(10, p_ttl_seconds)),
    p_owner,
    now()
  )
  ON CONFLICT (job_name) DO UPDATE
    SET locked_until = now() + make_interval(secs => GREATEST(10, p_ttl_seconds)),
        locked_by = p_owner,
        updated_at = now()
    WHERE public.cron_job_locks.locked_until < now()
       OR public.cron_job_locks.locked_by = p_owner
  RETURNING true INTO v_acquired;

  RETURN COALESCE(v_acquired, false);
END;
$$;
REVOKE ALL ON FUNCTION public.fn_acquire_cron_lease(TEXT, INT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_acquire_cron_lease(TEXT, INT, TEXT) TO service_role;

CREATE OR REPLACE FUNCTION public.fn_release_cron_lease(
  p_job_name TEXT,
  p_owner TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  UPDATE public.cron_job_locks
  SET locked_until = now(), updated_at = now()
  WHERE job_name = p_job_name
    AND locked_by = p_owner;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_release_cron_lease(TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_release_cron_lease(TEXT, TEXT) TO service_role;

-- 5. Single-Session Auth Revocation Helper (returns BOOLEAN, logs warning on error)
CREATE OR REPLACE FUNCTION public.fn_revoke_auth_session(p_session_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
BEGIN
  IF p_session_id IS NULL THEN
    RETURN false;
  END IF;

  BEGIN
    DELETE FROM auth.refresh_tokens WHERE session_id = p_session_id;
  EXCEPTION WHEN OTHERS THEN
    RAISE WARNING 'fn_revoke_auth_session refresh_tokens failed for %: %', p_session_id, SQLERRM;
  END;

  DELETE FROM auth.sessions WHERE id = p_session_id;
  RETURN true;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'fn_revoke_auth_session failed for %: %', p_session_id, SQLERRM;
  RETURN false;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_revoke_auth_session(UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_revoke_auth_session(UUID) TO service_role;

-- 6. Race-Safe Device Registration + Least-Recently-Active Eviction RPC
CREATE OR REPLACE FUNCTION public.fn_register_staff_device_session(
  p_user_id UUID,
  p_session_id UUID,
  p_device_install_id TEXT,
  p_platform TEXT,
  p_device_model TEXT DEFAULT NULL,
  p_os_version TEXT DEFAULT NULL,
  p_app_version TEXT DEFAULT NULL
)
RETURNS TABLE(device_id UUID, evicted_device_id UUID, evicted_session_id UUID)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth
AS $$
DECLARE
  v_now TIMESTAMPTZ := now();
  v_device_id UUID;
  v_evicted_id UUID;
  v_evicted_sess UUID;
  v_evicted_lra TIMESTAMPTZ;
  v_existing RECORD;
  v_rec RECORD;
  v_active_mobile_count INT;
BEGIN
  -- 64-bit transaction-scoped advisory lock (PgBouncer safe)
  PERFORM pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));

  -- Never resurrect a previously revoked session or cross-user session_id
  SELECT sd.id, sd.user_id, sd.device_install_id, sd.revoked_at
  INTO v_existing
  FROM public.staff_devices sd
  WHERE sd.supabase_session_id = p_session_id
  LIMIT 1;

  IF FOUND THEN
    IF v_existing.user_id <> p_user_id OR v_existing.revoked_at IS NOT NULL THEN
      RAISE EXCEPTION 'session_revoked_or_mismatch';
    END IF;
    IF v_existing.device_install_id = p_device_install_id THEN
      RETURN QUERY SELECT v_existing.id, NULL::UUID, NULL::UUID;
      RETURN;
    END IF;
    RAISE EXCEPTION 'session_revoked_or_mismatch';
  END IF;

  -- Step A: Sweep expired mobile rows (> 24h from fixed login_at)
  FOR v_rec IN
    SELECT sd.id, sd.supabase_session_id
    FROM public.staff_devices sd
    WHERE sd.user_id = p_user_id
      AND sd.revoked_at IS NULL
      AND sd.platform IN ('android', 'ios')
      AND (v_now - sd.login_at) > interval '24 hours'
  LOOP
    UPDATE public.staff_devices
    SET revoked_at = v_now, revoke_reason = 'daily_expiry'
    WHERE id = v_rec.id;

    UPDATE public.device_push_tokens
    SET is_active = false, updated_at = v_now
    WHERE public.device_push_tokens.device_id = v_rec.id;

    PERFORM public.fn_revoke_auth_session(v_rec.supabase_session_id);
  END LOOP;

  -- Step B: Replace same device_install_id if already active (never consumes 2nd slot)
  FOR v_rec IN
    SELECT sd.id, sd.supabase_session_id
    FROM public.staff_devices sd
    WHERE sd.user_id = p_user_id
      AND sd.device_install_id = p_device_install_id
      AND sd.revoked_at IS NULL
  LOOP
    UPDATE public.staff_devices
    SET revoked_at = v_now, revoke_reason = 're_login_same_device'
    WHERE id = v_rec.id;

    UPDATE public.device_push_tokens
    SET is_active = false, updated_at = v_now
    WHERE public.device_push_tokens.device_id = v_rec.id;

    IF v_rec.supabase_session_id <> p_session_id THEN
      PERFORM public.fn_revoke_auth_session(v_rec.supabase_session_id);
    END IF;
  END LOOP;

  -- Step C: If mobile login and >= 2 active mobile devices remain, evict least-recently-active
  IF p_platform IN ('android', 'ios') THEN
    SELECT COUNT(*) INTO v_active_mobile_count
    FROM public.staff_devices sd
    WHERE sd.user_id = p_user_id
      AND sd.revoked_at IS NULL
      AND sd.platform IN ('android', 'ios');

    WHILE v_active_mobile_count >= 2 LOOP
      SELECT sd.id, sd.supabase_session_id, sd.last_active_at
      INTO v_evicted_id, v_evicted_sess, v_evicted_lra
      FROM public.staff_devices sd
      WHERE sd.user_id = p_user_id
        AND sd.revoked_at IS NULL
        AND sd.platform IN ('android', 'ios')
      ORDER BY sd.last_active_at ASC, sd.login_at ASC, sd.id ASC
      LIMIT 1;

      EXIT WHEN v_evicted_id IS NULL;

      UPDATE public.staff_devices
      SET revoked_at = v_now, revoke_reason = 'evicted_device_limit'
      WHERE id = v_evicted_id;

      UPDATE public.device_push_tokens
      SET is_active = false, updated_at = v_now
      WHERE public.device_push_tokens.device_id = v_evicted_id;

      PERFORM public.fn_revoke_auth_session(v_evicted_sess);

      -- Verified workspace_audit_log columns: actor_id, entity_type, entity_id, event_type, event_data
      INSERT INTO public.workspace_audit_log (actor_id, entity_type, entity_id, event_type, event_data)
      VALUES (
        p_user_id,
        'staff_device',
        v_evicted_id,
        'staff_session_invalidated',
        jsonb_build_object(
          'reason', 'evicted_device_limit',
          'evicted_device_id', v_evicted_id,
          'last_active_at', v_evicted_lra
        )
      );

      v_active_mobile_count := v_active_mobile_count - 1;
    END LOOP;
  END IF;

  -- Step D: Insert brand-new active device session (last_active_at = login_at)
  INSERT INTO public.staff_devices (
    user_id, supabase_session_id, device_install_id, platform,
    device_model, os_version, app_version, login_at, last_active_at
  )
  VALUES (
    p_user_id, p_session_id, p_device_install_id, p_platform,
    p_device_model, p_os_version, p_app_version, v_now, v_now
  )
  RETURNING id INTO v_device_id;

  RETURN QUERY SELECT v_device_id, v_evicted_id, v_evicted_sess;
END;
$$;
REVOKE ALL ON FUNCTION public.fn_register_staff_device_session(UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fn_register_staff_device_session(UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT) TO service_role;

COMMIT;
