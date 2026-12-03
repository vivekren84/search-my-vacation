# Search My Vacation (SMV) — Form UX, Smart Field Synchronization & Floating Control Fixes (Release 1.5.6.1 — Milestone 5)

**Document Version:** 1.1  
**Target Release:** R1.5.6.1 (`feature/release-1.5.6.1-claude-bridge`)  
**Milestone Branch:** `feature/r1.5.6.1-m5-form-ux-sync`  
**Prerequisite:** Release 1.5.6.1 Milestones 1–4  
**Tech Stack:** Next.js / React, Tailwind CSS  

---

## Global Guardrails

1. **Brand Vocabulary:** Strictly avoid the word *"luxury"* anywhere in UI copy, helper text, tooltips, or `aria-label`s.
2. **Theme Continuity:** All disabled states, steppers, and date pickers must maintain proper contrast across both **Dusk Light** and **Dark Mode** tokens.

---

## Codebase Touchpoint Analysis

| EPIC | Target Files | Current State / Key Finding |
| :--- | :--- | :--- |
| **EPIC 1 (Audio Toggle)** | `web/components/media/AmbientAudioPlayer.tsx`, `web/components/journey-passport/JourneyPassport.tsx`, `web/components/journey-director/JourneyDirectorExperience.tsx`, `web/app/portal/dashboard/page.tsx` | Floating `Sanctuary Ambience` button is anchored at `bottom-right` and can overlap bottom-right `"Continue"` / `"Next"` CTAs or modal footers on mobile/tablet/desktop. |
| **EPIC 2 (Travel Type → Pax)** | `web/components/portal/NewJourneyModal.tsx`, `web/components/portal/EditTripModal.tsx`, `web/components/journey-passport/StepCompanions.tsx` | `Solo` option exists, but Adults/Children inputs are not locked (`disabled`) at `1` / `0` when `Solo` is selected, nor auto-defaulted cleanly to `2` when switching out of `Solo`. |
| **EPIC 3 (Nights ↔ Duration)** | `web/components/portal/NewJourneyModal.tsx`, `web/components/portal/EditTripModal.tsx` | `NewJourneyModal` syncs `startDate` + `endDate` → `nights` & `durationLabel` on date change, but editing `Nights` directly does not update `Duration Label` (`{N}N/{N+1}D`), and editing `Duration Label` does not sync `Nights` back. |
| **EPIC 4 (Smart Date Pickers)** | `web/components/portal/NewJourneyModal.tsx`, `web/components/portal/EditTripModal.tsx`, `web/components/journey-director/JourneyDirectorExperience.tsx` | Currently uses native `<input type="date">`. Native `<input type="date">` supports `min={today}` / `min={startDate}`, **but** does not reliably open its calendar popup on `start_date`'s month (`January 2027`) when `end_date` is blank—a lightweight custom/calendar popover (or controlled calendar month prop) is needed for guaranteed active-month sync on End Date. |

---

## EPIC 1: Non-Obstructive Audio Toggle Across All Form Viewports (`AmbientAudioPlayer.tsx`)

### 1.1 Eliminate Overlap with Primary Form CTAs (`"Continue"` / `"Next"`)
1. **Form & Wizard Suppression:** Automatically hide (or dock inside the top utility bar) the floating `Sanctuary Ambience` control whenever a multi-step journey wizard (`Passport Journey`, `Journey Director`) or modal/drawer containing bottom action buttons is open.
2. **Viewport Clearance Guard:** On all standard pages across mobile (`375px`–`430px`), tablet (`768px`–`1024px`), and desktop (`>= 1280px`), anchor the minimized audio control to `bottom-4 left-4` (away from right-aligned `"Continue →"` form CTAs) and apply `pb-24` bottom padding on all form containers so zero overlap occurs on any screen size.

---

## EPIC 2: Strict Travel Type to Pax Count Rules

### 2.1 `Solo` Pax Lock vs. Multi-Guest Travel Types
1. **When `Travel Type === 'Solo'`:**
   - Automatically set `adults = 1` and `children = 0` (`total_pax = 1`).
   - **Lock (`disabled`)** both Adults and Children steppers/inputs at `1` and `0` respectively. Display a subtle helper note/tooltip: *"Solo journeys are fixed to 1 adult. Select another travel type to add guests."*
2. **When `Travel Type !== 'Solo'` (`Couple`, `Family`, `Friends / Group`, `Corporate`):**
   - **Unlock** both Adults (`min = 1`) and Children (`min = 0`) steppers/inputs.
   - If transitioning *from* `Solo` (or on initial form load where count is `<= 1`), automatically default `adults = 2` and `children = 0` (`total_pax = 2`).
   - If the user has already manually entered a custom pax count (`total_pax > 2`) and switches between two non-solo travel types (e.g., `Family` → `Friends / Group`), preserve their entered Adults and Children counts rather than resetting to `2`.

---

## EPIC 3: Bidirectional Nights (`N`) ↔ Package Duration (`XN/YD`) Synchronization

### 3.1 Real-Time Two-Way Duration Sync
1. **Nights → Package Duration:** Whenever `Number of Nights` is changed to `N` (`N >= 1`), immediately compute `days = N + 1` and update Package Duration to **`{N}N/{N+1}D`** (e.g., `4` → `5` updates `4N/5D` → `5N/6D`).
2. **Package Duration → Nights:** Whenever Package Duration is updated or selected (e.g., `5N/6D` or changing `Days` to `6`), immediately update `Number of Nights` to **`days - 1`** (`5`), guarding against infinite re-render loops.
3. **Date-Driven Sync:** When both `start_date` and `end_date` are selected, calculate `nights = differenceInCalendarDays(end_date, start_date)` (when `>= 1`) and automatically sync both `Number of Nights` and `{N}N/{N+1}D` Package Duration.

---

## EPIC 4: Smart Date Picker Constraints & Active Month Synchronization

### 4.1 New Journey Creation vs. Historical Edit Mode Protection
1. **New Journeys & Public Enquiries (`mode === 'create'`):**
   - Enforce `minDate = CURRENT_DATE` (evaluated in local / `Asia/Kolkata` timezone) on the **Start Date** picker so all dates prior to today are disabled and unselectable.
2. **Existing / Historical Journeys in Edit Mode (`mode === 'edit'`):**
   - Do **not** enforce `minDate = today` on existing or already-booked historical records. Advisors opening past trips (e.g., 2025 or earlier 2026 journeys) in Edit mode must be able to view or click into Start/End Date fields without forcing dates forward to today or triggering validation errors.
3. **End Date Calendar Month Sync & Lower Bound (Applies Whenever Start Date Is Selected/Changed):**
   - Immediately upon selecting a `start_date` (e.g., `10 Jan 2027`), set the End Date picker's `minDate = start_date` (disabling all dates prior to `10 Jan 2027`).
   - Programmatically synchronize the End Date calendar's active visible month (`month` / `defaultMonth`) to open directly on **`January 2027`** (matching `start_date`) rather than the current calendar month, while allowing forward month navigation.
   - If `end_date` was previously populated with a date earlier than the newly selected `start_date`, automatically clear or advance `end_date` to `start_date + nights`.

---

## Acceptance Criteria

1. Verified across Mobile (`390×844`), Tablet (`768×1024`), and Desktop (`1440×900`): `Sanctuary Ambience` never overlaps `"Continue"` or any form action button.
2. Selecting `Solo` locks `Adults = 1` and `Children = 0` (`disabled`); switching to `Couple` or `Family` unlocks steppers and defaults `Adults = 2` (while preserving `total_pax > 2` across non-solo switches).
3. Changing Nights `4 → 5` immediately updates Package Duration `4N/5D → 5N/6D`, and changing Duration `5N/6D → 3N/4D` immediately updates Nights `5 → 3`.
4. In new journey/enquiry forms, past dates before today are disabled; selecting `10 Jan 2027` opens the End Date picker directly on **January 2027** with dates before `10 Jan 2027` disabled.
5. Opening an existing/historical booked trip in Edit mode preserves its historical Start and End dates without forcing them to today's date.
