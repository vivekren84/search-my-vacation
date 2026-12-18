-- Permanently record security hardening for public.public_testimonials and
-- revoke lingering extra column-level SELECT grants on public.testimonials.
-- Verified via codebase audit: zero browser-side anon or authenticated queries
-- read external_id, review_text, or reviewed_by directly from public.testimonials
-- (public UI queries public_testimonials; /portal/* moderation uses service_role).

BEGIN;

-- 1. Ensure RLS remains enabled on the base table
ALTER TABLE public.testimonials ENABLE ROW LEVEL SECURITY;

-- 2. Lock public.public_testimonials strictly to read-only for browser roles
REVOKE INSERT, UPDATE, DELETE, TRUNCATE, REFERENCES, TRIGGER
  ON public.public_testimonials
  FROM PUBLIC, anon, authenticated;

GRANT SELECT ON public.public_testimonials TO anon, authenticated;

-- 3. Revoke unnecessary lingering column-level SELECT grants from PUBLIC, anon, and authenticated
REVOKE SELECT (external_id, review_text, reviewed_by)
  ON public.testimonials
  FROM PUBLIC, anon, authenticated;

-- 4. Guarantee SELECT on ONLY the 9 columns referenced by public.public_testimonials
GRANT SELECT (
  id,
  source,
  author_name,
  destination_or_trip,
  rating,
  published_text,
  reviewed_at,
  created_at,
  status
) ON public.testimonials TO anon, authenticated;

-- 5. Enforce caller permissions & existing RLS policies
ALTER VIEW public.public_testimonials SET (security_invoker = true);

COMMIT;
