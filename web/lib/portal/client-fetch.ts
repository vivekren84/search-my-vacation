let refreshInFlight: Promise<boolean> | null = null;

async function refreshStaffCookieSession(): Promise<boolean> {
  if (!refreshInFlight) {
    refreshInFlight = fetch("/api/portal/auth/refresh", {
      method: "POST",
      credentials: "same-origin",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    })
      .then((res) => res.ok)
      .catch(() => false)
      .finally(() => {
        refreshInFlight = null;
      });
  }
  return refreshInFlight;
}

/**
 * Same-origin fetch wrapper for web /portal/* routes.
 * Sends HttpOnly session cookies and automatically retries once after refreshing
 * via POST /api/portal/auth/refresh if the access token expired (401).
 */
export async function portalFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const reqInit: RequestInit = {
    credentials: "same-origin",
    ...init,
  };
  const firstRes = await fetch(input, reqInit);
  if (firstRes.status !== 401) {
    return firstRes;
  }

  const refreshed = await refreshStaffCookieSession();
  if (!refreshed) {
    return firstRes;
  }
  return fetch(input, reqInit);
}
