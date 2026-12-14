import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import {
  getAuthenticatedCustomerFromCookies,
  getCustomerWithPreferencesById,
} from "@/lib/customer-auth/supabase-server";
import type { CustomerEnquirySummary } from "@/lib/customer-journeys/types";

export const runtime = "nodejs";

async function signTripDocUrl(
  projectUrl: string,
  secretKey: string,
  storagePath: string
): Promise<string | null> {
  if (!storagePath) return null;
  if (storagePath.startsWith("http://") || storagePath.startsWith("https://")) {
    return storagePath;
  }
  try {
    const res = await fetch(
      `${projectUrl}/storage/v1/object/sign/trip-documents/${storagePath
        .split("/")
        .map(encodeURIComponent)
        .join("/")}`,
      {
        method: "POST",
        headers: {
          apikey: secretKey,
          Authorization: `Bearer ${secretKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ expiresIn: 3600 }),
        signal: AbortSignal.timeout(4000),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { signedURL?: string };
    if (!data.signedURL) return null;
    return data.signedURL.startsWith("http")
      ? data.signedURL
      : `${projectUrl}/storage/v1${data.signedURL}`;
  } catch {
    return null;
  }
}

export async function GET() {
  const session = await getAuthenticatedCustomerFromCookies();
  if (!session) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }

  const profile = await getCustomerWithPreferencesById(session.customerId);
  const config = getSupabaseAdminConfig();
  if (!profile || !config) {
    return NextResponse.json({ ok: true, enquiries: [] });
  }

  const headers = {
    apikey: config.secretKey,
    Authorization: `Bearer ${config.secretKey}`,
    "Content-Type": "application/json",
  };

  const verifiedMobile = profile.account.mobileE164;
  const mobileDigits = verifiedMobile ? verifiedMobile.replace(/\D/g, "").slice(-10) : "";
  const verifiedEmail = profile.account.email;
  const enquiries: CustomerEnquirySummary[] = [];

  try {
    // 1. Match CRM workspace_customers by auth_user_id, verified mobile, or email
    const orFilters: string[] = [`auth_user_id.eq.${encodeURIComponent(session.customerId)}`];
    if (mobileDigits.length >= 7) orFilters.push(`primary_mobile.ilike.*${mobileDigits}`);
    if (verifiedEmail) orFilters.push(`primary_email.ilike.${encodeURIComponent(verifiedEmail)}`);

    const custRes = await fetch(
      `${config.projectUrl}/rest/v1/workspace_customers?or=(${orFilters.join(",")})&select=id,customer_code,primary_name,passport_expiry_date`,
      { method: "GET", headers, signal: AbortSignal.timeout(6000) }
    );

    if (custRes.ok) {
      const custRows = (await custRes.json()) as Array<{
        id: string;
        customer_code: string;
        primary_name?: string;
        passport_expiry_date?: string | null;
      }>;
      const custIds = custRows.map((c) => c.id).filter(Boolean);

      if (custIds.length > 0) {
        const [tripsRes, companionsRes] = await Promise.all([
          fetch(
            `${config.projectUrl}/rest/v1/workspace_trips?customer_id=in.(${custIds.join(
              ","
            )})&select=id,deal_reference_id,destination,trip_scope,deal_stage,travel_year,travel_month,start_date,end_date,nights,travel_party_type,pax_adults,pax_children,quote_price,land_journey_total,flights_train_total,amount_received,balance_due,created_at&order=created_at.desc&limit=25`,
            { method: "GET", headers, signal: AbortSignal.timeout(6000) }
          ),
          fetch(
            `${config.projectUrl}/rest/v1/workspace_client_companions?client_id=in.(${custIds.join(
              ","
            )})&is_active=eq.true&select=full_name,passport_expiry_date`,
            { method: "GET", headers, signal: AbortSignal.timeout(4000) }
          ),
        ]);

        const trips = tripsRes.ok ? ((await tripsRes.json()) as Array<Record<string, unknown>>) : [];
        const companions = companionsRes.ok
          ? ((await companionsRes.json()) as Array<{ full_name: string; passport_expiry_date?: string | null }>)
          : [];

        const tripIds = trips.map((t) => String(t.id));
        let docsByTrip = new Map<string, Array<Record<string, unknown>>>();
        let paymentsByTrip = new Map<string, Array<Record<string, unknown>>>();
        let bookingsByTrip = new Map<string, Array<Record<string, unknown>>>();
        let proposalsByTrip = new Map<string, Record<string, unknown>>();

        if (tripIds.length > 0) {
          const tripList = tripIds.join(",");
          const [docsRes, payRes, bookRes, propRes] = await Promise.all([
            fetch(
              `${config.projectUrl}/rest/v1/workspace_trip_documents?trip_id=in.(${tripList})&category=in.(Accepted%20Itinerary,Confirmed%20Voucher)&select=id,trip_id,category,file_name,storage_path,created_at&order=created_at.desc`,
              { method: "GET", headers, signal: AbortSignal.timeout(6000) }
            ),
            fetch(
              `${config.projectUrl}/rest/v1/workspace_trip_payments?trip_id=in.(${tripList})&select=id,trip_id,tranche_label,amount_inr,payment_date,payment_mode&order=payment_date.asc`,
              { method: "GET", headers, signal: AbortSignal.timeout(5000) }
            ),
            fetch(
              // Strict privacy masking: select ONLY client-safe columns (no internal_vendor_dmc, no net cost)
              `${config.projectUrl}/rest/v1/workspace_trip_bookings?trip_id=in.(${tripList})&booking_status=eq.Confirmed&select=id,trip_id,client_facing_title,booking_status,confirmation_ref,start_date,end_date&order=start_date.asc`,
              { method: "GET", headers, signal: AbortSignal.timeout(5000) }
            ),
            fetch(
              `${config.projectUrl}/rest/v1/proposal_versions?trip_id=in.(${tripList})&select=trip_id,version_number,proposal_json,created_at&order=version_number.desc`,
              { method: "GET", headers, signal: AbortSignal.timeout(5000) }
            ),
          ]);

          if (docsRes.ok) {
            const docs = (await docsRes.json()) as Array<Record<string, unknown>>;
            for (const d of docs) {
              const tid = String(d.trip_id);
              const arr = docsByTrip.get(tid) || [];
              arr.push(d);
              docsByTrip.set(tid, arr);
            }
          }
          if (payRes.ok) {
            const pays = (await payRes.json()) as Array<Record<string, unknown>>;
            for (const p of pays) {
              const tid = String(p.trip_id);
              const arr = paymentsByTrip.get(tid) || [];
              arr.push(p);
              paymentsByTrip.set(tid, arr);
            }
          }
          if (bookRes.ok) {
            const bks = (await bookRes.json()) as Array<Record<string, unknown>>;
            for (const b of bks) {
              const tid = String(b.trip_id);
              const arr = bookingsByTrip.get(tid) || [];
              arr.push(b);
              bookingsByTrip.set(tid, arr);
            }
          }
          if (propRes.ok) {
            const props = (await propRes.json()) as Array<Record<string, unknown>>;
            for (const pr of props) {
              const tid = String(pr.trip_id);
              if (!proposalsByTrip.has(tid)) {
                proposalsByTrip.set(tid, pr);
              }
            }
          }
        }

        for (const t of trips) {
          const tid = String(t.id);
          const tripDocs = docsByTrip.get(tid) || [];
          const brandedPdfs: NonNullable<CustomerEnquirySummary["brandedPdfs"]> = [];
          const vouchers: NonNullable<CustomerEnquirySummary["vouchers"]> = [];

          for (const d of tripDocs) {
            const url = await signTripDocUrl(config.projectUrl, config.secretKey, String(d.storage_path || ""));
            if (!url) continue;
            if (d.category === "Accepted Itinerary") {
              brandedPdfs.push({
                id: String(d.id),
                fileName: String(d.file_name || "SMV-Branded-Itinerary.pdf"),
                downloadUrl: url,
                uploadedAt: String(d.created_at || new Date().toISOString()),
              });
            } else if (d.category === "Confirmed Voucher") {
              vouchers.push({
                id: String(d.id),
                title: String(d.file_name || "Confirmed Voucher"),
                status: "Confirmed",
                downloadUrl: url,
              });
            }
          }

          for (const b of bookingsByTrip.get(tid) || []) {
            vouchers.push({
              id: String(b.id),
              title: String(b.client_facing_title || "Confirmed Arrangement"),
              status: String(b.booking_status || "Confirmed"),
              confirmationRef: typeof b.confirmation_ref === "string" ? b.confirmation_ref : null,
              startDate: typeof b.start_date === "string" ? b.start_date : null,
              endDate: typeof b.end_date === "string" ? b.end_date : null,
            });
          }

          const totalQuote = Number(t.quote_price ?? 0);
          const amountPaid = Number(t.amount_received ?? 0);
          const balanceDue = Math.max(0, Number(t.balance_due ?? totalQuote - amountPaid));
          const tranches = (paymentsByTrip.get(tid) || []).map((p) => ({
            label: String(p.tranche_label || "Payment"),
            amount: Number(p.amount_inr ?? 0),
            paidAt: String(p.payment_date || ""),
            mode: typeof p.payment_mode === "string" ? p.payment_mode : undefined,
          }));

          // International < 6 months passport validity check (R162-04)
          const passportAlerts: NonNullable<CustomerEnquirySummary["passportAlerts"]> = [];
          if (t.trip_scope === "International") {
            const refDateMs = t.start_date ? Date.parse(String(t.start_date)) : Date.now();
            const checkList = [
              ...custRows.map((c) => ({ full_name: c.primary_name || "Primary Traveller", passport_expiry_date: c.passport_expiry_date })),
              ...companions,
            ];
            for (const person of checkList) {
              if (!person.passport_expiry_date) continue;
              const expMs = Date.parse(person.passport_expiry_date);
              if (!Number.isFinite(expMs)) continue;
              const monthsRemaining = Math.floor((expMs - refDateMs) / (30.4375 * 86_400_000));
              if (monthsRemaining < 6) {
                passportAlerts.push({
                  memberName: person.full_name,
                  expiryDate: person.passport_expiry_date,
                  monthsRemaining: Math.max(0, monthsRemaining),
                });
              }
            }
          }

          // Interactive itinerary from proposal_json (ACCT-05, strictly Two-Bucket)
          let interactiveItinerary: CustomerEnquirySummary["interactiveItinerary"] | undefined;
          const latestProp = proposalsByTrip.get(tid);
          if (latestProp?.proposal_json && typeof latestProp.proposal_json === "object") {
            const pj = latestProp.proposal_json as Record<string, unknown>;
            const rawDays = Array.isArray(pj.days) ? (pj.days as Array<Record<string, unknown>>) : [];
            if (rawDays.length > 0 || typeof pj.summary === "string") {
              interactiveItinerary = {
                summary: typeof pj.summary === "string" ? pj.summary : `Curated ${String(t.destination || "")} Journey`,
                twoBucketCost: {
                  allInLandTotal:
                    Number(t.land_journey_total ?? 0) > 0
                      ? Number(t.land_journey_total)
                      : totalQuote > 0
                        ? totalQuote
                        : null,
                  indicativeFlightsLabel:
                    Number(t.flights_train_total ?? 0) > 0
                      ? `₹${Number(t.flights_train_total).toLocaleString("en-IN")} (booked at actuals)`
                      : "Booked at actuals (indicative fare band shared on quotation)",
                  inclusions: Array.isArray(pj.inclusions) ? pj.exclusions ? pj.inclusions.map(String) : pj.inclusions.map(String) : ["Curated stays & meal plan", "Dedicated private vehicle & transfers", "24×7 ground concierge"],
                  exclusions: Array.isArray(pj.exclusions) ? pj.exclusions.map(String) : ["Flights / Rail (at actuals)", "Personal expenses & tips"],
                  outOfPocketBuffer: typeof pj.outOfPocketBuffer === "string" ? pj.outOfPocketBuffer : undefined,
                },
                days: rawDays.map((d, idx) => ({
                  dayNumber: Number(d.dayNumber ?? d.day ?? idx + 1),
                  title: String(d.title || `Day ${idx + 1}`),
                  highlights: Array.isArray(d.highlights)
                    ? d.highlights.map(String)
                    : typeof d.description === "string"
                      ? [d.description]
                      : [],
                  stayTier: typeof d.stayTier === "string" ? d.stayTier : undefined,
                  pacing: typeof d.pacing === "string" ? d.pacing : undefined,
                })),
              };
            }
          }

          enquiries.push({
            id: tid,
            source: "trip",
            referenceId: String(t.deal_reference_id || ""),
            destination: String(t.destination || "Custom Journey"),
            stage: String(t.deal_stage || "Enquiry"),
            nights: t.nights ? Number(t.nights) : undefined,
            travelMonth: t.travel_month ? `${String(t.travel_month)} ${String(t.travel_year || "")}`.trim() : t.start_date ? String(t.start_date).slice(0, 7) : undefined,
            partySummary: `${t.travel_party_type || "Family"} (${Number(t.pax_adults ?? 2)}A${
              Number(t.pax_children ?? 0) > 0 ? `, ${Number(t.pax_children)}C` : ""
            })`,
            createdAt: String(t.created_at || new Date().toISOString()),
            paymentSummary:
              totalQuote > 0 || amountPaid > 0
                ? { totalQuote, amountPaid, balanceDue, tranches }
                : undefined,
            brandedPdfs: brandedPdfs.length > 0 ? brandedPdfs : undefined,
            vouchers: vouchers.length > 0 ? vouchers : undefined,
            passportAlerts: passportAlerts.length > 0 ? passportAlerts : undefined,
            interactiveItinerary,
          });
        }
      }
    }
  } catch {
    // Non-blocking fallback
  }

  return NextResponse.json({ ok: true, enquiries });
}
