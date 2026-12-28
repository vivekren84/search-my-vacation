-- ============================================================================
-- Rollback for 20261228000000_batch1_staff_devices_and_push.sql
-- ============================================================================

BEGIN;

DROP FUNCTION IF EXISTS public.fn_register_staff_device_session(UUID, UUID, TEXT, TEXT, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.fn_revoke_auth_session(UUID);
DROP FUNCTION IF EXISTS public.fn_release_cron_lease(TEXT, TEXT);
DROP FUNCTION IF EXISTS public.fn_acquire_cron_lease(TEXT, INT, TEXT);
DROP TABLE IF EXISTS public.cron_job_locks CASCADE;

DROP POLICY IF EXISTS push_alert_dispatch_log_super_admin_select ON public.push_alert_dispatch_log;
DROP TABLE IF EXISTS public.push_alert_dispatch_log CASCADE;

DROP POLICY IF EXISTS device_push_tokens_owner_or_super_admin ON public.device_push_tokens;
DROP TABLE IF EXISTS public.device_push_tokens CASCADE;

DROP POLICY IF EXISTS staff_devices_super_admin_manage ON public.staff_devices;
DROP POLICY IF EXISTS staff_devices_select_own_or_super_admin ON public.staff_devices;
DROP TABLE IF EXISTS public.staff_devices CASCADE;

COMMIT;
