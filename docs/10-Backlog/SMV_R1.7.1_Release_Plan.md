# Search My Vacation (SMV) — Release 1.7.1 (`R1.7.1`) Requirements Specification
**Release Type:** Post-R1.7 User Portal Privacy, Auth, Lead Capture & UX Polish Patch  
**Document Status:** Saved Baseline (Pending Implementation Approval)  
**Target Surfaces:** Public Website (`www.searchmyvacation.com`), Journey Passport Wizard, Client Workspace (`/my-journeys`), and Staff CRM Inbound Bridges (`CRM-17-01`, `CRM-17-09`)

---

## 0. Non-Negotiable Architecture & Brand Guardrails
1. **Visual Identity (Golden Horizon / Sunset):** Use strictly `#F36523` (Sunset Orange), `#F5951C` (Gold), `#FAF7F1` (Warm Cream), warm charcoal text, and semantic amber/emerald/red status badges. **Strictly ZERO blue, navy, purple, or brown-heavy UI surfaces, buttons, links, or badges.**
2. **Vocabulary Guardrail:** Strictly **ZERO** occurrences of the prohibited L-word anywhere in code, comments, UI copy, placeholders, or logs. Use permitted alternatives (*bespoke, curated, high-touch, artisanal, slow-travel, premier, signature*).
3. **Production Account Guardrail (`aanandhkumar@gmail.com`):** **DO NOT** deactivate, delete, modify, or convert `aanandhkumar@gmail.com` in `workspace_users` or `auth.users`.
4. **Parent Tagline & Brand:** *"More than a trip, It’s an Experience."* | Sub-brand **Raahi** (`PLANNER_BRAND_NAME = "Raahi"`).

---

## 1. Requirements Summary Matrix (11 Items)

| ID | Area / Phase | Requirement Title | Priority | Target Surface | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `R171-01` | Client Trust & Privacy | Client Account Closure & Data Deletion Request Flow | P1 | `/my-journeys`, `CRM-17-09`, Email Alert | Pending |
| `R171-02` | Auth Security | Force Account Chooser on Google Sign-In | P1 | Client Login / Google OAuth | Pending |
| `R171-03` | Session & Draft Hygiene | Hide "Continue Where I Left Off" for Fresh Signed-In Users | P0 | Homepage, Journey Passport | Pending |
| `R171-04` | Session & Draft Hygiene | Hide "Continue Where I Left Off" Immediately on Sign Out | P0 | Homepage, Global Sign-Out | Pending |
| `R171-05` | Critical Privacy / PII Leak | Wipe Previous User's Name & Selections on Sign Out | P0 | Global Sign-Out, Journey Passport | Pending |
| `R171-06` | Mobile Polish | Restore Ambient Background Music Toggle on Mobile Viewports | P2 | Mobile Header / Nav | Pending |
| `R171-07` | Client UX | Visual Mood Confirmation Pill in Journey Passport Step 1 | P1 | Homepage Cards → Journey Passport Step 1 | Pending |
| `R171-08` | Content Discovery UX | Tighten Above-the-Fold Vertical Spacing on Content Pages | P1 | `/destinations`, `/traveller-stories`, `/travel-inspiration` | Pending |
| `R171-09` | Navigation & Contact UX | Contact Page Naming & Direct WhatsApp Link Hygiene | P1 | Header Nav, `/contact` | Pending |
| `R171-10` | Lead Capture & CRM | Native CRM-Connected "Request a Callback" Form | P1 | `/contact`, `CRM-17-01`, `CRM-17-09` | Pending |
| `R171-11` | Core UX | Journey Passport Progress Bar Calibration (`0%` → `100%`) | P1 | Journey Passport Wizard | Pending |

---

## 2. Detailed Functional & Technical Requirements (All 11 Items)

### `R171-01` [P1 — Client Trust & Data Privacy] Client Account Closure & Data Deletion Request Flow
* **Problem:** Clients currently have no visible mechanism in `/my-journeys` to request account closure and personal data deletion.
* **Requirements:**
  1. **No Automated Hard-Deletion:** Do **not** allow instant self-service hard deletion of `auth.users` or `workspace_customers` (to protect active bookings, `SO-XXXXX` / `INV-XXXXX` records, and Indian GST statutory retention).
  2. **Profile Request Action:** Add a **"Request Account Closure & Data Deletion"** action button in `/my-journeys` → Profile / Settings.
  3. **Confirmation Modal:** Clicking the button opens a confirmation modal explaining:
     * An SMV administrator will review active trips/financial records and process account closure within 7 business days.
     * Any uploaded ID documents (Passports, Aadhaar, etc.) can be deleted immediately by the client inside their **Document Vault (`CRM-17-12`)**.
  4. **CRM Logging & Alert:** Submitting the request logs an `account_deletion_requested` audit event, creates a high-priority admin task for `super_admin` in `CRM-17-09`, and notifies `bookings@searchmyvacation.com`.
* **Acceptance Criteria:**
  * Logged-in clients can submit an Account Closure & Data Deletion request from `/my-journeys`.
  * Submission creates a `super_admin` review task and email notification without deleting historical invoices or active trips.

---

### `R171-02` [P1 — Auth Security] Force Account Chooser on Google Sign-In
* **Problem:** When a user's browser has only one active Google session signed in, clicking *"Sign in with Google"* silently authenticates that account without showing a confirmation/chooser screen—risking unintended sign-ins on shared family or office computers.
* **Requirements:**
  1. Update the Supabase OAuth invocation (`supabase.auth.signInWithOAuth({ provider: 'google', ... })`) to include `queryParams: { prompt: 'select_account' }`.
* **Acceptance Criteria:**
  * Clicking *"Sign in with Google"* always displays Google's native *"Choose an account"* selector screen, even when only a single Google account is active in the browser.

---

### `R171-03` [P0 — Session & Draft Hygiene] Hide "Continue Where I Left Off" for Fresh Signed-In Users
* **Problem:** When a user signs in and has **never** started *Plan My Experience* / Journey Passport, *"Continue where I left off"* is still visible on the homepage.
* **Requirements:**
  1. **Lazy Draft Persistence:** Do **not** write a draft object to `localStorage` or `sessionStorage` when the Journey Passport wizard merely mounts. Only persist a draft once the user explicitly types into an input field or advances past Step 1 (`completed_steps >= 1`).
  2. **Strict Visibility Predicate:** Render *"Continue where I left off"* on the homepage **only** when a valid, non-empty draft exists for the currently authenticated `user.id` AND `completed_steps >= 1` (or user-entered field values exist).
* **Acceptance Criteria:**
  * A newly signed-in user with no prior draft does **not** see *"Continue where I left off"* on the homepage.

---

### `R171-04` [P0 — Session & Draft Hygiene] Hide "Continue Where I Left Off" Immediately on Sign Out
* **Problem:** When a signed-in user clicks **Sign Out** and returns to the homepage, *"Continue where I left off"* remains visible.
* **Requirements:**
  1. **User-Scoped Storage Keys:** Namespace draft storage keys by authenticated user ID (`smv_journey_draft_${user.id}`) for logged-in users and `smv_journey_draft_guest` for unauthenticated visitors.
  2. **Clear Drafts on Sign Out:** Explicitly remove all `smv_journey_draft_*` keys from `localStorage` and `sessionStorage` inside the Sign-Out handler so the logged-out homepage evaluates zero active drafts.
* **Acceptance Criteria:**
  * Clicking **Sign Out** immediately hides *"Continue where I left off"* on the homepage.

---

### `R171-05` [P0 — Critical Privacy / PII Leak] Wipe Previous User's Name & Selections on Sign Out
* **Problem:** After a signed-in user clicks **Sign Out**, clicking *Plan My Experience* or *"Continue where I left off"* still displays the **previous signed-in user's name and selected options** on the *"About You"* step (critical PII leak on shared/public browsers).
* **Requirements:**
  1. **Eliminate Global Un-Scoped Draft Keys:** Never read from or write to a shared global draft key across different user sessions.
  2. **Full Storage & In-Memory State Purge on Sign Out:** In the global Sign-Out handler, purge all `smv_journey_draft_*` keys (both user-scoped and guest) from `localStorage` and `sessionStorage` AND reset in-memory Journey Passport React/context state before redirecting to the homepage.
* **Acceptance Criteria:**
  * Clicking *Plan My Experience* after signing out loads a completely blank *"About You"* form with zero residual PII or selections from the previous user.

---

### `R171-06` [P2 — Mobile Polish] Restore Ambient Background Music Toggle on Mobile Viewports
* **Problem:** The ambient background music mute/unmute control is missing on mobile viewports.
* **Requirements:**
  1. Restore the compact mute/unmute audio toggle icon in the mobile header/navigation bar so it is accessible on mobile viewports (`< 768px`) without crowding the logo or menu trigger.
  2. **Default State Guardrail (`R1.6.3`):** The audio player **must strictly initialize in the `Muted` state** on both mobile and desktop; playback only begins upon explicit user tap.
* **Acceptance Criteria:**
  * The mute/unmute toggle is visible and interactive on mobile viewports, starts strictly `Muted`, and toggles audio cleanly when tapped.

---

### `R171-07` [P1 — Client UX] Visual Mood Confirmation Pill in Journey Passport Step 1
* **Problem:** Clicking any of the homepage experience cards (*Relax, Explore, Celebrate, Romance, Memory Makers*) routes to Journey Passport Step 1 (*"About You"*). Although the occasion is pre-selected for Step 4, Step 1 gives no visual feedback, making all five cards appear to lead to an identical generic form.
* **Requirements:**
  1. Preserve the existing routing and Step 4 pre-selection logic.
  2. When a valid experience/mood parameter is passed from the homepage, display a subtle Golden Horizon context badge at the top of Step 1: e.g., **`Selected Experience: Romance`** *(pre-selected for your itinerary preferences)*, with an optional *"Change"* or clear indicator.
* **Acceptance Criteria:**
  * Clicking *Romance* (or any of the 5 homepage cards) displays the corresponding **`Selected Experience: <Name>`** badge on Step 1 and retains the pre-selection on Step 4.

---

### `R171-08` [P1 — Content Discovery UX] Tighten Above-the-Fold Vertical Spacing on Content Pages
* **Problem:** Pages such as **Destinations**, **Traveller Stories**, and **Travel Inspirations** contain excessive vertical whitespace in their hero/header sections, forcing visitors to scroll down before seeing any actual cards or content.
* **Requirements:**
  1. Audit hero/header top & bottom padding, margins, and min-height rules across **Destinations**, **Traveller Stories**, and **Travel Inspirations** (and any sibling editorial/discovery routes).
  2. Compact header vertical spacing so that on standard desktop/laptop viewports (`1366×768` and `1440×900`), the **first row of destination/story/inspiration cards is clearly visible above the fold** without scrolling, while preserving responsive mobile balance.
* **Acceptance Criteria:**
  * On `1366×768` and `1440×900` viewports, the top row of cards on *Destinations*, *Traveller Stories*, and *Travel Inspirations* renders visibly above the fold.

---

### `R171-09` [P1 — Navigation & Contact UX] Contact Page Naming & Direct WhatsApp Link Hygiene
* **Problem:** Team flagged uncertainty around *"Contact"* vs. *"Contact Us"*, Meta's desktop WhatsApp gateway prompt, and *"Request a Callback"* routing to the same WhatsApp page.
* **Requirements:**
  1. **Preserve `"Contact"` Label:** Keep the navigation item and page heading strictly as **"Contact"** (do not rename to *"Contact Us"*).
  2. **Direct WhatsApp Link:** Ensure the **"Chat on WhatsApp"** CTA uses a clean `https://wa.me/<SMV_WHATSAPP_NUMBER>?text=<ENCODED_GREETING>` link so mobile devices open the WhatsApp app directly and desktop browsers use Meta's standard WhatsApp gateway.
  3. **Decouple Callback Button:** Remove the WhatsApp redirect from **"Request a Callback"** so each CTA on the Contact page has a distinct destination (implemented in `R171-10`).
* **Acceptance Criteria:**
  * Navigation and Contact page header display **"Contact"**.
  * **"Chat on WhatsApp"** opens `wa.me` with a pre-filled SMV greeting, while **"Request a Callback"** opens the native callback form (`R171-10`).

---

### `R171-10` [P1 — Lead Capture & CRM Integration] Native CRM-Connected "Request a Callback" Form
* **Problem:** Clicking **"Request a Callback"** on the Contact page currently routes to WhatsApp—excluding users without WhatsApp or on corporate/landline numbers, and leaving callback requests untracked in the CRM.
* **Requirements:**
  1. **Inline Callback Form:** Replace the WhatsApp redirect on **"Request a Callback"** with a clean, Golden Horizon inline form (or modal drawer) containing:
     * **Full Name** (required, letters/spaces/`.``'``-` validation)
     * **Phone / Mobile Number** (required, accepts standard Indian/international mobile or landline numbers without requiring WhatsApp)
     * **Preferred Callback Time / Brief Note** (optional, max 300 chars)
  2. **CRM Lead Ingestion (`CRM-17-01`):** On submission, insert/reconcile the customer (`CUST-XXXXX` via E.164 phone/email matching) and create a new lead in the **`CRM-17-01` Unassigned Inbound Leads Queue** tagged `lead_source = 'callback_request'`.
  3. **Advisor Follow-Up Task (`CRM-17-09`):** Auto-create a high-priority, due-today callback task in the **Unified Advisor Follow-Up & Task Inbox (`CRM-17-09`)**.
  4. **Email Alert:** Send an immediate notification email via Zoho Mail / Resend to `bookings@searchmyvacation.com` with the caller's name, phone number, preferred time, and CRM lead link.
* **Acceptance Criteria:**
  * Submitting **"Request a Callback"** shows an instant confirmation state on the Contact page without opening WhatsApp.
  * The callback request appears immediately in **`CRM-17-01` Unassigned Inbound Leads** and **`CRM-17-09` Advisor Inbox**, and delivers an email alert to `bookings@searchmyvacation.com`.

---

### `R171-11` [P1 — Core UX] Journey Passport Progress Bar Calibration (`0%` → `100%`)
* **Problem:** Opening *Plan My Experience* / Journey Passport as a fresh guest or logged-in user displays **`19%` completion** immediately on Step 1 (*"About You / Tell us, what should we call you?"*) before any input is entered, because initial default state values (e.g., default pax count, default stay preference, or homepage mood parameter) are counted as completed fields.
* **Requirements:**
  1. **Zero Credit for Default State:** Unconfirmed default values (default traveler count, default stay tier, or pre-selected mood parameters passed via URL/query state) **must not** contribute to the completion percentage.
  2. **Strict `0%` Initial Baseline:** Entering Step 1 with no user-entered progress must display **`0%`**.
  3. **Step-Anchored Progression to `100%`:** Calculate progress deterministically from **completed wizard steps** (`Math.round((completedSteps / totalSteps) * 100)`), incrementing only as the user validates and advances through each step, and reaching **`100%`** **only** upon completing and submitting the final step.
  4. **Sync with Draft Trigger:** Ensure `completedSteps === 0` (and no user-typed input) never triggers *"Continue where I left off"* (`R171-03`).
* **Acceptance Criteria:**
  * A guest user clicking *Plan My Experience* sees **`0%`** on Step 1.
  * Progress increments cleanly step-by-step and reaches **`100%`** only when the final step is completed.
