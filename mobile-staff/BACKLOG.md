
## Parked Backlog (Post-Batch 2B)

- **Split `Active` bucket on Trips screen to mirror web Kanban columns 1–4**
  - Currently `mobile-staff/app/(tabs)/trips.tsx` groups all active journeys under a single `Active` chip.
  - Break out into separate buckets matching `getKanbanStage` in `web/app/portal/dashboard/page.tsx`:
    1. `enquiries` — New Enquiries
    2. `planning` — Planning / Quotation Sent
    3. `confirmed` — Confirmed & Booked
    4. `travel` — In Travel / Active
  - Keep `On Hold`, `Complete`, and `Lost/Cancelled` separate, and exclude archived journeys.
