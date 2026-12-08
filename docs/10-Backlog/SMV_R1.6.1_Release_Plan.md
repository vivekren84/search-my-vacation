# Search My Vacation (SMV) — Release 1.6.1 Requirements Specification
## Customer Preferences, Raahi Flow & Naming Restructure, Compare Deals Scorecard Polish & Full-Site Export Fix

- **Document Version:** 1.1 (PO Aligned Baseline)
- **Target Git Branch:** `feature/release-1.6.1-raahi-ux-export-polish`
- **Prerequisite:** Release 1.6 (Live in Production)
- **Primary Stakeholder:** Vivek Renganathan (`super_admin` / Owner — `vivek@searchmyvacation.com`)
- **Non-Negotiable System & Production Guardrails:**
  1. **Production Account Preservation (`aanandhkumar@gmail.com`):** **DO NOT** deactivate, delete, modify, or convert `aanandhkumar@gmail.com` in Production (`workspace_users` or `auth.users`). It is an active internal team verification account used in production to test and inspect end-to-end client workflows.
  2. **Brand Tone Mandate:** Strictly **ZERO** occurrences of the prohibited term across all UI copy, placeholders, exports, database objects, and documentation. Permitted terms: *bespoke, curated, high-touch, artisanal, slow-travel, premier, signature*.
  3. **Parent Brand Tagline (Immutable):** *"More than a trip, It’s an Experience."*
  4. **Two-Bucket Cost Guardrail (`RAAHI-02`):** Never expose standalone hotel room rates vs. cab rates; always present **All-In Curated Land Journey** + **Indicative Flights/Train** (booked at actuals).

---

## 1. Executive Summary & Release Scope

Release 1.6.1 addresses immediate post-launch usability, terminology, and export defects identified in Release 1.6 across both the **Unified Client Website (`www.searchmyvacation.com`)** and the **Internal Advisor Portal (`/portal/*`)**, while deferring deeper CRM cross-portal data syncs and vendor portals to Releases 1.7 and 1.8:

1. **Workspace Navigation & Single Raahi Entry Point:** Elevate **Customer Preferences** to the primary top position inside `/my-journeys`. Retain **Raahi** solely in the global Header / Mobile Menu (removing redundant *"Plan with Raahi"* / *"Open Raahi TripFit™"* buttons from the Home Hub and `/my-journeys`), and clicking **Raahi** opens the **Raahi Plans & Comparison Overview** modal first (**Raahi Explorer (Free)**, **Raahi Trip Pass**, **Raahi Travel Club**).
2. **Default Stay Category Preference:** Add default preferred hotel/stay tier selection (`Budget / Value Stays`, `3-Star Comfort`, `4-Star Premier`, `5-Star Signature`, `Boutique / Heritage Retreats`) inside Customer Preferences and auto-apply it across future Raahi plans and Journey Passports.
3. **Consumer-Friendly Raahi Naming, Tab Consolidation & Paid Gating:** Retire technical *"TripFit™"* and formal *"Deal Audit"* labels in client-facing views in favor of **Raahi Explorer**, **Raahi Trip Pass**, **Raahi Travel Club**, and **Compare Deals**. Merge the separate *Deal Audit* and *Travel Club & Credits* tabs into one unified **Raahi Trip Pass & Compare Deals** tab in `/my-journeys`, update `/deal-audit` wording, and gate **Compare Deals** submissions to paid `Trip Pass` / `Travel Club` members (Free `Raahi Explorer` users see an upgrade CTA).
4. **Standardized Travel Month Dropdown:** Replace free-text travel month inputs with a clean `January`–`December` (+ `Flexible / Not Decided Yet`) dropdown across Raahi, Annual Planner, and Journey Passport.
5. **'Compare Deals' Scorecard Bug Fixes:** Convert instructional hints in the 4 scorecard check fields from pre-filled input values into true `placeholder` attributes, and separate the client's submitted OTA URL/notes into a read-only reference card above the editable **Journey Designer Summary**.
6. **Full-Site Export Remediation Sweep:** Wire and verify all CSV, Excel (`.xlsx`), and Branded PDF download buttons across the Advisor Portal and Client Website (fixing `Export Financial CSV (US-015)` on *Vendors & Team Governance*).

---

## 2. Release 1.6.1 Backlog Matrix

| ID | Area / Surface | Requirement Title | Priority | Target Layer |
| :--- | :--- | :--- | :---: | :--- |
| **R161-01** | Client Preferences | **Default Stay / Hotel Category Preference (`Budget` to `5-Star` / `Boutique`)** | High | Client UI + `ACCT-01` Schema |
| **R161-02** | Client Navigation & Flow | **Top-First Customer Preferences & Single Header `Raahi` → Plans Comparison Routing** | High | Header + `/my-journeys` Navigation |
| **R161-03** | Raahi Naming & IA | **Consumer Naming (`Raahi Explorer` / `Trip Pass` / `Travel Club`), Unified Tab & Paid `Compare Deals` Gating** | High | Client UI, API Quota & Copy |
| **R161-04** | Forms & Data Hygiene | **Standardized `Travel Month` Dropdown Across Raahi, Annual Planner & Passport** | Medium | Shared Form Components |
| **R161-05** | Advisor Scorecard Fix | **'Compare Deals' Scorecard Placeholders & Submitted Quote Separation** | High | Advisor Portal Modal (`RAAHI-04`) |
| **R161-06** | Platform Reliability | **Full-Site Export Audit & Fix (`Export Financial CSV`, Excel `.xlsx`, Branded PDFs)** | High | Portal + Client Export APIs |

---

## 3. Detailed Requirement Specifications & Acceptance Criteria

### `R161-01`: Default Stay / Hotel Category Preference (`ACCT-01` Enhancement)
- **Area:** Client Preferences | **Priority:** `High`
- **Scope & Functional Intent:** Allow travellers to save their default accommodation preference inside **Customer Preferences** so they do not have to re-specify hotel standards on every trip request.
- **Functional Specification:**
  - Add a **Preferred Stay Category** selector inside Customer Preferences (`ACCT-01`) with selectable options:
    - `Budget / Value Stays`
    - `3-Star Comfort`
    - `4-Star Premier`
    - `5-Star Signature`
    - `Boutique / Heritage Retreats`
  - Persist selection in `customer_family_preferences.preferred_stay_category` and auto-preselect it when starting a **Raahi** plan or **Journey Passport** submission (while allowing per-trip override).
- **Acceptance Criteria:**
  - Logged-in clients can select, save, and update their default Stay Category inside Customer Preferences.
  - Starting a new Raahi plan or Journey Passport automatically pre-fills the saved stay preference.
  - Zero usage of the prohibited term in labels, tooltips, or stored values.

---

### `R161-02`: Top-First Customer Preferences & Single Header `Raahi` → Plans Comparison Routing
- **Area:** Client Navigation & Flow | **Priority:** `High`
- **Scope & Functional Intent:** Reorder the client workspace hierarchy so foundational profile/preference setup sits at the top, eliminate redundant Raahi launch buttons, and make the global Header / Mobile Menu **Raahi** item open the **Raahi Plans & Comparison Overview** first.
- **Functional Specification:**
  1. **Primary Top Position — `Customer Preferences`:** Position **Customer Preferences** (party mix, default stay category, dietary/comfort tags, departure city) as the primary top section/tab in `/my-journeys`.
  2. **Single Global `Raahi` Entry Point:** Retain **Raahi** solely in the Desktop Header & Mobile Menu (`Header.tsx`, renamed from `Raahi Plan` → `Raahi`). Remove the duplicate *"Plan with Raahi"* and *"Open Raahi TripFit™ →"* buttons from `HomeJourneyHub.tsx` and `/my-journeys` header.
  3. **Overview-First Modal:** Clicking **Raahi** opens the **Raahi Plans & Comparison Overview** inside the modal—displaying **Raahi Explorer (Free)**, **Raahi Trip Pass**, and **Raahi Travel Club** side-by-side with clear CTAs (`Start Planning with Raahi Explorer`, `Explore Trip Pass`, `Compare Deals`).
- **Acceptance Criteria:**
  - Opening `/my-journeys` highlights **Customer Preferences** prominently at the top of the workspace.
  - Clicking **Raahi** in the Header / Mobile Menu opens the **Raahi Plans & Comparison Overview** first; no duplicate Raahi launch buttons clutter the Home Hub or `/my-journeys` header.

---

### `R161-03`: Consumer Naming Alignment, Unified Tab & Paid `Compare Deals` Gating
- **Area:** Raahi Naming & Information Architecture | **Priority:** `High`
- **Scope & Functional Intent:** Replace internal/technical labels (*"TripFit™"*, *"Deal Audit"*) with intuitive, consumer-friendly names, merge **Deal Audit** + **Travel Club & Credits** into one unified **Raahi Trip Pass & Compare Deals** tab, and enforce paid Pass/Club gating on **Compare Deals** submissions.
- **Terminology, Placement & Gating:**
  - Replace *"Raahi TripFit"* / *"TripFit™"* in customer-facing buttons, tabs, and headings with **Raahi Explorer** (for free discovery/matching) and **Raahi Trip Pass** (for full trip planning & comparison).
  - Rename *"External Deal Audit"* / *"Deal Audit"* to **Compare Deals** across both the Client Website (including `/deal-audit` wording) and Advisor Portal labels.
  - Combine **Deal Audit** + **Travel Club & Credits** in `/my-journeys` into one **Raahi Trip Pass & Compare Deals** tab, with **Compare Deals** nested right inside it.
  - **Paid Gating:** Free **Raahi Explorer** users see **Compare Deals** locked with an **"Upgrade to Raahi Trip Pass (₹999) or Travel Club (₹1,499/yr) to Compare Deals"** CTA; `POST /api/customer/deal-audits` enforces `dealAuditsRemaining > 0` and decrements `deal_audit_quota_used` upon submission.
- **Acceptance Criteria:**
  - Customer-facing UI displays **Raahi Explorer**, **Raahi Trip Pass**, **Raahi Travel Club**, and **Compare Deals** consistently.
  - **Compare Deals** is nested inside **Raahi Trip Pass & Compare Deals** and gated to active Pass/Club members both in UI and API.

---

### `R161-04`: Standardized `Travel Month` Dropdown Across All Planning Forms
- **Area:** Forms & Data Hygiene | **Priority:** `Medium`
- **Scope & Functional Intent:** Eliminate free-text inconsistencies in travel month selection across client planning flows.
- **Functional Specification:**
  - Replace free-text `Travel Month` inputs with a standardized accessible dropdown across **Raahi**, **Annual Vacation Planner**, **Compare Deals**, and **Journey Passport**.
  - Options: `January`–`December`, plus `Flexible / Not Decided Yet` (paired with `Travel Year` selector where applicable).
- **Acceptance Criteria:**
  - All travel month inputs render as a clean Light/Dark accessible dropdown (`January`–`December` + `Flexible / Not Decided Yet`) and store canonical month strings.

---

### `R161-05`: 'Compare Deals' Scorecard Placeholders & Submitted Quote Separation
- **Area:** Advisor Portal Scorecard Fix | **Priority:** `High`
- **Scope & Functional Intent:** Fix two usability defects in the Advisor Portal's **Compare Deals (formerly External Deal Audits — RAAHI-04)** modal so advisors do not accidentally publish instructional text or overwrite client-submitted links.
- **Technical Specification:**
  1. **True `placeholder` Attributes:** Convert the 4 scorecard check fields (**Missing Transfers Check**, **Hidden Taxes / Fees Risk**, **Room Tier Check**, **Pacing Risk**) from pre-populated `value` strings into empty defaults (`""`) with HTML `placeholder` hints.
  2. **Read-Only Client Quote Reference:** Display the client's submitted quote URL, quoted price, and notes in a dedicated read-only **"Client-Submitted Quote Reference"** card above **Journey Designer Summary \***, keeping the summary blank with a placeholder and validating non-empty advisor text on **Publish Scorecard**.
- **Acceptance Criteria:**
  - New scorecards open with empty inputs + `placeholder` hints, display the client's MakeMyTrip/OTA link in a read-only reference card, and block publishing empty summaries.

---

### `R161-06`: Full-Site Export Audit & Fix (`Export Financial CSV`, Excel `.xlsx`, Branded PDFs)
- **Area:** Platform Reliability | **Priority:** `High`
- **Scope & Functional Intent:** Resolve the broken **`Export Financial CSV (US-015)`** button on *Vendors & Team Governance* and verify every file export trigger across both the Advisor Portal and Client Website.
- **Audit & Remediation Checklist:**
  1. **Vendors & Team Governance (`Export Financial CSV (US-015)`):** Wire click handler + API/CSV generator (`UTF-8` with BOM) exporting gross bookings, realized margins, 5% margin-inclusive GST, client deposits collected, and pending balances; enforce `super_admin`/`administrator` RBAC and log export in `US-017`.
  2. **CRM Trips & Deals (`Export Excel .xlsx` — `R1.5.5 EPIC 4`):** Verify multi-status, date-range, and tenure filters download `SMV_Trips_Export_<Tenure>_<YYYYMMDD>.xlsx` cleanly.
  3. **Client Website & Advisor Branded PDF Itineraries (`US-010` / `R1.5.6.1`):** Verify Branded PDF download actions work reliably across desktop and mobile browsers.
  4. **Other Portal Exports:** Verify any remaining CSV/voucher exports return valid non-empty files.
- **Acceptance Criteria:**
  - Clicking **`Export Financial CSV (US-015)`** downloads a valid `.csv` file for authorized admins.
  - All `.xlsx`, `.csv`, and `.pdf` exports succeed cleanly; `aanandhkumar@gmail.com` remains untouched in Production.
