# Search My Vacation (SMV) — Release 1.6.2 Requirements Specification
## Client & Household Family Data Validations, Relationship Cardinality, Lifecycle Integrity & Pre-Release Hygiene

- **Document Version:** 1.0 (Production Baseline — Live 2026-12-13)
- **Git Branch Merged:** `feature/release-1.6.2-client-family-validations` → `main` (`fb10136`, `b8c1d1c`)
- **Prerequisite:** Release 1.6 + Release 1.6.1 (Live in Production)
- **Primary Stakeholder:** Vivek Renganathan (`super_admin` / Owner — `vivek@searchmyvacation.com`)
- **Non-Negotiable System & Production Guardrails:**
  1. **Production Account Preservation (`aanandhkumar@gmail.com`):** Preserved untouched in Production (`workspace_users` and `auth.users`).
  2. **Brand Tone Mandate:** Strictly **ZERO** occurrences of the prohibited term across all UI copy, validation messages, exports, database objects, and documentation. Permitted terms: *bespoke, curated, high-touch, artisanal, slow-travel, premier, signature*.
  3. **Dual-Layer Enforcement (UI + Database/API):** Enforced both in Next.js/React UI and at PostgreSQL/Supabase schema & API level.
  4. **Production Data Safety:** Pre-migration read-only audit verified `0` duplicate spouses, `0` duplicate names, `0` `primary_mobile = secondary_mobile` rows on Production (`jbsefolhlfkplawiuvlu`) before applying constraints.

---

## 1. Executive Summary & Release Scope

Release 1.6.2 delivers two pillars into Production (`www.searchmyvacation.com`):
1. **Pre-Release Hygiene, Radar, CRM Sync & Visual Polish (`R162-00`):**
   - Site-wide UK English spelling standardization (`Traveller`, `Travelled`, `Analyse`, `White-Labelled`).
   - Dark/Light mode contrast remediation (`.golden-inspiration-surface`, *"When you are ready, we are here."*, `VerifiedReviewsStrip` eyebrow).
   - Concierge Radar country-wide / multi-hub weather & cyclone alerts (e.g., Sri Lanka covering Colombo, Kandy, Nuwara Eliya, Galle, Sigiriya).
   - Google Sign-In / Client Portal (`customer_accounts`) → Master Client CRM (`workspace_customers`) auto-sync & backfill.
   - Inactivity auto-logout (`SessionIdleGuard`) redirect to `/` (`searchmyvacation.com`) for both clients and advisors.
   - Surgical watermark & camera-stamp cleanup on `hero-coastal-family.webp`, `bharat-varathan/family.jpg`, and `satvender-sikarwar/manali-01.jpg`.
2. **Client & Household Family Data Validations (`R162-01` – `R162-05`):**
   - Max 1 active Spouse/Partner, controlled relationship enum, self-addition block, and duplicate-name block across relationships.
   - Date of Birth bounds (`<= today`, `<= 115 yrs`), relationship-vs-age sanity checks, and departure-date pax classification (`Infant`, `Child`, `Adult`, `Senior Adult`).
   - E.164 mobile normalization, `primary_mobile != secondary_mobile`, email typo hints, and optional mobile/email sharing for family members.
   - Passport format/uniqueness, `< 6 months` international validity alerts, and per-member dietary/mobility overrides.
   - Immutable `CUST-XXXXX` / `DDSMV` identifiers, soft-archive protection, and `CLIENT_PROFILE_UPDATED` self-service audit logging.

---

## 2. Release 1.6.2 Backlog Matrix

| ID | Area / Surface | Requirement Title | Priority | Target Layer | Production Status |
| :--- | :--- | :--- | :---: | :--- | :---: |
| **R162-00** | Platform Hygiene & Assets | **UK Spellings, Dark Mode Contrast, Multi-Hub Radar, Google→CRM Sync, Idle Redirect & Watermark Cleanup** | High | Public UI + Portal + Assets | Live (2026-12-13) |
| **R162-01** | Household & Family Rules | **Max 1 Spouse Constraint, Controlled Relationship Enum & Duplicate Name Block** | P0 (High) | Client UI + Advisor CRM + DB | Live (2026-12-13) |
| **R162-02** | Age & Pax Logic | **Date of Birth Bounds, Relationship-Age Sanity & Departure Pax Classification** | High | Shared Validation + DB | Live (2026-12-13) |
| **R162-03** | Client Contact Hygiene | **E.164 Mobile Normalization, Cross-Client Deduplication & Email Validation** | P0 (High) | Client Auth/Profile + CRM API | Live (2026-12-13) |
| **R162-04** | Documents & Preferences | **Passport Uniqueness/6-Month Expiry Guard & Per-Member Preference Overrides** | Medium | Client Profile + Trip Drawer | Live (2026-12-13) |
| **R162-05** | Lifecycle & Governance | **Immutable IDs, Soft-Archive Protection & Client Self-Edit Audit Logging** | High | PostgreSQL RLS + API | Live (2026-12-13) |
