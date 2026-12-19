-- R1712-13B: Read-Only Audit Query for Duplicate Normalized Mobile Numbers
-- Run manually in Supabase SQL Editor; strictly excludes aanandhkumar@gmail.com.

SELECT
  regexp_replace(COALESCE(primary_mobile, ''), '\D', '', 'g') AS digits_only,
  COUNT(*) AS row_count,
  ARRAY_AGG(customer_code ORDER BY created_at) AS customer_codes,
  ARRAY_AGG(is_archived ORDER BY created_at) AS archived_flags
FROM public.workspace_customers
WHERE primary_mobile IS NOT NULL AND primary_mobile <> ''
GROUP BY 1
HAVING COUNT(*) > 1;

SELECT
  ca.id AS auth_account_id,
  ca.full_name,
  ca.email,
  ca.mobile_e164,
  wc.id AS crm_customer_id,
  wc.customer_code
FROM public.customer_accounts ca
LEFT JOIN public.workspace_customers wc
  ON wc.primary_mobile = ca.mobile_e164
WHERE ca.mobile_e164 IS NOT NULL
  AND LOWER(COALESCE(ca.email, '')) <> 'aanandhkumar@gmail.com'
ORDER BY ca.created_at DESC;
