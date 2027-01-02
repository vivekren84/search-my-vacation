# Search My Vacation (`SMV Staff` & Platform) — Completed Work & Verified Baseline

**Date:** January 2, 2027  
**Owner:** Vivek Renganathan (`vivek@searchmyvacation.com`, `super_admin`)  
**Partners (25% each):** Vivek Renganathan, Anand, Dinesh, Satyakirti Hariharan  
**Repository:** `https://github.com/vivekren84/search-my-vacation.git` (`~/Documents/Projects/SearchMyVacation`)

---

## 1. Environment & Synced Git Baseline

| Item | Verified Value |
| :--- | :--- |
| `feat/batch2b-mobile-staff-scaffold` (`HEAD` & `origin`) | `4c71fd0` (`docs(mobile-staff): log backlog item to split Active bucket into Kanban stages 1-4`) |
| `preprod` (`origin`) | `34628d5` |
| `main` (`origin`) | `5ed3268` (`origin/main..origin/preprod` empty) |
| Vercel Production (`search-my-vacation`) | Promoted at `05e2bc4` (`5ed3268` only modifies `mobile-staff/`; zero `web/` diffs vs. `05e2bc4`) |
| Working tree | Clean (`nothing to commit, working tree clean`) |
| Production Supabase | `SearchMyVacation_WebsiteUpgrade` (project ref: `jbsefolhlfkplawiuvlu`) |
| Pre-Prod Supabase | `pkfdunyeaqdvvklutgon` |
| Expo / EAS | Org `searchmyvacation`, project `smv-staff`, profile `production-apk` (`environment: "production"`), ID `com.searchmyvacation.staff` |
| Production API Base URL | `https://www.searchmyvacation.com` |
| Web OAuth Client ID | `751954777442-e934rnlbn15ph931sshljjtkpn5rq93b.apps.googleusercontent.com` |
| Protected Stashes (Do NOT touch) | `stash@{0}` (Release 2.0 backlog planning), `stash@{1}` (`recovery-before-R1.2-003-trust-strip`) |

### Confirmed Production Environment State
- Vercel Production confirmed set: `GOOGLE_OAUTH_ALLOWED_CLIENT_IDS`, `RESEND_API_KEY`, `SMS_PROVIDER_SENDER_ID`, `SMS_PROVIDER_TEMPLATE_ID`, `CRON_SECRET`.
- Confirmed absent in Production: `PREPROD_TEST_OTP_CODE`, `PREPROD_TEST_OTP_EMAIL`.
- Email OTP via Resend verified working.

---

## 2. Completed Platform & Release Milestones (Do Not Redo)

### Web Platform (through R1.7.3)
- [x] Public website (`www.searchmyvacation.com`), customer portal, internal RBAC staff portal, in-house CRM, Zoho Books integration, SEO & GA4 (`G-BFFP65TK4T`), security headers/CSP.
- [x] Claude-integrated itinerary builder (verified working on Claude web without the desktop app).
- [x] `Raahi` (formerly `Safar`) built in production (R1.6/R1.6.1), currently hidden pending redesign/reassessment.

### Batch 1 — Devices, Push & Shared Foundation (Live on Pre-Prod & Prod)
- [x] `staff_devices` and `device_push_tokens` tables, push dispatcher, `/api/cron/staff-push-alerts` (`*/15`), session enforcement.
- [x] SQL migrations applied on Pre-Prod & Prod: `20261227150000`, `20261227173000`, `20261228000000`.
- [x] Device revocation on staff deletion/deactivation and required Vercel env vars.

### Batch 2A — RBAC Hardening & Mobile Auth Endpoints (Live)
- [x] RBAC hardening across `desk_user`, `privilege_user`, `administrator`, `super_admin`.
- [x] Gap Rules A (ownership guards), B (financial read-only access), and C (super-admin restrictions).
- [x] Token masking and `web/shared/` package.
- [x] Mobile auth endpoints: `/api/portal/auth/google/mobile`, `/api/portal/auth/session`, `/api/portal/admin/devices`.

### Batch 2B — `SMV Staff` Android App (Complete, Verified & Distributed)
- [x] `bfba836` — Wired EAS `projectId` in `app.config.ts`.
- [x] `560c41b` — Pinned `react-dom@19.3.0` to match `react@19.3.0`.
- [x] `2599d09` — Pinned `reanimated 4.7.1`, `worklets 0.13.3`, `gesture-handler 3.3.0` for Expo SDK 58.
- [x] `b8ae193` — Batch 2B web OTP/PreProd/RBAC hardening & mobile-staff biometrics, push diagnostics, Action Reminders (placards, departures, quote alerts, super-admin pending reviews).
- [x] `7667eba` — Ionicons tab icons, high-contrast biometric switch in Light Mode, sign-out/lock debounce.
- [x] `b12d068` — Added `production-apk` internal distribution profile in `mobile-staff/eas.json` with FCM V1 credentials attached.
- [x] `28934ce` — Filtered closed/archived trips from Active view & added status chips (`mobile-staff/app/(tabs)/trips.tsx`, `isArchived?: boolean` in `mobile-staff/src/lib/api.ts`) matching web CRM `crmFilterMode === "active"` (`web/app/portal/dashboard/page.tsx:2964-2969`), no `.slice(0, 10)` cap.
  - Baseline Dec 31, 2026 counts: `Active (10)`, `On Hold (5)`, `Complete (93)`, `Lost/Cancelled (174)` = `282` non-archived (`1` archived excluded; `283` total).
- [x] `1a9afe9` — Fixed vertical clipping on Trips filter chips (`filterBarWrap` with `flexShrink: 0`, `listFlex: { flex: 1 }`, `minHeight: 34`, `includeFontPadding: false`) and rounded INR to whole rupees (`Math.round`); verified clean in Light & Dark mode on Vivek's `I2219`.
- [x] `4c71fd0` — Created `mobile-staff/BACKLOG.md` logging the Active-bucket Kanban split.
- [x] Fresh install verified on Vivek's `I2219` (clearing stale Preview storage resolved `"Failed to exchange staff session token."`).
- [x] Production APK promoted and shared with **Anand**, **Dinesh**, and **Satyakirti**.

---

## 3. Completed Read-Only Residue & Auth Audit Findings (Jan 1, 2027)

- [x] **`web/app/api/portal/auth/otp/store.ts:62`** — Verified clean (`password: ""`, no hardcoded password literal or fallback comment).
- [x] **`web/vercel.json` cron inventory confirmed:**
  - `/api/cron/sync-google-reviews` (`*/30`)
  - `/api/cron/placard-reminders` (`30 3 * * *`)
  - `/api/cron/staff-push-alerts` (`*/15`)
- [x] **Nightly `18:35 UTC` (`00:05 IST`) `trip_status = 'Complete'` writer confirmed:**
  - `supabase/migrations/20261202000000_r155_m2_ops_automation.sql:75-85` schedules the `pg_cron` job at `18:35 UTC`.
  - `supabase/migrations/20261214063000_r163_auto_complete_ended_trips.sql:62-69` sets `trip_status = 'Complete'` for ended trips without updating `deal_stage`, explaining `DDSMV-26-167` and `DDSMV-26-145`.
- [x] **`public.device_push_tokens` schema confirmed** (`supabase/migrations/20261228000000_batch1_staff_devices_and_push.sql:46-57`):
  - Columns: `id` (UUID PK), `user_id` (UUID FK → `workspace_users`), `device_id` (UUID FK → `staff_devices`), `expo_push_token` (TEXT UNIQUE), `platform` (`'android' | 'ios'`), `is_active` (BOOLEAN DEFAULT `true`), `last_error` (TEXT), `updated_at` (TIMESTAMPTZ), `created_at` (TIMESTAMPTZ).
  - Note: `device_push_tokens` uses `is_active`, whereas `staff_devices` uses `revoked_at` / `revoke_reason`.
