import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { getAdminHeaders, resolveStaffCaller } from "@/lib/portal/trip-helpers";
import { generateBrandedProposalPdf } from "@/lib/itineraries/generateProposalPdf";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      rawText,
      tripId,
      tripCode,
      clientName,
      clientMobile,
      clientType,
      destination,
      duration,
      sourceCity,
      planningDetails,
      category = "Accepted Itinerary",
      attachToTrip = true,
      callerEmail = "",
      callerName = "",
      callerRole = "",
    } = body || {};

    if (!rawText || typeof rawText !== "string" || !rawText.trim()) {
      return NextResponse.json(
        { ok: false, message: "Please paste the Claude Project output before generating the PDF." },
        { status: 400 }
      );
    }

    const { buffer, fileName, unsplashCount, parsed } = await generateBrandedProposalPdf({
      rawText,
      tripCode,
      clientName,
      clientMobile,
      clientType,
      destination,
      duration,
      sourceCity,
      planningDetails,
    });

    let attachedDocument: any = null;

    if (attachToTrip && tripId) {
      const config = getSupabaseAdminConfig();
      if (!config) {
        return NextResponse.json({ ok: false, message: "Database configuration missing." }, { status: 500 });
      }

      const caller = await resolveStaffCaller(request, callerEmail, callerName, callerRole);
      const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
      const storagePath = `${tripId}/${Date.now()}_${safeName}`;

      const uploadRes = await fetch(
        `${config.projectUrl}/storage/v1/object/trip-documents/${storagePath}`,
        {
          method: "POST",
          headers: {
            apikey: config.secretKey,
            Authorization: `Bearer ${config.secretKey}`,
            "Content-Type": "application/pdf",
          },
          body: new Uint8Array(buffer),
          signal: AbortSignal.timeout(15000),
        }
      );

      if (!uploadRes.ok) {
        const errText = await uploadRes.text();
        return NextResponse.json(
          { ok: false, message: `PDF generated, but storage upload failed: ${errText}` },
          { status: 502 }
        );
      }

      const headers = getAdminHeaders(config.secretKey, { Prefer: "return=representation" });
      const insertRes = await fetch(`${config.projectUrl}/rest/v1/workspace_trip_documents`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          trip_id: tripId,
          category,
          file_name: fileName,
          storage_path: storagePath,
          mime_type: "application/pdf",
          file_size: buffer.length,
          uploaded_by: caller.userId,
          uploaded_by_name: caller.displayName,
        }),
        signal: AbortSignal.timeout(5000),
      });

      if (!insertRes.ok) {
        const errText = await insertRes.text();
        return NextResponse.json(
          { ok: false, message: `PDF uploaded, but document metadata save failed: ${errText}` },
          { status: 502 }
        );
      }

      const rows = await insertRes.json();
      attachedDocument = rows?.[0] || null;

      if (category === "Accepted Itinerary") {
        try {
          const tripRes = await fetch(
            `${config.projectUrl}/rest/v1/workspace_trips?id=eq.${encodeURIComponent(tripId)}&select=readiness_checklist`,
            { headers, signal: AbortSignal.timeout(4000) }
          );
          if (tripRes.ok) {
            const [tripRow] = await tripRes.json();
            const nextChecklist = {
              ...(tripRow?.readiness_checklist || {}),
              itinerary_exported: true,
            };
            await fetch(`${config.projectUrl}/rest/v1/workspace_trips?id=eq.${encodeURIComponent(tripId)}`, {
              method: "PATCH",
              headers,
              body: JSON.stringify({ readiness_checklist: nextChecklist, updated_at: new Date().toISOString() }),
              signal: AbortSignal.timeout(4000),
            });
          }
        } catch {
          // Non-blocking readiness flag sync
        }
      }
    }

    return NextResponse.json({
      ok: true,
      fileName,
      fileSize: buffer.length,
      dayCount: parsed.days.length,
      unsplashCount,
      attachedDocument,
      pdfBase64: buffer.toString("base64"),
      message: attachedDocument
        ? `Generated ${fileName} (${unsplashCount} Unsplash visuals) and attached to trip ${parsed.tripCode || ""}!`
        : `Generated ${fileName} (${unsplashCount} Unsplash visuals).`,
    });
  } catch (err: any) {
    console.error("Branded Proposal PDF Generation Error:", err);
    return NextResponse.json(
      { ok: false, message: err?.message || "Failed to generate branded proposal PDF." },
      { status: 500 }
    );
  }
}
