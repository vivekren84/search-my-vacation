# Search My Vacation (SMV) — Release 1.7 Master Requirements & Architecture Specification
## Complete CRM Operations, Cross-Portal Client Bridge, Live Zoho Books API Integration & Raahi Growth Sync

- **Document Version:** 5.0 (Final Approved Master Baseline — Ready for Execution)
- **Target Git Branch:** `feature/release-1.7-crm-zoho-bridge` (Milestone branches: `feature/r1.7-m1-*` through `feature/r1.7-m6-*`)
- **Prerequisites:** Release 1.6 (Live), Release 1.6.1 (`Raahi UX, Naming & Export Polish`), Release 1.6.2 (`Client & Family Data Validations`), Release 1.6.3 (`Journey Passport Navigation, Audio & Family Preference Guards`), Release 1.5.6.1 (`Claude Bridge & Testimonials`)
- **Primary Stakeholder:** Vivek Renganathan (`super_admin` / Owner — `vivek@searchmyvacation.com`)
- **Roles Governed:** `super_admin`, `administrator`, `privilege_user`, `desk_user` (Vendor Portal queued separately in Release 1.8)
- **Accounting Platform:** **Zoho Books India — Standard Plan** (REST API v3 enabled; zero duplicate advisor data-entry screens)
- **Official Letterhead Standard (`CRM-17-10`):** SMV rainbow-arch explorer logo + `SEARCH MY VACATION` wordmark, top/bottom gold accent bars with left dark-navy block, contact header (`+91 89258 38541/42/43/44`, `bookings@searchmyvacation.com`, `www.searchmyvacation.com`), and subtle bottom-right explorer watermark.
- **Non-Negotiable System & Production Guardrails:**
  1. **Production Account Preservation (`aanandhkumar@gmail.com`):** **DO NOT** deactivate, delete, modify, or convert `aanandhkumar@gmail.com` in Production (`workspace_users` or `auth.users`). It is an active internal team verification account used in production to test end-to-end client workflows.
  2. **Brand Tone Mandate:** Strictly **ZERO** occurrences of the prohibited term (`l***ry`) across all code, UI copy, letterhead templates, database metadata, comments, documentation, and client-facing outputs. Permitted terms: *bespoke, curated, high-touch, artisanal, slow-travel, premier, signature*.
  3. **Parent Brand Tagline (Immutable):** *"More than a trip, It’s an Experience."*
  4. **Locked R1.6.1 – R1.6.3 Consumer Naming, Navigation & Data Rules:**
     - Consistently use **Raahi Explorer** (Free), **Raahi Trip Pass** (Single-Trip), **Raahi Travel Club** (Annual), and **Compare Deals** (nested inside **Raahi Trip Pass & Compare Deals** and gated to `dealAuditsRemaining > 0`), with **Raahi** retained strictly as a single global Header / Mobile Menu entry point.
     - Preserve all R1.6.2 & R1.6.3 dual-layer UI + PostgreSQL household constraints (`idx_one_active_spouse_per_customer`, `idx_unique_active_companion_name_per_customer`, adult-relation age-group guards, `is_active` soft deactivation, `is_archived` soft archive, and `CLIENT_PROFILE_UPDATED` audit logging).
     - Keep Raahi commercial INR pricing tiers paused (`SUB-01` commercial pricing on hold pending partner discussion) while building configurable entitlement/credit plumbing.
  5. **Decoupling & Privacy Boundary (`BOUND-01` & `US-154-06`):** Public conversion flows remain passwordless; internal advisor notes, net vendor costs, markup percentages, and raw staff files remain strictly isolated from client views via PostgreSQL RLS.
  6. **Two-Bucket Cost Guardrail (`RAAHI-02`):** Client-facing itineraries, proposals, letterhead quotations, and Zoho Quote line descriptions must never expose standalone hotel room rates vs. cab rates—always present **All-In Curated Land Journey** + **Indicative Flights/Train** (booked at actuals).

---

## 1. Executive Summary & Release 1.7 Scope

Release 1.7 completes the full operational, accounting, and client-portal ecosystem for **Search My Vacation (SMV)**—unifying the **Customer Website (`www.searchmyvacation.com`)**, the **Internal Advisor Portal (`/portal/*`)**, and **Zoho Books India (Standard Plan)**:

1. **Identity Reconciliation & Shared Unassigned Inbound Leads (`CRM-17-01`):** Safely merge self-registered website accounts (`AUTH-02`) with existing advisor-created `CUST-XXXXX` dossiers via verified E.164 mobile (preserving R1.6.2 companion constraints), and route public *Journey Passport* (including R1.6.3 consolidated Step 4 destination fields) and *Raahi* submissions into a shared **Unassigned Inbound Leads** queue for any advisor to claim and convert into `DDSMV-YY-XXX`.
2. **Advisor 'Compare Deals' Workbench (`CRM-17-02`):** Manage paid Pass/Club **Compare Deals** submissions (`POST /api/customer/deal-audits`) with 24-hour SLA indicators, Resend email notifications, and live scorecard rendering in `/my-journeys`.
3. **Configurable Raahi Tier & Credit Redemption (`CRM-17-03`):** Display active **Raahi Explorer / Trip Pass / Travel Club** status and credit balances inside Customer & Trip drawers via `membership_plan_configs`, keeping commercial INR pricing paused pending partner sign-off.
4. **Immediate Client Portal Sync (`/my-journeys`) (`CRM-17-04`):** Any **Branded SMV PDF Itinerary** attached by an advisor appears immediately in the client's `/my-journeys` workspace—alongside their **Total Quote, Amount Paid, Balance Due**, confirmed white-labeled vouchers, and interactive visual itinerary (`ACCT-05` / `AI-05`)—while keeping internal advisor notes, net costs, and vendor names hidden.
5. **Two-Bucket Cost Model Enforcement (`CRM-17-05`):** Strictly enforce **All-In Curated Land Journey** + **Indicative Flights/Train** across all client-facing proposals, letterhead PDFs, and Claude Bridge exports.
6. **Multi-Tranche Vendor Payables & Live Zoho Books API Integration (`CRM-17-06` & `CRM-17-08`):**
   - **Client Lifecycle:** Quote with Advisor-Set Expiry (`QT-XXXXX`, auto-generated in Zoho) -> **48-Hour Pre-Expiry Reminder** on **both Email & WhatsApp** + Advisor Inbox alert -> Client Acceptance / `Booked/Won` converts to **Sales Order (`SO-XXXXX`)** -> Advance/partial tranches log against `SO-XXXXX` -> **Full Payment (`balance_due <= 0`)** converts Sales Order to **Tax Invoice (`INV-XXXXX`)** with 5% margin-inclusive GST.
   - **Vendor Lifecycle:** Confirmed booking issues **Purchase Order (`PO-00332`)** -> Vendor Bill auto-derives **`BI-00332`** (editable for formal vendor GST invoices, with `-1`/`-2` split-bill suffix support) linked directly to `PO-00332`, backed by individual vendor payout tranches and due dates.
7. **Unified Advisor Follow-Up & Task Inbox (`CRM-17-09`):** Single prioritized daily workspace surfacing overdue/today enquiry follow-ups, 48-hour expiring quotes, pending payment installments, overdue vendor payouts, and 60–90 day Raahi/October retargeting alerts (`CRM-17-07`).
8. **1-Click Branded SMV Letterhead Templates (`CRM-17-10`):** Standardized templates using SMV’s official logo and letterhead format for **(1) Quotation**, **(2) Booking Confirmation (including Advance)**, and **(3) Payment Receipts**, supporting instant Branded PDF / Email dispatch and WhatsApp click-to-chat with automatic `workspace_trip_events` audit logging.
9. **Role-Scoped Executive Margin, Funnel & Cashflow Analytics (`CRM-17-11` / `US-015`):** Tiered analytics dashboard granting full Margin, Cashflow, Funnel, and Export visibility to **`super_admin` & `administrator`**, scoped Funnel & Receivables/Payables visibility to **`privilege_user`**, and personal pipeline counts only (zero company margins/cashflow) to **`desk_user`**.
10. **Persistent Client Document Vault (`CRM-17-12` / `US-016`):** Allow logged-in travellers in `/my-journeys` to upload Passports, Aadhaar, or other IDs directly into their encrypted `CUST-XXXXX` dossier (retaining advisor WhatsApp/email upload fallback), kept **indefinitely until the client chooses to delete them** (no auto-purge), displayed with **masked document numbers (`XXXX-1234`)** and full number reveal gated strictly behind **step-up OTP verification**.
11. **Raahi Retargeting Sync, Newsletter Subscribers & Legacy Verification (`CRM-17-07` & Section 4):** Sync saved stay categories and recurring **Annual Vacation Planner** target months (e.g., *"October"*) into CRM dossiers, provide an exportable opted-in **Newsletter Subscribers** list, close superseded `V-09`, and verify remaining playbooks (`G-01`–`G-06`, `N-01`–`N-05`).

---

## 2. Release 1.7 Consolidated Backlog Matrix & Milestone Split

| ID | Area / Pillar | Requirement Title | Milestone | Priority | PO Approval Status |
| :--- | :--- | :--- | :---: | :---: | :--- |
| **CRM-17-01** | Identity & Intake | **Offline-to-Online Customer Merge (R1.6.2-Safe) & Shared Unassigned Inbound Leads Queue** | **M1** | **High** | **Approved (Locked)** |
| **CRM-17-02** | Raahi Operations | **Advisor 'Compare Deals' SLA Queue, Notifications & Client Scorecard Sync** | **M2** | **High** | **Approved (Locked)** |
| **CRM-17-03** | Monetization Ops | **Configurable Raahi Tier Badge & Conditional Credit Redemption (`SUB-01`)** | **M2** | **High** | **Approved (Pricing Paused)** |
| **CRM-17-07** | Growth & Retention | **Stay Category & Annual Month Retargeting Sync, Newsletter List & DND Governance** | **M2** | **High** | **Approved (Locked)** |
| **CRM-17-09** | Advisor Productivity | **Unified Advisor Follow-Up & Task Inbox (Enquiries, Expiring Quotes, Payments & Payouts)** | **M2** | **High** | **Approved (Locked)** |
| **CRM-17-04** | Client Fulfillment | **Auto-Synced Branded PDF Itineraries, Vouchers & Payment Balances on `/my-journeys`** | **M3** | **High** | **Approved (Locked)** |
| **CRM-17-05** | Quoting Guardrail | **Two-Bucket Cost Model Enforcement in Itinerary, Letterhead & Claude PDF Exports** | **M3** | **High** | **Approved (Locked)** |
| **CRM-17-10** | Branded Comms | **1-Click SMV Logo & Letterhead Templates (Quotation, Booking Confirmation + Advance, Payment Receipts)** | **M3** | **High** | **Approved (Locked)** |
| **ACCT-05** | Client Experience | **Rich Interactive Visual Itinerary Presentation** *(with `AI-05` Advisor Narrative Co-Pilot)* | **M3** | **Medium** | **Approved (Locked)** |
| **CRM-17-06** | Vendor & Finance | **Multi-Tranche Vendor Payout Ledger, Due Dates & Settlement Alerts** | **M4** | **High** | **Approved (Locked)** |
| **CRM-17-08** | Zoho Books API | **Live Zoho Books Standard API (`Quote+Expiry -> SO -> Invoice on Full Pay` & `PO-XXXXX -> BI-XXXXX`) + 48h Expiry Alerts** | **M4** | **High** | **Approved (Locked)** |
| **CRM-17-12** | Document Vault | **Client Self-Service ID/Passport Upload in `/my-journeys` (No Auto-Purge, Masked + OTP Reveal)** | **M5** | **High** | **Approved (Locked)** |
| **CRM-17-11** | Executive Analytics | **Role-Scoped Executive Margin, Funnel & Cashflow Analytics (`US-015`)** | **M5** | **High** | **Approved (RBAC Locked)** |
| **V-09** | Legacy Audit | **Lovable AI Itinerary Investigation & Prototype** | **M6** | — | **Closed / Superseded** |
| **G-01 / G-03 / G-05** | Governance | **Conditional Integration Playbooks (Cashfree Gateway, WhatsApp API, Maps SDK)** | **M6** | **Low** | **Trigger-Gated** |
| **G-04 / G-06** | Governance | **OAuth Operational Playbook Verification & Third-Party Service Standard (EBC)** | **M6** | **Low** | **Audit & Retain** |
| **N-01 / N-02 / N-04 / N-05** | Hygiene & Audits | **Repo Tracker Hygiene, Review Register Convention & Passport Entry Audit** | **M6** | **Low** | **Retain / Close** |

---

## 3. Milestone Execution Plan (M1 – M6)

- **M1 (`feature/r1.7-m1-identity-inbound-leads`):** Foundational R1.7 SQL migration (`20261214000000_r17_schema_foundation.sql`), R1.6.2/R1.6.3-safe E.164 mobile reconciliation (`AUTH-02` <-> `workspace_customers`), and shared **Unassigned Inbound Leads** queue (`inbound_enquiries`) + 1-click **Claim & Convert (`DDSMV-YY-XXX`)**.
- **M2 (`feature/r1.7-m2-raahi-retargeting-inbox`):** **Compare Deals** 24h SLA queue + Resend notifications (`CRM-17-02`), `membership_plan_configs` + Raahi tier/credit redemption (`CRM-17-03`), `CUST-XXXXX` preference sync + 60–90 day retargeting + Newsletter export + DND sync (`CRM-17-07`), and **Unified Advisor Follow-Up & Task Inbox (`CRM-17-09`)**.
- **M3 (`feature/r1.7-m3-fulfillment-letterheads-itinerary`):** Immediate Branded PDF/voucher/payment sync to `/my-journeys` (`CRM-17-04`), Two-Bucket Cost Guardrail enforcement (`CRM-17-05`), 1-Click SMV Official Letterhead Templates (`CRM-17-10`), and Interactive Visual Itinerary + Narrative Co-Pilot (`ACCT-05` / `AI-05`).
- **M4 (`feature/r1.7-m4-vendor-payouts-zoho-api`):** Multi-tranche `workspace_vendor_payouts` ledger (`CRM-17-06`) and Live Zoho Books Standard API v3 integration (`CRM-17-08`) with 48h Email + WhatsApp pre-expiry reminders and `PO-00332` -> `BI-00332` auto-derivation.
- **M5 (`feature/r1.7-m5-document-vault-analytics`):** Persistent Client Document Vault with default masking and step-up OTP reveal (`CRM-17-12`) and Role-Scoped Executive Analytics (`CRM-17-11`).
- **M6 (`feature/r1.7-m6-legacy-audit-verification`):** Section 4 Legacy/Governance/Hygiene audit, `verify:r1.7` suite, Pre-Prod migration & end-to-end verification before merging `feature/release-1.7-crm-zoho-bridge` to `main`.
