# Search My Vacation (SMV) — Release 1.7 Consolidated QA & E2E Verification Report

- **Release:** Release 1.7 (`feature/release-1.7-crm-zoho-bridge`, Milestones M1–M6)
- **Pre-Prod Deployment:** `https://search-my-vacation-preprod.vercel.app` (aliased to `https://search-my-vacation-9watul6b7-search-my-vacation.vercel.app`)
- **Pre-Prod Supabase Ref:** `pkfdunyeaqdvvklutgon` (`20261214000000_r17_schema_foundation.sql` applied)
- **Zoho Books India Org Verified:** `SearchMyVacation` (`60031954765`, `INR`) — OAuth & `/organizations` `HTTP 200` (`code: 0`); live Zoho write lifecycle (`QT`/`SO`/`INV`/`PO`/`BI`) queued for PO Production validation.
- **Production Guardrail:** `aanandhkumar@gmail.com` untouched; `main` untouched pending PO approval.

---

## 1. Automated Regression & Build Suites (All Green)

| Suite | Result | Details |
| :--- | :---: | :--- |
| `npx tsc --noEmit` | **PASS** | 0 TypeScript errors |
| `npm run verify:r1.5-governance` | **PASS** | 19/19 checks green (0 occurrences of prohibited term) |
| `npm run verify:r1.5-milestone-1` | **PASS** | 31/31 checks green |
| `npm run verify:r1.6-milestone-1`..`5` | **PASS** | 53/53 assertions across M1–M5 |
| `npm run verify:r1.6.1` | **PASS** | 11/11 assertions |
| `npm run verify:r1.7` | **PASS** | 6/6 R1.7 checks green |
| `npm run build` | **PASS** | 94/94 routes compiled cleanly |

---

## 2. Role-Based Browser E2E CRM Tests (Pre-Prod DB `pkfdunyeaqdvvklutgon`)

Executed against `http://localhost:3000/portal/login` connected to Pre-Prod Supabase (`pkfdunyeaqdvvklutgon`). Zero HTTP 500s and zero console errors across all three role sessions.

### 2.1 Administrator (`qa-admin@searchmyvacation.com` / `administrator`)
- **Password Login:** PASS — Signed in cleanly to `/portal/dashboard`.
- **Header Pills:** PASS — `Inbound Leads`, `Analytics`, `My Tasks`, `Retarget Clients`, `Compare Deals`, `Newsletter`, `Raahi Config` all visible.
- **Analytics (`CRM-17-11`):** PASS — `Access Tier: executive` rendered Gross Booking Value, Net Profit, 5% Margin-Inclusive GST, Cashflow, Funnel, and `Export CSV`.
- **Inbound Leads (`CRM-17-01`):** PASS — Queue modal opened cleanly with `Open Queue`, `Unassigned`, `Claimed`, `Converted`, `Archived` tabs.
- **Raahi Config (`CRM-17-03`):** PASS — `Raahi Explorer`, `Raahi Trip Pass`, and `Raahi Travel Club` rendered with `Pricing Paused` checked.
- **Newsletter (`CRM-17-07`):** PASS — Loaded 9 opted-in, non-DND subscribers cleanly.
- **Journey Drawer & Official Letterhead (`CRM-17-08`, `CRM-17-10`):** PASS — Opened `DDSMV-26-142` (`Balaji Hariharan / Dubai`), verified `Zoho Books Lifecycle (CRM-17-08)` strip and `Official Letterhead` Quotation preview (`CURATED JOURNEY QUOTATION`, `BUCKET 1 — ALL-IN CURATED LAND JOURNEY`, PDF/Email/WhatsApp actions).
- **Sign Out:** PASS.

### 2.2 Privilege User (`qa-privilege@searchmyvacation.com` / `privilege_user`)
- **Password Login:** PASS — Signed in cleanly to `/portal/dashboard`.
- **Header Pills:** PASS — `Raahi Config` hidden; `Newsletter` and `Analytics` visible.
- **Analytics (`CRM-17-11`):** PASS — `Access Tier: privilege_user` rendered Conversion Funnel, Client Receivables, Vendor Payables, and Overdue Payouts, while omitting `Net Profit` and `Export CSV`.
- **Sign Out:** PASS.

### 2.3 Desk User (`qa-desk@searchmyvacation.com` / `desk_user`)
- **Password Login:** PASS — Signed in cleanly to `/portal/dashboard`.
- **Header Pills:** PASS — `Newsletter` and `Raahi Config` hidden.
- **Analytics (`CRM-17-11`):** PASS — `Access Tier: desk_user` rendered personal pipeline counts only (`My Assigned Leads`, `Active Enquiries`, `Quotes Sent`, `Booked / In Travel`, `Upcoming Departures`) with zero margins, cashflow, or `Export CSV`.
- **My Tasks (`CRM-17-09`):** PASS — Opened Unified Task Inbox; `All Team Tasks` toggle hidden (`My Tasks` only).

---

## 3. Observations & Evidence

- **Minor UI Observation:** At `1440×900` when all 7 admin header pills are visible, the portal header pills crowd/overflow horizontally on the right edge (`overflow-x-auto` or compact wrapping can be refined in a follow-up polish).
- **Browser Screenshot Evidence:** Saved in conversation artifacts (`browser_evidence/7ef9362f-5025-41ef-ad78-2ea105830a4f/final_step_43.png` and `browser_sandbox/screenshots/step_*.png`).
