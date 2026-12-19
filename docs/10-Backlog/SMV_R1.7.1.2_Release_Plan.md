# Search My Vacation (SMV) — Release 1.7.1.2 (`R1.7.1.2`) Release Plan & Specification

**Release Type:** Post-R1.7.1.1 Auth Hardening, Navbar Overlap Fix, Journey Passport Logistical Sync & CRM Data Integrity Patch  
**Branch:** `release/r1.7.1.2` (commit `71867d3`)  
**Pre-Prod URL:** `https://search-my-vacation-preprod.vercel.app`  
**Total Requirements:** **13** (`R1712-01` through `R1712-13`)

---

## 0. Non-Negotiable Architecture & Brand Guardrails
1. **Visual Identity (Golden Horizon / Sunset):** Strictly `#F36523` (Sunset Orange), `#F5951C` (Gold), `#FAF7F1` (Warm Cream), warm charcoal text, and semantic amber/emerald/red status badges. Zero blue/navy/purple/brown-heavy UI surfaces.
2. **Vocabulary Guardrail:** Strictly zero occurrences of the prohibited L-word anywhere in code, comments, UI copy, seed data, placeholders, or logs.
3. **Production Account Guardrail (`aanandhkumar@gmail.com`):** Never deactivate, delete, modify, or convert `aanandhkumar@gmail.com`.
4. **No Budget Field & No Train Booking Copy:** Never ask for a rupee budget in Journey Passport and never mention *Train Assistance*—offer **Flight Assistance** only.

---

## 1. Milestone Split

| Milestone | Branch | Requirements | Summary | Status |
|---|---|---|---|---|
| **M1** | `feature/r1.7.1.2-m1-crm-data-and-brand` | `R1712-01`, `R1712-12`, `R1712-11` | Stop dummy journey auto-creation on new client creation (`POST /api/portal/crm/customers` + empty-dossier CTA + read-only audit query); recolor `DIRECT DEAL` & scope badges to Golden Horizon; fix legal/contact mobile email overflow. | Merged & Pre-Prod Verified |
| **M2** | `feature/r1.7.1.2-m2-navbar-and-auth-hardening` | `R1712-02`, `R1712-10`, `R1712-03`, `R1712-04`, `R1712-05`, `R1712-06`, `R1712-07`, `R1712-08` | Fix desktop header overlap with Account dropdown pill; reorder mobile menu with bottom 1-tap `Sign Out`; pre-check self-registered accounts before signup OTP; enforce Email + Verified Mobile; normalize `+91` leading-`0`/`91` mobiles; lock password reset after success; add Google OAuth `X` exit prompt + header `Cancel`; add prominent Google CTA + neutral failed-login hint. | Merged & Pre-Prod Verified |
| **M3** | `feature/r1.7.1.2-m3-passport-crm-sync` | `R1712-09` | Add optional Departure City & Flight Assistance Needed? (`Yes`/`No`/`Undecided`) in Journey Passport, persist in `/api/journey-passport/leads`, and auto-hydrate 1:1 into CRM `NewJourneyModal`. | Merged & Pre-Prod Verified |
| **M4** | `feature/r1.7.1.2-m4-client-mobile-integrity` | `R1712-13` (`R1712-13A` + `R1712-13B`) | Country-code–aware E.164 mobile validation (`libphonenumber-js/max`), secondary/landline contact field in Add Client modal, real-time debounced duplicate check (`workspace_customers` active/archived + `customer_accounts` `AUTH-02`), and `409 Conflict` + DB uniqueness safety net. | Fixed & Pre-Prod Verified |

---

## 2. Requirements Matrix (`R1712-01` – `R1712-12`)

| ID | Milestone | Priority | Requirement | Pre-Prod Status | Prod Status |
|---|---|---|---|---|---|
| `R1712-01` | M1 | P0 | Stop Auto-Creating Default Dummy Journeys on New Client Creation | Fixed (Code + Automated Build/Checks) | Pending Promotion |
| `R1712-02` | M2 | P0 | Fix Logged-In Header Overlap on Mac / Desktop Viewports | Fixed & E2E Verified (`1280x800`, `1440x900`) | Pending Promotion |
| `R1712-03` | M2 | P1 | Validate Existing Self-Registered Mobile Before Sending Signup OTP | Fixed (Code + Rate-Limit + `409` Switch UI) | Pending Promotion |
| `R1712-04` | M2 | P1 | Enforce Both Email AND Verified Mobile on Every Client Account | Fixed & E2E Verified | Pending Promotion |
| `R1712-05` | M2 | P1 | Normalize Indian Mobile Numbers Starting with `0` | Fixed & Unit Verified (`7/7` cases) | Pending Promotion |
| `R1712-06` | M2 | P1 | Disable "Update Password" Button & Show Confirmation After Reset | Fixed & Route Verified | Pending Promotion |
| `R1712-07` | M2 | P1 | Refine `X` Close Behavior on Google OAuth Mobile Verification Screen | Fixed (Code + Prompt & Header `Cancel`) | Pending Promotion |
| `R1712-08` | M2 | P2 | Keep Password Field Visible + Add Google Sign-In Hint on Failed Login | Fixed & E2E Verified (`401` + `404`) | Pending Promotion |
| `R1712-09` | M3 | P1 | Add Optional Departure City & Flight Assistance + 1:1 CRM Lead Auto-Hydration | Fixed & E2E Verified (Passport UI + 0 Train Copy) | Pending Promotion |
| `R1712-10` | M2 | P1 | Move "Sign Out" to Bottom of Mobile Menu Behind a Divider | Fixed & E2E Verified (`375x812`) | Pending Promotion |
| `R1712-11` | M1 | P1 | Fix Email Overflow in Terms & Conditions Contact Section | Fixed & E2E Verified (`375x812`, 0 overflow) | Pending Promotion |
| `R1712-12` | M1 | P1 | Recolor Blue `DIRECT DEAL` Badge to Golden Horizon Palette | Fixed (Code + Build Verified) | Pending Promotion |
| `R1712-13` | M4 | P1 | Country-Code–Aware E.164 Mobile Validation (`R1712-13A`) + Real-Time Duplicate `CUST-XXXXX` Check & DB Uniqueness (`R1712-13B`) | Fixed (Code + Unit + Build + Pre-Prod DB) | Pending Promotion |
