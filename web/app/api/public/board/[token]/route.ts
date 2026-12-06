import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";

export const runtime = "nodejs";

function headers(secretKey: string, prefer?: string) {
  return {
    apikey: secretKey,
    Authorization: `Bearer ${secretKey}`,
    "Content-Type": "application/json",
    ...(prefer ? { Prefer: prefer } : {}),
  };
}

export async function GET(
  _request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const boardRes = await fetch(
    `${config.projectUrl}/rest/v1/family_decision_boards?share_token=eq.${encodeURIComponent(
      token
    )}&is_active=eq.true&select=id,share_token,title,items,created_at&limit=1`,
    { method: "GET", headers: headers(config.secretKey), signal: AbortSignal.timeout(6000) }
  );

  if (!boardRes.ok) {
    return NextResponse.json({ ok: false, message: "Board not found" }, { status: 404 });
  }
  const rows = (await boardRes.json()) as Array<Record<string, unknown>>;
  if (rows.length === 0) {
    return NextResponse.json({ ok: false, message: "Board not found" }, { status: 404 });
  }
  const board = rows[0];

  const votesRes = await fetch(
    `${config.projectUrl}/rest/v1/family_board_votes?board_id=eq.${encodeURIComponent(
      String(board.id)
    )}&select=id,destination_slug,voter_name,reaction,comment,created_at&order=created_at.desc`,
    { method: "GET", headers: headers(config.secretKey), signal: AbortSignal.timeout(6000) }
  );
  const votes = votesRes.ok ? await votesRes.json() : [];

  return NextResponse.json({
    ok: true,
    board: {
      id: board.id,
      shareToken: board.share_token,
      title: board.title,
      items: board.items,
      createdAt: board.created_at,
    },
    votes,
  });
}

export async function POST(
  request: Request,
  context: { params: Promise<{ token: string }> }
) {
  const { token } = await context.params;
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const body = (await request.json()) as {
    destinationSlug?: string;
    voterName?: string;
    voterSessionKey?: string;
    reaction?: "love" | "maybe";
    comment?: string;
  };

  if (!body.destinationSlug || !body.voterName?.trim() || !body.voterSessionKey?.trim()) {
    return NextResponse.json(
      { ok: false, message: "Destination, your name, and session key are required." },
      { status: 400 }
    );
  }

  const boardRes = await fetch(
    `${config.projectUrl}/rest/v1/family_decision_boards?share_token=eq.${encodeURIComponent(
      token
    )}&is_active=eq.true&select=id&limit=1`,
    { method: "GET", headers: headers(config.secretKey), signal: AbortSignal.timeout(6000) }
  );
  const rows = boardRes.ok ? ((await boardRes.json()) as Array<{ id: string }>) : [];
  if (rows.length === 0) {
    return NextResponse.json({ ok: false, message: "Board not found" }, { status: 404 });
  }
  const boardId = rows[0].id;

  await fetch(
    `${config.projectUrl}/rest/v1/family_board_votes?on_conflict=board_id,destination_slug,voter_session_key`,
    {
      method: "POST",
      headers: headers(config.secretKey, "resolution=merge-duplicates"),
      body: JSON.stringify({
        board_id: boardId,
        destination_slug: body.destinationSlug.trim().toLowerCase(),
        voter_name: body.voterName.trim(),
        voter_session_key: body.voterSessionKey.trim(),
        reaction: body.reaction === "maybe" ? "maybe" : "love",
        comment: (body.comment || "").trim(),
      }),
      signal: AbortSignal.timeout(6000),
    }
  );

  const votesRes = await fetch(
    `${config.projectUrl}/rest/v1/family_board_votes?board_id=eq.${encodeURIComponent(
      boardId
    )}&select=id,destination_slug,voter_name,reaction,comment,created_at&order=created_at.desc`,
    { method: "GET", headers: headers(config.secretKey), signal: AbortSignal.timeout(6000) }
  );
  const votes = votesRes.ok ? await votesRes.json() : [];

  return NextResponse.json({ ok: true, votes });
}
