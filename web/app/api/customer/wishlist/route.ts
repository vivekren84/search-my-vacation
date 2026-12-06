import { NextResponse } from "next/server";
import { getSupabaseAdminConfig } from "@/lib/supabase/admin";
import { getAuthenticatedCustomerFromCookies } from "@/lib/customer-auth/supabase-server";
import type { WishlistItem } from "@/lib/customer-journeys/types";

export const runtime = "nodejs";

function headers(secretKey: string, prefer?: string) {
  return {
    apikey: secretKey,
    Authorization: `Bearer ${secretKey}`,
    "Content-Type": "application/json",
    ...(prefer ? { Prefer: prefer } : {}),
  };
}

function mapWishlistRow(row: Record<string, unknown>): WishlistItem {
  return {
    id: String(row.id),
    destinationSlug: String(row.destination_slug),
    destinationName: String(row.destination_name),
    regionLabel: String(row.region_label ?? ""),
    imageUrl: String(row.image_url ?? ""),
    notes: String(row.notes ?? ""),
    createdAt: String(row.created_at ?? ""),
  };
}

export async function GET() {
  const session = await getAuthenticatedCustomerFromCookies();
  if (!session) {
    return NextResponse.json({ ok: false, message: "Unauthorized" }, { status: 401 });
  }
  const config = getSupabaseAdminConfig();
  if (!config) {
    return NextResponse.json({ ok: true, items: [] });
  }

  const res = await fetch(
    `${config.projectUrl}/rest/v1/customer_wishlists?customer_id=eq.${encodeURIComponent(
      session.customerId
    )}&order=created_at.desc`,
    { method: "GET", headers: headers(config.secretKey), signal: AbortSignal.timeout(6000) }
  );
  if (!res.ok) return NextResponse.json({ ok: true, items: [] });
  const rows = (await res.json()) as Record<string, unknown>[];
  return NextResponse.json({ ok: true, items: rows.map(mapWishlistRow) });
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
    item?: WishlistItem;
    mergeItems?: WishlistItem[];
  };

  const toUpsert: WishlistItem[] = Array.isArray(body.mergeItems)
    ? body.mergeItems
    : body.item
    ? [body.item]
    : [];

  if (toUpsert.length > 0) {
    const payload = toUpsert
      .filter((i) => i.destinationSlug && i.destinationName)
      .map((i) => ({
        customer_id: session.customerId,
        destination_slug: i.destinationSlug.trim().toLowerCase(),
        destination_name: i.destinationName.trim(),
        region_label: (i.regionLabel || "").trim(),
        image_url: (i.imageUrl || "").trim(),
        notes: (i.notes || "").trim(),
      }));

    if (payload.length > 0) {
      await fetch(`${config.projectUrl}/rest/v1/customer_wishlists?on_conflict=customer_id,destination_slug`, {
        method: "POST",
        headers: headers(config.secretKey, "resolution=ignore-duplicates"),
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(6000),
      });
    }
  }

  const res = await fetch(
    `${config.projectUrl}/rest/v1/customer_wishlists?customer_id=eq.${encodeURIComponent(
      session.customerId
    )}&order=created_at.desc`,
    { method: "GET", headers: headers(config.secretKey), signal: AbortSignal.timeout(6000) }
  );
  const rows = res.ok ? ((await res.json()) as Record<string, unknown>[]) : [];
  return NextResponse.json({ ok: true, items: rows.map(mapWishlistRow) });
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
  const slug = url.searchParams.get("slug")?.trim().toLowerCase();
  if (!slug) {
    return NextResponse.json({ ok: false, message: "Missing destination slug" }, { status: 400 });
  }

  await fetch(
    `${config.projectUrl}/rest/v1/customer_wishlists?customer_id=eq.${encodeURIComponent(
      session.customerId
    )}&destination_slug=eq.${encodeURIComponent(slug)}`,
    { method: "DELETE", headers: headers(config.secretKey), signal: AbortSignal.timeout(6000) }
  );

  return NextResponse.json({ ok: true });
}
