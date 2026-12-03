# Search My Vacation (SMV) — Release 1.5.6.1 Consolidated QA & Packaging Report

**Release:** R1.5.6.1 (`feature/release-1.5.6.1-claude-bridge`)  
**Milestone 4 Branch:** `feature/r1.5.6.1-m4-packaging-cross-browser-qa`  
**Pre-Prod Target:** `https://search-my-vacation-preprod.vercel.app` (Supabase: `pkfdunyeaqdvvklutgon`)  
**Date:** 3 Dec 2026  

---

## 1. Release 1.5.6.1 Milestone Completion Summary

| Milestone | Scope / EPICs | Branch | Status |
| :--- | :--- | :--- | :--- |
| **Milestone 1** | **EPIC 4** (3 Pre-Prod-Only QA Accounts), **EPIC 5** (Purge Legacy `"Tiger"` + Active `staffOptions` Filter) | `feature/r1.5.6.1-m1-qa-accounts-tiger-purge` | **Done & Verified (Pre-Prod)** |
| **Milestone 2** | **EPIC 1** (SMV Portal Handshake & Auto-Receive), **EPIC 2** (Cross-Browser MV3 Extension + UI Cleanup) | `feature/r1.5.6.1-m2-portal-bridge-extension` | **Done & Verified (Pre-Prod)** |
| **Milestone 3** | **EPIC 6** (Automated Google Reviews & Feedback Form Testimonials + `super_admin` Moderation + Live Public Strip) | `feature/r1.5.6.1-m3-testimonials-automation` | **Done & Verified (Pre-Prod)** *(GBP API Allowlist Case `6-0651000041903` pending Google review)* |
| **Milestone 4** | **EPIC 3** (Chromium & Firefox `.zip` Packaging, Setup Guide & Multi-Device / Multi-Role QA) | `feature/r1.5.6.1-m4-packaging-cross-browser-qa` | **Done & Verified (Pre-Prod)** |

---

## 2. Milestone 4 Packaging & Documentation Deliverables

- **Packaging Script:** `extensions/smv-claude-bridge/package.mjs`
- **Chromium Bundle:** `extensions/dist/smv-claude-bridge-chromium.zip` (8 runtime files; `background.service_worker: "background.js"`, `browser_specific_settings` stripped)
- **Firefox Bundle:** `extensions/dist/smv-claude-bridge-firefox.zip` (8 runtime files; `background.scripts: ["background.js"]`, `gecko.strict_min_version: "128.0"`)
- **Team Setup Guide:** `docs/09-Development/SMV_Claude_Bridge_Setup_Guide.md` (Desktop Chromium, Desktop Firefox, iPad Orion / Safari Web Extension converter, Android Firefox, Mobile clipboard fallback, and troubleshooting)

---

## 3. Consolidated Verification Results

### 3.1 Static, Governance & Build Checks
- `npx tsc --noEmit` — **PASS** (`0` errors)
- `npm run verify:r1.5-milestone-1` — **PASS** (`31/31` checks)
- `npm run verify:r1.5-governance` — **PASS** (`19/19` checks)
- `npm run build` — **PASS** (`52/52` static pages + all dynamic API routes)
- Prohibited term (`"luxury"`) scan across R1.5.6.1 portal, API, extension, and doc files — **PASS** (`0` occurrences)
- QA account isolation scan (`qa-desk`, `qa-privilege`, `qa-admin` in `web/` & `supabase/migrations/`) — **PASS** (`0` occurrences)

### 3.2 Pre-Prod Multi-Device & Multi-Role Browser QA (`https://search-my-vacation-preprod.vercel.app`)
- **Desktop (`1440×900`):**
  - `qa-desk@searchmyvacation.com` (`desk_user`): Password login OK, `Reviews` pill hidden, `Studio & Sync` hidden, `"Tiger"` absent from `+ New Journey` Lead Owner dropdown — **PASS**
  - `qa-privilege@searchmyvacation.com` (`privilege_user`): Password login OK, `Reviews` pill hidden, `Studio & Sync` hidden, **Launch Claude Project Pop-Up** visible — **PASS**
  - `qa-admin@searchmyvacation.com` (`administrator`): Password login OK, `Reviews` pill hidden, `Studio & Sync` hidden — **PASS**
  - `vivek@searchmyvacation.com` (`super_admin`, verified in M3 walkthrough): `Reviews (1 Pending)` pill visible, **Pending Traveler Reviews** modal auto-opened, quote edited & **`Approve & Publish`** updated live `/traveller-stories` with zero `author_email` exposed — **PASS**
- **Tablet (`768×1024`):** `/` & `/traveller-stories` loaded HTTP 200 with zero horizontal overflow — **PASS**
- **Mobile (`390×844`):** `/` & `/traveller-stories` loaded HTTP 200 with zero horizontal overflow; `qa-desk` Itinerary & Margin Engine displayed **Manual Clipboard Mode** fallback and **Copy Prompt** transitioned cleanly to `✓ Copied!` — **PASS**

---

## 4. Production Promotion Checklist (Pending Final Go-Ahead)

1. Merge `feature/release-1.5.6.1-claude-bridge` → `main`.
2. Apply `supabase/migrations/20261205000000_r1561_m3_testimonials.sql` to **Production Supabase** (`jbsefolhlfkplawiuvlu`) and deploy `sync-google-reviews` Edge Function to Production.
3. Confirm `"Tiger"` is purged from Production `workspace_users` / `auth.users` and zero `qa-*` accounts exist in Production.
4. Confirm `TESTIMONIALS_WEBHOOK_SECRET` and `RESEND_API_KEY` are active on Vercel Production (`www.searchmyvacation.com`). *(Already verified via `vercel env ls`.)*
5. Deploy `main` to Vercel Production (`www.searchmyvacation.com`) and run Post-Deploy Smoke QA.
6. *(Async, when Google approves GBP API Case `6-0651000041903`)*: Generate `GOOGLE_GBP_REFRESH_TOKEN`, `GOOGLE_GBP_ACCOUNT_ID`, `GOOGLE_GBP_LOCATION_ID` in OAuth Playground and set the 5 `GOOGLE_GBP_*` secrets in Pre-Prod & Production Supabase.
