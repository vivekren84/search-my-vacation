"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import React, { Suspense, useEffect, useState } from "react";
import SiteBrand from "@/components/brand/SiteBrand";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { useCustomerAuth } from "@/context/CustomerAuthContext";

const DEFAULT_BANNERS = [
  {
    id: "default-1",
    title: "Unhurried Mornings on Kerala Backwaters",
    subtitle:
      "Private heritage houseboats, spice-trail estates, and quiet coastal pauses crafted for thoughtful travellers.",
    region_label: "Kerala • Slow Travel",
    image_url: "/images/golden-hour.png",
    cta_label: "Explore Destinations",
    cta_href: "/destinations",
  },
  {
    id: "default-2",
    title: "Western Himalayan Deodar Sanctuaries",
    subtitle:
      "Colonial ridge retreats in Dalhousie & Kangra Valley paired with private mountain transfers and guided forest walks.",
    region_label: "Himachal Pradesh • Mountains",
    image_url: "/images/travel-inspiration/feeling-led-journey.webp",
    cta_label: "Explore Himalayas",
    cta_href: "/destinations",
  },
];

type ModeTab = "signin" | "signup" | "complete_mobile";

function UnifiedLoginInner({ passwordRotationTitle }: { passwordRotationTitle: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { refreshSession, signOut } = useCustomerAuth();

  const initialTabParam = searchParams.get("tab");
  const [modeTab, setModeTab] = useState<ModeTab>(
    initialTabParam === "signup"
      ? "signup"
      : initialTabParam === "complete_mobile"
      ? "complete_mobile"
      : "signin"
  );

  // Sign-In state
  const [authMethod, setAuthMethod] = useState<"otp" | "password">("otp");
  const [channel, setChannel] = useState<"sms" | "email">("sms");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [keepSignedIn, setKeepSignedIn] = useState(true);

  // Sign-Up state (AUTH-02 mandatory Email + E.164 Mobile)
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

  // Forced Password Change state for newly invited staff
  const [showPasswordChangeModal, setShowPasswordChangeModal] = useState(false);
  const [pendingAccount, setPendingAccount] = useState<{
    fullName: string;
    email: string;
    role: string;
    phoneE164?: string;
  } | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [passwordChangeError, setPasswordChangeError] = useState<string | null>(null);

  const [banners, setBanners] = useState(DEFAULT_BANNERS);
  const [activeBannerIdx, setActiveBannerIdx] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [signupExistingAccount, setSignupExistingAccount] = useState(false);
  const [showCancelMobilePrompt, setShowCancelMobilePrompt] = useState(false);

  useEffect(() => {
    const t = searchParams.get("tab");
    if (t === "signup" || t === "complete_mobile" || t === "signin") {
      setModeTab(t);
    }
  }, [searchParams]);

  useEffect(() => {
    fetch("/api/portal/login-banners")
      .then((res) => res.json())
      .then((data) => {
        if (data.ok && Array.isArray(data.banners) && data.banners.length > 0) {
          setBanners(data.banners);
        }
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (banners.length <= 1) return;
    const timer = setInterval(() => {
      setActiveBannerIdx((prev) => (prev + 1) % banners.length);
    }, 6000);
    return () => clearInterval(timer);
  }, [banners.length]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  function finishStaffLogin(staff: { fullName: string; email: string; role: string; phoneE164?: string }) {
    try {
      localStorage.setItem(
        "smv_staff_session",
        JSON.stringify({
          fullName: staff.fullName,
          email: staff.email,
          role: staff.role,
          phoneE164: staff.phoneE164,
          loggedInAt: new Date().toISOString(),
        })
      );
    } catch {}
    router.push("/portal/dashboard");
  }

  async function finishCustomerLogin(needsMobileVerification?: boolean) {
    await refreshSession();
    if (needsMobileVerification) {
      setModeTab("complete_mobile");
      setErrorMessage(null);
      setInfoMessage("Please verify your mobile number to complete your traveller profile.");
      return;
    }
    router.push("/my-journeys");
  }

  async function handleGoogleSignIn() {
    setErrorMessage(null);
    setInfoMessage(null);
    setIsLoading(true);
    try {
      try {
        sessionStorage.setItem("smv_post_oauth_redirect", "/my-journeys");
      } catch {}
      const res = await fetch("/api/customer/auth/google");
      const data = await res.json();
      if (!res.ok || !data.authorizeUrl) {
        setErrorMessage(data.message || "Unable to initiate Google Sign-In.");
        setIsLoading(false);
        return;
      }
      window.location.href = data.authorizeUrl;
    } catch {
      setErrorMessage("Network error connecting to Google.");
      setIsLoading(false);
    }
  }

  async function handleSendOtp(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);
    if (!identifier.trim()) {
      setErrorMessage("Please enter your email or registered mobile number.");
      return;
    }
    setIsLoading(true);
    try {
      const res = await fetch("/api/customer/auth/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: identifier.trim(), channel, purpose: "login" }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMessage(data.message || "Unable to send verification code.");
      } else {
        setOtpSent(true);
        setCooldown(60);
        setInfoMessage(data.message || "Verification code sent.");
      }
    } catch {
      setErrorMessage("Network error sending verification code.");
    } finally {
      setIsLoading(false);
    }
  }

  async function handleVerifyOtp(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    if (otpCode.trim().length !== 6) {
      setErrorMessage("Please enter the complete 6-digit verification code.");
      return;
    }
    setIsLoading(true);
    try {
      const res = await fetch("/api/customer/auth/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: identifier.trim(),
          channel,
          purpose: "login",
          code: otpCode.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMessage(data.message || "Invalid verification code.");
        return;
      }
      if (data.kind === "staff" && data.staff) {
        finishStaffLogin(data.staff);
        return;
      }
      await finishCustomerLogin(data.needsMobileVerification);
    } catch {
      setErrorMessage("Network error verifying code.");
    } finally {
      setIsLoading(false);
    }
  }

  async function handlePasswordSignIn(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);
    if (!identifier.trim() || !password.trim()) {
      setErrorMessage("Please enter your email/mobile and password.");
      return;
    }
    setIsLoading(true);
    try {
      const res = await fetch("/api/customer/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: identifier.trim(), password: password.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMessage(
          res.status === 401
            ? "Invalid email or password. If you originally signed up with Google, please click 'Continue with Google' above."
            : res.status === 404
              ? `${data.message || "No account found."} If you originally signed up with Google, please click 'Continue with Google' above.`
              : data.message || "Sign in failed."
        );
        return;
      }
      if (data.kind === "staff" && data.staff) {
        if (data.requiresPasswordChange) {
          setPendingAccount(data.staff);
          setShowPasswordChangeModal(true);
          return;
        }
        finishStaffLogin(data.staff);
        return;
      }
      await finishCustomerLogin(data.needsMobileVerification);
    } catch {
      setErrorMessage("Network error during sign in.");
    } finally {
      setIsLoading(false);
    }
  }

  async function handlePasswordChangeSubmit(e: React.FormEvent) {
    e.preventDefault();
    setPasswordChangeError(null);
    if (newPassword.length < 8) {
      setPasswordChangeError("Password must be at least 8 characters long.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordChangeError("Passwords do not match.");
      return;
    }
    if (!pendingAccount) return;

    setIsLoading(true);
    try {
      const res = await fetch("/api/portal/auth/password/update", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: pendingAccount.email, newPassword }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setPasswordChangeError(data.message || "Unable to update password.");
        return;
      }
      finishStaffLogin(pendingAccount);
    } catch {
      setPasswordChangeError("Network error updating password.");
    } finally {
      setIsLoading(false);
    }
  }

  async function handleSendSignupOtp() {
    setErrorMessage(null);
    setInfoMessage(null);
    setSignupExistingAccount(false);
    setIsLoading(true);
    try {
      const res = await fetch("/api/customer/auth/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: signupMobile.trim(), channel: "sms", purpose: "register" }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        if (res.status === 409 && data.existingAccount) {
          setSignupExistingAccount(true);
        }
        setErrorMessage(data.message || "Could not send SMS verification code.");
      } else {
        setSignupOtpSent(true);
        setInfoMessage(data.message || "Verification code sent to your mobile.");
      }
    } catch {
      setErrorMessage("Network error sending code.");
    } finally {
      setIsLoading(false);
    }
  }

  async function handleSignUpSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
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
        setErrorMessage(data.message || "Registration failed.");
        return;
      }
      await finishCustomerLogin(false);
    } catch {
      setErrorMessage("Network error during registration.");
    } finally {
      setIsLoading(false);
    }
  }

  async function handleSendCompleteMobileOtp() {
    setErrorMessage(null);
    setInfoMessage(null);
    setIsLoading(true);
    try {
      const res = await fetch("/api/customer/auth/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier: completeMobile.trim(), channel: "sms", purpose: "complete_mobile" }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMessage(data.message || "Could not send SMS code.");
      } else {
        setCompleteMobileOtpSent(true);
        setInfoMessage(data.message || "Verification code sent to your mobile.");
      }
    } catch {
      setErrorMessage("Network error sending code.");
    } finally {
      setIsLoading(false);
    }
  }

  async function handleCompleteMobileSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    setIsLoading(true);
    try {
      const res = await fetch("/api/customer/auth/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier: completeMobile.trim(),
          channel: "sms",
          purpose: "complete_mobile",
          code: completeMobileOtp.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setErrorMessage(data.message || "Verification failed.");
        return;
      }
      await finishCustomerLogin(false);
    } catch {
      setErrorMessage("Network error verifying mobile.");
    } finally {
      setIsLoading(false);
    }
  }

  const activeBanner = banners[activeBannerIdx] || banners[0];

  return (
    <div className="min-h-screen bg-[#FFFDFC] text-[#2A211C] dark:bg-[#09090B] dark:text-[#F4F4F5] flex flex-col justify-between transition-colors duration-200">
      {/* Top Minimal Header — consistent dark brand bar across Light & Dark modes */}
      <header className="px-6 py-4 flex items-center justify-between border-b border-white/10 bg-[#0E0D0C]/95 dark:bg-[#09090B]/95 text-white">
        <Link href="/">
          <SiteBrand variant="header" surface="dark" linked={false} className="w-40" />
        </Link>
        <div className="flex items-center gap-4">
          <ThemeToggle variant="compact" surface="dark" />
          <Link
            href="/"
            aria-label="Close sign in"
            title="Close"
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-white/25 text-sm font-semibold text-white transition hover:border-[#F5951C] hover:text-[#F5951C]"
          >
            ✕
          </Link>
        </div>
      </header>

      {/* Main Split-Card Layout */}
      <main className="flex-1 flex items-center justify-center p-4 sm:p-8 lg:p-10">
        <div className="w-full max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
          {/* Left Side: Editorial Travel Inspiration Showcase */}
          <div className="hidden lg:block lg:col-span-7 relative h-[560px] rounded-3xl overflow-hidden shadow-2xl border border-[#e4d2b5] dark:border-white/10 group">
            <img
              src={activeBanner.image_url}
              alt={activeBanner.title}
              className="absolute inset-0 w-full h-full object-cover transition-transform duration-1000 group-hover:scale-105"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/15" />

            <div className="absolute inset-x-0 bottom-0 p-8 sm:p-10 flex flex-col justify-end">
              <span className="inline-flex w-fit items-center rounded-full bg-[#F5951C] px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-[#09090B] mb-3 shadow">
                {activeBanner.region_label}
              </span>
              <h2 className="font-[family-name:var(--font-editorial)] text-3xl sm:text-4xl font-bold text-white leading-tight">
                {activeBanner.title}
              </h2>
              <p className="mt-2.5 text-sm text-white/85 max-w-xl leading-relaxed">
                {activeBanner.subtitle}
              </p>

              <div className="mt-6 flex items-center justify-between">
                {activeBanner.cta_href && (
                  <Link
                    href={activeBanner.cta_href}
                    className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[#F5951C] hover:text-white transition"
                  >
                    {activeBanner.cta_label || "Explore"} →
                  </Link>
                )}
                {banners.length > 1 && (
                  <div className="flex items-center gap-2 ml-auto">
                    {banners.map((b, idx) => (
                      <button
                        key={b.id}
                        type="button"
                        aria-label={`Show banner ${idx + 1}`}
                        onClick={() => setActiveBannerIdx(idx)}
                        className={`h-1.5 rounded-full transition-all ${
                          idx === activeBannerIdx ? "w-6 bg-[#F5951C]" : "w-2 bg-white/40 hover:bg-white/70"
                        }`}
                      />
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Right Side: Unified Sign-In / Sign-Up Card */}
          <div className="lg:col-span-5 w-full max-w-md mx-auto">
            <div className="rounded-2xl border border-[#e4d2b5] dark:border-white/10 bg-white dark:bg-[#121215] p-8 shadow-xl dark:shadow-2xl">
              {modeTab !== "complete_mobile" ? (
                <div className="text-center mb-6">
                  <h1 className="font-[family-name:var(--font-editorial)] text-2xl font-bold text-[#2A211C] dark:text-white">
                    {modeTab === "signin" ? "Sign In" : "Create Account"}
                  </h1>
                  <p className="text-xs text-[#5B3712] dark:text-zinc-400 mt-1.5">
                    {modeTab === "signin"
                      ? "Access your Search My Vacation traveller or advisor workspace"
                      : "Create your traveller account with verified Mobile & Email"}
                  </p>

                  <div className="mt-4 inline-flex rounded-full border border-[#e4d2b5] dark:border-white/10 p-1 bg-[#FFF7EC] dark:bg-[#09090B]">
                    <button
                      type="button"
                      onClick={() => {
                        setModeTab("signin");
                        setErrorMessage(null);
                        setInfoMessage(null);
                      }}
                      className={`rounded-full px-4 py-1 text-xs font-semibold transition ${
                        modeTab === "signin"
                          ? "bg-[#F5951C] text-[#09090B]"
                          : "text-[#5B3712] dark:text-zinc-400"
                      }`}
                    >
                      Sign In
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setModeTab("signup");
                        setErrorMessage(null);
                        setInfoMessage(null);
                      }}
                      className={`rounded-full px-4 py-1 text-xs font-semibold transition ${
                        modeTab === "signup"
                          ? "bg-[#F5951C] text-[#09090B]"
                          : "text-[#5B3712] dark:text-zinc-400"
                      }`}
                    >
                      Create Account
                    </button>
                  </div>
                </div>
              ) : (
                <div className="relative text-center mb-6">
                  <button
                    type="button"
                    aria-label="Close mobile verification"
                    onClick={() => setShowCancelMobilePrompt(true)}
                    className="absolute right-0 top-0 rounded-full p-1.5 text-[#5B3712] hover:bg-black/5 dark:text-zinc-400 dark:hover:bg-white/10"
                  >
                    ✕
                  </button>
                  <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[#F5951C]">
                    One Last Step
                  </p>
                  <h1 className="mt-1 font-[family-name:var(--font-editorial)] text-2xl font-bold text-[#2A211C] dark:text-white">
                    Verify Your Mobile Number
                  </h1>
                  <p className="text-xs text-[#5B3712] dark:text-zinc-400 mt-1.5">
                    Please verify your mobile number (including country code, e.g. +91) to complete your profile.
                  </p>
                </div>
              )}

              {errorMessage && (
                <div className="mb-5 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3.5 text-xs text-amber-900 dark:text-amber-200 space-y-2">
                  <p>{errorMessage}</p>
                  {signupExistingAccount && (
                    <button
                      type="button"
                      onClick={() => {
                        setModeTab("signin");
                        setIdentifier(signupMobile.trim() || signupEmail.trim());
                        setErrorMessage(null);
                        setSignupExistingAccount(false);
                      }}
                      className="rounded-full bg-[#F36523] px-3.5 py-1 text-[11px] font-bold text-white hover:bg-[#d95317]"
                    >
                      Switch to Sign In
                    </button>
                  )}
                </div>
              )}

              {infoMessage && (
                <div className="mb-5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-xs text-emerald-900 dark:text-emerald-200">
                  ✓ {infoMessage}
                </div>
              )}

              {/* SIGN IN */}
              {modeTab === "signin" && (
                <>
                  <div className="mb-4 space-y-1.5">
                    <button
                      type="button"
                      disabled={isLoading}
                      onClick={handleGoogleSignIn}
                      className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#e4d2b5] dark:border-white/15 bg-[#FFFDFC] dark:bg-[#09090B] py-2.5 text-xs font-semibold text-[#2A211C] dark:text-white transition hover:border-[#F5951C] disabled:opacity-50"
                    >
                      <span>Continue with Google</span>
                    </button>
                    <p className="text-center text-[11px] text-[#5B3712]/80 dark:text-zinc-400">
                      Signed up with Google? Use the button above.
                    </p>
                  </div>

                  <div className="relative my-4 flex items-center justify-center">
                    <span className="h-px w-full bg-[#e4d2b5] dark:bg-white/10" />
                    <span className="bg-white dark:bg-[#121215] px-3 text-[11px] uppercase tracking-wider text-[#5B3712]/70 dark:text-zinc-500">
                      Or
                    </span>
                    <span className="h-px w-full bg-[#e4d2b5] dark:bg-white/10" />
                  </div>

                  <div className="grid grid-cols-2 gap-2 bg-[#FFF7EC] dark:bg-[#09090B] p-1 rounded-xl mb-5 border border-[#e4d2b5] dark:border-white/10">
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMethod("otp");
                        setErrorMessage(null);
                      }}
                      className={`py-2 text-xs font-semibold uppercase tracking-wider rounded-lg transition ${
                        authMethod === "otp"
                          ? "bg-[#F5951C] text-[#09090B] shadow font-bold"
                          : "text-[#5B3712] dark:text-zinc-400"
                      }`}
                    >
                      Single-Channel OTP
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMethod("password");
                        setErrorMessage(null);
                      }}
                      className={`py-2 text-xs font-semibold uppercase tracking-wider rounded-lg transition ${
                        authMethod === "password"
                          ? "bg-[#F5951C] text-[#09090B] shadow font-bold"
                          : "text-[#5B3712] dark:text-zinc-400"
                      }`}
                    >
                      Password
                    </button>
                  </div>

                  {authMethod === "otp" ? (
                    !otpSent ? (
                      <form onSubmit={handleSendOtp} className="space-y-4">
                        <div>
                          <label className="block text-xs font-medium uppercase tracking-wider text-[#5B3712] dark:text-zinc-300 mb-1.5">
                            Email or Registered Mobile
                          </label>
                          <input
                            type="text"
                            required
                            value={identifier}
                            onChange={(e) => setIdentifier(e.target.value)}
                            placeholder="you@example.com or +91 90000 00000"
                            className="w-full rounded-xl border border-[#e4d2b5] dark:border-white/15 bg-white dark:bg-[#09090B] px-4 py-2.5 text-sm text-[#2A211C] dark:text-white focus:border-[#F5951C] focus:outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-medium uppercase tracking-wider text-[#5B3712] dark:text-zinc-300 mb-2">
                            Preferred Dispatch Channel
                          </label>
                          <div className="grid grid-cols-2 gap-2.5">
                            <label
                              className={`flex items-center gap-2 rounded-xl border p-3 text-xs cursor-pointer transition ${
                                channel === "sms"
                                  ? "border-[#F5951C] bg-[#F5951C]/10 font-semibold"
                                  : "border-[#e4d2b5] dark:border-white/15"
                              }`}
                            >
                              <input
                                type="radio"
                                name="channel"
                                checked={channel === "sms"}
                                onChange={() => setChannel("sms")}
                                className="accent-[#F5951C]"
                              />
                              <span>SMS (Mobile)</span>
                            </label>
                            <label
                              className={`flex items-center gap-2 rounded-xl border p-3 text-xs cursor-pointer transition ${
                                channel === "email"
                                  ? "border-[#F5951C] bg-[#F5951C]/10 font-semibold"
                                  : "border-[#e4d2b5] dark:border-white/15"
                              }`}
                            >
                              <input
                                type="radio"
                                name="channel"
                                checked={channel === "email"}
                                onChange={() => setChannel("email")}
                                className="accent-[#F5951C]"
                              />
                              <span>Email</span>
                            </label>
                          </div>
                        </div>

                        <button
                          type="submit"
                          disabled={isLoading}
                          className="w-full rounded-xl bg-[#F5951C] py-3 text-xs font-bold uppercase tracking-widest text-[#09090B] transition hover:bg-[#F5951C]/90 disabled:opacity-50 shadow-md"
                        >
                          {isLoading ? "Sending..." : "Send Verification Code"}
                        </button>
                      </form>
                    ) : (
                      <form onSubmit={handleVerifyOtp} className="space-y-4">
                        <div>
                          <label className="block text-xs font-medium uppercase tracking-wider text-[#5B3712] dark:text-zinc-300 mb-1.5">
                            6-Digit Verification Code
                          </label>
                          <input
                            type="text"
                            required
                            maxLength={6}
                            value={otpCode}
                            onChange={(e) => setOtpCode(e.target.value)}
                            placeholder="123456"
                            className="w-full rounded-xl border border-[#e4d2b5] dark:border-white/15 bg-white dark:bg-[#09090B] px-4 py-2.5 text-center text-lg tracking-[0.4em] text-[#2A211C] dark:text-white focus:border-[#F5951C] focus:outline-none"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={isLoading}
                          className="w-full rounded-xl bg-[#F5951C] py-3 text-xs font-bold uppercase tracking-widest text-[#09090B] transition hover:bg-[#F5951C]/90 disabled:opacity-50 shadow-md"
                        >
                          {isLoading ? "Verifying..." : "Verify & Sign In"}
                        </button>
                        <div className="flex items-center justify-between text-xs">
                          <button
                            type="button"
                            onClick={() => setOtpSent(false)}
                            className="text-[#5B3712] dark:text-zinc-400 hover:underline"
                          >
                            Change email/mobile
                          </button>
                          <button
                            type="button"
                            disabled={cooldown > 0 || isLoading}
                            onClick={handleSendOtp}
                            className="text-[#F5951C] font-semibold disabled:opacity-50"
                          >
                            {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend Code"}
                          </button>
                        </div>
                      </form>
                    )
                  ) : (
                    <form onSubmit={handlePasswordSignIn} className="space-y-4">
                      <div>
                        <label className="block text-xs font-medium uppercase tracking-wider text-[#5B3712] dark:text-zinc-300 mb-1.5">
                          Email or Registered Mobile
                        </label>
                        <input
                          type="text"
                          required
                          value={identifier}
                          onChange={(e) => setIdentifier(e.target.value)}
                          placeholder="you@example.com or +91 90000 00000"
                          className="w-full rounded-xl border border-[#e4d2b5] dark:border-white/15 bg-white dark:bg-[#09090B] px-4 py-2.5 text-sm text-[#2A211C] dark:text-white focus:border-[#F5951C] focus:outline-none"
                        />
                      </div>
                      <div>
                        <div className="flex justify-between items-center mb-1.5">
                          <label className="text-xs font-medium uppercase tracking-wider text-[#5B3712] dark:text-zinc-300">
                            Password
                          </label>
                          <Link href="/auth/forgot-password" className="text-[11px] text-[#F5951C] hover:underline">
                            Forgot Password?
                          </Link>
                        </div>
                        <input
                          type="password"
                          required
                          value={password}
                          onChange={(e) => setPassword(e.target.value)}
                          placeholder="••••••••••••"
                          className="w-full rounded-xl border border-[#e4d2b5] dark:border-white/15 bg-white dark:bg-[#09090B] px-4 py-2.5 text-sm text-[#2A211C] dark:text-white focus:border-[#F5951C] focus:outline-none"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={isLoading}
                        className="w-full rounded-xl bg-[#F5951C] py-3 text-xs font-bold uppercase tracking-widest text-[#09090B] transition hover:bg-[#F5951C]/90 disabled:opacity-50 shadow-md"
                      >
                        {isLoading ? "Authenticating..." : "Sign In with Password"}
                      </button>
                    </form>
                  )}

                  <div className="mt-4 pt-3 border-t border-[#e4d2b5] dark:border-white/10 flex items-center justify-between text-xs text-[#5B3712] dark:text-zinc-400">
                    <label className="inline-flex items-center gap-2 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={keepSignedIn}
                        onChange={(e) => setKeepSignedIn(e.target.checked)}
                        className="rounded accent-[#F5951C]"
                      />
                      <span>Keep me signed in on this device</span>
                    </label>
                  </div>
                </>
              )}

              {/* CREATE ACCOUNT */}
              {modeTab === "signup" && (
                <form onSubmit={handleSignUpSubmit} className="space-y-3.5">
                  <p className="rounded-xl border border-[#F5951C]/35 bg-[#FAF7F1] px-3 py-2 text-[11px] text-[#2A211C]/85 dark:bg-white/5 dark:text-zinc-200">
                    Both a valid <strong>Email Address</strong> and a verified <strong>Mobile Number</strong> are mandatory for bookings, Zoho invoices, and Document Vault security.
                  </p>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Full Name *</label>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Your full name"
                      className="w-full rounded-xl border border-[#e4d2b5] dark:border-white/15 bg-white dark:bg-[#09090B] px-3.5 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Email Address *</label>
                    <input
                      type="email"
                      required
                      value={signupEmail}
                      onChange={(e) => setSignupEmail(e.target.value)}
                      placeholder="you@example.com"
                      className="w-full rounded-xl border border-[#e4d2b5] dark:border-white/15 bg-white dark:bg-[#09090B] px-3.5 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold mb-1">Mobile Number (with country code) *</label>
                    <div className="flex gap-2">
                      <input
                        type="tel"
                        required
                        value={signupMobile}
                        onChange={(e) => setSignupMobile(e.target.value)}
                        placeholder="e.g. +91 90000 00000"
                        className="w-full rounded-xl border border-[#e4d2b5] dark:border-white/15 bg-white dark:bg-[#09090B] px-3.5 py-2 text-sm"
                      />
                      <button
                        type="button"
                        disabled={isLoading || !signupMobile.trim()}
                        onClick={handleSendSignupOtp}
                        className="shrink-0 rounded-xl bg-[#280336] px-3.5 text-xs font-semibold text-white hover:bg-[#4A2062] disabled:opacity-50"
                      >
                        {signupOtpSent ? "Resend" : "Verify"}
                      </button>
                    </div>
                  </div>
                  {signupOtpSent && (
                    <div>
                      <label className="block text-xs font-semibold mb-1">6-Digit SMS Code *</label>
                      <input
                        type="text"
                        required
                        maxLength={6}
                        value={signupOtp}
                        onChange={(e) => setSignupOtp(e.target.value)}
                        placeholder="Enter 6-digit code"
                        className="w-full rounded-xl border border-[#e4d2b5] dark:border-white/15 bg-white dark:bg-[#09090B] px-3.5 py-2 text-sm tracking-widest"
                      />
                    </div>
                  )}
                  <div>
                    <label className="block text-xs font-semibold mb-1">Password (min. 8 chars) *</label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={signupPassword}
                      onChange={(e) => setSignupPassword(e.target.value)}
                      placeholder="Create a password"
                      className="w-full rounded-xl border border-[#e4d2b5] dark:border-white/15 bg-white dark:bg-[#09090B] px-3.5 py-2 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={isLoading || !signupOtpSent}
                    className="w-full rounded-xl bg-[#F5951C] py-3 text-xs font-bold uppercase tracking-widest text-[#09090B] transition hover:bg-[#F5951C]/90 disabled:opacity-50 shadow-md"
                  >
                    {isLoading ? "Creating account..." : "Create Traveller Account"}
                  </button>
                  <button
                    type="button"
                    disabled={isLoading}
                    onClick={handleGoogleSignIn}
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#e4d2b5] dark:border-white/15 bg-[#FFFDFC] dark:bg-[#09090B] py-2.5 text-xs font-semibold transition hover:border-[#F5951C]"
                  >
                    <span>Sign In with Google</span>
                  </button>
                </form>
              )}

              {/* COMPLETE MOBILE (POST-GOOGLE OAUTH) */}
              {modeTab === "complete_mobile" && (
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
                            setModeTab("signin");
                            router.replace("/login");
                          }}
                          className="rounded-full border border-[#e4d2b5] px-4 py-1.5 text-xs font-semibold text-[#2A211C] hover:border-[#F36523] hover:text-[#F36523] dark:border-white/20 dark:text-white"
                        >
                          Cancel &amp; Sign Out
                        </button>
                      </div>
                    </div>
                  )}
                  <div className="flex gap-2">
                    <input
                      type="tel"
                      required
                      value={completeMobile}
                      onChange={(e) => setCompleteMobile(e.target.value)}
                      placeholder="e.g. +91 90000 00000"
                      className="w-full rounded-xl border border-[#e4d2b5] dark:border-white/15 bg-white dark:bg-[#09090B] px-3.5 py-2.5 text-sm"
                    />
                    <button
                      type="button"
                      disabled={isLoading || !completeMobile.trim()}
                      onClick={handleSendCompleteMobileOtp}
                      className="shrink-0 rounded-xl bg-[#280336] px-3.5 text-xs font-semibold text-white hover:bg-[#4A2062] disabled:opacity-50"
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
                      className="w-full rounded-xl border border-[#e4d2b5] dark:border-white/15 bg-white dark:bg-[#09090B] px-3.5 py-2.5 text-sm tracking-widest"
                    />
                  )}
                  <button
                    type="submit"
                    disabled={isLoading || !completeMobileOtpSent}
                    className="w-full rounded-xl bg-[#F5951C] py-3 text-xs font-bold uppercase tracking-widest text-[#09090B] transition hover:bg-[#F5951C]/90 disabled:opacity-50"
                  >
                    {isLoading ? "Verifying..." : "Complete Account"}
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      await signOut();
                      setModeTab("signin");
                      router.replace("/login");
                    }}
                    className="w-full rounded-xl border border-[#e4d2b5] bg-transparent py-2.5 text-xs font-semibold text-[#6B5F57] transition hover:border-[#F36523] hover:text-[#F36523]"
                  >
                    Cancel &amp; Sign Out
                  </button>
                </form>
              )}
            </div>
          </div>
        </div>
      </main>

      {/* Forced Password Change Modal for Newly Invited Staff */}
      {showPasswordChangeModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <form
            onSubmit={handlePasswordChangeSubmit}
            className="w-full max-w-md rounded-2xl border border-[#e4d2b5] dark:border-white/15 bg-white dark:bg-[#121215] p-7 shadow-2xl space-y-4"
          >
            <h2 className="font-[family-name:var(--font-editorial)] text-xl font-bold">
              {passwordRotationTitle}
            </h2>
            <p className="text-xs text-[#5B3712] dark:text-zinc-400">
              For security, please replace your temporary invitation password before opening the Advisor Workspace.
            </p>
            {passwordChangeError && (
              <p className="text-xs text-red-600 dark:text-red-400">{passwordChangeError}</p>
            )}
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New password (min. 8 characters)"
              className="w-full rounded-xl border border-[#e4d2b5] dark:border-white/15 bg-white dark:bg-[#09090B] px-3.5 py-2.5 text-sm"
            />
            <input
              type="password"
              required
              minLength={8}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Confirm new password"
              className="w-full rounded-xl border border-[#e4d2b5] dark:border-white/15 bg-white dark:bg-[#09090B] px-3.5 py-2.5 text-sm"
            />
            <button
              type="submit"
              disabled={isLoading}
              className="w-full rounded-xl bg-[#F5951C] py-3 text-xs font-bold uppercase tracking-widest text-[#09090B]"
            >
              {isLoading ? "Updating..." : "Save & Open Workspace"}
            </button>
          </form>
        </div>
      )}

      <footer className="px-6 py-4 text-center text-xs text-[#5B3712]/70 dark:text-zinc-500 border-t border-[#e4d2b5]/60 dark:border-white/5">
        {`© ${new Date().getFullYear()} Search My Vacation. Bespoke slow-travel journeys & advisory workspace.`}
      </footer>
    </div>
  );
}

export function UnifiedLoginExperience({
  passwordRotationTitle = "First-Time Sign In Detected - Set Permanent Password",
}: {
  passwordRotationTitle?: string;
}) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#FFFDFC] dark:bg-[#09090B] text-sm">
          Loading sign-in...
        </div>
      }
    >
      <UnifiedLoginInner passwordRotationTitle={passwordRotationTitle} />
    </Suspense>
  );
}
