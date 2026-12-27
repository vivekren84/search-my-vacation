import { NextResponse } from "next/server";
import { PATCH as handleInvitePatch, DELETE as handleInviteDelete } from "../invite/route";
import { AUTHORIZED_STAFF_ACCOUNTS } from "../otp/store";
import { getSupabaseStaffUsers } from "@/lib/supabase/admin";
import { requireStaffCaller } from "@/lib/portal/trip-helpers";

export const runtime = "nodejs";

/**
 * GET /api/portal/auth/users
 * Returns list of authorized staff accounts synchronized with Supabase database.
 * Strictly restricted to verified super_admin JWT.
 */
export async function GET(request: Request) {
  const auth = await requireStaffCaller(request, ["super_admin"]);
  if (!auth.ok) return auth.response;

  const dbUsers = await getSupabaseStaffUsers();

  const userMap = new Map<string, any>();

  // 1. Add in-memory authorized accounts first (Vivek and any warm invites)
  for (const u of Object.values(AUTHORIZED_STAFF_ACCOUNTS)) {
    if (
      u.email === "sri@searchmyvacation.com" ||
      u.email === "keerthi@searchmyvacation.com" ||
      u.email === "tiger@searchmyvacation.com"
    )
      continue;
    userMap.set(u.email.toLowerCase(), {
      fullName: u.fullName,
      email: u.email,
      phoneE164: u.phoneE164,
      role: u.role,
      status: u.status || "Active",
      requiresPasswordChange: u.requiresPasswordChange || false,
      invitedAt: u.invitedAt,
      deactivatedAt: u.deactivatedAt || null,
    });
  }

  // 2. Overlay live Supabase database accounts
  for (const dbu of dbUsers) {
    if (
      dbu.email === "sri@searchmyvacation.com" ||
      dbu.email === "keerthi@searchmyvacation.com" ||
      dbu.email === "tiger@searchmyvacation.com" ||
      (dbu.fullName || "").trim().toLowerCase() === "tiger"
    )
      continue;
    userMap.set(dbu.email.toLowerCase(), dbu);
  }

  // Always ensure Super Admin Vivek is at the top with super_admin role
  const users = Array.from(userMap.values())
    .map((u) => {
      if (u.email.toLowerCase() === "vivek@searchmyvacation.com") {
        return { ...u, role: "super_admin" };
      }
      return u;
    })
    .sort((a, b) => {
      if (a.email.toLowerCase() === "vivek@searchmyvacation.com") return -1;
      if (b.email.toLowerCase() === "vivek@searchmyvacation.com") return 1;
      return a.fullName.localeCompare(b.fullName);
    });

  return NextResponse.json({ ok: true, users });
}

/**
 * PATCH /api/portal/auth/users
 * Toggles user active / inactive status with database sync and session invalidation
 */
export async function PATCH(request: Request) {
  return handleInvitePatch(request);
}

/**
 * DELETE /api/portal/auth/users
 * Permanently deletes user across server registry and Supabase database (auth.users & workspace_users)
 */
export async function DELETE(request: Request) {
  return handleInviteDelete(request);
}
