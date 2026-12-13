# Search My Vacation (SMV) — Release 1.7 Governance & Operations Runbook

**Covers:** `G-04` (OAuth Runbook), `G-06` (EBC External Integration Standard), `AI-04` (Preference Weighting), `V-09` (Closed), `N-05` (Resolved), and Trigger-Gated `G-01` / `G-03` / `G-05`.

---

## 1. OAuth & API Credential Rotation Runbook (`G-04`)

### 1.1 Google Sign-In (`AUTH-03`)
- **Provider Console:** Google Cloud Console → APIs & Services → Credentials (`OAuth 2.0 Client ID`).
- **Rotation Cadence:** Every 180 days or immediately on suspected compromise.
- **Procedure:**
  1. Generate a new Client Secret in Google Cloud Console (keep previous secret active during 24h rollout window).
  2. Update `AUTH_GOOGLE_SECRET` in Supabase Auth Providers (`pkfdunyeaqdvvklutgon` Pre-Prod first, then `jbsefolhlfkplawiuvlu` Production) and Vercel Environment Variables.
  3. Verify `/login` Google Sign-In flow, then revoke the old secret.

### 1.2 Zoho Books India REST API v3 (`CRM-17-08`)
- **Provider Console:** Zoho API Console (`https://api-console.zoho.in/` → Self Client).
- **Required Env Vars (Never Commit to Git):**
  - `ZOHO_CLIENT_ID`
  - `ZOHO_CLIENT_SECRET`
  - `ZOHO_REFRESH_TOKEN`
  - `ZOHO_ORGANIZATION_ID` (`60031954765` for SearchMyVacation India)
  - `ZOHO_API_DOMAIN=https://www.zohoapis.in`
  - `ZOHO_ACCOUNTS_DOMAIN=https://accounts.zoho.in`
- **Revocation / Rotation:** Revoke compromised refresh tokens in Zoho API Console → Active Tokens, generate a new Grant Token (`ZohoBooks.fullaccess.all`), exchange via `POST https://accounts.zoho.in/oauth/v2/token`, and update Vercel + `.env.local`.

---

## 2. External Integration Definition of Done (`G-06` / EBC Standard)

Every external integration (Zoho Books API v3, Resend Email, Supabase Storage) must satisfy:
1. **Idempotency & Retry Queue:** Outbound Zoho calls persist idempotency keys in `public.zoho_sync_queue` with safe dry-run fallback when env vars are absent.
2. **RBAC & Privacy Isolation (`BOUND-01`):** No supplier net costs, `internal_vendor_dmc`, or unmasked ID numbers (`customer_identity_documents`) may be returned to unauthenticated or client-facing endpoints without step-up OTP verification.
3. **Immutable Audit Logging (`US-017`):** Document reveals (`DOCUMENT_VAULT_REVEAL`), Zoho syncs (`ZOHO_QUOTE_ISSUED`), 48h reminders (`QUOTE_48H_REMINDER_SENT`), and letterhead dispatches (`TEMPLATE_SENT`) emit immutable audit entries.
4. **Brand Tone Mandate:** Zero occurrences of the prohibited term across all templates, PDFs, UI copy, and docs.

---

## 3. Legacy & Verification Register Closure (`Section 4`)

- **`AI-04` (Consented Preference Learning):** Verified — `raahi_preference_signals` and `customer_family_preferences.preferred_stay_category` are persisted only when `consent_personalization = true` and surfaced in `CUST-XXXXX` dossiers (`CRM-17-07`).
- **`V-09` (Lovable AI Prototype):** **Closed / Superseded** by SMV's native Itinerary Engine (`US-153-07`), Claude Bridge (`R1.5.6.1`), and Interactive Route Timeline (`ACCT-05`).
- **`N-05` (Journey Passport Destination Mode Audit):** **Resolved** via `R1.5.5 EPIC 7` Destination-First Hierarchy + `R1.6.3` Step 4 consolidated destination entry.
- **`G-01` (Cashfree), `G-03` (WhatsApp Business API), `G-05` (Maps SDK):** **Trigger-Gated / Deferred** until commercial Raahi checkout (`SUB-01`), automated WhatsApp templates, or interactive Maps SDK are activated.
