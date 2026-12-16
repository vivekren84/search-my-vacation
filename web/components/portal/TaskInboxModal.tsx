"use client";

import { useCallback, useEffect, useState } from "react";
import type { TaskBucket, UnifiedTaskItem } from "@/app/api/portal/crm/task-inbox/route";

interface TaskInboxModalProps {
  isOpen: boolean;
  callerEmail: string;
  onClose: () => void;
  onOpenTrip: (tripId: string) => void;
  onCountChange?: (urgentCount: number) => void;
}

const CATEGORY_BADGES: Record<string, { label: string; cls: string }> = {
  expiring_quote: { label: "Expiring Quote", cls: "bg-rose-100 text-rose-700" },
  follow_up: { label: "Follow-Up", cls: "bg-sky-100 text-sky-700" },
  client_balance: { label: "Client Balance", cls: "bg-amber-100 text-amber-800" },
  vendor_payout: { label: "Vendor Payout", cls: "bg-purple-100 text-purple-700" },
  retargeting: { label: "60-90d Retarget", cls: "bg-emerald-100 text-emerald-700" },
};

export function TaskInboxModal({
  isOpen,
  callerEmail,
  onClose,
  onOpenTrip,
  onCountChange,
}: TaskInboxModalProps) {
  const [tasks, setTasks] = useState<UnifiedTaskItem[]>([]);
  const [canViewTeam, setCanViewTeam] = useState(false);
  const [scope, setScope] = useState<"mine" | "team">("mine");
  const [bucketFilter, setBucketFilter] = useState<"all" | TaskBucket>("all");
  const [loading, setLoading] = useState(false);
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set());
  const [actionError, setActionError] = useState<string | null>(null);

  const loadTasks = useCallback(async () => {
    if (!callerEmail) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/portal/crm/task-inbox?scope=${scope}`, {
        headers: { "x-staff-email": callerEmail },
        cache: "no-store",
      });
      const d = await res.json();
      if (d.ok) {
        setTasks(d.tasks || []);
        setCanViewTeam(Boolean(d.canViewTeam));
        const urgent = (d.counts?.overdue ?? 0) + (d.counts?.today ?? 0);
        onCountChange?.(urgent);
      }
    } finally {
      setLoading(false);
    }
  }, [callerEmail, scope, onCountChange]);

  useEffect(() => {
    if (isOpen || callerEmail) {
      loadTasks();
    }
  }, [isOpen, callerEmail, loadTasks]);

  async function handleTaskAction(task: UnifiedTaskItem, action: "done" | "snooze" | "approve" | "reject") {
    setActionError(null);
    setDismissedIds((prev) => new Set(prev).add(task.id));
    try {
      const res = await fetch("/api/portal/crm/task-inbox", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-staff-email": callerEmail },
        body: JSON.stringify({
          action,
          taskId: task.id,
          tripId: task.tripId,
          taskTitle: task.title,
          snoozeDays: action === "snooze" ? 3 : undefined,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; message?: string };
      if (!res.ok || data.ok === false) {
        setDismissedIds((prev) => {
          const next = new Set(prev);
          next.delete(task.id);
          return next;
        });
        setActionError(data.message || "Failed to update task.");
        return;
      }
      setTasks((prev) => {
        const remaining = prev.filter((t) => t.id !== task.id);
        const urgent = remaining.filter((t) => t.bucket === "overdue" || t.bucket === "today").length;
        onCountChange?.(urgent);
        return remaining;
      });
    } catch {
      setDismissedIds((prev) => {
        const next = new Set(prev);
        next.delete(task.id);
        return next;
      });
      setActionError("Network error while updating task.");
    }
  }

  if (!isOpen) return null;

  const visible = tasks.filter(
    (t) => !dismissedIds.has(t.id) && (bucketFilter === "all" || t.bucket === bucketFilter)
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
      <div className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        <div className="flex items-center justify-between border-b border-slate-200 bg-[#0F263A] px-6 py-4 text-white dark:border-slate-700">
          <div>
            <h2 className="text-lg font-bold">Unified Advisor Follow-Up &amp; Task Inbox</h2>
            <p className="text-xs text-slate-300">
              Prioritized daily queue: enquiry follow-ups, 48h expiring quotes, client collections, vendor payouts &amp; retargeting.
            </p>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg border border-white/20 px-3 py-1.5 text-xs font-semibold text-white hover:bg-white/10"
          >
            Close
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-6 py-3 dark:border-slate-700 dark:bg-slate-800/50">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: "all", label: "All" },
                { id: "overdue", label: "Overdue" },
                { id: "today", label: "Today" },
                { id: "next_7_days", label: "Next 7 Days" },
              ] as const
            ).map((b) => (
              <button
                key={b.id}
                onClick={() => setBucketFilter(b.id)}
                className={`rounded-full px-3 py-1 text-xs font-semibold transition ${
                  bucketFilter === b.id
                    ? "bg-[#F36523] text-white"
                    : "bg-white text-slate-700 hover:bg-slate-100 dark:bg-slate-800 dark:text-slate-200"
                }`}
              >
                {b.label}
              </button>
            ))}
          </div>

          {canViewTeam && (
            <div className="flex items-center gap-1 rounded-lg border border-slate-300 bg-white p-0.5 text-xs dark:border-slate-600 dark:bg-slate-800">
              <button
                onClick={() => setScope("mine")}
                className={`rounded-md px-2.5 py-1 font-semibold ${
                  scope === "mine" ? "bg-[#0F263A] text-white" : "text-slate-600 dark:text-slate-300"
                }`}
              >
                My Tasks
              </button>
              <button
                onClick={() => setScope("team")}
                className={`rounded-md px-2.5 py-1 font-semibold ${
                  scope === "team" ? "bg-[#0F263A] text-white" : "text-slate-600 dark:text-slate-300"
                }`}
              >
                All Team Tasks
              </button>
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-2.5">
          {actionError && (
            <div role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-4 py-2.5 text-xs font-semibold text-rose-800 dark:border-rose-500/40 dark:bg-rose-950/50 dark:text-rose-200">
              {actionError}
            </div>
          )}
          {loading ? (
            <div className="py-10 text-center text-sm text-slate-500">Loading tasks...</div>
          ) : visible.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 py-10 text-center text-sm text-slate-500 dark:border-slate-700">
              You are all caught up in this view.
            </div>
          ) : (
            visible.map((task) => {
              const badge = CATEGORY_BADGES[task.category] || { label: task.category, cls: "bg-slate-100 text-slate-700" };
              return (
                <div
                  key={task.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm sm:flex-row sm:items-center dark:border-slate-700 dark:bg-slate-800/70"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold ${badge.cls}`}>
                        {badge.label}
                      </span>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                          task.bucket === "overdue"
                            ? "bg-rose-600 text-white"
                            : task.bucket === "today"
                              ? "bg-amber-400 text-slate-900"
                              : "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-200"
                        }`}
                      >
                        {task.bucket.replace("_", " ")}
                      </span>
                    </div>
                    <p className="text-sm font-bold text-slate-900 dark:text-white">{task.title}</p>
                    <p className="text-xs text-slate-600 dark:text-slate-300">{task.subtitle}</p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {task.tripId && (
                      <button
                        onClick={() => {
                          onClose();
                          onOpenTrip(task.tripId!);
                        }}
                        className="rounded-lg bg-[#F5951C] px-3 py-1.5 text-xs font-bold text-[#0F172A] hover:bg-[#e08515]"
                      >
                        Open Journey
                      </button>
                    )}
                    {task.id.startsWith("idchg-") || task.id.startsWith("del-") ? (
                      <>
                        <button
                          onClick={() => handleTaskAction(task, "approve")}
                          className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700"
                        >
                          Approve
                        </button>
                        <button
                          onClick={() => handleTaskAction(task, "reject")}
                          className="rounded-lg border border-rose-500 px-3 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-50 dark:text-rose-300 dark:hover:bg-rose-950/40"
                        >
                          Reject
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          onClick={() => handleTaskAction(task, "snooze")}
                          className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 dark:border-slate-600 dark:text-slate-300"
                        >
                          Snooze 3d
                        </button>
                        <button
                          onClick={() => handleTaskAction(task, "done")}
                          className="rounded-lg border border-emerald-600 px-2.5 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300"
                        >
                          Done
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
