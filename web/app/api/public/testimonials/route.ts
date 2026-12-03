import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const limitParam = Number(searchParams.get("limit") || "12");
  const limit = Number.isFinite(limitParam)
    ? Math.max(1, Math.min(50, Math.floor(limitParam)))
    : 12;

  const publicUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  const adminConfig = !publicUrl || !anonKey ? getSupabaseAdminConfig() : null;

  const projectUrl = publicUrl || adminConfig?.projectUrl;
  const apiKey = anonKey || adminConfig?.secretKey;

  if (!projectUrl || !apiKey) {
    return NextResponse.json(
      { testimonials: [] },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  try {
    const res = await fetch(
      `${projectUrl}/rest/v1/public_testimonials?select=id,source,author_name,rating,published_text,destination_or_trip,trip_date,reviewed_at,created_at&order=reviewed_at.desc.nullslast,created_at.desc&limit=${limit}`,
      {
        headers: {
          apikey: apiKey,
          Authorization: `Bearer ${apiKey}`,
        },
        cache: "no-store",
      }
    );

    if (!res.ok) {
      return NextResponse.json(
        { testimonials: [] },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    const rows = (await res.json()) as unknown[];
    return NextResponse.json(
      { testimonials: Array.isArray(rows) ? rows : [] },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json(
      { testimonials: [] },
      { headers: { "Cache-Control": "no-store" } }
    );
  }
}
