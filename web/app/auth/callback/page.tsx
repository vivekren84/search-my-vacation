"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Header from "@/components/layout/Header";
import PublicFooter from "@/components/layout/PublicFooter";
import { useCustomerAuth } from "@/context/CustomerAuthContext";

export default function AuthCallbackPage() {
  const router = useRouter();
  const { refreshSession, openAuthModal } = useCustomerAuth();
  const [statusMessage, setStatusMessage] = useState("Completing your sign-in...");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    async function finalizeOAuth() {
      const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
      const accessToken = hashParams.get("access_token");
      const refreshToken = hashParams.get("refresh_token");

      if (!accessToken) {
        setError("Google sign-in did not return an access token. Please try again.");
        return;
      }

      try {
        const res = await fetch("/api/customer/auth/callback", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ accessToken, refreshToken }),
        });
        const data = await res.json();

        if (!res.ok || !data.ok) {
          setError(data.message || "Unable to complete Google sign-in.");
          return;
        }

        if (data.kind === "staff" && data.staff) {
          setStatusMessage("Advisor verified. Opening Advisor Workspace...");
          try {
            localStorage.setItem("smv_staff_session", JSON.stringify(data.staff));
          } catch {}
          router.replace("/portal/dashboard");
          return;
        }

        await refreshSession();
        let nextPath = "/";
        try {
          const saved = sessionStorage.getItem("smv_post_oauth_redirect");
          if (saved && saved.startsWith("/") && !saved.startsWith("/auth/")) {
            nextPath = saved;
          }
          sessionStorage.removeItem("smv_post_oauth_redirect");
        } catch {}

        if (data.needsMobileVerification) {
          router.replace("/login?tab=complete_mobile");
          return;
        }
        router.replace(nextPath);
      } catch {
        setError("Network error while completing sign-in.");
      }
    }

    finalizeOAuth();
  }, [openAuthModal, refreshSession, router]);

  return (
    <>
      <Header />
      <main className="flex min-h-[60vh] items-center justify-center bg-[#FFFDFC] px-4 py-16 text-[#2A211C] dark:bg-[#0E0D0C] dark:text-[#F5EFEA]">
        <div className="w-full max-w-md rounded-2xl border border-[#2A211C]/15 bg-white p-8 text-center shadow-lg dark:border-white/15 dark:bg-[#161412]">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#F36523]">
            Search My Vacation
          </p>
          {error ? (
            <>
              <h1 className="mt-3 font-[family-name:var(--font-editorial)] text-xl font-bold">
                Sign-In Could Not Complete
              </h1>
              <p className="mt-2 text-sm text-red-600 dark:text-red-400">{error}</p>
              <button
                type="button"
                onClick={() => router.replace("/login")}
                className="mt-6 rounded-full bg-[#F36523] px-6 py-2.5 text-xs font-bold uppercase tracking-wider text-white hover:bg-[#B72027]"
              >
                Back to Sign In
              </button>
            </>
          ) : (
            <>
              <h1 className="mt-3 font-[family-name:var(--font-editorial)] text-xl font-bold">
                {statusMessage}
              </h1>
              <p className="mt-2 text-sm text-[#2A211C]/70 dark:text-white/70">
                Please wait a moment while we prepare your workspace.
              </p>
            </>
          )}
        </div>
      </main>
      <PublicFooter />
    </>
  );
}
