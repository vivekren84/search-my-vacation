import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { getAdminHeaders, requireTripOwnershipForDeskUser, resolveStaffCaller } from "@/lib/portal/trip-helpers";

export const runtime = "nodejs";

const VALID_CATEGORIES = new Set([
  "Hotel Voucher",
  "Cab/Transfer",
  "Tickets",
  "Visa/Insurance",
  "Client ID",
  "Accepted Itinerary",
]);

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10 MB

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    const body = (await request.json().catch(() => ({}))) as {
      fileName?: string;
      fileSize?: number;
      category?: string;
    };

    const fileName = typeof body.fileName === "string" ? body.fileName.trim() : "";
    const fileSize = Number(body.fileSize ?? 0);
    const category = typeof body.category === "string" ? body.category : "Hotel Voucher";

    if (!fileName) {
      return NextResponse.json({ ok: false, message: "fileName is required." }, { status: 400 });
    }
    if (!VALID_CATEGORIES.has(category)) {
      return NextResponse.json({ ok: false, message: `Invalid document category: ${category}` }, { status: 400 });
    }
    if (fileSize > MAX_FILE_BYTES) {
      return NextResponse.json({ ok: false, message: "File exceeds 10 MB limit." }, { status: 400 });
    }

    const caller = await resolveStaffCaller(request);
    if (!caller.email) {
      return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
    }

    const config = getSupabaseAdminConfig();
    if (!config) {
      return NextResponse.json({ ok: false, message: "Database configuration missing." }, { status: 500 });
    }
    const ownershipBlock = await requireTripOwnershipForDeskUser({
      projectUrl: config.projectUrl,
      secretKey: config.secretKey,
      tripId: id,
      caller,
    });
    if (ownershipBlock) return ownershipBlock;

    const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
    const storagePath = `${id}/${Date.now()}_${safeName}`;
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
        { ok: false, message: `Failed to prepare upload URL: ${errText}` },
        { status: 502 }
      );
    }

    const signData = (await signRes.json()) as { url?: string };
    const relUrl = signData?.url || "";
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
      fileName,
    });
  } catch (err: any) {
    return NextResponse.json(
      { ok: false, message: err?.message || "Failed to generate signed upload URL." },
      { status: 500 }
    );
  }
}
