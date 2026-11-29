# Search My Vacation (SMV) — Release Lifecycle & Milestone Execution SOP

**Authoritative Standard Operating Procedure (SOP)**  
**Governing Document:** Approved by Product Owner (Vivek Renganathan) on Release 1.4 Milestone 4 Kickoff  
**Applicability:** All current and future releases (Release 1.4, 1.5, 1.6, 1.7+, and CRM)

---

## 1. Branching Strategy & Lifecycle Hierarchy

To ensure uninterrupted production stability, zero trunk drift, and auditable governance, all releases must adhere to the following 4-tier branching hierarchy:

```
main (Production Trunk - strictly protected)
  ▲
  └── release/rX.Y (Umbrella Release Branch)
        ▲
        ├── feature/rX.Y-milestone-1-... (Milestone 1 Branch)
        ├── feature/rX.Y-milestone-2-... (Milestone 2 Branch)
        ├── feature/rX.Y-milestone-3-... (Milestone 3 Branch)
        └── feature/rX.Y-milestone-4-... (Milestone 4 Branch)
```

### Mandatory Branching Rules
1. **Baseline Synchronization:** Before initiating a new release, `main` and the preceding release branch (e.g. `release/r1.3`) must be verified in sync at the identical commit SHA.
2. **Umbrella Branch:** A dedicated `release/rX.Y` branch is created from `main`. Direct commits to `release/rX.Y` are prohibited except for non-fast-forward milestone merges (`git merge --no-ff`).
3. **Milestone Branches:** Each milestone branch (`feature/rX.Y-milestone-N-...`) is branched from `release/rX.Y`.
4. **Approval Gate Before Code:** No implementation or feature branch development may commence until the Product Owner (Vivek) reviews and formally signs off on the Milestone Approach Plan.
5. **No Fast-Forward Merges:** When a milestone passes 100% verification, it is merged into `release/rX.Y` using `git merge --no-ff` to preserve milestone encapsulation and git history.
6. **Final Trunk Promotion:** Only after all planned milestones are merged into `release/rX.Y` and full staging/pre-prod regression passes is `release/rX.Y` merged into `main` and tagged (e.g. `v1.4.0`).
7. **Production Deployment Guardrail:** `web/vercel.json` keeps `git.deploymentEnabled.main = false`. Production releases are executed via the staged manual deployment runbook (`vercel deploy --prod --skip-domain` followed by `vercel promote`).

---

## 2. Milestone Execution Sequencing SOP: "Test-Harness First & Conversion Core"

When planning and executing any multi-item milestone—especially those touching customer conversion, authentication, or multi-step form journeys—teams must strictly follow the **"Test-Harness First & Conversion-Core"** execution order:

```mermaid
flowchart TD
    S1["Phase 1: Test Double Safety Net (TDD First)<br/>• Build zero-cost mock harnesses<br/>• Establish baseline automated test fixtures<br/>• Eliminate regression blindspots"] --> S2["Phase 2: Core Conversion Engine & Emotional Rhythm<br/>• Implement highest-value conversion assets (e.g. PO-01 Synopsis Teaser)<br/>• Calibrate emotional feedback (e.g. UX-08 Stamp)<br/>• Enforce BOUND-01 Lead-Capture Guardrail"]
    S2 --> S3["Phase 3: Conversational Form Ergonomics & Polish<br/>• Layer micro-interactions (e.g. UX-06 auto-grow, UX-07 counter)<br/>• Polish touch targets and pending chips (UX-05, UX-09)<br/>• Sync cross-step intent (UX-04)"]
    S3 --> S4["Phase 4: Release Hardening & Cumulative Verification<br/>• Dedicated milestone verification suite<br/>• Full regression across all prior milestone suites<br/>• Operations lead payload audit & PO sign-off"]
```

### The 4 Execution Phases

#### Phase 1: Test-Harness & Safety Net First (TDD First)
- **Objective:** Never modify sensitive production components (such as `JourneyPassport.tsx` or OTP flows) without an automated test safety net.
- **Rule:** Construct test doubles and deterministic mock fixtures first (e.g. `TD-02`).
- **Cost Invariant:** Guarantees zero live SMS provider charges ($0.00) during CI and automated testing.
- **Outcome:** Rapid, fearless refactoring with instant feedback.

#### Phase 2: Core Conversion Engine & Emotional Rhythm
- **Objective:** Attack the highest-leverage commercial and architectural capability first when team focus is freshest.
- **Rule:** Build conversion assets (such as `PO-01` Journey Synopsis Teaser) as modular, reusable components rather than embedded one-offs.
- **Guardrail:** Strictly maintain **Tiger's BOUND-01 boundary**: tease non-sensitive value (mood archetype, top regions, trip anchors) while strictly gating complete day-by-day itineraries and concierge routing behind verified OTP.
- **Emotional Rhythm:** Align celebratory milestones (such as `UX-08` Stamp) with user effort completion rather than gating them behind identity verification.

#### Phase 3: Conversational Form Ergonomics & Micro-Interactions
- **Objective:** Eliminate UX friction across input moments.
- **Scope:** Auto-growing textareas (`UX-06`), near-limit accessible counters (`UX-07`), interactive pending destination chips (`UX-05`), single-select radio styling (`UX-09`), and cross-step intent sync (`UX-04`).
- **Accessibility Invariant:** Full WAI-ARIA compliance, polite live regions, and 44x44 CSS pixel minimum touch targets.

#### Phase 4: Release Hardening & Cumulative Regression Verification
- **Objective:** Prove zero regression across the entire historical product baseline.
- **Rule:** Author a dedicated verification script (e.g. `verifyRelease14Milestone4.ts`).
- **Standard:** Every previous milestone verification suite must pass 100% green without modification.
- **Ops Alignment:** Operations/Concierge desk lead (Sri) verifies that lead payloads transmitted downstream contain complete intent and comfort metadata.
- **Product Owner Review:** Formal Milestone Completion Report delivered to Vivek for milestone closure and merge approval.

---

## 3. Persona Engagement Matrix

Every milestone plan must explicitly delineate both customer and internal team engagement:

| Discipline | Persona | Mandatory Responsibilities |
| :--- | :--- | :--- |
| **Product Leadership** | `Vivek` | Scope authority, commercial alignment, milestone plan approval, final sign-off. |
| **Technical Architecture** | `Tiger` | Security guardrails, `BOUND-01` enforcement, zero-cost test double audit, architectural review. |
| **System Architecture** | `Archie` | Data contracts, state machine modularity, cross-step intent sync, API stability. |
| **Full-Stack Engineering** | `Arjun` | Core feature implementation, test double engines, automated test authoring. |
| **UX & Visual Design** | `Sophie` | Interaction rhythms, stamp cadence, typography, component aesthetics. |
| **Accessibility & Frontend** | `Rad` | WAI-ARIA compliance, touch ergonomics, polite live regions, reduced motion. |
| **Quality Assurance** | `Keerthi` | Cumulative regression runs, multi-device smoke/regression gates, edge-case testing, CI stability. |
| **Operations & Concierge** | `Sri` | Downstream lead integrity, CRM payload readiness, booking continuity. |

---

## 4. Mandatory Multi-Device Smoke Test & Regression Gate (All Releases & Milestones)

> **Policy Mandate (Added in R1.5.6):** Every release — **including minor, patch, and individual milestone releases (e.g., R1.5.6 - Milestone 1)** — must pass a full **Multi-Device Smoke Test & Regression Suite** across all target device classes **before** milestone merge and **before** production deployment.

### 4.1 Required Device & Viewport Matrix

| Device Class | Viewport | Mandatory Checks |
| :--- | :--- | :--- |
| **Mobile Small** | `375×812` | Zero horizontal overflow (`scrollWidth <= clientWidth`), unclipped header & `44×44px` tap targets, mobile drawer controls, above-the-fold hero CTAs, compact floating audio toggle (`36×36px`), footer clearance (`pb-16`). |
| **Mobile Standard** | `390×844` | All Mobile Small checks + full destination card visibility (image, region, title, 2-line copy, `Discover destination →`) without mid-card scrolling. |
| **Tablet** | `768×1024` | Responsive grid transition, header nav/drawer breakpoint parity, no overlapping floating controls. |
| **Desktop** | `1280×800` & `1440×900` | Unobstructed hero family silhouette (`object-right-bottom`), 3+2 feeling card grid, top nav actions, Concierge Radar & Staff Portal layout integrity. |

### 4.2 Mandatory Gate Checklist (Pre-Merge & Pre-Prod)
1. **Build & Typecheck:** `npm run build` (or `next typegen` + `tsc --noEmit`) passes with zero errors.
2. **Multi-Device Smoke Suite:** Execute automated/browser smoke checks across `375px`, `390px`, `768px`, `1280px`, and `1440px` covering:
   - Homepage (`/`)
   - Journey Passport (`/journey-passport`) & Journey Director (`/journey-director`)
   - Destinations (`/destinations`), Traveller Stories (`/traveller-stories`), About (`/about`), Contact (`/contact`)
   - Staff Portal Login (`/portal/login`) & authenticated Dashboard (`/portal/dashboard`) when portal/auth/shared layout is touched
3. **Full Regression Suite:** Run existing release verification and regression suites across all device breakpoints to ensure zero regressions on prior milestone invariants (`BOUND-01`, Dusk Light / Dark Mode parity, brand asset consistency, and zero prohibited vocabulary).
4. **Sign-Off:** No milestone or minor release may be promoted to `main` or production without documented pass evidence across all device classes.

### 4.3 Pre-Prod-Only Automated QA Accounts (`pkfdunyeaqdvvklutgon`)
To run Pre-Prod smoke, regression, and RBAC checks without manual OTP or credential prompts, use the 3 dedicated **Pre-Prod-only** accounts (never provisioned in Production):
- `qa-desk@searchmyvacation.com` (`QA Desk` — `desk_user`)
- `qa-privilege@searchmyvacation.com` (`QA Privilege` — `privilege_user`)
- `qa-admin@searchmyvacation.com` (`QA Admin` — `administrator`)
