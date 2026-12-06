# Search My Vacation — OAuth & Third-Party Sign-In Operational Playbook (`G-04`)

**Applies To:** Release 1.6+ (`AUTH-02`, `AUTH-03`, `PORTAL-01`)  
**Active Providers in R1.6:** Google Sign-In  
**Deferred Providers:** Apple Sign-In (deferred to future release)

---

## 1. Security & Governance Principles
1. **Staff Invite-Only Invariant (`workspace_users`):**
   - OAuth sign-in **never** creates a staff account.
   - On `/auth/callback`, the verified email is checked against `workspace_users` first:
     - Active invited staff -> routed to `/portal/dashboard`.
     - Inactive/deactivated staff -> blocked (`403`).
     - Non-staff email -> treated as a customer (`customer_accounts`).
2. **Mandatory Dual-Channel Mobile Verification (`AUTH-02`):**
   - Google OAuth only returns a verified email. First-time Google customer accounts remain `profile_completed = false` until they verify an **E.164 Mobile Number** via SMS OTP (`/api/customer/auth/otp/send` + `/verify` with `purpose: "complete_mobile"`).
3. **Environment Isolation:**
   - Pre-Prod (`pkfdunyeaqdvvklutgon`) and Production (`jbsefolhlfkplawiuvlu`) must use **separate** OAuth Client IDs/Secrets or strictly separated Supabase callback URIs. Never point Production redirect URIs to Pre-Prod or `localhost`.

---

## 2. Google Sign-In Configuration & Redirect URIs

### Google Cloud Console (`SMV Integrations`, Project `751954777442`)
1. **OAuth Consent Screen:**
   - Publishing Status: `In production` (prevents 7-day token expiry and unverified test-user blocks).
   - Scopes: `openid`, `email`, `profile` only.
2. **Web Application OAuth Client:**
   - **Pre-Prod Authorized Redirect URI:**  
     `https://pkfdunyeaqdvvklutgon.supabase.co/auth/v1/callback`
   - **Production Authorized Redirect URI:**  
     `https://jbsefolhlfkplawiuvlu.supabase.co/auth/v1/callback`

### Supabase Auth -> URL Configuration
- **Pre-Prod (`pkfdunyeaqdvvklutgon`):**
  - Site URL: `https://search-my-vacation-preprod.vercel.app`
  - Additional Redirect URLs:
    - `https://search-my-vacation-preprod.vercel.app/auth/callback`
    - `http://localhost:3000/auth/callback`
- **Production (`jbsefolhlfkplawiuvlu`):**
  - Site URL: `https://www.searchmyvacation.com`
  - Additional Redirect URLs:
    - `https://www.searchmyvacation.com/auth/callback`

---

## 3. Secret Rotation & Incident Revocation
- **Routine Rotation (Every 180 Days):**
  1. Generate a new Client Secret in Google Cloud Console (`Credentials -> OAuth 2.0 Client`).
  2. Update the secret in Supabase Auth (`Authentication -> Providers -> Google`) for Pre-Prod first, verify `/login` -> *Continue with Google*, then update Production.
  3. Delete the old Client Secret in Google Cloud Console after 24 hours.
- **Emergency Revocation:**
  1. Disable the Google provider toggle in Supabase Auth immediately.
  2. Revoke the compromised Client Secret in Google Cloud Console.
  3. Existing Password/OTP login (`AUTH-03`) remains unaffected as fallback.

---

## 4. Future Apple Sign-In Checklist (Deferred)
When Apple Sign-In is enabled in a future release:
- Active Apple Developer Program ($99/yr) membership required.
- Register App ID + Services ID + domain verification for `www.searchmyvacation.com` and Pre-Prod.
- Generate `.p8` Sign in with Apple key and schedule mandatory **6-month JWT client secret rotation** in Supabase Auth.
- Handle Apple *Hide My Email* relay addresses in `customer_accounts` alongside mandatory E.164 Mobile OTP verification.
