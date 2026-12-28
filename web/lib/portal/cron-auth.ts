import crypto from "node:crypto";

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Fail-closed CRON_SECRET verifier using timing-safe comparison.
 * Returns false if CRON_SECRET is unset/empty or header does not match.
 */
export function verifyCronSecret(request: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;

  const authHeader = (request.headers.get("authorization") || "").trim();
  const bearerToken = authHeader.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : "";
  const xCron = (request.headers.get("x-cron-secret") || "").trim();

  if (bearerToken && safeEqual(bearerToken, secret)) return true;
  if (xCron && safeEqual(xCron, secret)) return true;
  return false;
}
