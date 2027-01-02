# SMV Staff Mobile App & Platform — Master Tracker & Implementation Plan

**Created:** January 2, 2027  
**Baseline:** `feat/batch2b-mobile-staff-scaffold` @ `4c71fd0` | `preprod` @ `34628d5` | `main` @ `5ed3268` | Vercel Prod `web/` @ `05e2bc4`  
**Companion Workbook:** [SMV-Mobile-Master-Tracker.xlsx](./SMV-Mobile-Master-Tracker.xlsx)  
**Source Documents:**
- [SMV-Mobile-Completed-Baseline.md](./SMV-Mobile-Completed-Baseline.md)
- [SMV-Mobile-Residue-And-Todo.md](./SMV-Mobile-Residue-And-Todo.md)

---

## 1. Status Summary (No Further Action vs. Actionable Plan)

| Category | Status | Count | Action Policy |
| :--- | :--- | :---: | :--- |
| Completed Baseline (Web R1.7.3, Batch 1, Batch 2A, Batch 2B, Jan 1 Audit) | `Done — No Further Action` | 19 | **Locked / Do Not Redo** |
| Manual Ops & Verification Checklists (Vercel + Supabase Prod + Credential Hygiene) | `Manual Action Required` | 6 | Owner manual verification |
| P0 Security & Auth Fixes (`AUTH-01`, `AUTH-02`) | `To Do (Phase 1)` | 2 | Immediate `web/` fix + Prod deploy |
| P1 Brand & Copy Compliance (`COPY-01`..`COPY-04`) | `To Do (Phase 2)` | 4 | Scan + copy cleanup |
| Parked Mobile Backlog (`MOB-01`) | `To Do (Phase 3)` | 1 | Kanban stage split on `trips.tsx` |
| Batch 2C — Role-Layered Advisor Modules | `To Do (Phase 4)` | 2 | Core mobile CRM & quiet-hours modules |
| Batch 3 — Profile, Push Rotation & Hardening (`AUTH-03`, `AUTH-04`, etc.) | `To Do (Phase 5)` | 6 | Profile edits, push rotation, password hygiene |
| Parked iOS Distribution & Long-Term Roadmap | `Deferred / Future` | 10 | Post-Android rollout & R1.8+ |

---

## 2. Phased Implementation Plan (Residue & To-Do Only)

### Phase 0 — Manual Production & Hygiene Checks (Owner, Non-Code)
1. **Vercel Pre-Prod & Prod:** Revoke Pre-Prod shareable link if QA is complete; confirm `search-my-vacation` Prod `main` alignment (`05e2bc4` vs `5ed3268`); verify `SMS_PROVIDER_API_KEY` if SMS OTP is used and confirm `PREPROD_TEST_OTP_*` stay absent in Prod.
2. **Supabase Prod (`jbsefolhlfkplawiuvlu`):** Verify 4 active `device_push_tokens` rows (`is_active = true`) for Vivek (`I2219`), Anand, Dinesh, and Satyakirti; review 6 mismatched `workspace_trips` rows (`DDSMV-26-167`, `145`, `172`, `118`, `139`, `165`) and decide whether nightly `pg_cron` (`20261214063000`) should remain `trip_status`-only or also sync `deal_stage`.
3. **Credential Hygiene:** Rotate the removed legacy password from `otp/store.ts` if it still matches any live staff/admin login.

### Phase 1 — P0 Security & Auth Fixes (`web/`, Requires Vercel Prod Deploy)
1. **`AUTH-01` (`web/app/api/portal/crm/trips/route.ts:338-377`):** Enforce `if (caller.authStatus !== 200 || !caller.email)` immediately after `resolveStaffCaller(...)` in `POST`, matching `GET`/`PATCH` status codes and JSON error contract; verify no public lead form posts to this endpoint.
2. **`AUTH-02` (`web/lib/supabase/admin.ts:487,549,637`):** Normalize `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` / `NEXT_PUBLIC_SUPABASE_ANON_KEY` with `.trim().replace(/^['"]|['"]$/g, "")` in `verifySupabaseUserPassword`, `mintSupabaseStaffSessionByEmail`, and `refreshSupabaseStaffSession`.

### Phase 2 — P1 Brand & Copy Compliance (`web/` + `mobile-staff/`)
1. **`COPY-03`:** Run case-insensitive `bespoke` scan across `web/`.
2. **`COPY-02` (`web/app/api/portal/crm/trips/route.ts:282-290, 540-548`):** Remove `"bespoke"` from the Brand Tone Guardrail error message and confirm whether `hasProhibitedBrandTerm` should block all 3 prohibited words (`luxury`, `atelier`, `bespoke`).
3. **`COPY-04` (`web/`):** Remediate user-facing `luxury` and `atelier` copy across `JourneyExperienceV2`, `JourneyExperience`, `TravellerPassport`, `pilotCircuits`, `companionDestinations`, `card-copy`, `dashboard/page.tsx`, `profile/page.tsx`, `vendors/route.ts`, `profile/route.ts`, and `specialist-profiles.ts` (preserving internal theme IDs, test assertions, and asset filenames).
4. **`COPY-01` (`mobile-staff/app/login.tsx:198`):** Replace `"Invite-only access for bespoke journeys & advisory operations."` (bundle with `MOB-01` / next APK).

### Phase 3 — Parked Mobile Backlog (`MOB-01`)
1. **`MOB-01` (`mobile-staff/app/(tabs)/trips.tsx`):** Split the `Active` filter chip into 4 Kanban stage chips matching `getKanbanStage` (`Enquiries`, `Planning`, `Confirmed`, `In Travel`), keeping `On Hold`, `Complete`, and `Lost/Cancelled` separate and excluding archived trips. Bundle with `COPY-01` for next APK build.

### Phase 4 — Batch 2C: Role-Layered Advisor Modules (`mobile-staff/`)
1. Build role-layered mobile-native CRM pipeline, task handling, and trip detail modules across `desk_user`, `privilege_user`, `administrator`, and `super_admin` (referencing `smv-batch2-role-layered-mockups.html`), maintaining Light/Dark Golden Sunset parity (`#F36523`, `#F5951C`, `#3B261D`, `#FAF7F1`), biometrics, and remote session revocation.
2. Enforce quiet-hours behavior (emergency alerts bypass `22:00–09:00 IST`; standard alerts queued for morning digest).

### Phase 5 — Batch 3: Staff Profile Maintenance, Push Rotation & Auth Hardening
1. **Mobile Profile Maintenance:** Display name, password update, avatar upload, and OTP step-up for email/mobile changes via `web/app/api/portal/profile/route.ts` (preserving governance locks).
2. **Push Token Rotation Deactivation:** When a token rotates for a `device_id`, mark prior active `device_push_tokens` rows for that `device_id` as `is_active = false`.
3. **`AUTH-03` (`web/lib/supabase/admin.ts:602-614`):** Log safe GoTrue error diagnostics (`verifyRes.status`, `error`, `error_code`, `msg`, `error_description`) on `/auth/v1/verify` failure without exposing keys or tokens.
4. **`AUTH-04`:** Replace hardcoded fallback temporary password literal across `admin.ts`, `invite`, `login`, `dashboard/page.tsx`, and test scripts with CSPRNG / env-driven provisioning.
5. **Full API Auth-Contract Audit + Light Mode Contrast Pass** on `mobile-staff/`.

### Phase 6 — Parked iOS Distribution & Longer-Term Roadmap (Deferred)
- **iOS (`SMV Staff`):** Apple Developer enrollment → APNs + iOS OAuth client + EAS Production iOS env vars → TestFlight Internal Testing.
- **Longer-Term:** Release 1.8 B2B Vendor Portal, Customer-facing Mobile App, `Raahi` reassessment, WhatsApp Business Cloud API intake, AI supplier bill matching, payment gateway automation, Claude Itinerary Builder expansion.
