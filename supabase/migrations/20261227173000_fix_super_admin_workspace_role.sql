-- ============================================================================
-- Ensure workspace_users_role_check includes 'super_admin' and promote
-- vivek@searchmyvacation.com row in public.workspace_users to 'super_admin'.
-- ============================================================================

BEGIN;

ALTER TABLE public.workspace_users
  DROP CONSTRAINT IF EXISTS workspace_users_role_check;

ALTER TABLE public.workspace_users
  ADD CONSTRAINT workspace_users_role_check
  CHECK (role = ANY (ARRAY['super_admin'::text, 'administrator'::text, 'privilege_user'::text, 'desk_user'::text]));

UPDATE public.workspace_users wu
SET role = 'super_admin',
    updated_at = now()
FROM auth.users au
WHERE au.id = wu.user_id
  AND lower(trim(au.email)) = 'vivek@searchmyvacation.com';

COMMIT;
