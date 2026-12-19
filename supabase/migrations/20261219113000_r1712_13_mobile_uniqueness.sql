-- R1712-13B: Guarantee canonical E.164 primary_mobile uniqueness on workspace_customers
-- (NULLs allowed; companion rows in workspace_client_companions remain exempt).

BEGIN;

CREATE UNIQUE INDEX IF NOT EXISTS idx_workspace_customers_primary_mobile
  ON public.workspace_customers (primary_mobile)
  WHERE primary_mobile IS NOT NULL;

CREATE INDEX IF NOT EXISTS idx_customer_accounts_mobile_e164
  ON public.customer_accounts (mobile_e164)
  WHERE mobile_e164 IS NOT NULL;

COMMIT;
