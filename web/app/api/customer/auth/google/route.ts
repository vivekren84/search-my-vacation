import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Supabase is not configured." }, { status: 500 });
  }

  const url = new URL(request.url);
  const origin = `${url.protocol}//${url.host}`;
  const redirectTo = `${origin}/auth/callback`;
  const authorizeUrl = `${config.projectUrl}/auth/v1/authorize?provider=google&prompt=select_account&redirect_to=${encodeURIComponent(
    redirectTo
  )}`;

  return NextResponse.json({ ok: true, authorizeUrl });
}
