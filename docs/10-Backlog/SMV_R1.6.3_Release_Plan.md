# Search My Vacation (SMV) — Release 1.6.3 Requirements Specification
## Journey Passport Deterministic Navigation, Step Consolidation, Fixed Action Bar, Honest Audio State & Family Preference Guards

- **Document Version:** 1.0 (PO Approved Baseline)
- **Target Git Branch:** `feature/release-1.6.3-passport-ux-family-guards`
- **Prerequisites:** Release 1.6 + Release 1.6.1 + Release 1.6.2 (Live in Production)
- **Primary Stakeholder:** Vivek Renganathan (`super_admin` / Owner — `vivek@searchmyvacation.com`)
- **Non-Negotiable System & Production Guardrails:**
  1. **Production Account Preservation (`aanandhkumar@gmail.com`):** **DO NOT** deactivate, delete, modify, or convert `aanandhkumar@gmail.com` in Production (`workspace_users` or `auth.users`).
  2. **Brand Tone Mandate:** Strictly **ZERO** occurrences of the prohibited term across all UI copy, placeholders, validation errors, database objects, and documentation.
  3. **Header & Navigation Hygiene:** Preserve the clean top navigation bar (`Contact` already in menu; mobile `< 768px` preserves hero `Chat on WhatsApp` CTA).
  4. **Decoupling Boundary (`BOUND-01`):** Journey Passport remains 100% passwordless for guest visitors while seamlessly pre-filling Step 1 for authenticated clients.

---

## Release 1.6.3 Backlog Matrix

| ID | Area / Surface | Requirement Title | Priority | Target Layer |
| :--- | :--- | :--- | :---: | :--- |
| **R163-01** | Journey Passport Routing | **Deterministic Step Indexing (`Back` / `Continue` State Machine & Logged-In Step 1 Access)** | P0 (High) | `useJourneyPassport.ts` + `JourneyPassport.tsx` |
| **R163-02** | Draft Persistence | **Persistent "Continue Where I Left Off" State Across `Leave Passport` & Step-Back Exits** | High | `localStorage` + `HomeJourneyHub.tsx` |
| **R163-03** | Wizard Step Structure | **Consolidate Step 5 (*Destination*) Optional Fields into Step 4 (Final Step = Confirmation)** | High | `journey-passport.config.ts` + `JourneyPassport.tsx` |
| **R163-04** | Journey Passport UX | **Fixed Bottom `Back` & `Continue` Navigation Bar Across All Steps** | High | `JourneyPassportNavigation.tsx` |
| **R163-05** | Form Validation | **Step 1 Name Character Guard (Letters/Spaces/`.`/`'`/`-` Only) & Hide Character Counter** | Medium | `traveller-name.ts` + `JourneyPassportMoments.tsx` |
| **R163-06** | Homepage Audio UX | **Sync Ambient Audio Initial UI State to `Muted` (Single-Click Unmute & Play)** | Medium | `AmbientAudioContext.tsx` + `AmbientAudioPlayer.tsx` |
| **R163-07** | Client Preferences | **Disable `Child`/`Infant` Age Groups for Adult Relations & Block Duplicate Family Names** | P0 (High) | `/my-journeys` + `household.ts` + API |
