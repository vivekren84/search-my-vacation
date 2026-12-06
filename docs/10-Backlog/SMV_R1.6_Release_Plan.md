# Release 1.6 — Unified Client Website, Raahi Trip Intelligence & CRM Retargeting

**Release Theme:** Transform `www.searchmyvacation.com` into a unified authenticated client website featuring **Raahi** (pre-booking trip discovery, TripFit™ scoring, all-in journey clarity, and human Deal Audit), collaborative family trip boards, and proactive Staff CRM old-client retargeting.  
**Total Backlog Items:** 20 (13 Baseline + 7 New Additions)  
**Status:** Approved (Expanded Baseline — Monetization Commercials Marked Pending Final Partner Confirmation)

---

## 1. Release Summary & Priority Breakdown

- **Priority Mix:** High: 8 | Medium: 10 | Low: 2
- **Source Mix:** Existing R1.6 Baseline: 13 | New R1.6 Additions (Unified Portal, Raahi & CRM Retargeting): 7
- **Architectural & Brand Guardrails:**
  - **Parent Brand Tagline (Immutable):** *"More than a trip, It’s an Experience."*
  - **Sub-Brand Working Name:** **Raahi** (*Raahi by Search My Vacation* — *"Before You Book, Search My Vacation"*), stored in a single UI config variable (`PLANNER_BRAND_NAME = "Raahi"`) with brand-neutral routes (`/plan`, `/tripfit`, `/deal-audit`, `/my-journeys`) for effortless future adjustment if needed.
  - **Zero Live OTA APIs in R1.6:** Powered by SMV’s internal destination matrix (`V-02`/`V-04`), curated seasonal price bands, and asynchronous Journey Designer audits.
  - **Two-Bucket Cost Transparency:** Never expose itemized hotel vs. cab rates. Always present **All-In Curated Land Journey** (consolidated stay, meals, private vehicle, tolls, permits, concierge) + **Indicative Flights/Train** (booked at actuals), paired with explicit **Protected Inclusions & Out-of-Pocket Buffer**.
  - **Release 1.5 Frozen:** No changes to R1.5 outside critical bug fixes.

---

## 2. Release Backlog Matrix

| ID | Area / Phase | Requirement Title | Disposition | Priority | PO Approval Status | PO Notes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **AUTH-02** | Customer | Optional customer registration (Mandatory Mobile + Email) | Keep | High | Approved (Baseline) | Existing Backlog; dual-channel E.164 Mobile + Email mandatory |
| **AUTH-03** | Customer | Customer login & seamless password reset | Keep | High | Approved (Baseline) | Existing Backlog; unified OTP / password engine + Google Sign-In (Apple deferred) |
| **PORTAL-01** | Unified Client UX | **Unified Client Website Architecture (In-Place Portal & Split Auth)** | **New (PO)** | **High** | **Approved (Option A Locked)** | Website itself is the client portal: Journey Hub strip on `/`, Split-Card In-Place Modal auth, Full-Width `/my-journeys` workspace, strict Staff vs. Client routing |
| **ACCT-01** | Customer | Customer profile & family preferences (Family Profile) | Keep | Medium | Approved (Baseline) | Existing Backlog; powers Raahi TripFit™ personalization |
| **ACCT-02** | Customer | Wishlist / Saved Destinations | Keep | High | Approved (Baseline) | Existing Backlog; supports guest-to-authenticated merge |
| **PO-04** | Collaboration / Growth | Collaborative 'Family Decision Board' (Shareable Shortlist) | Keep | High | Approved (Baseline) | Existing Backlog; WhatsApp-shareable voting board |
| **ACCT-03** | Customer | Saved enquiries & Journey Synopses | Keep | Medium | Approved (Baseline) | Existing Backlog; rendered inside `/my-journeys` |
| **ACCT-04** | Customer | Returning visitor recognition | Keep | Medium | Approved (Baseline) | Existing Backlog; powers Home Page Journey Hub greeting |
| **ACCT-06** | Customer | Seasonal travel notes & Window Alerts subscription | Keep | Low | Approved (Baseline) | Existing Backlog; replaces automated live Price Watch in R1.6 |
| **V-02** | Destination intelligence | Journey Clusters (internal recommendation grouping) | Keep | Medium | Approved (Baseline) | Existing Backlog; core data layer for Raahi TripFit™ |
| **V-04** | Destination intelligence | Journey feasibility intelligence | Keep | Medium | Approved (Baseline) | Existing Backlog; core pacing & senior/kid comfort logic |
| **AI-04** | Recommendations / AI | Consented traveller preference learning | Keep | Low | Approved (Baseline) | Existing Backlog |
| **G-04** | Governance | OAuth / Third-party sign-in operational playbook | Keep | Medium | Approved (Baseline) | Existing Backlog; Google OAuth active in R1.6; Apple Sign-In deferred |
| **THEME-01** | Customer & Public UX | Customer Portal & Public Website Light/Dark Mode Theme Support | Keep | Medium | Approved (Baseline) | Warm Cream/Espresso/Sunset Light Mode & WCAG AA Dark Mode |
| **RAAHI-01** | Raahi Discovery | **Mood-First Discovery, TripFit™ Engine & Explainable Raahi Score** | **New (PO)** | **High** | **Approved (Scope)** | Uses `V-02`/`V-04` matrix; free 1–2 runs to capture verified leads |
| **RAAHI-02** | Raahi Planning | **All-In Two-Bucket Cost Estimator & Inclusion/Out-of-Pocket Audit** | **New (PO)** | **High** | **Approved (Scope)** | Consolidated Land Journey + Indicative Flights; no itemized hotel/cab split |
| **RAAHI-03** | Raahi Planning | **Annual Vacation Planner (12-Month Leave & Holiday Calendar)** | **New (PO)** | **Medium** | **Approved (Scope)** | Multi-break annual planning linked to `ACCT-01` Family Profile |
| **RAAHI-04** | Raahi Conversion | **External 'Deal Audit' Intake & Journey Designer Scorecard** | **New (PO)** | **Medium** | **Approved (Scope)** | Audits structural gaps/exclusions in external OTA quotes via Staff CRM |
| **SUB-01** | Monetization | **Raahi Membership Entitlements, Credit Ledger & Checkout Lifecycle** | **New (PO)** | **High** | **Pending Final Pricing Sign-Off** | Proposed: Free Explorer + ₹999 Adjustable Blueprint Pass (≥₹50K trip) + ₹1,499/yr Travel Club (₹2,500 credit on ≥₹75K trip) |
| **CRM-RET-01** | Staff CRM / Growth | **Old Client Retargeting Suggestions & Outreach Tracker** | **New (PO)** | **High** | **Approved (Scope)** | Surfaces dormant/seasonal past clients with E.164 Mobile, Email, last trip context, and WhatsApp/Email outreach status |

---

## 3. Detailed Requirement Specifications (Baseline + New R1.6 Additions)

### PORTAL-01 — Unified Client Website Architecture (In-Place Portal & Split Auth)
- **Area / Phase:** Unified Client UX | **Disposition:** `New (PO)` | **Priority:** `High` | **PO Approval Status:** `Approved (Option A Locked)`
- **Scope & Functional Intent:** Eliminate any separate back-office client portal. `www.searchmyvacation.com` itself functions as the authenticated client portal once signed in, preserving the shared navigation bar, editorial footer, and Light/Dark theme (`THEME-01`).
- **Locked UX Decisions (Q1–Q4 Option A):**
  1. **Logged-In Home Page (`/`):** Render a contextual **"Your Personal Travel Hub"** strip immediately below the hero banner showing active Raahi plans, Family Decision Board (`PO-04`) vote tallies, and Blueprint Pass/Club credit status.
  2. **Advisor-Style Split-Card Overlay Modal:** Clicking *Sign In* (or saving a destination/draft mid-journey) opens a centered 2-column overlay modal over the active page—left column displaying brand/seasonal travel visuals and right column displaying dual-channel Mobile + Email authentication (`AUTH-02`/`03`)—preserving scroll position and syncing guest wishlists/drafts automatically. Direct `/login` route remains supported for email/WhatsApp deep links.
  3. **Integrated Full-Width Client Workspace (`/my-journeys`):** Deep client views (*My Journeys & Synopses*, *Family Decision Board*, *Raahi Annual Planner*, *Family Profile*, and *Deal Audit*) render as full-width tabbed pages wrapped inside the standard website header and footer.
  4. **Strict Role Routing (`BOUND-01`):** Staff credentials route exclusively to the dedicated Service Advisor CRM Console; customer credentials stay on the unified client website. Dedicated test customer accounts will be provisioned for internal QA/demos.
- **Acceptance Criteria:** A customer can browse as a guest, sign in via the split-card modal without losing page context, see their personalized Journey Hub strip on `/`, and manage all trips and boards inside `/my-journeys`.

### RAAHI-01 — Mood-First Discovery, TripFit™ Engine & Explainable Raahi Score
- **Area / Phase:** Raahi Discovery | **Disposition:** `New (PO)` | **Priority:** `High` | **PO Approval Status:** `Approved (Scope)`
- **Scope & Functional Intent:** Enable travellers to start with a mood/feeling (*Relax, Explore, Celebrate, Romance, Escape, Memory Makers*), departure city, travel month, duration, budget, and traveller mix—even without a destination in mind. Rank fitting destinations using SMV’s internal `V-02` (Journey Clusters) and `V-04` (Feasibility Intelligence) matrix and display an explainable **Raahi Score** across comfort, pacing, seasonality, and budget fit.
- **Dependencies & Guardrails:** Store sub-brand label in `PLANNER_BRAND_NAME = "Raahi"`. Allow 1–2 free TripFit™ runs for guests before prompting registration (`AUTH-02`).
- **Acceptance Criteria:** Users receive ranked destination matches with clear fit explanations and indicative all-in trip bands without requiring live third-party OTA APIs.

### RAAHI-02 — All-In Two-Bucket Cost Estimator & Inclusion/Out-of-Pocket Audit
- **Area / Phase:** Raahi Planning | **Disposition:** `New (PO)` | **Priority:** `High` | **PO Approval Status:** `Approved (Scope)`
- **Scope & Functional Intent:** Provide honest, end-to-end trip budgeting without exposing component vendor margins (never split hotel rates vs. cab rates). Present costs strictly in two clean buckets:
  1. **All-In Curated Land Journey:** Single consolidated figure covering curated stay tier, meal plan, dedicated private vehicle, driver allowance, tolls/permits, taxes, and 24×7 ground concierge.
  2. **Indicative Flights / Train:** Pass-through fare band booked at actuals.
  Accompany every estimate with **Protected Inclusions**, **Explicit Exclusions**, and a realistic **Out-of-Pocket Buffer** estimate.
- **Acceptance Criteria:** No customer-facing screen displays standalone per-night hotel room rates or separate cab line items; all estimates display the two-bucket format plus inclusion/exclusion checklists.

### RAAHI-03 — Annual Vacation Planner (12-Month Leave & Holiday Calendar)
- **Area / Phase:** Raahi Planning | **Disposition:** `New (PO)` | **Priority:** `Medium` | **PO Approval Status:** `Approved (Scope)`
- **Scope & Functional Intent:** Interactive 4-quarter / 12-month vacation planner inside `/my-journeys` that maps long weekends, school breaks, and annual travel budgets against `ACCT-01` (Family Profile) and `V-02` seasonal clusters, with opt-in Seasonal Window Alerts (`ACCT-06`).
- **Acceptance Criteria:** Logged-in members can map multi-break annual calendars, save them to their profile, and share the plan with their Journey Designer.

### RAAHI-04 — External 'Deal Audit' Intake & Journey Designer Scorecard
- **Area / Phase:** Raahi Conversion | **Disposition:** `New (PO)` | **Priority:** `Medium` | **PO Approval Status:** `Approved (Scope)`
- **Scope & Functional Intent:** Allow eligible pass/club members to submit an external OTA quote (URL, screenshot upload, or package summary) for a structural audit by an SMV Journey Designer within 24 hours—highlighting missing transfers, hidden taxes, room-tier downgrades, and pacing risks without disclosing SMV vendor margins.
- **Dependencies & Guardrails:** Creates a prioritized audit ticket in the Staff CRM linked to the client’s account.
- **Acceptance Criteria:** Member submits an external quote from `/my-journeys`, receives confirmation, and views the Journey Designer’s structured audit scorecard once completed.

### SUB-01 — Raahi Membership Entitlements, Credit Ledger & Checkout Lifecycle
- **Area / Phase:** Monetization | **Disposition:** `New (PO)` | **Priority:** `High` | **PO Approval Status:** `Pending Final Pricing Sign-Off`
- **Scope & Functional Intent:** Extend the customer account schema with subscription tier, validity dates, Deal Audit quota, and conditional booking credit ledger integrated with Cashfree Payment Gateway checkout and GST-compliant invoicing.
- **Commercial Structure Held for Final Partner Confirmation:**
  - **Explorer (Free — ₹0):** Mood discovery, basic TripFit™ matching, Raahi Score, two-bucket indicative budgets, Wishlist (`ACCT-02`), and Family Decision Board (`PO-04`).
  - **Raahi Blueprint & Deal Audit Pass (₹999 / trip):** Full All-In Inclusion/Out-of-Pocket Audit, custom pacing review, 1 Human Deal Audit, and **100% ₹999 credit adjustable** against any custom SMV booking ≥ ₹50,000 within 180 days.
  - **Raahi Travel Club (₹1,499 / year):** Unlimited Annual Vacation Planner, up to 3 Human Deal Audits/year, priority Journey Designer desk, and **₹2,500 milestone credit** on custom holidays ≥ ₹75,000.
- **Acceptance Criteria:** Payment webhook activates entitlements immediately, tracks credit redemption eligibility/expiry accurately, and downgrades expired passes cleanly to Free Explorer without deleting saved trips.

### CRM-RET-01 — Old Client Retargeting Suggestions & Outreach Tracker
- **Area / Phase:** Staff CRM / Growth | **Disposition:** `New (PO)` | **Priority:** `High` | **PO Approval Status:** `Approved (Scope)`
- **Scope & Functional Intent:** Add a **"Suggested Clients to Retarget"** panel inside the Staff Portal’s Client module to surface high-potential past clients for proactive, non-pushy outreach.
- **Trigger Logic:**
  1. **9–14 Month Dormancy Window:** Completed trip (`DDSMV`/`VDSMV`) 9–14 months ago with no active enquiry in the past 90 days.
  2. **Travel Milestone / Anniversary:** Approaching 1-year anniversary of a completed family/celebration trip.
  3. **Seasonal Cluster Match (`V-02`):** Past traveller profile matched to upcoming peak seasonal destinations 60–90 days ahead.
  4. **Unconverted High-Intent Enquiries:** Past Journey Passports or Raahi TripFit™ plans unconverted after 45 days.
- **Displayed Fields & Actions:**
  - Client Name & Segment Tag (*Repeat Traveller*, *Raahi Pass/Club*, *Past Enquiry*)
  - **Mobile Number (E.164)** with one-click **Copy** and **Open WhatsApp** (pre-filled personalized message template)
  - **Email ID** with one-click **Copy** and **Send Seasonal Note** action
  - Last Trip Context (Destination, Month/Year, Deal ID, and specific *Retargeting Reason*)
  - Shared Outreach Status (`Pending`, `Contacted`, `Snoozed 30d`, `Do Not Contact / Unsubscribed` synced with `ACCT-06`)
- **Governance & Guardrails:** Exclude unsubscribed/DND clients automatically; enforce existing role permissions (`desk_user` vs. `administrator`/`super_admin` export restrictions).
- **Acceptance Criteria:** Advisors can filter suggested retargeting leads, view verified mobile number and email ID, initiate WhatsApp/email outreach, and log status updates visible to the team to prevent duplicate calls.

---

### Existing R1.6 Baseline Items (Retained Unchanged)

- **AUTH-02 — Optional customer registration:** Mandatory verified E.164 Mobile and mandatory Email without forcing registration before Passport completion; strict separation from Passport OTP (`BOUND-01`).
- **AUTH-03 — Customer login & seamless password reset:** Single-channel OTP password reset via `/auth/forgot-password`, OTP/password sign-in, plus Google Sign-In (with post-OAuth mandatory E.164 mobile verification per `AUTH-02`; Apple Sign-In deferred).
- **ACCT-01 — Customer profile & family preferences:** Reusable traveller mix, dietary, accessibility, and comfort preferences (`PO-03`), with minimal PII retention and self-service edit/delete controls.
- **ACCT-02 — Wishlist / Saved Destinations:** Guest local session persistence with automatic merge upon login.
- **PO-04 — Collaborative 'Family Decision Board':** Shareable 2–3 destination shortlist with WhatsApp family voting.
- **ACCT-03 — Saved enquiries & Journey Synopses:** Historical Passports and Synopses displayed inside `/my-journeys`.
- **ACCT-04 — Returning visitor recognition:** Personalized welcome context and draft resumption on `/`.
- **ACCT-06 — Seasonal travel notes & Window Alerts:** Granular opt-in seasonal alerts and newsletter preferences via Resend (`G-02`).
- **V-02 — Journey Clusters:** Internal destination grouping by theme, contrast, and pacing (with UI guardrail hiding internal taxonomy labels).
- **V-04 — Journey feasibility intelligence:** Advisory guidance on transfer times, route pacing, and seasonal accessibility.
- **AI-04 — Consented traveller preference learning:** Opt-in refinement of future destination matches.
- **G-04 — OAuth / Third-party sign-in operational playbook:** Security and operations runbook for Google Sign-In (active in R1.6) and future Apple Sign-In enablement.
- **THEME-01 — Light/Dark Mode Theme Support:** Accessible Light/Dark/System theme across the unified client website.
