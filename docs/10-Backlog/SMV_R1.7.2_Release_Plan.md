# Search My Vacation (SMV) — Release 1.7.2 (`R1.7.2`) In-House CRM Approved Requirements

- **Document Status:** **FINAL APPROVED BASELINE**
- **Release:** `R1.7.2` (In-House CRM Operational, Compliance & Margin-Protection Layer)
- **Prepared For:** Vivek Renganathan (`super_admin` / Owner — `vivek@searchmyvacation.com`)
- **Scope Rule:** Contains **ONLY** the 11 approved requirements for `R1.7.2`. Deferred and future items remain tracked separately in `SMV_InHouse_CRM_Deferred_and_Future_Backlog.md`.
- **Prerequisites Live in Production:** Release `1.7` (`CRM-17-01` to `CRM-17-12`) & Release `1.7.1` (`R171-01` to `R171-11`).
- **Guiding Principle:** *Build small, build properly.* Keep **Zoho Books India (Standard Plan)** as the statutory double-entry accounting ledger; build strictly the high-ROI bespoke-travel operational, compliance, and margin-protection layers inside SMV.

---

## 0. Non-Negotiable Production & Brand Guardrails

1. **Production Account Preservation (`aanandhkumar@gmail.com`):** **DO NOT** deactivate, delete, modify, or convert `aanandhkumar@gmail.com` in `workspace_users` or `auth.users`.
2. **Visual Identity (Golden Horizon / Sunset):** Use strictly `#F36523` (Sunset Orange), `#F5951C` (Gold), `#FAF7F1` (Warm Cream), warm charcoal text, and semantic amber/emerald/red badges. Zero blue/navy/purple/brown UI surfaces (official letterhead standard excepted).
3. **Vocabulary Guardrail:** Strictly **ZERO** occurrences of the prohibited L-word anywhere in code, comments, UI copy, docs, or templates. Permitted alternatives: *bespoke, curated, high-touch, artisanal, slow-travel, premier, signature*.
4. **Two-Bucket Cost Guardrail (`RAAHI-02` / `CRM-17-05`):** Client-facing itineraries, proposals, letterhead PDFs, and Zoho Quote line descriptions must never expose standalone hotel vs. cab rates—always present **All-In Curated Land Journey** + **Indicative Flights/Train** (booked at actuals).
5. **No Upfront Rupee Budget Caps / No Train Booking Module:** Keep public intake free of forced upfront rupee budgets and out of scope for train bookings.
6. **Raahi Commercial Pricing & Public Visibility Paused (`SUB-01` / `MH-07`):** Keep Raahi hidden from the public website via feature flag (preserving all code, routes, and database records) until the team finalizes renewed features and requirements.

---

## 1. Approved Requirements Summary Matrix (11 Items across 4 Milestones)

| ID | Category | Requirement Title | Key Lock / Refinement | Milestone |
| :--- | :--- | :--- | :--- | :---: |
| **`MH-07`** | Must Have | **Feature-Flag Hide Raahi from Public Website (Preserve Code & Data)** | Zero deletion; hide nav/UI entry points behind a toggle until team relaunch | M1 |
| **`MH-02`** | Must Have | **Per-Trip Real-Time Margin & Variance P&L Tab** | Lightweight read-only tab inside existing trip drawer; no duplicate accounting | M1 |
| **`MH-03`** | Must Have | **TAN-Gated 2% TCS, 5% Gross GST & Vendor Tax Type + Intl Passport/PAN Upload** | TCS toggle OFF until TAN issued; GST on total package; lead-payer PAN + all-traveler passports mandatory on Intl trips with advisor alert | M1 |
| **`MH-04`** | Must Have | **Cancellation Penalty Calculator & Credit Note Workflow** | Branded cancellation summary PDF + Finance task for Zoho credit note | M1 |
| **`MH-01`** | Must Have | **6-Month Passport Validity & Visa Readiness Guard** | **Strictly International trips only** — never triggered on Domestic trips | M2 |
| **`MH-05`** | Must Have | **DPDP Rules, 2025 Consent & Two-Mode Document Vault Upgrade** | Retire *"no auto-purge"* once live; Vendor/DMC DPAs moved to `R1.8` | M2 |
| **`MH-06`** | Must Have | **On-Trip Quick Sheet Tab** *(inside existing Kanban cards)* | **No separate dashboard** — rescoped to existing `4. IN TRAVEL / ACTIVE` & `Departing Next 14d` cards | M3 |
| **`NH-01A`** | Nice to Have | **Vendor Google Drive Rate-Card PDF Link & Validity Badge** | **Link-only** (no duplicate room/meal table) + *"Indicative — Re-confirm"* stamp | M3 |
| **`NH-01B`** | Nice to Have | **Trip-Specific FX Costing Sheet** *(Dynamic Hotels & Intl DMCs)* | Foreign currency, spot FX, buffer %, expiry → INR feeding Two-Bucket display | M3 |
| **`NH-02`** | Nice to Have | **Multi-Option Quote Variants (`Option A` vs. `Option B`) & Version Diffs** | Immutable snapshots (`v1`, `v2`, `v3`) + internal change summary | M4 |
| **`NH-06`** | Nice to Have | **Automated Post-Trip Feedback & Review Routing** | 48h post-trip rating; `4–5` → Google Reviews, `1–3` → private recovery task | M4 |

---

## 2. Detailed Approved Must-Have Requirements (`MH-01` – `MH-07`)

### `MH-01` — 6-Month Passport Validity & Visa Readiness Guard (M2)
- **Strict Scope Lock:** Applies **exclusively to `trip_type = 'International'`**. Must **NEVER** display, validate, or trigger alerts on Domestic trips under any circumstances.
- Compare every traveler's passport expiry date against the trip's **return date** (not departure date); flag `passport_expiry < return_date + 180 days` across Customer Dossier, Trip Readiness Checklist, Client Document Vault (`CRM-17-12`), and Advisor Inbox (`CRM-17-09`).
- Lightweight per-trip **Visa Checklist Tracker** (`Not Started` → `Docs Collected` → `Submitted` → `Approved` / `Rejected`) with appointment date, reminder flag, and `workspace_trip_events` audit logging.

### `MH-02` — Per-Trip Real-Time Margin & Variance P&L Tab (M1)
- **RBAC:** Strictly `super_admin` and `administrator`.
- Read-only **"Trip P&L & Variance"** tab inside each `DDSMV-YY-XXX` trip drawer: Quoted vs. Live `SO-XXXXX` Revenue vs. Collected; Quoted Net Cost vs. Live `PO-XXXXX` / `BI-XXXXX` Totals (including split bills `-1`/`-2`, bank/FX charges, non-ITC vendor GST); Net Margin (`₹` & `%`) with low-margin warning threshold (e.g., `12%`) and linked `MH-06` amendment notes.

### `MH-03` — TAN-Gated 2% TCS, 5% Gross GST, Vendor Tax Type & Mandatory International Passport/PAN Upload (M1)
- **Part A (TAN-Gated 2% Overseas TCS):** `tcs_enabled` master toggle + `tan_number` setting; **strictly OFF until TAN is issued**. Once ON, compute **2% TCS** with PAN (**5% without PAN** under Section 397(2)) from rupee 1 on International trips + 1-click **Quarterly TCS CSV Export**.
- **Part B (5% GST on Total Package & Vendor Tax Type):** `vendor_tax_type` dropdown (`Tour Operator Package 5% — SAC 998555`, `Service Fee / Commission GST 18% — SAC 998552`, `Direct Supplier`, `Foreign DMC — No Indian GST`).
- **Part C (Mandatory Intl Document Upload & Advisor Alert):** On International trips at Confirmed / Pre-Booking stage, `/my-journeys` requires Passport upload for every traveler (including minors) + **PAN** for lead payer (excluding minors). Upload/replace triggers `workspace_trip_events`, `CRM-17-09` advisor task, and Resend/Zoho Mail notification.

### `MH-04` — Structured Cancellation Penalty Calculator & Credit Note Workflow (M1)
- Configurable Cancellation Slab Table (`>30d`, `15–30d`, `<15d`), interactive `"Cancel / Amend Trip"` drawer calculating vendor recoverable vs. penalty, retained SMV fee + GST, and net client refund, 1-click branded **Cancellation Summary PDF** (`CRM-17-10`), `workspace_trip_events` log, and Finance task for Zoho Books credit note.

### `MH-05` — DPDP Rules, 2025 Consent & Two-Mode Document Vault Upgrade (M2)
- `consent_logs` ledger + unchecked marketing opt-in + one-tap withdrawal in `/my-journeys`.
- Two-Mode Document Vault (retires *"no auto-purge"* upon deployment): `single_trip` default (auto-purges post-trip + dispute window) vs. `profile_vault` (unchecked explicit opt-in), 1-click permanent delete, expired-ID auto-purge.
- Statutory GST/PAN/invoice records separated and retained in Zoho Books; `<18` parental consent gate; 1-year staff ID reveal/download audit log; grievance/DPO contact + 90-day DSR SLA timer; B2B Vendor/DMC DPAs deferred to `R1.8`.

### `MH-06` — On-Trip Quick Sheet Tab (M3)
- Compact `"On-Trip Quick Sheet"` tab inside existing `JourneyDetailDrawer` (highlighted on `4. IN TRAVEL / ACTIVE` & `Departing Next 14d` cards): hotel/driver/DMC emergency contacts, PNRs, balance-due & emergency contact check, **"Log On-Trip Amendment / Incident"** feeding `MH-02`, and 1-click **Print / PDF Roadbook**.

### `MH-07` — Feature-Flag Hide Raahi from Public Website (M1)
- Single master toggle (`RAAHI_PUBLIC_ENABLED = false`) hiding all public Raahi nav, homepage, footer, and `/my-journeys` consumer tabs + graceful redirect on direct URLs—while preserving all components, routes, DB tables, and CRM historical Deal Audits (`CRM-17-02`).

---

## 3. Detailed Approved Nice-to-Have Requirements (`NH-01A`, `NH-01B`, `NH-02`, `NH-06`)

- **`NH-01A` (M3):** Vendor Google Drive rate-card PDF link (`rate_card_url`, `valid_from`, `valid_to`, `last_verified_date`), validity badge (`Active` / `Expiring Soon` / `Expired`), **`Indicative — Re-confirm Availability & Rate`** stamp, and pre-filled WhatsApp/email availability check.
- **`NH-01B` (M3):** Trip-specific FX Costing Sheet (`currency`, `foreign_amount`, `spot_rate`, `buffer_pct`, `expiry_date`, `inr_cost`) feeding `RAAHI-02` Two-Bucket display and `MH-02` FX variance.
- **`NH-02` (M4):** Multi-Option Quote Variants (`Option A` vs. `Option B`) in one proposal link/PDF + immutable revision snapshots (`v1`, `v2`, `v3`) with internal change diff summary.
- **`NH-06` (M4):** 48h post-`5. COMPLETED JOURNEYS` rating prompt routing `4–5` to Google Reviews and `1–3` to private `super_admin` recovery tasks in `CRM-17-09`.

---

## 4. Milestone Plan & Branches

| Milestone | Branch Name | Requirement IDs | Scope Summary | Status |
| :---: | :--- | :--- | :--- | :--- |
| **M1** | `feature/r1.7.2-m1-financial-raahi-gate` | `MH-07`, `MH-02`, `MH-03`, `MH-04` | Raahi feature-flag hide + Trip P&L & Variance Tab + TAN-gated TCS/GST/Intl Doc Upload + Cancellation Calculator | Planned |
| **M2** | `feature/r1.7.2-m2-passport-dpdp-vault` | `MH-01`, `MH-05` | International-only 6-Month Passport & Visa Guard + DPDP Consent Ledger & Two-Mode Document Vault | Planned |
| **M3** | `feature/r1.7.2-m3-ontrip-costing` | `MH-06`, `NH-01A`, `NH-01B` | On-Trip Quick Sheet Tab + Vendor Google Drive Rate-Card Links + Trip FX Costing Sheet | Planned |
| **M4** | `feature/r1.7.2-m4-variants-feedback` | `NH-02`, `NH-06` | Multi-Option Quote Variants & Version Diffs + Post-Trip Feedback & Review Routing | Planned |
