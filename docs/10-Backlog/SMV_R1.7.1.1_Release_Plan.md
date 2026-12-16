# Search My Vacation (SMV) — Release 1.7.1.1 (`R1.7.1.1`) Master Requirements & Milestone Plan
**Release Type:** Post-R1.7 User Portal Privacy, Auth, Client Profile, Lead Capture & UX Polish Release  
**Document Status:** Approved Baseline (Pending Milestone Implementation Approval)  
**Target Surfaces:** Public Website (`www.searchmyvacation.com`), Journey Passport Wizard, Client Workspace (`/my-journeys` & `/my-journeys/profile`), Legal Pages (`/terms-and-conditions`, `/privacy-policy`), and Staff CRM Bridges (`CRM-17-01`, `CRM-17-09`)  
**Total Requirements:** **20 Distinct Requirements** (`R1711-01` through `R1711-20`)

---

## 0. Non-Negotiable Architecture & Brand Guardrails
1. **Visual Identity (Golden Horizon / Sunset):** Use strictly `#F36523` (Sunset Orange), `#F5951C` (Gold), `#FAF7F1` (Warm Cream), warm charcoal text, and semantic amber/emerald/red status badges. **Strictly ZERO blue, navy, purple, or brown-heavy UI surfaces, buttons, links, or badges.**
2. **Vocabulary Guardrail:** Strictly **ZERO** occurrences of the prohibited L-word anywhere in code, comments, UI copy, seed data, placeholders, or logs (including fixing existing instances such as *"Curated L\*\*\*ry"* in destination cards/modals to *"Curated Signature"*). Use permitted alternatives (*bespoke, curated, high-touch, artisanal, slow-travel, premier, signature*).
3. **Production Account Guardrail (`aanandhkumar@gmail.com`):** **DO NOT** deactivate, delete, modify, or convert `aanandhkumar@gmail.com` in `workspace_users` or `auth.users`.
4. **No Upfront Budget Field (`RAAHI-01` Brand Philosophy):** Do **not** ask users for a rupee budget inside Journey Passport; rely on **Preferred Stay Category**, **Destination**, **Duration**, and **Traveller Count** to preserve experience-first positioning.
5. **Parent Tagline & Brand:** *"More than a trip, It’s an Experience."* | Sub-brand **Raahi** (`PLANNER_BRAND_NAME = "Raahi"`).

---

## 1. Milestone Split (`feature/r1.7.1.1-portal-ux-profile`)

| Milestone | Branch Name | Requirement IDs | Scope Summary |
| :--- | :--- | :--- | :--- |
| **M1** | `feature/r1.7.1.1-m1-auth-gate-navbar-modal` | `R1711-04`, `R1711-14`, `R1711-15` (+ R1.7.1 regression check on `01–03, 05, 06, 16, 17`) | Enforce `mobile_verified` gate on Google OAuth; fix `PLAN MY EXPERIENCE` clipping (`1024–1366px`); fix macOS modal scroll + sticky CTA; scrub `"Curated L***ry"` → `"Curated Signature"`. |
| **M2** | `feature/r1.7.1.1-m2-client-profile-legal` | `R1711-07`, `R1711-08`, `R1711-09`, `R1711-20` | Additive DB migration for Profile fields + identifier change requests; `/my-journeys/profile` page; read-only Email/Phone **"Request Change"** → `CRM-17-09`; migrate Co-Travellers & Account Closure into Profile with deep-links; update `/terms-and-conditions` & `/privacy-policy`. |
| **M3** | `feature/r1.7.1.1-m3-passport-continuity-callback` | `R1711-10`, `R1711-11`, `R1711-12`, `R1711-13`, `R1711-18`, `R1711-19` | Move Experience & Suggested Journey pills into persistent Journey Passport header; mobile `(0,0)` scroll + no `autoFocus`; Departure City preference (auto-filled from Profile); in-wizard Advisor Quick Contact pop-up; Callback form signed-in auto-fill + `CALLBACK_ALERT_CC_EMAILS`. |

---

## 2. Requirements Matrix (All 20 Items)

| ID | Milestone | Priority | Requirement Title | Target Surface | Baseline Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `R1711-01` | M1 (Verify) | P0 | Wipe Previous User's Name & Selections on Sign Out | Auth Sign-Out, Journey Passport | Shipped in R1.7.1 (Retain/Verify) |
| `R1711-02` | M1 (Verify) | P0 | Hide "Continue Where I Left Off" for Fresh Signed-In Users | Homepage, Journey Passport | Shipped in R1.7.1 (Retain/Verify) |
| `R1711-03` | M1 (Verify) | P0 | Hide "Continue Where I Left Off" Immediately on Sign Out | Homepage, Auth Sign-Out | Shipped in R1.7.1 (Retain/Verify) |
| `R1711-04` | M1 | P0 | Enforce Mobile OTP Gate on Google Sign-In ("One Last Step") | Google OAuth, Navbar, Route Guards | Pending (New Delta) |
| `R1711-05` | M1 (Verify) | P1 | Force Account Chooser on Google Sign-In | Client Login / Google OAuth | Shipped in R1.7.1 (Retain/Verify) |
| `R1711-06` | M1 (Verify) | P1 | Journey Passport Progress Bar Calibration (`0%` → `100%`) | Journey Passport Wizard | Shipped in R1.7.1 (Retain/Verify) |
| `R1711-07` | M2 | P1 | Dedicated Client Profile Page (`/my-journeys/profile`) | `/my-journeys/profile`, `CRM-17-09` | Pending (New Delta) |
| `R1711-08` | M2 | P1 | Migrate Family & Co-Traveller Management into Client Profile | `/my-journeys/profile`, `/my-journeys` | Pending (New Delta) |
| `R1711-09` | M2 | P1 | Client Account Closure & Data Deletion Request Flow (in Profile) | `/my-journeys/profile`, `CRM-17-09` | Shipped in R1.7.1 (Migrate to Profile) |
| `R1711-10` | M3 | P1 | Persistent "Selected Experience" Pill Across All Steps | Journey Passport Header | Pending (Regression Fix) |
| `R1711-11` | M3 | P1 | "Shape This Journey Around Me" Pre-Selection & Mobile Focus Fix | Destinations → Journey Passport | Pending (New Delta) |
| `R1711-12` | M3 | P1 | Add Departure City / Origin to Journey Passport Preferences | Journey Passport, Profile | Pending (New Delta) |
| `R1711-13` | M3 | P2 | In-Wizard "Quick Contact / Talk to an Advisor" Pop-Up | Journey Passport, `CRM-17-01`/`09` | Pending (New Delta) |
| `R1711-14` | M1 | P1 | Prevent `PLAN MY EXPERIENCE` Navbar CTA Clipping (`1024–1366px`) | Header Navigation | Pending (New Delta) |
| `R1711-15` | M1 | P1 | Fix Mac Trackpad Scrolling in "Explore Suggested Journeys" Modal & Remove Prohibited Word | Destinations Modal, CMS/Config | Pending (New Delta) |
| `R1711-16` | M1 (Verify) | P1 | Tighten Above-the-Fold Vertical Spacing on Content Pages | Destinations, Stories, Inspiration | Shipped in R1.7.1 (Retain/Verify) |
| `R1711-17` | M1 (Verify) | P2 | Restore Ambient Background Music Toggle on Mobile Viewports | Mobile Header | Shipped in R1.7.1 (Retain/Verify) |
| `R1711-18` | M3 (Verify) | P1 | Keep "Contact" Label & Direct WhatsApp Link Hygiene | Nav, `/contact` | Shipped in R1.7.1 (Retain/Verify) |
| `R1711-19` | M3 | P1/P2 | Auto-Fill Signed-In User Details & Configurable CC Emails on Callback | `/contact`, Callback API | Pending (New Delta) |
| `R1711-20` | M2 | P1 | Update Terms & Conditions and Privacy Policy for Vault, Profile & Raahi | `/terms-and-conditions`, `/privacy-policy` | Pending (New Delta) |

---

## 3. Foreseen Risks & Mitigation Plan

| Milestone / Req | Foreseen Risk | Mitigation Plan |
| :--- | :--- | :--- |
| **M1 (`R1711-04`)** | Existing Google users or `aanandhkumar@gmail.com` locked out if legacy accounts lack `mobile_verified = true`. | Check `mobile_verified \|\| Boolean(mobile_e164)` for legacy verified accounts; enforce hard gate on newly created / unverified Google OAuth sessions without a verified mobile; keep `aanandhkumar@gmail.com` untouched. |
| **M1 (`R1711-04`)** | Abandoning *"One last step"* leaves a half-authenticated cookie that `HomeJourneyHub` / `Header` still treats as signed in. | Expose `pendingMobileVerification: true` in `/api/customer/auth/session` while keeping `customer = null` for navbar/hub rendering until OTP succeeds or user signs out. |
| **M1 (`R1711-14`)** | Fixing `PLAN MY EXPERIENCE` at `1024–1366px` crowds nav links across `lg`/`xl` breakpoints. | Apply `whitespace-nowrap shrink-0`, tune nav gaps at `lg`, and verify `1024×768`, `1280×800`, and `1366×768` in headless browser. |
| **M1 (`R1711-15`)** | Hidden `"Curated L***ry"` strings in DB/seed/config files causing governance or UI leaks. | Run repo-wide case-insensitive grep + check destination data/seed files; keep `verify:r1.5-governance` green (0 occurrences). |
| **M2 (`R1711-07`, `R1711-08`)** | Breaking existing `/my-journeys` tabs or `R1.6.2`/`R1.6.3` family constraints when migrating Household & Account Closure into `/my-journeys/profile`. | Reuse existing `FamilyMembers` and `AccountDeletion` APIs/validators verbatim; route `/my-journeys` Profile cleanly to `/my-journeys/profile` and add deep-links from active trips & Journey Passport. |
| **M2 (`R1711-07`)** | Profile edits desyncing `customer_accounts` vs `workspace_customers` (`CUST-XXXXX`). | Persist editable demographics (Name, DOB, Gender, City/State, Departure City, Stay Category, Dietary/Accessibility) to both `customer_accounts` and linked `workspace_customers` in `PATCH /api/customer/profile`, keeping Email & Mobile strictly read-only. |
| **M2 (`R1711-07`)** | Duplicate `"Request Change"` spam for Email/Mobile updates. | Throttle duplicate change requests and route to `bookings@searchmyvacation.com` + `CRM-17-09` without mutating `auth.users`. |
| **M3 (`R1711-11`, `R1711-12`)** | Query-param pre-filling (`destination`, `suggested_journey_title`, `duration_nights`, or Profile `departureCity`) inflating progress bar above `0%` (`R1711-06`). | Use `type: "prefill"` (non-dirty) for Profile `departureCity` and suggested-journey params so `0%` baseline and lazy draft persistence (`R1711-02`) remain intact. |
| **M3 (`R1711-13`)** | Opening Advisor Quick Contact pop-up resets or loses Journey Passport state. | Render the pop-up as a controlled modal overlay inside `JourneyPassport` without unmounting wizard state or navigating away. |
| **M3 (`R1711-19`)** | Empty/malformed `CALLBACK_ALERT_CC_EMAILS` failing Resend API call. | Parse comma-separated CC emails with strict email validation, omit `cc` field if empty, and keep Resend dispatch best-effort after CRM DB persistence. |
