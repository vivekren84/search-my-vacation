import { getSupabaseAdminConfig } from "@/lib/supabase/admin";

export interface GoogleReviewsSyncResult {
  ok: boolean;
  statusCode: number;
  status?: string;
  scanned?: number;
  inserted?: number;
  message?: string;
}

/**
 * Triggers the Supabase Edge Function `sync-google-reviews` for the active
 * environment's Supabase project and normalizes the response.
 */
export async function triggerGoogleReviewsSync(): Promise<GoogleReviewsSyncResult> {
  const config = getSupabaseAdminConfig();
  if (!config) {
    return {
      ok: false,
      statusCode: 500,
      status: "misconfigured",
      message: "Supabase admin configuration is missing.",
    };
  }

  try {
    const res = await fetch(`${config.projectUrl}/functions/v1/sync-google-reviews`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.secretKey}`,
        apikey: config.secretKey,
      },
      body: "{}",
      signal: AbortSignal.timeout(20000),
    });

    const data = (await res.json().catch(() => ({}))) as {
      ok?: boolean;
      status?: string;
      scanned?: number;
      inserted?: number;
      message?: string;
    };

    return {
      ok: res.ok && data.ok !== false,
      statusCode: res.status,
      status: data.status,
      scanned: typeof data.scanned === "number" ? data.scanned : undefined,
      inserted: typeof data.inserted === "number" ? data.inserted : undefined,
      message: data.message,
    };
  } catch (err) {
    return {
      ok: false,
      statusCode: 502,
      status: "network_error",
      message: err instanceof Error ? err.message : "Failed to reach sync-google-reviews.",
    };
  }
}
