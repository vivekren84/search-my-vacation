import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { getAuthenticatedCustomerFromCookies } from "@/lib/customer-auth/supabase-server";
import { generateShareToken } from "@/lib/customer-journeys/service";
import type { BoardDestinationItem, FamilyBoardVote, FamilyDecisionBoard } from "@/lib/customer-journeys/types";

export const runtime = "nodejs";

function headers(secretKey: string, prefer?: string) {
  return {
    apikey: secretKey,
    Authorization: `Bearer ${secretKey}`,
    "Content-Type": "application/json",
    ...(prefer ? { Prefer: prefer } : {}),
  };
}

export async function GET() {
  const session = await getAuthenticatedCustomerFromCookies();
  if (!session) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: true, boards: [] });
  }

  const res = await fetch(
    `${config.projectUrl}/rest/v1/family_decision_boards?customer_id=eq.${encodeURIComponent(
      session.customerId
    )}&is_active=eq.true&order=created_at.desc`,
    { method: "GET", headers: headers(config.secretKey), signal: AbortSignal.timeout(6000) }
  );
  if (!res.ok) return NextResponse.json({ ok: true, boards: [] });
  const rows = (await res.json()) as Array<Record<string, unknown>>;

  const boardIds = rows.map((r) => String(r.id));
  const votesByBoard = new Map<string, FamilyBoardVote[]>();

  if (boardIds.length > 0) {
    const votesRes = await fetch(
      `${config.projectUrl}/rest/v1/family_board_votes?board_id=in.(${boardIds
        .map((id) => `"${id}"`)
        .join(",")})&order=created_at.desc`,
      { method: "GET", headers: headers(config.secretKey), signal: AbortSignal.timeout(6000) }
    );
    if (votesRes.ok) {
      const voteRows = (await votesRes.json()) as Array<Record<string, unknown>>;
      for (const v of voteRows) {
        const bid = String(v.board_id);
        const list = votesByBoard.get(bid) ?? [];
        list.push({
          id: String(v.id),
          boardId: bid,
          destinationSlug: String(v.destination_slug),
          voterName: String(v.voter_name),
          reaction: v.reaction === "maybe" ? "maybe" : "love",
          comment: String(v.comment ?? ""),
          createdAt: String(v.created_at ?? ""),
        });
        votesByBoard.set(bid, list);
      }
    }
  }

  const boards: FamilyDecisionBoard[] = rows.map((r) => ({
    id: String(r.id),
    customerId: String(r.customer_id),
    shareToken: String(r.share_token),
    title: String(r.title),
    items: (Array.isArray(r.items) ? r.items : []) as BoardDestinationItem[],
    selectedMemberIds: (Array.isArray(r.selected_member_ids) ? r.selected_member_ids : []) as string[],
    isActive: Boolean(r.is_active),
    createdAt: String(r.created_at ?? ""),
    votes: votesByBoard.get(String(r.id)) ?? [],
  }));

  return NextResponse.json({ ok: true, boards });
}

export async function POST(request: Request) {
  const session = await getAuthenticatedCustomerFromCookies();
  if (!session) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const body = (await request.json()) as {
    title?: string;
    items?: BoardDestinationItem[];
    selectedMemberIds?: string[];
  };

  const items = Array.isArray(body.items) ? body.items : [];
  if (items.length < 2 || items.length > 3) {
    return NextResponse.json(
      { ok: false, message: "Please select 2 or 3 destinations for a Family Decision Board." },
      { status: 400 }
    );
  }

  const shareToken = generateShareToken();
  const insertRes = await fetch(`${config.projectUrl}/rest/v1/family_decision_boards`, {
    method: "POST",
    headers: headers(config.secretKey, "return=representation"),
    body: JSON.stringify({
      customer_id: session.customerId,
      share_token: shareToken,
      title: (body.title || "Family Trip Shortlist").trim(),
      items,
      selected_member_ids: Array.isArray(body.selectedMemberIds) ? body.selectedMemberIds : [],
      is_active: true,
    }),
    signal: AbortSignal.timeout(6000),
  });

  if (!insertRes.ok) {
    return NextResponse.json({ ok: false, message: "Unable to create board." }, { status: 500 });
  }

  const created = (await insertRes.json()) as Array<Record<string, unknown>>;
  const row = created[0];
  return NextResponse.json({
    ok: true,
    board: {
      id: String(row.id),
      customerId: String(row.customer_id),
      shareToken: String(row.share_token),
      title: String(row.title),
      items: row.items,
      selectedMemberIds: row.selected_member_ids,
      isActive: Boolean(row.is_active),
      createdAt: String(row.created_at),
      votes: [],
    },
  });
}

export async function DELETE(request: Request) {
  const session = await getAuthenticatedCustomerFromCookies();
  if (!session) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: false, message: "Database not configured" }, { status: 500 });
  }

  const url = new URL(request.url);
  const id = url.searchParams.get("id")?.trim();
  if (!id) {
    return NextResponse.json({ ok: false, message: "Missing board id" }, { status: 400 });
  }

  await fetch(
    `${config.projectUrl}/rest/v1/family_decision_boards?id=eq.${encodeURIComponent(
      id
    )}&customer_id=eq.${encodeURIComponent(session.customerId)}`,
    {
      method: "PATCH",
      headers: headers(config.secretKey),
      body: JSON.stringify({ is_active: false, updated_at: new Date().toISOString() }),
      signal: AbortSignal.timeout(6000),
    }
  );

  return NextResponse.json({ ok: true });
}
