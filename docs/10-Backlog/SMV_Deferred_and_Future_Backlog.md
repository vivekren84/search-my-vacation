# Search My Vacation (SMV) — Deferred & Future Backlog

- **Document Status:** Parked / Out of Current Build Scope
- **Prepared For:** Vivek Renganathan (`super_admin` / Owner — `vivek@searchmyvacation.com`)
- **Purpose:** Clean separation between **active approved requirements** (`SMV_R1.7.2_Release_Plan.md`) and items intentionally deferred, parked for Release `1.8`, or kept out of scope for now.

---

## 1. Moved to Release `1.8` (Partner Portal Milestone)

| ID | Requirement | Original Source | Why Moved to `R1.8` | Interim Action Required |
| :--- | :--- | :--- | :--- | :--- |
| **`R18-DPA`** | **B2B Vendor & DMC Data Processing Agreements (DPAs)** *(post-booking deletion & security clauses)* | Split out of `MH-05` | Vendor/DMC Partner Portal itself is queued for `R1.8`; automating DPA acceptance belongs inside partner onboarding. | Keep a simple off-system checklist to email a 1-page DPA addendum to key active DMCs and SaaS processors ahead of **May 13, 2027**. |
| **`DF-01`** | **B2B Vendor & DMC Partner Portal (`R1.8`)** *(self-service vendor logins, confirmation push & tranche status)* | Original Deferred List | Heavy RLS isolation and onboarding effort; small DMCs currently prefer email/WhatsApp. | Revisit when monthly volume makes email POs a bottleneck. |

---

## 2. Deferred "Nice to Have" Items (Revisit After Core CRM Build)

| ID | Requirement | Why Deferred Now | Notes / Trigger to Revisit |
| :--- | :--- | :--- | :--- |
| **`NH-03A`** | **Multi-Agent WhatsApp Business API Shared Inbox** | Deferred **longer-term** to keep current build small and avoid Meta BSP monthly/template overhead right now. | Continue using `wa.me` click-to-chat (`R171-09` / `CRM-17-10`). Revisit if advisor handoffs or message volume strain personal phones. |
| **`NH-03B`** | **Inbound AI Voice Agent (`SORA / VRP-01`)** *(replacing traditional IVR)* | Deferred until after core approved CRM items ship. | When revisiting, prefer **inbound-only AI reception** on India-ready platforms (**Sarvam Samvaad** ~₹4–₹5/min est. or **Bolna** ~₹5–₹10/min est. with Plivo/Exotel Indian SIP) over legacy IVR menus. |
| **`NH-04`** | **AI Supplier / DMC Email-to-Draft Itinerary Importer** | Deferred for further discussion of your preferred ingestion workflow (paste/drop vs. forwarding alias vs. pulling linked PDFs from Google Drive in `NH-01A`). | Revisit once `MH-01`–`MH-06` and `NH-01A`/`01B` are live in production. |
| **`NH-05`** | **AI Vendor Bill vs. Purchase Order (`PO` vs. `BI`) Mismatch Flagging** | Currently one person (`super_admin`) manages Zoho Books manually; AI bill reconciliation isn't justified yet. | Revisit when >1 person manages Zoho Books or monthly vendor bills exceed ~30–40/month. |

---

## 3. Parked / Ignored Enterprise Items (`DF-02` – `DF-07`)

| ID | Feature / Module | Why Deferred / Out of Scope | Trigger to Revisit |
| :--- | :--- | :--- | :--- |
| **`DF-04`** | **Automated Payment Gateway** *(Zoho Payments / Cashfree / Razorpay)* | Deferred for now—direct bank transfer & manual Zoho Books receipts keep high-ticket margins intact (avoiding ~1.95%–2.0% + 18% GST card/gateway fees). | Revisit later—when prioritizing, start with **Zoho Payments NEFT/RTGS/IMPS virtual accounts** (~₹11.80 capped fee) + UPI for small bookings, keeping Cashfree/Razorpay only if NRI/international-card volume grows. |
| **`DF-02`** | **Dedicated Native Mobile Apps (`VRP-02`: Staff Android/iOS + Client App)** | Responsive web app (`/portal/*` & `/my-journeys`) covers current mobile usage without maintaining 2–3 native binaries. | Revisit if advisors spend >50% of shifts away from laptops or client app demand justifies build cost. |
| **`DF-03`** | **Direct GDS Flight / Hotel Inventory APIs** *(Amadeus, TBO, etc.)* | High API minimums and certification overhead; **Two-Bucket** model handles flights cleanly *at actuals*. | Revisit only if air-ticketing volume justifies automated PNR issuance. |
| **`DF-05`** | **Live GPS Fleet / Driver Dispatch Module** | Belongs inside contracted local DMCs' tools, not a bespoke tour operator's CRM. | Only if SMV buys/operates its own dedicated vehicle fleet. |
| **`DF-06`** | **Rebuilding Double-Entry Accounting / GSTR Filing** | **Zoho Books India** already solves statutory accounting reliably and cheaply. | Never — keep Zoho Books as the statutory ledger. |
| **`DF-07`** | **Raahi Commercial INR Pricing & Auto-Subscriptions (`SUB-01`)** | Intentionally paused pending partner sign-off (`membership_plan_configs` plumbing is already ready). | After partner sign-off on commercial tier pricing. |
