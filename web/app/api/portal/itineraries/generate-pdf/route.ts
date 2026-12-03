import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { getAdminHeaders, resolveStaffCaller } from "@/lib/portal/trip-helpers";
import { generateBrandedProposalPdf, parseClaudeItineraryText } from "@/lib/itineraries/generateProposalPdf";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const {
      rawText,
      pdfBase64: incomingPdfBase64,
      pdfFileName: incomingPdfFileName,
      uploadedStoragePath,
      uploadedFileSize,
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

    const hasUploadedStorage =
      typeof uploadedStoragePath === "string" && uploadedStoragePath.trim().length > 0;
    const hasIncomingPdf =
      typeof incomingPdfBase64 === "string" && incomingPdfBase64.trim().length > 100;

    if (!hasUploadedStorage && !hasIncomingPdf && (!rawText || typeof rawText !== "string" || !rawText.trim())) {
      return NextResponse.json(
        { ok: false, message: "Please paste the Claude Project output before generating the PDF." },
        { status: 400 }
      );
    }

    let buffer: Buffer = Buffer.alloc(0);
    let fileName: string;
    let unsplashCount = 0;
    const safeRawText = typeof rawText === "string" && rawText.trim() ? rawText : `${destination || "Bespoke"} ${duration || ""}`.trim();
    const parsed = parseClaudeItineraryText({
      rawText: safeRawText,
      tripCode,
      clientName,
      clientMobile,
      clientType,
      destination,
      duration,
      sourceCity,
      planningDetails,
    });

    if (hasUploadedStorage) {
      const safeCode = (parsed.tripCode || "SMV").replace(/[^a-zA-Z0-9_-]/g, "");
      const safeClient = (parsed.clientName || "Proposal").replace(/[^a-zA-Z0-9_-]+/g, "_");
      const rawName =
        typeof incomingPdfFileName === "string" && incomingPdfFileName.trim()
          ? incomingPdfFileName.trim().replace(/[^a-zA-Z0-9._-]/g, "_")
          : `${safeCode}_${safeClient}_Itinerary.pdf`;
      fileName = rawName.toLowerCase().endsWith(".pdf") ? rawName : `${rawName}.pdf`;
    } else if (hasIncomingPdf) {
      const decoded = Buffer.from(incomingPdfBase64.trim(), "base64");
      if (decoded.subarray(0, 4).toString("ascii") !== "%PDF") {
        return NextResponse.json(
          { ok: false, message: "Attached Claude file is not a valid PDF." },
          { status: 400 }
        );
      }
      buffer = decoded;
      const safeCode = (parsed.tripCode || "SMV").replace(/[^a-zA-Z0-9_-]/g, "");
      const safeClient = (parsed.clientName || "Proposal").replace(/[^a-zA-Z0-9_-]+/g, "_");
      const rawName =
        typeof incomingPdfFileName === "string" && incomingPdfFileName.trim()
          ? incomingPdfFileName.trim().replace(/[^a-zA-Z0-9._-]/g, "_")
          : `${safeCode}_${safeClient}_Itinerary.pdf`;
      fileName = rawName.toLowerCase().endsWith(".pdf") ? rawName : `${rawName}.pdf`;
    } else {
      const generated = await generateBrandedProposalPdf({
        rawText: safeRawText,
        tripCode,
        clientName,
        clientMobile,
        clientType,
        destination,
        duration,
        sourceCity,
        planningDetails,
      });
      buffer = generated.buffer;
      fileName = generated.fileName;
      unsplashCount = generated.unsplashCount;
    }

    let attachedDocument: any = null;

    if (attachToTrip && tripId) {
      const config = getSupabaseAdminConfig();
      if (!config) {
        return NextResponse.json({ ok: false, message: "Database configuration missing." }, { status: 500 });
      }

      const caller = await resolveStaffCaller(request, callerEmail, callerName, callerRole);
      const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
      const storagePath = hasUploadedStorage
        ? String(uploadedStoragePath).trim()
        : `${tripId}/${Date.now()}_${safeName}`;
      const effectiveSize = hasUploadedStorage
        ? Number(uploadedFileSize || 0) || 0
        : buffer.length;

      if (!hasUploadedStorage) {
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
          file_size: effectiveSize,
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

    // Persist a structured itinerary record so SAVED ITINERARIES & Trip Drawer reflect it immediately
    let persistedItineraryId: string | null = null;
    if (tripId) {
      try {
        const config = getSupabaseAdminConfig();
        if (config) {
          const headers = getAdminHeaders(config.secretKey, { Prefer: "return=representation" });
          const tripMetaRes = await fetch(
            `${config.projectUrl}/rest/v1/workspace_trips?id=eq.${encodeURIComponent(tripId)}&select=id,customer_id,destination,start_date,end_date`,
            { headers, signal: AbortSignal.timeout(4000) }
          );
          if (tripMetaRes.ok) {
            const [tripMeta] = await tripMetaRes.json();
            if (tripMeta?.customer_id) {
              const sanitizeText = (v: string) => v.replace(/\bluxury\b/gi, "premier").trim();
              const itinTitle = sanitizeText(
                parsed.title || `${destination || tripMeta.destination || "Bespoke"} Itinerary`
              );
              const itinSummary = sanitizeText(parsed.subtitle || parsed.route || parsed.duration || "");
              const itinCreateRes = await fetch(`${config.projectUrl}/rest/v1/workspace_itineraries`, {
                method: "POST",
                headers,
                body: JSON.stringify({
                  client_id: tripMeta.customer_id,
                  trip_id: tripId,
                  title: itinTitle,
                  circuit_summary: itinSummary || null,
                  start_date: tripMeta.start_date || null,
                  end_date: tripMeta.end_date || null,
                  duration_days: Math.max(1, parsed.days.length),
                  status: "proposed",
                  current_version: "v1.0",
                }),
                signal: AbortSignal.timeout(5000),
              });
              if (itinCreateRes.ok) {
                const [createdItin] = await itinCreateRes.json();
                persistedItineraryId = createdItin?.id || null;
                if (persistedItineraryId && Array.isArray(parsed.days)) {
                  for (let i = 0; i < parsed.days.length; i++) {
                    const d = parsed.days[i];
                    const dayNotes = sanitizeText(
                      [d.highlights, d.meals ? `Meals: ${d.meals}` : "", ...(d.bullets || []).slice(0, 3)]
                        .filter(Boolean)
                        .join(" | ")
                    );
                    const dayRes = await fetch(`${config.projectUrl}/rest/v1/workspace_itinerary_days`, {
                      method: "POST",
                      headers,
                      body: JSON.stringify({
                        itinerary_id: persistedItineraryId,
                        day_number: Number(d.dayNumber || i + 1),
                        title: sanitizeText(d.title || `Day ${i + 1}`),
                        destination: sanitizeText(d.base || d.route || destination || tripMeta.destination || "Circuit"),
                        notes: dayNotes || null,
                      }),
                      signal: AbortSignal.timeout(5000),
                    });
                    if (dayRes.ok) {
                      const [createdDay] = await dayRes.json();
                      const segDesc = sanitizeText(
                        (d.schedule || [])
                          .map((s: any) => `${s.time ? s.time + ": " : ""}${s.activity}`)
                          .join("; ") ||
                          d.highlights ||
                          ""
                      );
                      await fetch(`${config.projectUrl}/rest/v1/workspace_itinerary_segments`, {
                        method: "POST",
                        headers,
                        body: JSON.stringify({
                          day_id: createdDay.id,
                          itinerary_id: persistedItineraryId,
                          order_index: 0,
                          segment_type: d.hotel ? "hotel" : "activity",
                          title: sanitizeText(d.hotel || d.title || "Curated Experience"),
                          description: segDesc || null,
                          net_cost: 0,
                          markup_percent: 15,
                          markup_amount: 0,
                          tax_percent: 5,
                          tax_amount: 0,
                          selling_price: 0,
                        }),
                        signal: AbortSignal.timeout(5000),
                      });
                    }
                  }
                }
              }
            }
          }
        }
      } catch {
        // Non-blocking: PDF generation & trip attachment already succeeded
      }
    }

    return NextResponse.json({
      ok: true,
      fileName,
      fileSize: hasUploadedStorage ? Number(uploadedFileSize || 0) || 0 : buffer.length,
      dayCount: parsed.days.length,
      unsplashCount,
      attachedDocument,
      persistedItineraryId,
      pdfBase64: hasUploadedStorage ? undefined : buffer.toString("base64"),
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
