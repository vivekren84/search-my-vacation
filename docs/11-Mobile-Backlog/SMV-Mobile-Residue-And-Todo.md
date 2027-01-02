# Search My Vacation (`SMV Staff` & Platform) — Residue, To-Do List & Manual Checklists

**Date:** January 2, 2027  
**Owner:** Vivek Renganathan (`vivek@searchmyvacation.com`, `super_admin`)  
**Baseline:** `feat/batch2b-mobile-staff-scaffold` @ `4c71fd0` | `preprod` @ `34628d5` | `main` @ `5ed3268` | Vercel Prod `web/` @ `05e2bc4`

**Guardrails for all upcoming work:**
- Golden Sunset / Golden Horizon palette only: `#F36523`, `#F5951C`, `#3B261D`, `#FAF7F1` (no blue, navy, or purple UI accents).
- Prohibited words in copy/UI: `"luxury"`, `"atelier"`, `"bespoke"`.
- Do NOT touch `stash@{0}` or `stash@{1}`.
- Do NOT commit, push, deploy, or run migrations without explicit approval.

---

## 1. Manual Vercel & Supabase Production Checklist

### Vercel Checks
- [ ] **Revoke Pre-Prod Shareable Link** (if QA is complete):
  - `search-my-vacation-preprod.vercel.app` → **Settings → Deployment Protection → Shareable Links**
  - Check active link: `dec 9 by vivekren84` (Exceptions empty; OPTIONS Allowlist off).
- [ ] **Confirm Vercel Production `main` alignment (`05e2bc4` vs. `5ed3268`):**
  - Project: `search-my-vacation` — verify whether `5ed3268` is staged or promoted (zero `web/` diffs vs. `05e2bc4`; superseded once P0 `web/` fixes deploy).
- [ ] **Verify `SMS_PROVIDER_API_KEY` in Production env** (only if SMS OTP is actively used):
  - **Settings → Environment Variables → Production** (Email OTP via Resend already verified).
  - Confirm `PREPROD_TEST_OTP_CODE` and `PREPROD_TEST_OTP_EMAIL` remain absent in Production.

### Supabase Production Checks (`jbsefolhlfkplawiuvlu` — `SearchMyVacation_WebsiteUpgrade`)
- [ ] **Confirm active `device_push_tokens` rows** (`is_active = true`) in Table Editor for all 4 devices:
  - Vivek (`I2219`), Anand, Dinesh, and Satyakirti.
- [ ] **Review 6 mismatched `workspace_trips` rows** (already excluded from mobile `Active (10)`; optional CRM cleanup):
  - `DDSMV-26-167` — `In Travel` / `Complete`, `2026-12-28`–`2026-12-29` (`updated_at: 2026-12-29 18:35:00+00`)
  - `DDSMV-26-145` — `In Travel` / `Complete`, `2026-12-21`–`2026-12-25` (`updated_at: 2026-12-25 18:35:00+00`)
  - `DDSMV-26-172` — `In Travel` / `Complete`, `2026-12-22`–`2026-12-24` (`updated_at: 2026-12-25 15:12:07+00`)
  - `DDSMV-26-118` — `In Travel` / `Complete`, `2026-12-04`–`2026-12-13` (`updated_at: 2026-12-25 15:12:04+00`)
  - `DDSMV-26-139` — `Lost` / `To Start`, `NULL`–`NULL` (`updated_at: 2026-11-24 13:12:02+00`)
  - `DDSMV-26-165` — `On Hold` / `To Start`, `2026-12-28`–`2026-12-31` (`updated_at: 2026-12-12 07:33:38+00`)
  - Decision: keep nightly `pg_cron` (`20261214063000`) updating `trip_status` only, or also sync `deal_stage`.

### Auth & Credential Hygiene
- [ ] **Rotate removed legacy password** from `web/app/api/portal/auth/otp/store.ts` if it still matches any live staff/admin login.

---

## 2. P0 — Security & Auth Fixes (Requires `web/` Deploy Once Approved)

- [ ] **`AUTH-01` — Enforce auth guard on `POST /api/portal/crm/trips`** (`web/app/api/portal/crm/trips/route.ts:338-377`):
  - Unlike `GET` (L56–L57 using `requireStaffCaller`) and `PATCH` (L573–L579 checking `caller.authStatus !== 200 || !caller.email`), `POST` calls `resolveStaffCaller(...)` without checking `caller.authStatus` before calling `normalizeDestinationServer` and `rpc/create_journey_with_optional_customer`.
  - Requirement: block unauthenticated, invalid, expired, revoked, or deactivated callers with the same HTTP status codes and JSON error contract used by `GET`/`PATCH`; confirm no public website lead form calls this route.
- [ ] **`AUTH-02` — Normalize `anonKey` in `web/lib/supabase/admin.ts`**:
  - Apply `.trim().replace(/^['"]|['"]$/g, "")` to `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` in `verifySupabaseUserPassword` (L487–L490), `mintSupabaseStaffSessionByEmail` (L549–L552), and `refreshSupabaseStaffSession` (L637–L640), matching `getSupabaseAdminConfig()` (L20–L39).

---

## 3. P1 — Brand & Copy Compliance Cleanup

- [ ] **`COPY-01` — `mobile-staff/app/login.tsx:198`:** Replace `"Invite-only access for bespoke journeys & advisory operations."` *(Can wait for next APK rebuild or bundle with `MOB-01`.)*
- [ ] **`COPY-02` — `web/app/api/portal/crm/trips/route.ts:282-290` & `540-548`:** Remove `"bespoke"` from the Brand Tone Guardrail error message and decide whether `hasProhibitedBrandTerm` should check all three prohibited words (currently checks `/\bluxury\b/i` only).
- [ ] **`COPY-03` — Run case-insensitive `bespoke` scan across `web/`** (previous audit scanned `luxury` and `atelier` in `web/`).
- [ ] **`COPY-04` — Remediate user-facing `luxury` and `atelier` copy in `web/`:**
  - `luxury`:
    - `web/components/sections/JourneyExperienceV2/JourneyExperienceV2.tsx:38`
    - `web/components/sections/JourneyExperience/JourneyExperience.tsx:38`
    - `web/components/sections/TravellerPassport/TravellerPassport.tsx:163`
    - `web/lib/journey-director/intelligence/pilotCircuits.ts:18,33,101,135,171`
    - `web/lib/journey-director/catalogue/companionDestinations.ts:228,245`
    - `web/lib/journey-director/card-copy.ts:84`
  - `atelier`:
    - `web/app/portal/dashboard/page.tsx:2666,3314,5356`
    - `web/app/portal/profile/page.tsx:167,176,353,362,367,380,407,661,697,706,713,824,875,1044`
    - `web/app/api/portal/crm/vendors/route.ts:350`
    - `web/app/api/portal/profile/route.ts:99,100,111,296`
    - `web/lib/journey-director/specialist-profiles.ts:50`
  - *Do NOT blindly rename:* internal theme/mood IDs (`engine.types.ts:51`, `catalogue.mappings.ts:44,69`), test assertions (`verifyRelease15Milestone2/3/4.ts`), and asset filenames (`JourneyMoodIllustration.tsx:19-23,32,41`).

---

## 4. Parked Mobile Backlog (`mobile-staff/BACKLOG.md`, `4c71fd0`)

- [ ] **`MOB-01` — Split `Active` bucket on Trips screen into web Kanban columns 1–4** (`getKanbanStage` in `web/app/portal/dashboard/page.tsx`):
  1. `enquiries` — New Enquiries
  2. `planning` — Planning / Quotation Sent
  3. `confirmed` — Confirmed & Booked
  4. `travel` — In Travel / Active
  - Keep `On Hold`, `Complete`, and `Lost/Cancelled` separate; exclude archived journeys.

---

## 5. Batch 2C — Role-Layered Advisor Modules

- [ ] Full mobile-native modules across `desk_user`, `privilege_user`, `administrator`, and `super_admin` (reference `smv-batch2-role-layered-mockups.html` when attached): CRM pipeline management, task handling, real-time trip overview, consistent RBAC, Light/Dark parity, biometric locks, remote session revocation.
- [ ] Quiet hours architecture: emergency alerts bypass `22:00–09:00 IST`; standard alerts held for morning digest.
- [ ] Deferred beyond 2C: advanced AI itinerary drafting and complex payment integrations.

---

## 6. Batch 3 — Staff Profile Maintenance, Push Rotation & Hardening

- [ ] **Staff profile maintenance:** mobile edits for display name, password updates, avatar upload, and email/mobile updates reusing `web/app/api/portal/profile/route.ts` (preserving governance locks against unauthorized role mutations) + OTP step-up verification for sensitive identifier changes (email/mobile).
- [ ] **Push token rotation auto-deactivation:** when a token rotates for a given `device_id`, set `is_active = false` on prior active rows in `device_push_tokens` sharing that `device_id`.
- [ ] **`AUTH-03` — Safe GoTrue diagnostics on `/auth/v1/verify` failure** (`web/lib/supabase/admin.ts:602-614`): log only `verifyRes.status` and safe error fields (`error`, `error_code`, `msg`, `error_description` — never keys or tokens).
- [ ] **`AUTH-04` — Remove hardcoded fallback temporary password literal** across:
  - `web/lib/supabase/admin.ts:870` (`createOrSyncSupabaseStaffUser`) & `1187` (`getSupabaseStaffUserByEmailOrPhone`)
  - `web/app/api/portal/auth/invite/route.ts:33`
  - `web/app/api/portal/auth/login/route.ts:74,83,87`
  - `web/app/api/customer/auth/login/route.ts:47,52`
  - `web/app/portal/dashboard/page.tsx:991,4119,4123,4221`
  - `web/scripts/test-staff-auth-e2e.mjs:146-247` & `web/scripts/verify-r15-governance.mjs:94`
- [ ] **Full API auth-contract audit** across remaining portal API routes and `web/app/api/portal/profile/route.ts` cleanup.
- [ ] **Final Light Mode contrast pass** on `mobile-staff/`.

---

## 7. Parked iOS Distribution & Longer-Term Roadmap

### Parked iOS Distribution (`SMV Staff`)
- [ ] Paid Apple Developer Program enrollment (`99 USD/yr`; listed at `₹8,700/yr` in India via the Apple Developer app).
- [ ] APNs credentials via `eas credentials`, iOS OAuth client in Google Cloud/Firebase project `751954777442`, EAS Production iOS env vars.
- [ ] TestFlight Internal Testing (`eas build --platform ios --profile production` + `eas submit --platform ios`; up to 100 App Store Connect users, 90-day build expiry).

### Longer-Term / Platform Deferred Items
- [ ] **Release 1.8 B2B Vendor Portal:** partner application form, DMC/hotelier vetting workflows, isolated vendor workspace (bookings, vouchers, payout statuses).
- [ ] **Customer-facing Mobile App:** separate second app in the two-app architecture, after the Staff App.
- [ ] **`Raahi` (formerly `Safar`):** annual customer subscription product (hidden in production pending redesign/reassessment).
- [ ] WhatsApp Business Cloud API / Groups API lead intake automation.
- [ ] AI-assisted supplier bill matching.
- [ ] Complex payment gateway automation.
- [ ] Claude Itinerary Builder expansion & deferred CRM items from R1.7.2/R1.8.
