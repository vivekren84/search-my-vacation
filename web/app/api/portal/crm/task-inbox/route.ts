import { isRaahiCrmEnabled } from "@/config/raahi.config";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { getIstDateIso } from "@/lib/portal/placard-reminders";
import { isQuote45DayAlertDue } from "@/lib/portal/quote-alerts";
import { DIRECT_FINANCIAL_ROLES, FINANCIAL_VIEW_ROLES, getAdminHeaders, logTripEvent, noStoreJson, resolveStaffCaller } from "@/lib/portal/trip-helpers";

export const runtime = "nodejs";

export type TaskBucket = "overdue" | "today" | "next_7_days" | "upcoming";
export type TaskCategory = "expiring_quote" | "follow_up" | "client_balance" | "vendor_payout" | "retargeting";

export interface UnifiedTaskItem {
  id: string;
  category: TaskCategory;
  title: string;
  subtitle: string;
  tripId: string | null;
  dealReferenceId: string | null;
  customerName: string;
  dueDate: string;
  bucket: TaskBucket;
  ownerUserId: string | null;
}

function classifyBucket(dueIso: string, todayIso: string, plus7Iso: string): TaskBucket {
  const d = dueIso.slice(0, 10);
  if (d < todayIso) return "overdue";
  if (d === todayIso) return "today";
  if (d <= plus7Iso) return "next_7_days";
  return "upcoming";
}

export async function GET(request: Request) {
  const caller = await resolveStaffCaller(request);
  if (!caller.email) {
    return noStoreJson({ ok: false, message: "Unauthorized" }, { status: 401 });
  }

  const config = getSupabaseAdminConfig();
  if (!config) {
    return noStoreJson({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const { searchParams } = new URL(request.url);
  const canViewTeam = DIRECT_FINANCIAL_ROLES.has(caller.role);
  const canViewFinancialTasks = FINANCIAL_VIEW_ROLES.has(caller.role);
  const scope = canViewTeam && searchParams.get("scope") === "team" ? "team" : "mine";
  const headers = getAdminHeaders(config.secretKey);

  const now = new Date();
  const todayIso = now.toISOString().slice(0, 10);
  const plus7Iso = new Date(now.getTime() + 7 * 86_400_000).toISOString().slice(0, 10);
  const plus2Iso = new Date(now.getTime() + 2 * 86_400_000).toISOString().slice(0, 10);
  const plus30Iso = new Date(now.getTime() + 30 * 86_400_000).toISOString().slice(0, 10);

  const isSuperAdmin = caller.role === "super_admin";

  const [tripsRes, payoutsRes, annualRes, callbacksRes, deletionsRes, idChangeRes, tripEventsRes] = await Promise.all([
    fetch(
      `${config.projectUrl}/rest/v1/workspace_trips?deal_stage=in.(Enquiry,In%20Progress,Proposal%20Sent,Booked/Won,In%20Travel,On%20Hold)&select=id,deal_reference_id,destination,trip_type,deal_stage,trip_status,is_archived,lead_owner_id,start_date,end_date,travel_month,travel_year,booking_probability,quote_45d_alert_done_at,quote_expiry_date,quote_status,balance_due,visa_status,visa_appointment_date,visa_reminder_enabled,updated_at,workspace_customers(primary_name)&order=updated_at.asc&limit=300`,
      { method: "GET", headers, signal: AbortSignal.timeout(6000) }
    ),
    canViewFinancialTasks
      ? fetch(
          `${config.projectUrl}/rest/v1/workspace_vendor_payouts?payout_status=neq.Paid&select=id,trip_id,tranche_label,amount_inr,due_date,payout_status,workspace_trips(deal_reference_id,destination,lead_owner_id,workspace_customers(primary_name))&order=due_date.asc&limit=100`,
          { method: "GET", headers, signal: AbortSignal.timeout(5000) }
        )
      : Promise.resolve(null),
    fetch(
      `${config.projectUrl}/rest/v1/raahi_annual_plans?select=id,customer_id,breaks,customer_accounts(full_name)&limit=150`,
      { method: "GET", headers, signal: AbortSignal.timeout(5000) }
    ),
    fetch(
      `${config.projectUrl}/rest/v1/inbound_enquiries?source=eq.callback_request&status=eq.Unassigned&select=id,traveller_name,mobile_e164,destination_summary,created_at,payload&order=created_at.desc&limit=50`,
      { method: "GET", headers, signal: AbortSignal.timeout(5000) }
    ),
    isSuperAdmin
      ? fetch(
          `${config.projectUrl}/rest/v1/customer_accounts?account_deletion_status=eq.pending&select=id,full_name,email,account_deletion_requested_at&order=account_deletion_requested_at.desc&limit=50`,
          { method: "GET", headers, signal: AbortSignal.timeout(5000) }
        )
      : Promise.resolve(null),
    canViewTeam
      ? fetch(
          `${config.projectUrl}/rest/v1/customer_identifier_change_requests?status=eq.pending&select=id,field_type,current_value,requested_value,created_at,customer_accounts(full_name)&order=created_at.desc&limit=50`,
          { method: "GET", headers, signal: AbortSignal.timeout(5000) }
        )
      : Promise.resolve(null),
    fetch(
      `${config.projectUrl}/rest/v1/workspace_trip_events?event_type=in.(TASK_COMPLETED,TASK_SNOOZED,client_intl_document_uploaded,trip_cancellation_credit_note_due,POST_TRIP_LOW_RATING_RECOVERY)&select=id,trip_id,event_type,created_at,new_state,comment&order=created_at.desc&limit=500`,
      { method: "GET", headers, signal: AbortSignal.timeout(5000) }
    ),
  ]);

  const trips = tripsRes.ok ? ((await tripsRes.json()) as Array<Record<string, unknown>>) : [];
  const payouts = payoutsRes && payoutsRes.ok ? ((await payoutsRes.json()) as Array<Record<string, unknown>>) : [];
  const annuals = annualRes.ok ? ((await annualRes.json()) as Array<Record<string, unknown>>) : [];
  const callbacks = callbacksRes.ok ? ((await callbacksRes.json()) as Array<Record<string, unknown>>) : [];
  const deletions = deletionsRes && deletionsRes.ok ? ((await deletionsRes.json()) as Array<Record<string, unknown>>) : [];
  const idChanges = idChangeRes && idChangeRes.ok ? ((await idChangeRes.json()) as Array<Record<string, unknown>>) : [];
  const tripEvents = tripEventsRes.ok ? ((await tripEventsRes.json()) as Array<Record<string, unknown>>) : [];

  const suppressedTaskIds = new Set<string>();
  const suppressedTripTitles = new Set<string>();
  for (const ev of tripEvents) {
    const evType = String(ev.event_type || "");
    const state = (ev.new_state as { task_id?: string; task_title?: string; snooze_until?: string; snooze_days?: number } | null) || null;
    const evTripId = typeof ev.trip_id === "string" ? ev.trip_id : null;
    let isSuppressed = evType === "TASK_COMPLETED";
    if (!isSuppressed && evType === "TASK_SNOOZED") {
      const snoozeDays = Number(state?.snooze_days ?? 3) || 3;
      const createdAtMs = typeof ev.created_at === "string" ? Date.parse(ev.created_at) : now.getTime();
      const fallbackUntil = new Date(createdAtMs + snoozeDays * 86_400_000).toISOString().slice(0, 10);
      const snoozeUntil = typeof state?.snooze_until === "string" ? state.snooze_until.slice(0, 10) : fallbackUntil;
      isSuppressed = todayIso < snoozeUntil;
    }
    if (!isSuppressed) continue;
    if (state?.task_id) suppressedTaskIds.add(String(state.task_id));
    if (evTripId && state?.task_title) suppressedTripTitles.add(`${evTripId}::${String(state.task_title)}`);
  }

  const tasks: UnifiedTaskItem[] = [];

  // Surface MH-03 Intl Document Upload alerts & MH-04 Cancellation Credit Note tasks
  const tripById = new Map<string, Record<string, unknown>>();
  for (const t of trips) tripById.set(String(t.id), t);

  for (const ev of tripEvents) {
    const evType = String(ev.event_type || "");
    if (
      evType !== "client_intl_document_uploaded" &&
      evType !== "trip_cancellation_credit_note_due" &&
      evType !== "POST_TRIP_LOW_RATING_RECOVERY"
    )
      continue;
    if ((evType === "trip_cancellation_credit_note_due" || evType === "POST_TRIP_LOW_RATING_RECOVERY") && !canViewTeam)
      continue;
    const evTripId = typeof ev.trip_id === "string" ? ev.trip_id : null;
    const matchedTrip = evTripId ? tripById.get(evTripId) : null;
    const ownerId = typeof matchedTrip?.lead_owner_id === "string" ? matchedTrip.lead_owner_id : null;
    if (scope === "mine" && caller.userId && ownerId && ownerId !== caller.userId) continue;

    const dealRef = String(matchedTrip?.deal_reference_id || "Trip");
    const cust = (matchedTrip?.workspace_customers as { primary_name?: string } | null) || null;
    const dueIso = typeof ev.created_at === "string" ? ev.created_at.slice(0, 10) : todayIso;
    const isCancel = evType === "trip_cancellation_credit_note_due";
    const isRecovery = evType === "POST_TRIP_LOW_RATING_RECOVERY";
    tasks.push({
      id: `r172-ev-${String(ev.id)}`,
      category: isCancel ? "client_balance" : "follow_up",
      title: isCancel
        ? `Finance Credit Note Due: ${dealRef}`
        : isRecovery
          ? `Private Service Recovery: ${dealRef}`
          : `Intl Document Uploaded: ${dealRef}`,
      subtitle: String(
        ev.comment ||
          (isCancel
            ? "Issue Zoho Credit Note"
            : isRecovery
              ? "Low post-trip rating — follow up privately"
              : "Client uploaded Passport/PAN")
      ),
      tripId: evTripId,
      dealReferenceId: dealRef,
      customerName: cust?.primary_name || "Traveller",
      dueDate: dueIso,
      bucket: classifyBucket(dueIso, todayIso, plus7Iso),
      ownerUserId: ownerId,
    });
  }

  for (const t of trips) {
    const ownerId = typeof t.lead_owner_id === "string" ? t.lead_owner_id : null;
    if (scope === "mine" && caller.userId && ownerId && ownerId !== caller.userId) continue;

    const cust = t.workspace_customers as { primary_name?: string } | null;
    const customerName = cust?.primary_name || "Traveller";
    const tripId = String(t.id);
    const dealRef = String(t.deal_reference_id || "");
    const dest = String(t.destination || "Trip");

    // 1. 48-hour expiring quotes
    const expiry = typeof t.quote_expiry_date === "string" ? t.quote_expiry_date : null;
    if (expiry && expiry <= plus2Iso && t.quote_status !== "Accepted" && t.deal_stage !== "Booked/Won") {
      tasks.push({
        id: `exp-${tripId}`,
        category: "expiring_quote",
        title: `Quote Expiring: ${dealRef} (${dest})`,
        subtitle: `${customerName} • Expires ${expiry}`,
        tripId,
        dealReferenceId: dealRef,
        customerName,
        dueDate: expiry,
        bucket: classifyBucket(expiry, todayIso, plus7Iso),
        ownerUserId: ownerId,
      });
    }

    // 1b. 45-Day Quote Follow-Up (Curation & Quotes within 45 days of start_date or tentative month)
    const due45 = isQuote45DayAlertDue(
      {
        deal_stage: typeof t.deal_stage === "string" ? t.deal_stage : null,
        trip_status: typeof t.trip_status === "string" ? t.trip_status : null,
        is_archived: Boolean(t.is_archived),
        start_date: typeof t.start_date === "string" ? t.start_date : null,
        travel_month: typeof t.travel_month === "string" ? t.travel_month : null,
        travel_year: typeof t.travel_year === "number" ? t.travel_year : null,
        quote_45d_alert_done_at: typeof t.quote_45d_alert_done_at === "string" ? t.quote_45d_alert_done_at : null,
      },
      getIstDateIso()
    );
    if (due45.due && due45.targetDateIso) {
      tasks.push({
        id: `q45-${tripId}`,
        category: "follow_up",
        title: `45d Quote Check (${Number(t.booking_probability ?? 0)}%): ${dealRef} (${dest})`,
        subtitle: `${customerName} • ${due45.isTentativeMonth ? `Tentative ${String(t.travel_month || "")} (${due45.targetDateIso})` : `Starts ${due45.targetDateIso}`}`,
        tripId,
        dealReferenceId: dealRef,
        customerName,
        dueDate: due45.targetDateIso,
        bucket: classifyBucket(due45.targetDateIso, todayIso, plus7Iso),
        ownerUserId: ownerId,
      });
    }

    // 2. Client balance due ahead of departure
    const bal = Number(t.balance_due ?? 0);
    const startDate = typeof t.start_date === "string" ? t.start_date : null;
    if (bal > 0 && (t.deal_stage === "Booked/Won" || t.deal_stage === "In Travel") && (!startDate || startDate <= plus30Iso)) {
      const due = startDate || todayIso;
      tasks.push({
        id: `bal-${tripId}`,
        category: "client_balance",
        title: `Collect Balance ₹${bal.toLocaleString("en-IN")}: ${dealRef}`,
        subtitle: `${customerName} • ${dest}${startDate ? ` (Departs ${startDate})` : ""}`,
        tripId,
        dealReferenceId: dealRef,
        customerName,
        dueDate: due,
        bucket: classifyBucket(due, todayIso, plus7Iso),
        ownerUserId: ownerId,
      });
    }

    // 3b. MH-01 International-only Visa appointment reminders (never fires on Domestic trips)
    if (
      String(t.trip_type || "").toLowerCase() === "international" &&
      Boolean(t.visa_reminder_enabled) &&
      typeof t.visa_appointment_date === "string" &&
      t.visa_status !== "Approved"
    ) {
      const apptIso = t.visa_appointment_date.slice(0, 10);
      if (apptIso <= plus30Iso) {
        tasks.push({
          id: `visa-${tripId}`,
          category: "follow_up",
          title: `Intl Visa (${String(t.visa_status || "Pending")}): ${dealRef}`,
          subtitle: `${customerName} • ${dest} • Appointment ${apptIso}`,
          tripId,
          dealReferenceId: dealRef,
          customerName,
          dueDate: apptIso,
          bucket: classifyBucket(apptIso, todayIso, plus7Iso),
          ownerUserId: ownerId,
        });
      }
    }

    // 3. Stale enquiry / active quote follow-up (updated > 3 days ago)
    if (t.deal_stage === "Enquiry" || t.deal_stage === "In Progress" || t.deal_stage === "Proposal Sent") {
      const updatedIso = typeof t.updated_at === "string" ? t.updated_at.slice(0, 10) : todayIso;
      const ageDays = Math.floor((now.getTime() - Date.parse(updatedIso)) / 86_400_000);
      if (ageDays >= 3) {
        tasks.push({
          id: `fu-${tripId}`,
          category: "follow_up",
          title: `Follow Up (${t.deal_stage}): ${dealRef}`,
          subtitle: `${customerName} • ${dest} • Last touch ${ageDays}d ago`,
          tripId,
          dealReferenceId: dealRef,
          customerName,
          dueDate: todayIso,
          bucket: "today",
          ownerUserId: ownerId,
        });
      }
    }
  }

  // 4. Vendor Payout Due Alerts (read-only display for FINANCIAL_VIEW_ROLES; execution gated on payouts route)
  if (canViewFinancialTasks) {
    for (const p of payouts) {
      const trip = p.workspace_trips as {
        deal_reference_id?: string;
        destination?: string;
        lead_owner_id?: string | null;
        workspace_customers?: { primary_name?: string } | null;
      } | null;
      const ownerId = trip?.lead_owner_id ?? null;
      if (scope === "mine" && caller.userId && ownerId && ownerId !== caller.userId) continue;

      const due = String(p.due_date || todayIso);
      tasks.push({
        id: `pay-${String(p.id)}`,
        category: "vendor_payout",
        title: `Vendor Payout ₹${Number(p.amount_inr ?? 0).toLocaleString("en-IN")}: ${String(p.tranche_label || "Tranche")}`,
        subtitle: `${trip?.deal_reference_id || ""} • ${trip?.destination || ""} • Due ${due}`,
        tripId: typeof p.trip_id === "string" ? p.trip_id : null,
        dealReferenceId: trip?.deal_reference_id ?? null,
        customerName: trip?.workspace_customers?.primary_name || "Vendor Settlement",
        dueDate: due,
        bucket: classifyBucket(due, todayIso, plus7Iso),
        ownerUserId: ownerId,
      });
    }
  }

  // 5. 60-90 day Raahi / Annual Planner Retargeting Nudges (suppressed when Raahi CRM flag is off)
  if (isRaahiCrmEnabled()) {
    const m60 = new Date(now.getTime() + 60 * 86_400_000).toLocaleString("en-US", { month: "long" }).toLowerCase();
    const m90 = new Date(now.getTime() + 90 * 86_400_000).toLocaleString("en-US", { month: "long" }).toLowerCase();
    for (const ap of annuals) {
      const acct = ap.customer_accounts as { full_name?: string } | null;
      const breaks = (ap.breaks as Array<{ month?: string; label?: string; destination?: string }>) || [];
      for (const br of breaks) {
        const m = (br.month || "").trim();
        if (!m) continue;
        const ml = m.toLowerCase();
        if (m60.startsWith(ml.slice(0, 3)) || m90.startsWith(ml.slice(0, 3))) {
          tasks.push({
            id: `ret-${String(ap.id)}-${m}`,
            category: "retargeting",
            title: `60-90d Retarget (${m}): ${acct?.full_name || "Traveller"}`,
            subtitle: `Annual Planner: ${br.destination || br.label || m}`,
            tripId: null,
            dealReferenceId: null,
            customerName: acct?.full_name || "Traveller",
            dueDate: todayIso,
            bucket: "next_7_days",
            ownerUserId: null,
          });
        }
      }
    }
  }

  for (const cb of callbacks) {
    const cbDate = typeof cb.created_at === "string" ? cb.created_at.slice(0, 10) : todayIso;
    const cbName = String(cb.traveller_name || "Visitor");
    const cbPhone = String(cb.mobile_e164 || "—");
    const cbPayload = (cb.payload as { preferredDate?: string; preferredTime?: string; message?: string } | null) || null;
    tasks.push({
      id: `cb-${String(cb.id)}`,
      category: "follow_up",
      title: `Callback Request: ${cbName} (${cbPhone})`,
      subtitle: `${cbPayload?.preferredDate ? `Preferred ${cbPayload.preferredDate}` : "Immediate callback"}${cbPayload?.preferredTime ? ` • ${cbPayload.preferredTime}` : ""}${cbPayload?.message ? ` — ${cbPayload.message}` : ""}`,
      tripId: null,
      dealReferenceId: null,
      customerName: cbName,
      dueDate: cbDate,
      bucket: cbDate < todayIso ? "overdue" : "today",
      ownerUserId: null,
    });
  }

  for (const del of deletions) {
    const reqDate =
      typeof del.account_deletion_requested_at === "string"
        ? del.account_deletion_requested_at.slice(0, 10)
        : todayIso;
    const delName = String(del.full_name || "Client");
    tasks.push({
      id: `del-${String(del.id)}`,
      category: "follow_up",
      title: `Account Closure Review (Super Admin): ${delName}`,
      subtitle: `${String(del.email || "")} • Requested ${reqDate} (7-business-day SLA)`,
      tripId: null,
      dealReferenceId: null,
      customerName: delName,
      dueDate: reqDate,
      bucket: reqDate < todayIso ? "overdue" : "today",
      ownerUserId: null,
    });
  }

  for (const ch of idChanges) {
    const reqDate = typeof ch.created_at === "string" ? ch.created_at.slice(0, 10) : todayIso;
    const acct = ch.customer_accounts as { full_name?: string } | null;
    const cName = acct?.full_name || "Client";
    const fieldLabel = String(ch.field_type || "identifier").toUpperCase();
    tasks.push({
      id: `idchg-${String(ch.id)}`,
      category: "follow_up",
      title: `Profile ${fieldLabel} Change Request: ${cName}`,
      subtitle: `${String(ch.current_value || "—")} → ${String(ch.requested_value || "—")}`,
      tripId: null,
      dealReferenceId: null,
      customerName: cName,
      dueDate: reqDate,
      bucket: reqDate < todayIso ? "overdue" : "today",
      ownerUserId: null,
    });
  }

  const activeTasks = tasks.filter(
    (t) =>
      !suppressedTaskIds.has(t.id) &&
      !(t.tripId && suppressedTripTitles.has(`${t.tripId}::${t.title}`))
  );

  const order: Record<TaskBucket, number> = { overdue: 0, today: 1, next_7_days: 2, upcoming: 3 };
  activeTasks.sort((a, b) => order[a.bucket] - order[b.bucket] || a.dueDate.localeCompare(b.dueDate));

  return noStoreJson({
    ok: true,
    canViewTeam,
    tasks: activeTasks,
    counts: {
      total: activeTasks.length,
      overdue: activeTasks.filter((t) => t.bucket === "overdue").length,
      today: activeTasks.filter((t) => t.bucket === "today").length,
      next7Days: activeTasks.filter((t) => t.bucket === "next_7_days").length,
    },
  });
}

export async function POST(request: Request) {
  const caller = await resolveStaffCaller(request);
  if (!caller.email) {
    return noStoreJson({ ok: false, message: "Unauthorized" }, { status: 401 });
  }

  const config = getSupabaseAdminConfig();
  if (!config) {
    return noStoreJson({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const body = (await request.json().catch(() => ({}))) as {
    action?: "done" | "snooze" | "note" | "approve" | "reject";
    taskId?: string;
    tripId?: string | null;
    taskTitle?: string;
    note?: string;
    snoozeDays?: number;
  };

  if (!body.action) {
    return noStoreJson({ ok: false, message: "action is required" }, { status: 400 });
  }

  const headers = getAdminHeaders(config.secretKey);
  const taskId = typeof body.taskId === "string" ? body.taskId.trim() : "";

  if (body.action === "done" && taskId.startsWith("cb-")) {
    const cbId = taskId.slice(3);
    const res = await fetch(
      `${config.projectUrl}/rest/v1/inbound_enquiries?id=eq.${encodeURIComponent(cbId)}`,
      {
        method: "PATCH",
        headers,
        body: JSON.stringify({ status: "Claimed" }),
        signal: AbortSignal.timeout(5000),
      }
    );
    if (!res.ok) {
      return noStoreJson({ ok: false, message: "Failed to mark callback task completed" }, { status: 500 });
    }
  } else if ((body.action === "approve" || body.action === "reject" || body.action === "done") && taskId.startsWith("idchg-")) {
    if (!DIRECT_FINANCIAL_ROLES.has(caller.role)) {
      return noStoreJson(
        { ok: false, message: "Only Privilege User, Administrator, or Super Admin can action identifier change requests" },
        { status: 403 }
      );
    }
    const chgId = taskId.slice(6);
    const lookupRes = await fetch(
      `${config.projectUrl}/rest/v1/customer_identifier_change_requests?id=eq.${encodeURIComponent(chgId)}&select=id,customer_id,field_type,current_value,requested_value,status&limit=1`,
      { method: "GET", headers, signal: AbortSignal.timeout(5000) }
    );
    const rows = lookupRes.ok
      ? ((await lookupRes.json().catch(() => [])) as Array<{
          id: string;
          customer_id: string;
          field_type: string;
          current_value: string | null;
          requested_value: string;
          status: string;
        }>)
      : [];
    const reqRow = rows[0];
    if (!reqRow) {
      return noStoreJson({ ok: false, message: "Change request not found" }, { status: 404 });
    }
    if (reqRow.status === "pending") {
      const isApprove = body.action === "approve" || body.action === "done";
      if (isApprove) {
        const nextVal = String(reqRow.requested_value || "").trim();
        const currentVal = String(reqRow.current_value || "").trim();
        const fieldType = reqRow.field_type === "email" ? "email" : "mobile";

        if (nextVal && (!currentVal || nextVal.toLowerCase() !== currentVal.toLowerCase())) {
          const acctPatch =
            fieldType === "email" ? { email: nextVal.toLowerCase() } : { mobile_e164: nextVal };
          const acctRes = await fetch(
            `${config.projectUrl}/rest/v1/customer_accounts?id=eq.${encodeURIComponent(reqRow.customer_id)}`,
            {
              method: "PATCH",
              headers,
              body: JSON.stringify(acctPatch),
              signal: AbortSignal.timeout(5000),
            }
          );
          if (!acctRes.ok) {
            return noStoreJson({ ok: false, message: "Failed to update customer account" }, { status: 500 });
          }

          if (currentVal) {
            const custFilter =
              fieldType === "email"
                ? `email=eq.${encodeURIComponent(currentVal.toLowerCase())}`
                : `mobile_e164=eq.${encodeURIComponent(currentVal)}`;
            const custPatch =
              fieldType === "email" ? { email: nextVal.toLowerCase() } : { mobile_e164: nextVal };
            await fetch(`${config.projectUrl}/rest/v1/workspace_customers?${custFilter}`, {
              method: "PATCH",
              headers,
              body: JSON.stringify(custPatch),
              signal: AbortSignal.timeout(5000),
            }).catch(() => {});
          }
        }
      }

      const nextStatus = isApprove ? "completed" : "rejected";
      const doneRes = await fetch(
        `${config.projectUrl}/rest/v1/customer_identifier_change_requests?id=eq.${encodeURIComponent(chgId)}`,
        {
          method: "PATCH",
          headers,
          body: JSON.stringify({ status: nextStatus }),
          signal: AbortSignal.timeout(5000),
        }
      );
      if (!doneRes.ok) {
        return noStoreJson({ ok: false, message: `Failed to mark change request ${nextStatus}` }, { status: 500 });
      }
    }
  } else if ((body.action === "approve" || body.action === "reject" || body.action === "done") && taskId.startsWith("del-")) {
    if (caller.role !== "super_admin") {
      return noStoreJson(
        { ok: false, message: "Only super_admin can approve or reject account closure requests" },
        { status: 403 }
      );
    }
    const custId = taskId.slice(4);
    const nextDelStatus = body.action === "reject" ? "revoked" : "completed";
    const delRes = await fetch(
      `${config.projectUrl}/rest/v1/customer_accounts?id=eq.${encodeURIComponent(custId)}`,
      {
        method: "PATCH",
        headers,
        body: JSON.stringify({ account_deletion_status: nextDelStatus }),
        signal: AbortSignal.timeout(5000),
      }
    );
    if (!delRes.ok) {
      return noStoreJson({ ok: false, message: "Failed to update account closure request" }, { status: 500 });
    }
  }

  if (body.tripId) {
    const snoozeDays = body.snoozeDays || 3;
    const snoozeUntil =
      body.action === "snooze"
        ? new Date(Date.now() + snoozeDays * 86_400_000).toISOString().slice(0, 10)
        : null;
    const eventType =
      body.action === "done"
        ? "TASK_COMPLETED"
        : body.action === "snooze"
          ? "TASK_SNOOZED"
          : "TASK_NOTE_LOGGED";
    const notes =
      body.action === "done"
        ? `Marked task completed: ${body.taskTitle || "Follow-up"}`
        : body.action === "snooze"
          ? `Snoozed task (${snoozeDays}d): ${body.taskTitle || "Follow-up"}`
          : body.note || `Logged note on ${body.taskTitle || "task"}`;

    await logTripEvent({
      projectUrl: config.projectUrl,
      secretKey: config.secretKey,
      tripId: body.tripId,
      eventType,
      actorId: caller.userId,
      actorName: caller.displayName || caller.email,
      comment: notes,
      newState: {
        action: body.action,
        task_id: taskId || null,
        task_title: body.taskTitle || null,
        snooze_days: body.action === "snooze" ? snoozeDays : null,
        snooze_until: snoozeUntil,
      },
    });
  }

  return noStoreJson({ ok: true });
}
