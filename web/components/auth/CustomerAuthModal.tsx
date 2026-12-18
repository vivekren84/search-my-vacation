"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCustomerAuth, type AuthModalTab } from "@/context/CustomerAuthContext";

interface SplitCardAuthProps {
  mode: "modal" | "page";
  initialTab?: AuthModalTab;
  onClose?: () => void;
}

export function SplitCardAuth({ mode, initialTab = "signin", onClose }: SplitCardAuthProps) {
  const router = useRouter();
  const { authModalTab, refreshSession, closeAuthModal, signOut } = useCustomerAuth();
  const [tab, setTab] = useState<AuthModalTab>(initialTab);
  const [authMethod, setAuthMethod] = useState<"password" | "otp">("password");
  const [otpChannel, setOtpChannel] = useState<"sms" | "email">("sms");

  // Sign-In fields
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpSent, setOtpSent] = useState(false);

  // Sign-Up fields (AUTH-02 mandatory Email + E.164 Mobile)
  const [fullName, setFullName] = useState("");
  const [signupEmail, setSignupEmail] = useState("");
  const [signupMobile, setSignupMobile] = useState("");
  const [signupPassword, setSignupPassword] = useState("");
  const [signupOtp, setSignupOtp] = useState("");
  const [signupOtpSent, setSignupOtpSent] = useState(false);

  // Post-Google-OAuth Mobile completion
  const [completeMobile, setCompleteMobile] = useState("");
  const [completeMobileOtp, setCompleteMobileOtp] = useState("");
  const [completeMobileOtpSent, setCompleteMobileOtpSent] = useState(false);

  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [signupExistingAccount, setSignupExistingAccount] = useState(false);
  const [showCancelMobilePrompt, setShowCancelMobilePrompt] = useState(false);

  useEffect(() => {
    if (mode === "modal") {
      setTab(authModalTab);
    }
  }, [authModalTab, mode]);

  async function handleGoogleSignIn() {
    setError(null);
    setIsLoading(true);
    try {
      try {
        sessionStorage.setItem("smv_post_oauth_redirect", window.location.pathname + window.location.search);
      } catch {}
      const res = await fetch("/api/customer/auth/google");
      const data = await res.json();
      if (!res.ok || !data.authorizeUrl) {
        setError(data.message || "Unable to initiate Google Sign-In.");
        setIsLoading(false);
        return;
      }
      window.location.href = data.authorizeUrl;
    } catch {
      setError("Network error while connecting to Google.");
      setIsLoading(false);
    }
  }

  async function handleSendLoginOtp() {
    setError(null);
    setInfo(null);
    setIsLoading(true);
    try {
      const res = await fetch("/api/customer/auth/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, channel: otpChannel, purpose: "login" }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.message || "Could not send verification code.");
      } else {
        setOtpSent(true);
        setInfo(data.message);
      }
    } catch {
      setError("Network error sending code.");
    } finally {
      setIsLoading(false);
    }
  }

  async function handleSignInSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setIsLoading(true);
    try {
      const endpoint =
        authMethod === "password" ? "/api/customer/auth/login" : "/api/customer/auth/otp/verify";
      const payload =
        authMethod === "password"
          ? { identifier, password }
          : { identifier, channel: otpChannel, purpose: "login", code: otpCode };

      const res = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (!res.ok || !data.ok) {
        if (authMethod === "password" && (res.status === 401 || res.status === 404)) {
          setError(
            res.status === 401
              ? "Invalid email or password. If you originally signed up with Google, please click 'Continue with Google' above."
              : `${data.message || "No account found."} If you originally signed up with Google, please click 'Continue with Google' above.`
          );
        } else {
          setError(data.message || "Sign in failed.");
        }
        return;
      }

      // Unified Role Routing: Staff -> Advisor CRM Portal
      if (data.kind === "staff" && data.staff) {
        try {
          localStorage.setItem("smv_staff_session", JSON.stringify(data.staff));
        } catch {}
        onClose?.();
        closeAuthModal();
        router.push(data.requiresPasswordChange ? "/portal/login" : "/portal/dashboard");
        return;
      }

      // Customer -> Refresh context in place
      await refreshSession();
      if (data.needsMobileVerification) {
        setTab("complete_mobile");
        return;
      }
      onClose?.();
      closeAuthModal();
      if (mode === "page") {
        router.push("/");
      }
    } catch {
      setError("Network error during sign in.");
    } finally {
      setIsLoading(false);
    }
  }

  async function handleSendSignupOtp() {
    setError(null);
    setInfo(null);
    setSignupExistingAccount(false);
    setIsLoading(true);
    try {
      const res = await fetch("/api/customer/auth/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: signupMobile, channel: "sms", purpose: "register" }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        if (res.status === 409 && data.existingAccount) {
          setSignupExistingAccount(true);
        }
        setError(data.message || "Could not send SMS verification code.");
      } else {
        setSignupOtpSent(true);
        setInfo(data.message || "6-digit verification code sent to your mobile.");
      }
    } catch {
      setError("Network error sending code.");
    } finally {
      setIsLoading(false);
    }
  }

  async function handleSignUpSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setIsLoading(true);
    try {
      const res = await fetch("/api/customer/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: signupEmail.trim(),
          mobile: signupMobile.trim(),
          password: signupPassword,
          otpCode: signupOtp.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.message || "Registration failed.");
        return;
      }
      await refreshSession();
      onClose?.();
      closeAuthModal();
      if (mode === "page") {
        router.push("/");
      }
    } catch {
      setError("Network error during registration.");
    } finally {
      setIsLoading(false);
    }
  }

  async function handleSendCompleteMobileOtp() {
    setError(null);
    setIsLoading(true);
    try {
      const res = await fetch("/api/customer/auth/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: completeMobile, channel: "sms", purpose: "complete_mobile" }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.message || "Could not send SMS code.");
      } else {
        setCompleteMobileOtpSent(true);
        setInfo(data.message || "Verification code sent to your mobile.");
      }
    } catch {
      setError("Network error sending code.");
    } finally {
      setIsLoading(false);
    }
  }

  async function handleCompleteMobileSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setIsLoading(true);
    try {
      const res = await fetch("/api/customer/auth/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: completeMobile,
          channel: "sms",
          purpose: "complete_mobile",
          code: completeMobileOtp,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.message || "Verification failed.");
        return;
      }
      await refreshSession();
      onClose?.();
      closeAuthModal();
      if (mode === "page") router.push("/");
    } catch {
      setError("Network error verifying mobile.");
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <div className="grid w-full max-w-4xl grid-cols-1 overflow-hidden rounded-2xl border border-[#2A211C]/15 bg-[#FFFDFC] text-[#2A211C] shadow-2xl dark:border-white/15 dark:bg-[#161412] dark:text-[#F5EFEA] md:grid-cols-12">
      {/* Left Editorial Column */}
      <div className="relative hidden flex-col justify-between bg-[#280336] p-8 text-white md:col-span-5 md:flex">
        <div
          className="absolute inset-0 bg-cover bg-center opacity-35"
          style={{ backgroundImage: "url('/images/golden-hour.png')" }}
        />
        <div className="relative z-10">
          <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#F5951C]">
            Search My Vacation
          </p>
          <h2 className="mt-3 font-[family-name:var(--font-editorial)] text-2xl font-bold leading-snug">
            More than a trip, It&apos;s an Experience.
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-white/80">
            Save your family travel preferences, collaborate on shortlists, and resume custom Journey Passports across every device.
          </p>
        </div>
        <div className="relative z-10 space-y-2 border-t border-white/15 pt-4 text-xs text-white/75">
          <p>• Unified sign-in for Travellers &amp; Invited Advisors</p>
          <p>• Dual-channel Mobile &amp; Email protection</p>
          <p>• Zero spam, full preference control</p>
        </div>
      </div>

      {/* Right Auth Column */}
      <div className="relative p-6 sm:p-8 md:col-span-7">
        {(mode === "modal" || tab === "complete_mobile") && (
          <button
            type="button"
            onClick={() => {
              if (tab === "complete_mobile") {
                setShowCancelMobilePrompt(true);
                return;
              }
              onClose?.();
              closeAuthModal();
            }}
            aria-label="Close sign in dialog"
            className="absolute right-4 top-4 rounded-full p-2 text-[#2A211C]/60 hover:bg-[#2A211C]/10 hover:text-[#2A211C] dark:text-white/60 dark:hover:bg-white/10 dark:hover:text-white"
          >
            ✕
          </button>
        )}

        {tab !== "complete_mobile" && (
          <div className="mb-6 flex gap-2 border-b border-[#2A211C]/10 pb-3 dark:border-white/10">
            <button
              type="button"
              onClick={() => {
                setTab("signin");
                setError(null);
                setInfo(null);
              }}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold uppercase tracking-wider transition ${
                tab === "signin"
                  ? "bg-[#F36523] text-white"
                  : "text-[#2A211C]/70 hover:bg-[#2A211C]/5 dark:text-white/70 dark:hover:bg-white/10"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setTab("signup");
                setError(null);
                setInfo(null);
              }}
              className={`rounded-full px-4 py-1.5 text-xs font-semibold uppercase tracking-wider transition ${
                tab === "signup"
                  ? "bg-[#F36523] text-white"
                  : "text-[#2A211C]/70 hover:bg-[#2A211C]/5 dark:text-white/70 dark:hover:bg-white/10"
              }`}
            >
              Create Account
            </button>
          </div>
        )}

        {error && (
          <div className="mb-4 rounded-lg border border-red-500/30 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300 space-y-2">
            <p>{error}</p>
            {signupExistingAccount && (
              <button
                type="button"
                onClick={() => {
                  setTab("signin");
                  setIdentifier(signupMobile.trim() || signupEmail.trim());
                  setError(null);
                  setSignupExistingAccount(false);
                }}
                className="rounded-full bg-[#F36523] px-3 py-1 text-[11px] font-bold text-white hover:bg-[#d95317]"
              >
                Switch to Sign In
              </button>
            )}
          </div>
        )}
        {info && (
          <div className="mb-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-300">
            {info}
          </div>
        )}

        {tab === "signin" && (
          <form onSubmit={handleSignInSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <button
                type="button"
                disabled={isLoading}
                onClick={handleGoogleSignIn}
                className="flex w-full items-center justify-center gap-2 rounded-full border border-[#2A211C]/20 bg-white py-2.5 text-xs font-semibold text-[#2A211C] transition hover:border-[#F36523] hover:bg-[#FAF7F1] dark:border-white/20 dark:bg-white/5 dark:text-white dark:hover:bg-white/10"
              >
                <span>Continue with Google</span>
              </button>
              <p className="text-center text-[11px] text-[#2A211C]/60 dark:text-white/60">
                Signed up with Google? Use the button above.
              </p>
            </div>

            <div className="relative my-2 flex items-center justify-center">
              <span className="h-px w-full bg-[#2A211C]/10 dark:bg-white/10" />
              <span className="bg-[#FFFDFC] px-3 text-[11px] uppercase tracking-wider text-[#2A211C]/50 dark:bg-[#161412] dark:text-white/50">
                Or
              </span>
              <span className="h-px w-full bg-[#2A211C]/10 dark:bg-white/10" />
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-[#2A211C]/70 dark:text-white/70">Sign in method</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setAuthMethod("password")}
                  className={`underline-offset-4 ${authMethod === "password" ? "font-semibold text-[#F36523] underline" : "text-[#2A211C]/60 dark:text-white/60"}`}
                >
                  Password
                </button>
                <span>•</span>
                <button
                  type="button"
                  onClick={() => setAuthMethod("otp")}
                  className={`underline-offset-4 ${authMethod === "otp" ? "font-semibold text-[#F36523] underline" : "text-[#2A211C]/60 dark:text-white/60"}`}
                >
                  One-Time Code
                </button>
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Email or Mobile Number</label>
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="you@example.com or +91 90000 00000"
                className="w-full rounded-lg border border-[#2A211C]/20 bg-white px-3.5 py-2.5 text-sm text-[#2A211C] focus:border-[#F36523] focus:outline-none dark:border-white/15 dark:bg-white/5 dark:text-white"
              />
            </div>

            {authMethod === "password" ? (
              <div>
                <div className="mb-1 flex items-center justify-between">
                  <label className="text-xs font-semibold">Password</label>
                  <Link
                    href="/auth/forgot-password"
                    onClick={() => {
                      onClose?.();
                      closeAuthModal();
                    }}
                    className="text-xs font-medium text-[#F36523] hover:underline"
                  >
                    Forgot password?
                  </Link>
                </div>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter your password"
                  className="w-full rounded-lg border border-[#2A211C]/20 bg-white px-3.5 py-2.5 text-sm text-[#2A211C] focus:border-[#F36523] focus:outline-none dark:border-white/15 dark:bg-white/5 dark:text-white"
                />
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex gap-2 text-xs">
                  <button
                    type="button"
                    onClick={() => setOtpChannel("sms")}
                    className={`rounded-md border px-3 py-1.5 ${otpChannel === "sms" ? "border-[#F36523] bg-[#F36523]/10 font-semibold text-[#F36523]" : "border-[#2A211C]/15 dark:border-white/15"}`}
                  >
                    SMS OTP
                  </button>
                  <button
                    type="button"
                    onClick={() => setOtpChannel("email")}
                    className={`rounded-md border px-3 py-1.5 ${otpChannel === "email" ? "border-[#F36523] bg-[#F36523]/10 font-semibold text-[#F36523]" : "border-[#2A211C]/15 dark:border-white/15"}`}
                  >
                    Email OTP
                  </button>
                  <button
                    type="button"
                    disabled={isLoading || !identifier.trim()}
                    onClick={handleSendLoginOtp}
                    className="ml-auto rounded-md bg-[#280336] px-3 py-1.5 font-semibold text-white hover:bg-[#4A2062] disabled:opacity-50"
                  >
                    {otpSent ? "Resend Code" : "Send Code"}
                  </button>
                </div>
                {otpSent && (
                  <input
                    type="text"
                    required
                    maxLength={6}
                    value={otpCode}
                    onChange={(e) => setOtpCode(e.target.value)}
                    placeholder="Enter 6-digit code"
                    className="w-full rounded-lg border border-[#2A211C]/20 bg-white px-3.5 py-2.5 text-sm tracking-widest text-[#2A211C] focus:border-[#F36523] focus:outline-none dark:border-white/15 dark:bg-white/5 dark:text-white"
                  />
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={isLoading || (authMethod === "otp" && !otpSent)}
              className="w-full rounded-full bg-[#F36523] py-2.5 text-xs font-bold uppercase tracking-widest text-white transition hover:bg-[#B72027] disabled:opacity-50"
            >
              {isLoading ? "Signing in..." : "Sign In"}
            </button>
          </form>
        )}

        {tab === "signup" && (
          <form onSubmit={handleSignUpSubmit} className="space-y-3.5">
            <p className="rounded-lg border border-[#F5951C]/30 bg-[#FAF7F1] px-3 py-2 text-[11px] text-[#2A211C]/80 dark:bg-white/5 dark:text-white/80">
              Both a valid <strong>Email Address</strong> and a verified <strong>Mobile Number</strong> are mandatory for bookings, Zoho invoices, and Document Vault access.
            </p>
            <div>
              <label className="mb-1 block text-xs font-semibold">Full Name *</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Your full name"
                className="w-full rounded-lg border border-[#2A211C]/20 bg-white px-3.5 py-2 text-sm dark:border-white/15 dark:bg-white/5"
              />
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold">Email Address *</label>
                <input
                  type="email"
                  required
                  value={signupEmail}
                  onChange={(e) => setSignupEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full rounded-lg border border-[#2A211C]/20 bg-white px-3.5 py-2 text-sm dark:border-white/15 dark:bg-white/5"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Mobile (with country code) *</label>
                <div className="flex gap-1.5">
                  <input
                    type="tel"
                    required
                    value={signupMobile}
                    onChange={(e) => setSignupMobile(e.target.value)}
                    placeholder="e.g. +91 90000 00000"
                    className="w-full rounded-lg border border-[#2A211C]/20 bg-white px-3 py-2 text-sm dark:border-white/15 dark:bg-white/5"
                  />
                  <button
                    type="button"
                    disabled={isLoading || !signupMobile.trim()}
                    onClick={handleSendSignupOtp}
                    className="shrink-0 rounded-lg bg-[#280336] px-2.5 text-[11px] font-semibold text-white hover:bg-[#4A2062] disabled:opacity-50"
                  >
                    {signupOtpSent ? "Resend" : "Verify"}
                  </button>
                </div>
              </div>
            </div>

            {signupOtpSent && (
              <div>
                <label className="mb-1 block text-xs font-semibold">6-Digit Mobile Verification Code *</label>
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={signupOtp}
                  onChange={(e) => setSignupOtp(e.target.value)}
                  placeholder="Enter 6-digit code"
                  className="w-full rounded-lg border border-[#2A211C]/20 bg-white px-3.5 py-2 text-sm tracking-widest dark:border-white/15 dark:bg-white/5"
                />
              </div>
            )}

            <div>
              <label className="mb-1 block text-xs font-semibold">Password (min. 8 characters) *</label>
              <input
                type="password"
                required
                minLength={8}
                value={signupPassword}
                onChange={(e) => setSignupPassword(e.target.value)}
                placeholder="Create a strong password"
                className="w-full rounded-lg border border-[#2A211C]/20 bg-white px-3.5 py-2 text-sm dark:border-white/15 dark:bg-white/5"
              />
            </div>

            <button
              type="submit"
              disabled={isLoading || !signupOtpSent}
              className="w-full rounded-full bg-[#F36523] py-2.5 text-xs font-bold uppercase tracking-widest text-white transition hover:bg-[#B72027] disabled:opacity-50"
            >
              {isLoading ? "Creating account..." : "Create Traveller Account"}
            </button>

            <button
              type="button"
              disabled={isLoading}
              onClick={handleGoogleSignIn}
              className="flex w-full items-center justify-center gap-2 rounded-full border border-[#2A211C]/20 bg-white py-2 text-xs font-semibold text-[#2A211C] transition hover:bg-[#2A211C]/5 dark:border-white/20 dark:bg-white/5 dark:text-white dark:hover:bg-white/10"
            >
              <span>Continue with Google</span>
            </button>
          </form>
        )}

        {tab === "complete_mobile" && (
          <form onSubmit={handleCompleteMobileSubmit} className="space-y-4">
            {showCancelMobilePrompt && (
              <div className="rounded-xl border border-[#F5951C]/40 bg-[#FAF7F1] p-4 space-y-3 dark:bg-white/5">
                <p className="text-xs font-semibold text-[#2A211C] dark:text-white">
                  Mobile verification is required to finish your Google Sign-In. What would you like to do?
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => setShowCancelMobilePrompt(false)}
                    className="rounded-full bg-[#F36523] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#d95317]"
                  >
                    Resume Verification
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setShowCancelMobilePrompt(false);
                      await signOut();
                      onClose?.();
                      closeAuthModal();
                      router.push("/login");
                    }}
                    className="rounded-full border border-[#2A211C]/20 px-4 py-1.5 text-xs font-semibold text-[#2A211C] hover:border-[#F36523] hover:text-[#F36523] dark:border-white/20 dark:text-white"
                  >
                    Cancel &amp; Sign Out
                  </button>
                </div>
              </div>
            )}
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-[#F36523]">
                One Last Step
              </p>
              <h3 className="mt-1 font-[family-name:var(--font-editorial)] text-xl font-bold">
                Verify Your Mobile Number
              </h3>
              <p className="mt-1 text-xs text-[#2A211C]/70 dark:text-white/70">
                To keep your journeys and WhatsApp concierge updates in sync, please verify your mobile number.
              </p>
            </div>
            <div className="flex gap-2">
              <input
                type="tel"
                required
                value={completeMobile}
                onChange={(e) => setCompleteMobile(e.target.value)}
                placeholder="e.g. +91 90000 00000"
                className="w-full rounded-lg border border-[#2A211C]/20 bg-white px-3.5 py-2.5 text-sm dark:border-white/15 dark:bg-white/5"
              />
              <button
                type="button"
                disabled={isLoading || !completeMobile.trim()}
                onClick={handleSendCompleteMobileOtp}
                className="shrink-0 rounded-lg bg-[#280336] px-3.5 text-xs font-semibold text-white hover:bg-[#4A2062] disabled:opacity-50"
              >
                {completeMobileOtpSent ? "Resend" : "Send OTP"}
              </button>
            </div>
            {completeMobileOtpSent && (
              <input
                type="text"
                required
                maxLength={6}
                value={completeMobileOtp}
                onChange={(e) => setCompleteMobileOtp(e.target.value)}
                placeholder="Enter 6-digit SMS code"
                className="w-full rounded-lg border border-[#2A211C]/20 bg-white px-3.5 py-2.5 text-sm tracking-widest dark:border-white/15 dark:bg-white/5"
              />
            )}
            <button
              type="submit"
              disabled={isLoading || !completeMobileOtpSent}
              className="w-full rounded-full bg-[#F36523] py-2.5 text-xs font-bold uppercase tracking-widest text-white transition hover:bg-[#B72027] disabled:opacity-50"
            >
              {isLoading ? "Verifying..." : "Complete Account"}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}

export function CustomerAuthModal() {
  const { isAuthModalOpen, authModalTab, closeAuthModal } = useCustomerAuth();
  if (!isAuthModalOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Sign in or create account"
      className="fixed inset-0 z-[100] flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget && authModalTab !== "complete_mobile") {
          closeAuthModal();
        }
      }}
    >
      <SplitCardAuth mode="modal" />
    </div>
  );
}
