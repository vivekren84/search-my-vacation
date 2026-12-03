# Search My Vacation (SMV) — Claude Project Browser Bridge, Pre-Prod QA Accounts & Staff Hygiene (Release 1.5.6.1)

**Document Version:** 1.1 (Added EPIC 4 & EPIC 5)  
**Target Release:** R1.5.6.1 (`feature/release-1.5.6.1-claude-bridge`)  
**Prerequisite:** Release 1.5.6 + Post-1.5.6 Branded PDF Generator (`b2dddad`)  
**Scope:** Pre-Prod QA Governance, Legacy Staff Purge, Desktop/Laptop (Chromium + Firefox) & Tablet/iPad Extension Bridge + Graceful Mobile Fallback  

---

## Global Architectural & Brand Guardrails

1. **Zero Extra API Cost:** Continues using the advisor's existing `claude.ai` Project (`Itinerary Generating Template`, 29 context files) at **$0.00** additional Anthropic API cost.
2. **Strict Origin Scoping:** Extension permissions are restricted exclusively to:
   - `https://www.searchmyvacation.com/*`
   - `https://search-my-vacation-preprod.vercel.app/*`
   - `http://localhost:3000/*` (local dev)
   - `https://claude.ai/*`
3. **Pre-Prod vs Production Isolation:** The 3 QA role accounts (`qa-desk`, `qa-privilege`, `qa-admin`) must exist **strictly in Pre-Prod Supabase (`pkfdunyeaqdvvklutgon`)** and **never** in Production (`jbsefolhlfkplawiuvlu`).
4. **Graceful Mobile Fallback (Documented Limitation):** Mobile phone browsers (iOS Safari/Chrome, Android Chrome) do not support desktop browser extensions. On mobile or any browser without the extension installed, SMV automatically falls back to the clipboard + **Paste Claude Output** workflow with zero broken controls.
5. **Tablet / iPad Coverage:**
   - **Desktop / Laptop:** Native Manifest V3 extension for **Chrome, Edge, Brave, Arc, Opera** and **Firefox** (`browser_specific_settings.gecko`).
   - **iPad / Tablet:** Supported via **Orion Browser** (installs Chrome/Firefox extensions natively on iPadOS), **Firefox for Android** (Android tablets), and optional **Safari Web Extension** wrapper (`xcrun safari-web-extension-converter` for iPadOS Safari).
6. **Strict Brand Vocabulary:** Zero occurrences of *"luxury"* across extension UI, SMV portal UI, and documentation.

---

## Milestone Roadmap

| Milestone | Branch | Epics Included | Status |
| :--- | :--- | :--- | :--- |
| **Milestone 1** | `feature/r1.5.6.1-m1-qa-accounts-tiger-purge` | **EPIC 4** (3 Pre-Prod-Only QA Accounts), **EPIC 5** (Purge Legacy `"Tiger"` + Active `staffOptions` Filter) | Done & Verified (Pre-Prod) |
| **Milestone 2** | `feature/r1.5.6.1-m2-portal-bridge-extension` | **EPIC 1** (SMV Portal Handshake & Auto-Receive), **EPIC 2** (Cross-Browser MV3 Extension) | Done & Verified (Pre-Prod) |
| **Milestone 3** | `feature/r1.5.6.1-m3-testimonials-automation` | **EPIC 6** (Automated Google Reviews & Feedback Form Testimonials + `super_admin` Moderation) | Done & Verified (Pre-Prod) |
| **Milestone 4** | `feature/r1.5.6.1-m4-packaging-cross-browser-qa` | **EPIC 3** (Packaging, Setup Guide & Multi-Device / RBAC / Testimonials QA) | Done & Verified (Pre-Prod) |
| **Milestone 5** | `feature/r1.5.6.1-m5-form-ux-sync` | **Form UX & Sync EPICs 1–4** (Audio Toggle Clearance, `Solo` Pax Lock, Nights ↔ Duration Sync, Smart Date Picker & Month Sync) — see `SMV_R1.5.6.1_Form_UX_Sync_Plan.md` | Done & Verified (Pre-Prod) |

---

## EPIC 1: SMV Portal Extension Handshake & Auto-Receive Pipeline (`dashboard/page.tsx`)

### 1.1 Extension Presence Detection & Status Badge
* Detect the installed **SMV Claude Bridge** extension via a lightweight `window.postMessage` ping/pong (`SMV_BRIDGE_PING` → `SMV_BRIDGE_PONG` with extension version).
* Display a clear status indicator in **ITINERARY & MARGIN ENGINE** and the **Confirm Trip Details & Claude Prompt** modal:
  * **Connected:** `🟢 Claude Bridge Active (Auto-Run & Auto-Attach)`
  * **Not Installed / Mobile:** `📋 Manual Clipboard Mode (Install Bridge on Desktop for 1-Click Automation)`

### 1.2 Automated Launch & Auto-Receive Handler
* When the bridge is active and the advisor clicks **Confirm & Launch Claude Project →**:
  * SMV posts `SMV_LAUNCH_CLAUDE_TASK` containing `{ taskId, tripId, tripCode, clientName, clientMobile, clientType, destination, duration, sourceCity, planningDetails, projectUrl, prompt }`.
  * SMV listens for `SMV_CLAUDE_OUTPUT_READY` from the extension with `{ taskId, tripId, rawText, sourceUrl }`.
  * Upon receiving `SMV_CLAUDE_OUTPUT_READY`, SMV automatically populates `claudeInputText` and triggers `handleGenerateAndAttachClaudePdf()` — compiling the branded PDF (orange-swoosh logo, `logo_wbg.png` watermark, Unsplash visuals) and attaching it directly to `tripId` under **Accepted Itinerary**.

---

## EPIC 2: Cross-Browser Manifest V3 Extension (`extensions/smv-claude-bridge/`)

### 2.1 Dual-Target Manifest V3 (`manifest.json`)
* Single shared codebase targeting **Chromium** (`Chrome`, `Edge`, `Brave`, `Arc`, `Opera`) and **Firefox** (`browser_specific_settings.gecko.id`).
* Minimal permissions: `tabs`, `storage`, `scripting` + strict `host_permissions` for SMV and `claude.ai`.

### 2.2 `claude.ai` Auto-Paste & Auto-Submit Content Script
* Opens/focuses `claude.ai/project/...`, waits for the `"New session in ..."` ProseMirror/contenteditable composer, injects the confirmed prompt, and clicks **Send** automatically while allowing advisor follow-up refinements.

### 2.3 Streaming Completion Watcher & Auto-Sync Back to SMV
* Watches Claude's response stream via `MutationObserver`, extracts the completed assistant response, auto-sends `{ taskId, tripId, rawText }` back to SMV, and renders a floating `Send Latest Output to SMV & Attach PDF →` button inside `claude.ai` for re-syncing after follow-up edits.

---

## EPIC 3: Packaging, Distribution & Multi-Device QA

### 3.1 Team Installation Guide & Packaging
* Build `smv-claude-bridge-chromium.zip` and `smv-claude-bridge-firefox.zip`, plus `SMV_Claude_Bridge_Setup_Guide.md` (Desktop Chrome/Edge/Firefox + iPad Orion/Safari instructions).

---

## EPIC 4: Pre-Prod QA Test Accounts & Automated RBAC Governance

### 4.1 Provision 3 Pre-Prod-Only Test Users (`pkfdunyeaqdvvklutgon`)
* Create 3 dedicated test accounts **strictly in Pre-Prod Supabase** (never in Production `jbsefolhlfkplawiuvlu`):
  1. `qa-desk@searchmyvacation.com` — Role: `desk_user`
  2. `qa-privilege@searchmyvacation.com` — Role: `privilege_user`
  3. `qa-admin@searchmyvacation.com` — Role: `administrator`
* Enable Password sign-in (`requires_password_change = false`, `status = "Active"`) so Pre-Prod smoke, regression, and RBAC tests run without manual OTP or credential prompts.
* Update the Release Lifecycle SOP & QA runbook with these Pre-Prod-only test role credentials (excluding secrets from Git; documenting the test account emails and role matrix).

---

## EPIC 5: Legacy `"Tiger"` Staff Purge & Active Lead-Owner Hygiene

### 5.1 Codebase & API Hygiene
* Remove `"tiger@searchmyvacation.com"` (`"Tiger CTO"`) from `web/app/api/portal/auth/otp/store.ts` (`initialAccounts`) and `web/app/portal/dashboard/page.tsx` fallback data.
* Update `web/app/api/portal/crm/trips/route.ts` (`workspace_users` query) to filter to active staff only so deactivated/legacy accounts never appear in `+ New Journey` or Lead Owner dropdowns.

### 5.2 Database Purge (Pre-Prod & Production)
* Inspect `workspace_users` and `auth.users` in both Pre-Prod (`pkfdunyeaqdvvklutgon`) and Production (`jbsefolhlfkplawiuvlu`) for any `Tiger` user record.
* Safely reassign or clear (`lead_owner_id = null`) any historical `workspace_trips` rows referencing that `user_id`, then delete the `Tiger` record from `workspace_users` and `auth.users` so only Vivek and the 3 active partners remain in Production.

---

## EPIC 6: Automated Google Reviews & Feedback Form Testimonials (`super_admin` Moderation) *(Milestone 3)*

### 6.1 Database Schema & Row-Level Security (`public.testimonials`)
* Create `public.testimonials` (`id`, `external_id UNIQUE`, `source` in `'google_business' | 'google_form' | 'manual'`, `author_name`, `author_email`, `destination_or_trip`, `rating` 1–5, `review_text`, `published_text`, `status` in `'pending' | 'approved' | 'rejected'`, `reviewed_by`, `reviewed_at`, `created_at`) with index on `status`.
* **RLS:** Public read (`anon`/`authenticated`) strictly for `status = 'approved'` (excluding `author_email`); full moderation (`SELECT`/`INSERT`/`UPDATE`/`DELETE`) restricted strictly to `role = 'super_admin'`. Other staff roles (`administrator`, `privilege_user`, `desk_user`) have zero access to the pending queue or approval actions.

### 6.2 Automated Ingestion Connectors
* **Google Feedback Form Webhook (`POST /api/webhooks/testimonials`):** Validated via `x-smv-webhook-secret`, upserting `external_id = response_id` (`ON CONFLICT DO NOTHING`) with `source = 'google_form'`, `published_text = review_text`, and `status = 'pending'`. Deliver ready-to-paste Google Apps Script in `docs/google-form-testimonials-script.js`.
* **Google Business Profile Daily Sync:** Edge Function `sync-google-reviews` scheduled via `pg_cron` daily at `09:00 IST` (`03:30 UTC`), mapping `reviewId` → `external_id` and upserting with `status = 'pending'`.

### 6.3 Super Admin Email Notification & Login Moderation Modal
* **Email Trigger:** On `AFTER INSERT` where `NEW.status = 'pending'`, email `super_admin` with `[SMV Action Required] New Traveler Review from {author_name} ({rating}★)` and CTA linking to `/portal/dashboard?open_testimonials=1`.
* **Auto-Pop-Up (`super_admin` Only):** On `/portal/dashboard`, if `pendingCount > 0` (or `?open_testimonials=1`), surface **Pending Traveler Reviews Modal** (plus top-bar `Reviews (X Pending)` pill for `super_admin` only) with editable `published_text`, `destination_or_trip` autocomplete, **`Approve & Publish`** (immediately live on public website), and **`Reject / Archive`**.

---

## Release 1.5.6.1 Acceptance Criteria

1. Pre-Prod Supabase (`pkfdunyeaqdvvklutgon`) has active `qa-desk`, `qa-privilege`, and `qa-admin` accounts that sign in via Password mode; Production (`jbsefolhlfkplawiuvlu`) has zero `qa-*` accounts.
2. `"Tiger"` is completely purged from the codebase, Lead Owner dropdown (`+ New Journey`), and Supabase `workspace_users` / `auth.users` in both Pre-Prod and Production.
3. Desktop Chrome, Edge, and Firefox: Clicking **Confirm & Launch Claude Project →** opens `claude.ai/project/...`, auto-pastes & submits the prompt, and auto-returns the completed output to SMV to generate & attach the branded PDF to the selected trip.
4. Submitting a Google Feedback Form webhook or running Google Business sync inserts a deduplicated `pending` row in `testimonials`, emails `super_admin`, surfaces the moderation pop-up exclusively to `super_admin`, and publishes approved quotes live on the public site.
5. Mobile (`375px`/`390px`) & extension-free browsers fall back gracefully to clipboard + **Paste Claude Output** with zero errors.
6. Zero usage of the word *"luxury"* in any UI labels, email templates, extension UI, or seed text.
