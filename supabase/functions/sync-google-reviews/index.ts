// Search My Vacation (SMV) — Supabase Edge Function: sync-google-reviews
// R1.5.6.1 Milestone 3 (EPIC 6.2)
// Scheduled daily via pg_cron at 03:30 UTC (09:00 IST)

const STAR_MAP: Record<string, number> = {
  ONE: 1,
  TWO: 2,
  THREE: 3,
  FOUR: 4,
  FIVE: 5,
};

async function getGoogleAccessToken(): Promise<string | null> {
  const directToken = Deno.env.get("GOOGLE_GBP_ACCESS_TOKEN")?.trim();
  if (directToken) return directToken;

  const clientId = Deno.env.get("GOOGLE_GBP_CLIENT_ID")?.trim();
  const clientSecret = Deno.env.get("GOOGLE_GBP_CLIENT_SECRET")?.trim();
  const refreshToken = Deno.env.get("GOOGLE_GBP_REFRESH_TOKEN")?.trim();
  if (!clientId || !clientSecret || !refreshToken) return null;

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  if (!tokenRes.ok) return null;
  const tokenData = await tokenRes.json();
  return tokenData?.access_token || null;
}

async function sendSuperAdminAlert(params: {
  authorName: string;
  rating: number;
  reviewText: string;
}) {
  const resendApiKey = Deno.env.get("RESEND_API_KEY")?.trim();
  if (!resendApiKey) return false;

  const superAdminEmail = (
    Deno.env.get("SUPER_ADMIN_EMAIL") || "vivek@searchmyvacation.com"
  ).trim().toLowerCase();
  const fromEmail =
    Deno.env.get("JOURNEY_LEAD_FROM_EMAIL") || "bookings@searchmyvacation.com";
  const siteUrl = (
    Deno.env.get("NEXT_PUBLIC_SITE_URL") || "https://www.searchmyvacation.com"
  ).replace(/\/+$/, "");

  const stars = "★".repeat(params.rating) + "☆".repeat(5 - params.rating);
  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${resendApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: `Search My Vacation <${fromEmail}>`,
      to: [superAdminEmail],
      subject: `[SMV Action Required] New Traveler Review from ${params.authorName} (${params.rating}★)`,
      html: `<p><strong>Google Business Review</strong> — ${params.authorName} (${stars})</p><blockquote>${params.reviewText}</blockquote><p><a href="${siteUrl}/portal/dashboard?open_testimonials=1">Review &amp; Approve in Portal →</a></p>`,
    }),
  });
  return res.ok;
}

Deno.serve(async () => {
  const supabaseUrl = Deno.env.get("SUPABASE_URL")?.trim();
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")?.trim();
  const accountId = Deno.env.get("GOOGLE_GBP_ACCOUNT_ID")?.trim();
  const locationId = Deno.env.get("GOOGLE_GBP_LOCATION_ID")?.trim();

  if (!supabaseUrl || !serviceRoleKey) {
    return new Response(JSON.stringify({ ok: false, message: "Supabase env missing." }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  }

  const accessToken = await getGoogleAccessToken();
  if (!accountId || !locationId || !accessToken) {
    return new Response(
      JSON.stringify({
        ok: true,
        status: "not_configured",
        inserted: 0,
        message: "GOOGLE_GBP_ACCOUNT_ID, GOOGLE_GBP_LOCATION_ID, and OAuth credentials are required.",
      }),
      { status: 200, headers: { "Content-Type": "application/json" } }
    );
  }

  const gbpRes = await fetch(
    `https://mybusiness.googleapis.com/v4/accounts/${encodeURIComponent(accountId)}/locations/${encodeURIComponent(locationId)}/reviews`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!gbpRes.ok) {
    const errText = await gbpRes.text();
    return new Response(JSON.stringify({ ok: false, message: `GBP API error: ${errText}` }), {
      status: 502,
      headers: { "Content-Type": "application/json" },
    });
  }

  const gbpJson = await gbpRes.json();
  const reviews: any[] = Array.isArray(gbpJson?.reviews) ? gbpJson.reviews : [];
  let inserted = 0;

  for (const rev of reviews) {
    const reviewId = String(rev?.reviewId || "").trim();
    const comment = String(rev?.comment || "").trim();
    if (!reviewId || !comment) continue;

    const authorName = String(rev?.reviewer?.displayName || "Google Traveler").trim();
    const rating = STAR_MAP[String(rev?.starRating || "FIVE").toUpperCase()] || 5;

    const upsertRes = await fetch(
      `${supabaseUrl}/rest/v1/testimonials?on_conflict=external_id`,
      {
        method: "POST",
        headers: {
          apikey: serviceRoleKey,
          Authorization: `Bearer ${serviceRoleKey}`,
          "Content-Type": "application/json",
          Prefer: "resolution=ignore-duplicates,return=representation",
        },
        body: JSON.stringify({
          external_id: reviewId,
          source: "google_business",
          author_name: authorName,
          rating,
          review_text: comment,
          published_text: comment,
          status: "pending",
        }),
      }
    );

    if (upsertRes.ok) {
      const rows = await upsertRes.json();
      if (Array.isArray(rows) && rows.length > 0) {
        inserted++;
        await sendSuperAdminAlert({ authorName, rating, reviewText: comment });
      }
    }
  }

  return new Response(
    JSON.stringify({ ok: true, scanned: reviews.length, inserted }),
    { status: 200, headers: { "Content-Type": "application/json" } }
  );
});
