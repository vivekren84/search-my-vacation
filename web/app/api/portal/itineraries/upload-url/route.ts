import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { getAdminHeaders, requireStaffCaller } from "@/lib/portal/trip-helpers";

export const runtime = "nodejs";

/**
 * POST /api/portal/itineraries/upload-url
 * Issues a short-lived Supabase Storage signed upload URL for `trip-documents`
 * so large Claude-generated PDFs (>4.5 MB) upload directly from the browser
 * without hitting Vercel's serverless request-body limit.
 */
export async function POST(request: Request) {
  const auth = await requireStaffCaller(request);
  if (!auth.ok) return auth.response;
  try {
    const body = await request.json();
    const { tripId, fileName } = body || {};

    if (!tripId || typeof tripId !== "string" || !tripId.trim()) {
      return NextResponse.json({ ok: false, message: "tripId is required." }, { status: 400 });
    }

    const config = getSupabaseAdminConfig();
    if (!config) {
      return NextResponse.json({ ok: false, message: "Database configuration missing." }, { status: 500 });
    }

    const rawName = typeof fileName === "string" && fileName.trim() ? fileName.trim() : "SMV_Itinerary.pdf";
    const safeName = rawName.replace(/[^a-zA-Z0-9._-]/g, "_");
    const finalName = safeName.toLowerCase().endsWith(".pdf") ? safeName : `${safeName}.pdf`;
    const storagePath = `${tripId.trim()}/${Date.now()}_${finalName}`;

    const headers = getAdminHeaders(config.secretKey);
    const signRes = await fetch(
      `${config.projectUrl}/storage/v1/object/upload/sign/trip-documents/${storagePath}`,
      {
        method: "POST",
        headers,
        body: JSON.stringify({}),
        signal: AbortSignal.timeout(5000),
      }
    );

    if (!signRes.ok) {
      const errText = await signRes.text();
      return NextResponse.json(
        { ok: false, message: `Failed to create upload URL: ${errText}` },
        { status: 502 }
      );
    }

    const signData = await signRes.json();
    const relUrl: string = signData?.url || "";
    if (!relUrl) {
      return NextResponse.json(
        { ok: false, message: "Supabase returned empty signed upload URL." },
        { status: 502 }
      );
    }

    const signedUploadUrl = relUrl.startsWith("http")
      ? relUrl
      : `${config.projectUrl}/storage/v1${relUrl.startsWith("/") ? "" : "/"}${relUrl}`;

    return NextResponse.json({
      ok: true,
      signedUploadUrl,
      storagePath,
      fileName: finalName,
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, message: err?.message || "Failed to generate signed upload URL." },
      { status: 500 }
    );
  }
}
