# Search My Vacation (SMV) — Release R1.7.3 Plan & Completion Record
**Focus:** Technical SEO, Content Depth, Site Hygiene & Staff Portal Cashflow / Foreseen Expenses Tracker (`/portal/cashflow`)  
**Website:** `https://www.searchmyvacation.com`  
**Release Branch:** `release/r1.7.3-seo-cashflow` → Merged to `main` (`2419a88`)  
**Production Deployment:** `dpl_8s56bNH9KW1vvvcJzTyxMPW9S43D` (Live `2026-12-24`)  
**Supabase Migration:** `20261224160000_r173_cashflow_tracker.sql` (Applied to Pre-Prod `pkfdunyeaqdvvklutgon` & Production `jbsefolhlfkplawiuvlu`)

---

## 1. Milestones Executed
| Milestone | Branch | Scope | Status |
|---|---|---|---|
| **M1** | `feat/r1.7.3-m1-seo-infra` | Canonical `89258` phones & Madipakkam address, tagline normalization, `"Release 1"` cleanup, homepage `<h1>`, `/experiences` `308 -> /travel-inspiration`, canonicals, `sitemap.ts`, `robots.ts`, GA4 (`G-BFFP65TK4T`) & `TravelAgency` JSON-LD | Completed & Live |
| **M2** | `feat/r1.7.3-m2-content-seo` | 10 SSR `/destinations/[slug]` pages (`malaysia` replacing `thailand`) with normal-season `Starting From` anchors, 3 `/travel-inspiration/[slug]` guides, and bidirectional `/traveller-stories/*` cross-links | Completed & Live |
| **M3** | `feat/r1.7.3-m3-cashflow-backend` | Cashflow Supabase schema + strict RLS (`super_admin` / `administrator`), Zoho `SEARCHMYVACATION` (`1969250000000027414`) bank sync & `PAID`-only Output GST helpers, `/api/portal/cashflow` & `/api/portal/cashflow/export` | Completed & Live |
| **M4** | `feat/r1.7.3-m4-cashflow-ui` | `/portal/cashflow` Golden Horizon UI, role-gated nav link, threaded comments w/ resolve & reopen, snapshots, Excel export, and Pre-Prod/Prod E2E verification | Completed & Live |

---

## 2. Track A — Technical SEO, Content Depth & Hygiene (`R173-01` → `R173-09`)
- **`R173-01` [P0]:** Canonicalized `+91 89258 38541 / 42 / 43 / 44` across `web/config/contact.config.ts`, footer, `/contact`, `TravelAgency` JSON-LD (`+91-89258-38541`), and letterheads.
- **`R173-02` [P0]:** Standardized `No.2, First Floor, Plot No.1, Ponniamman Koil Street, Madipakkam, Chennai - 600091` and `"More than a trip, It’s an Experience."`.
- **`R173-03` [P0]:** Scrubbed stale `"Release 1"` / `"no customer accounts"` copy on `/destinations`, `public-destinations.config.ts`, `PRIVACY-POLICY-v1.0.md`, and `TERMS-AND-CONDITIONS-v1.0.md`.
- **`R173-04` [P0]:** Set `"Customised Domestic & International Holiday Packages"` as the single semantic `<h1>` on `/` while preserving `"How do you want to feel?"`, mood cards, and 2027 Travel Calendar.
- **`R173-05` [P0]:** Published 10 SSG `/destinations/[slug]` pages (`kashmir`, `kerala`, `rajasthan`, `andaman`, `bali`, `dubai`, `singapore`, `malaysia`, `vietnam`, `sri-lanka`) with verified normal-season 3-Star Comfort land-journey `Starting From` anchors (Incl. GST; Excl. TCS on international; visible copy only, zero `Offer` JSON-LD).
- **`R173-06` [P1]:** Published 3 `/travel-inspiration/[slug]` guides (*Weekend Getaways from Chennai*, *Planning Your First International Trip from India*, *How to Choose a Family Holiday That Works for Everyone*) with `Article` + `BreadcrumbList` JSON-LD.
- **`R173-07` [P1]:** Created `app/sitemap.ts` and `app/robots.ts` (`/_next/` allowed), switched `/experiences` to `308 -> /travel-inspiration`, updated internal `/experiences` links, and added self-referencing canonicals on `/privacy-policy`, `/terms-and-conditions`, `/journey-passport`, and `/travel-inspiration`.
- **`R173-08` [P1]:** Wired `@next/third-parties/google` `<GoogleAnalytics />` (`NEXT_PUBLIC_GA_ID`) and `generate_lead` / `contact_click` events on confirmed submissions and `wa.me` / `tel:` / `mailto:` clicks.
- **`R173-09` [P2 — Deferred]:** Post-launch GBP NAP alignment & Wave 2 remaining ~18 destinations after 8–12 weeks of GSC demand data.

---

## 3. Track B — Staff Portal Cashflow & Foreseen Expenses (`CF-173-01` → `CF-173-08`)
- **`CF-173-01` [P0]:** Strict RBAC + Supabase RLS (`super_admin` full edit/override, `administrator` view-only + comment/resolve/reopen, `privilege_user` & `desk_user` zero access; `aanandhkumar@gmail.com` untouched).
- **`CF-173-02` [P0]:** Threaded line-item comments on Expenses, Reserves, and Trips with reply threads and `Resolve` / `Reopen` toggle for both `administrator` and `super_admin`.
- **`CF-173-03` [P0]:** Live Zoho Books bank sync (`SEARCHMYVACATION`, `account_id: 1969250000000027414`) displaying `bank_balance` as primary + `bcy_balance` / `uncategorized_transactions` / feed refresh subtitle + Super Admin override & `Reset to Synced`.
- **`CF-173-04` [P0]:** FY switcher (`Apr 1 – Mar 31`) assigning trips strictly by Travel Start Date + `Copy Recurring → Next FY`.
- **`CF-173-05` [P0]:** Empty unseeded Foreseen Expenses (`Monthly Rate × Months Remaining` + flat mode, zero colour coding) and separate `Reserves & Partner Advances (Memo)` box.
- **`CF-173-06` [P0]:** Expandable 1-row-per-trip Committed Cashflow (`Booked/Won`, `Active`, `Completed` open balances only, `Unsynced` badge, Super Admin override) + collapsible `Pipeline Forecast` strip.
- **`CF-173-07` [P0]:** Output GST payable to government pulled strictly from Zoho Books invoices with `status === "paid"`, with `Mark GST Remitted` toggle.
- **`CF-173-08` [P1]:** Top 4 KPI cards (`Bank Balance`, `Committed Cash`, `Net After Expenses`, `Projected FY-End Net`), `Save Snapshot`, and `Export Excel` (`.xlsx`).
