-- R1712-01: Read-Only Dry-Run Audit Query for Untouched Dummy Journeys
-- Run manually in Supabase SQL Editor for review; DO NOT auto-delete without explicit approval.
-- Strictly excludes aanandhkumar@gmail.com.

SELECT
  t.id,
  t.deal_reference_id,
  t.destination,
  t.deal_stage,
  t.quote_price,
  t.created_at,
  c.customer_code,
  c.primary_name,
  c.primary_email
FROM public.workspace_trips t
JOIN public.workspace_customers c ON c.id = t.customer_id
WHERE
  t.destination ILIKE '%Bespoke Slow-Travel Journey%'
  AND COALESCE(t.quote_price, 0) = 0
  AND t.zoho_estimate_id IS NULL
  AND t.zoho_salesorder_id IS NULL
  AND t.zoho_invoice_id IS NULL
  AND LOWER(COALESCE(c.primary_email, '')) <> 'aanandhkumar@gmail.com'
  AND NOT EXISTS (
    SELECT 1 FROM public.workspace_trip_payments p WHERE p.trip_id = t.id
  )
  AND NOT EXISTS (
    SELECT 1 FROM public.workspace_vendor_payouts vp WHERE vp.trip_id = t.id
  )
ORDER BY t.created_at DESC;
