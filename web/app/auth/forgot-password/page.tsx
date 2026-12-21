"use client";

import React, { useState } from "react";
import Link from "next/link";
import Header from "@/components/layout/Header";
import PublicFooter from "@/components/layout/PublicFooter";

export default function ForgotPasswordPage() {
  const [identifier, setIdentifier] = useState("");
  const [channel, setChannel] = useState<"sms" | "email">("sms");
  const [otpSent, setOtpSent] = useState(false);
  const [resetComplete, setResetComplete] = useState(false);
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  async function handleSendOtp(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setIsLoading(true);
    try {
      const res = await fetch("/api/customer/auth/otp/send", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ identifier, channel, purpose: "forgot_password" }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.message || "Could not send reset code.");
      } else {
        setOtpSent(true);
        setSuccess(data.message);
      }
    } catch {
      setError("Network error sending verification code.");
    } finally {
      setIsLoading(false);
    }
  }

  async function handleResetPassword(e: React.FormEvent) {
    e.preventDefault();
    if (isLoading || resetComplete) return;
    setError(null);
    setSuccess(null);
    setIsLoading(true);
    try {
      const res = await fetch("/api/customer/auth/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          identifier,
          channel,
          purpose: "forgot_password",
          code,
          newPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setError(data.message || "Unable to reset password.");
      } else {
        setResetComplete(true);
        setSuccess(data.message || "Password updated. You can now sign in.");
      }
    } catch {
      setError("Network error resetting password.");
    } finally {
      setIsLoading(false);
    }
  }

  return (
    <>
      <Header />
      <main className="flex min-h-[70vh] items-center justify-center bg-[#FFFDFC] px-4 py-12 text-[#2A211C] dark:bg-[#0E0D0C] dark:text-[#F5EFEA]">
        <div className="w-full max-w-md rounded-2xl border border-[#2A211C]/15 bg-white p-8 shadow-xl dark:border-white/15 dark:bg-[#161412]">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#F36523]">
            Account Recovery
          </p>
          <h1 className="mt-2 font-[family-name:var(--font-editorial)] text-2xl font-bold">
            Reset Your Password
          </h1>
          <p className="mt-1 text-xs text-[#2A211C]/70 dark:text-white/70">
            Receive a single-channel 6-digit verification code on your registered mobile or email.
          </p>

          {error && (
            <div className="mt-4 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs text-red-700 dark:text-red-300">
              {error}
            </div>
          )}
          {success && (
            <div className="mt-4 rounded-lg border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs text-emerald-800 dark:text-emerald-300">
              {success}
            </div>
          )}

          {resetComplete ? (
            <div className="mt-6 space-y-4">
              <p className="text-xs leading-5 text-[#2A211C]/80 dark:text-white/80">
                Your password has been updated. Use your new password to sign in to your Search My Vacation workspace.
              </p>
              <Link
                href="/login"
                className="block w-full rounded-full bg-[#F36523] py-2.5 text-center text-xs font-bold uppercase tracking-widest text-white hover:bg-[#B72027]"
              >
                Go to Sign In
              </Link>
            </div>
          ) : !otpSent ? (
            <form onSubmit={handleSendOtp} className="mt-6 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold">Registered Email or Mobile (E.164)</label>
                <input
                  type="text"
                  required
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="you@example.com or +91 90000 00000"
                  className="w-full rounded-lg border border-[#2A211C]/20 bg-white px-3.5 py-2.5 text-sm dark:border-white/15 dark:bg-white/5"
                />
              </div>
              <div className="flex gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => setChannel("sms")}
                  className={`flex-1 rounded-lg border py-2 font-semibold ${
                    channel === "sms"
                      ? "border-[#F36523] bg-[#F36523]/10 text-[#F36523]"
                      : "border-[#2A211C]/15 dark:border-white/15"
                  }`}
                >
                  Send via SMS
                </button>
                <button
                  type="button"
                  onClick={() => setChannel("email")}
                  className={`flex-1 rounded-lg border py-2 font-semibold ${
                    channel === "email"
                      ? "border-[#F36523] bg-[#F36523]/10 text-[#F36523]"
                      : "border-[#2A211C]/15 dark:border-white/15"
                  }`}
                >
                  Send via Email
                </button>
              </div>
              <button
                type="submit"
                disabled={isLoading}
                className="w-full rounded-full bg-[#F36523] py-2.5 text-xs font-bold uppercase tracking-widest text-white hover:bg-[#B72027] disabled:opacity-50"
              >
                {isLoading ? "Sending Code..." : "Send Verification Code"}
              </button>
            </form>
          ) : (
            <form onSubmit={handleResetPassword} className="mt-6 space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold">6-Digit Verification Code</label>
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                  placeholder="Enter 6-digit code"
                  className="w-full rounded-lg border border-[#2A211C]/20 bg-white px-3.5 py-2.5 text-sm tracking-widest dark:border-white/15 dark:bg-white/5"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">New Password (min. 8 characters)</label>
                <input
                  type="password"
                  required
                  minLength={8}
                  maxLength={72}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Create a new password"
                  className="w-full rounded-lg border border-[#2A211C]/20 bg-white px-3.5 py-2.5 text-sm dark:border-white/15 dark:bg-white/5"
                />
                <p className="mt-1 text-[11px] text-[#2A211C]/65 dark:text-white/60">
                  Use at least 8 characters. Avoid common or previously breached passwords.
                </p>
              </div>
              <button
                type="submit"
                disabled={isLoading}
                className="w-full rounded-full bg-[#F36523] py-2.5 text-xs font-bold uppercase tracking-widest text-white hover:bg-[#B72027] disabled:opacity-50"
              >
                {isLoading ? "Updating..." : "Update Password"}
              </button>
              <button
                type="button"
                disabled={isLoading}
                onClick={handleSendOtp}
                className="w-full text-center text-xs font-semibold text-[#F36523] hover:underline disabled:opacity-50"
              >
                Resend Verification Code
              </button>
            </form>
          )}

          <div className="mt-6 text-center text-xs">
            <Link href="/login" className="font-semibold text-[#F36523] hover:underline">
              Back to Sign In
            </Link>
          </div>
        </div>
      </main>
      <PublicFooter />
    </>
  );
}
