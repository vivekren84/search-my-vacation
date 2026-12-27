import { NextResponse } from "next/server";

export const STAFF_ACCESS_COOKIE = "smv_staff_access_token";
export const STAFF_REFRESH_COOKIE = "smv_staff_refresh_token";

/**
 * Sets HttpOnly session cookies for web /portal/* staff authentication.
 * Always stores both access_token and refresh_token.
 */
export function setStaffAuthCookies(
  response: NextResponse,
  tokens: { accessToken: string; refreshToken: string; expiresIn?: number }
): void {
  const isProd = process.env.NODE_ENV === "production";
  response.cookies.set(STAFF_ACCESS_COOKIE, tokens.accessToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProd,
    path: "/",
    maxAge: Math.max(300, Math.min(86400, Number(tokens.expiresIn || 3600))),
  });
  response.cookies.set(STAFF_REFRESH_COOKIE, tokens.refreshToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: isProd,
    path: "/",
    maxAge: 7 * 24 * 60 * 60,
  });
}

export function clearStaffAuthCookies(response: NextResponse): void {
  const isProd = process.env.NODE_ENV === "production";
  for (const name of [STAFF_ACCESS_COOKIE, STAFF_REFRESH_COOKIE]) {
    response.cookies.set(name, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: isProd,
      path: "/",
      maxAge: 0,
    });
  }
}

export function parseCookieValue(cookieHeader: string | null, name: string): string | null {
  if (!cookieHeader) return null;
  const parts = cookieHeader.split(";");
  for (const part of parts) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return part.slice(idx + 1).trim();
      }
    }
  }
  return null;
}

/**
 * Lightweight Origin/Referer CSRF validation for cookie-authenticated mutations.
 * Mobile clients using `Authorization: Bearer <JWT>` are exempt.
 */
export function verifyCookieMutationCsrf(request: Request): boolean {
  const method = request.method.toUpperCase();
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") {
    return true;
  }

  const originHeader = request.headers.get("origin");
  const refererHeader = request.headers.get("referer");
  const candidate = originHeader || refererHeader;
  if (!candidate) {
    // Allow non-browser or same-origin calls where neither Origin nor Referer is attached only if host matches?
    // In browsers, fetch POST/PATCH/DELETE always sends Origin (or Referer). Reject missing Origin+Referer on cookie mutations.
    return false;
  }

  let candidateOrigin = "";
  try {
    candidateOrigin = new URL(candidate).origin.toLowerCase();
  } catch {
    return false;
  }

  const allowedOrigins = new Set<string>();
  const hostCandidates = [
    request.headers.get("x-forwarded-host"),
    request.headers.get("host"),
  ]
    .filter((h): h is string => Boolean(h && h.trim()))
    .flatMap((h) => h.split(",").map((p) => p.trim().toLowerCase()))
    .filter(Boolean);

  for (const h of hostCandidates) {
    const proto =
      request.headers.get("x-forwarded-proto")?.split(",")[0]?.trim().toLowerCase() ||
      (h.startsWith("localhost") || h.startsWith("127.0.0.1") ? "http" : "https");
    allowedOrigins.add(`${proto}://${h}`);
    allowedOrigins.add(`https://${h}`);
    allowedOrigins.add(`http://${h}`);
  }
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (siteUrl) {
    try {
      allowedOrigins.add(new URL(siteUrl).origin.toLowerCase());
    } catch {}
  }

  return allowedOrigins.has(candidateOrigin);
}
