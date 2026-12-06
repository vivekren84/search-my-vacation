"use client";

import { useEffect, useRef, useState } from "react";

const LAST_ACTIVITY_STORAGE_KEY = "smv_last_activity_at";

interface SessionIdleGuardProps {
  /** Idle threshold before showing the warning prompt (default: 30 minutes). */
  idleLimitMs?: number;
  /** Grace countdown duration once prompted (default: 2 minutes). */
  graceDurationSeconds?: number;
  /** Callback invoked when the user chooses Log Out or the grace countdown expires. */
  onLogout: () => void;
}

/**
 * Monitors session activity across tabs/sleep using persisted timestamps and
 * wall-clock deadlines. Logs out immediately if idle exceeds limit + grace,
 * or shows a 2-minute confirmation prompt at 30 minutes of inactivity.
 */
export function SessionIdleGuard({
  idleLimitMs = 30 * 60 * 1000,
  graceDurationSeconds = 120,
  onLogout,
}: SessionIdleGuardProps) {
  const lastActivityRef = useRef<number>(Date.now());
  const promptDeadlineRef = useRef<number | null>(null);
  const [showPrompt, setShowPrompt] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(graceDurationSeconds);
  const onLogoutRef = useRef(onLogout);
  onLogoutRef.current = onLogout;

  const graceMs = graceDurationSeconds * 1000;

  useEffect(() => {
    const now = Date.now();
    lastActivityRef.current = now;
    try {
      localStorage.setItem(LAST_ACTIVITY_STORAGE_KEY, String(now));
    } catch {}

    const checkIdle = () => {
      let last = lastActivityRef.current;
      try {
        const stored = Number(localStorage.getItem(LAST_ACTIVITY_STORAGE_KEY) || "0");
        if (stored > last) last = stored;
      } catch {}

      const idleTimeMs = Date.now() - last;

      // If laptop slept or tab was away past limit + grace, log out immediately
      if (idleTimeMs >= idleLimitMs + graceMs) {
        setShowPrompt(false);
        promptDeadlineRef.current = null;
        onLogoutRef.current();
        return;
      }

      if (idleTimeMs >= idleLimitMs && !promptDeadlineRef.current) {
        const deadline = last + idleLimitMs + graceMs;
        promptDeadlineRef.current = deadline;
        setSecondsLeft(Math.max(1, Math.ceil((deadline - Date.now()) / 1000)));
        setShowPrompt(true);
      }
    };

    const handleActivity = () => {
      if (promptDeadlineRef.current) return;
      const t = Date.now();
      lastActivityRef.current = t;
      try {
        localStorage.setItem(LAST_ACTIVITY_STORAGE_KEY, String(t));
      } catch {}
    };

    window.addEventListener("mousemove", handleActivity, { passive: true });
    window.addEventListener("keydown", handleActivity);
    window.addEventListener("click", handleActivity);
    window.addEventListener("scroll", handleActivity, { passive: true });
    window.addEventListener("focus", checkIdle);
    document.addEventListener("visibilitychange", checkIdle);

    const watchdogTimer = setInterval(checkIdle, 10000);

    return () => {
      window.removeEventListener("mousemove", handleActivity);
      window.removeEventListener("keydown", handleActivity);
      window.removeEventListener("click", handleActivity);
      window.removeEventListener("scroll", handleActivity);
      window.removeEventListener("focus", checkIdle);
      document.removeEventListener("visibilitychange", checkIdle);
      clearInterval(watchdogTimer);
    };
  }, [graceMs, graceDurationSeconds, idleLimitMs]);

  useEffect(() => {
    if (!showPrompt || !promptDeadlineRef.current) return;

    const tick = () => {
      const deadline = promptDeadlineRef.current;
      if (!deadline) return;
      const remaining = Math.ceil((deadline - Date.now()) / 1000);
      if (remaining <= 0) {
        promptDeadlineRef.current = null;
        setShowPrompt(false);
        onLogoutRef.current();
        setSecondsLeft(0);
      } else {
        setSecondsLeft(remaining);
      }
    };

    tick();
    const countdown = setInterval(tick, 1000);
    return () => clearInterval(countdown);
  }, [showPrompt]);

  function handleStayOn() {
    const now = Date.now();
    lastActivityRef.current = now;
    promptDeadlineRef.current = null;
    try {
      localStorage.setItem(LAST_ACTIVITY_STORAGE_KEY, String(now));
    } catch {}
    setSecondsLeft(graceDurationSeconds);
    setShowPrompt(false);
  }

  function handleConfirmLogout() {
    promptDeadlineRef.current = null;
    setShowPrompt(false);
    onLogoutRef.current();
  }

  if (!showPrompt) return null;

  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, "0");
  const secs = String(secondsLeft % 60).padStart(2, "0");

  return (
    <div className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="bg-white dark:bg-[#121215] border border-[#E2E8F0] dark:border-white/20 rounded-2xl max-w-md w-full p-6 text-[#0F172A] dark:text-white shadow-2xl space-y-4">
        <div className="flex items-start gap-3">
          <div className="h-10 w-10 rounded-xl bg-amber-500/15 border border-amber-500/30 flex items-center justify-center text-lg shrink-0">
            ⏱️
          </div>
          <div>
            <h3 className="text-base font-bold text-[#0F172A] dark:text-white">
              Session Inactivity Notice
            </h3>
            <p className="text-xs text-[#475569] dark:text-zinc-400 mt-1 leading-relaxed">
              Your session has been inactive for the last 30 minutes. It will end in the next 2 minutes. Please confirm if you would like to stay on.
            </p>
          </div>
        </div>

        <div className="p-3.5 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-[#E2E8F0] dark:border-white/10 flex items-center justify-between">
          <span className="text-xs font-semibold text-[#475569] dark:text-zinc-400">
            Auto-logout countdown
          </span>
          <span className="font-mono text-lg font-bold text-[#F5951C]">
            {mins}:{secs}
          </span>
        </div>

        <div className="flex gap-2 pt-2">
          <button
            type="button"
            onClick={handleConfirmLogout}
            className="flex-1 rounded-xl border border-[#E2E8F0] dark:border-white/15 py-2.5 text-xs font-semibold hover:bg-black/5 dark:hover:bg-white/5"
          >
            Log Out
          </button>
          <button
            type="button"
            onClick={handleStayOn}
            className="flex-1 rounded-xl bg-[#F5951C] py-2.5 text-xs font-bold text-[#0E0D0C] hover:bg-[#F5951C]/90"
          >
            Stay Signed In
          </button>
        </div>
      </div>
    </div>
  );
}
