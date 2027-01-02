"use client";

import { useCallback, useEffect, useState } from "react";

interface StaffDeviceRow {
  id: string;
  user_id: string;
  platform: "web" | "android" | "ios" | string;
  device_model: string | null;
  os_version: string | null;
  app_version: string | null;
  login_at: string;
  last_active_at: string;
  revoked_at: string | null;
  revoke_reason: string | null;
  created_at: string;
  staffName: string;
  staffRole: string;
  staffDeactivated: boolean;
}

interface TeamMemberLookup {
  userId?: string;
  email?: string;
  fullName?: string;
}

function formatTimestamp(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function platformBadge(platform: string) {
  const p = (platform || "web").toLowerCase();
  if (p === "android") {
    return {
      icon: "🤖",
      label: "Android",
      cls: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
    };
  }
  if (p === "ios") {
    return {
      icon: "📱",
      label: "iOS",
      cls: "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30",
    };
  }
  return {
    icon: "🌐",
    label: "Web",
    cls: "bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30",
  };
}

export function ActiveStaffDevicesPanel({
  teamMembers = [],
}: {
  teamMembers?: TeamMemberLookup[];
}) {
  const [devices, setDevices] = useState<StaffDeviceRow[]>([]);
  const [currentDeviceId, setCurrentDeviceId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeviceId, setConfirmDeviceId] = useState<string | null>(null);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [viewFilter, setViewFilter] = useState<"active" | "revoked">("active");
  const [confirmClearRevoked, setConfirmClearRevoked] = useState(false);
  const [clearingRevoked, setClearingRevoked] = useState(false);

  const emailByUserId = new Map<string, string>();
  for (const m of teamMembers) {
    if (m.userId && m.email) {
      emailByUserId.set(m.userId, m.email);
    }
  }

  const loadDevices = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/portal/admin/devices", { cache: "no-store" });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setError(data?.message || "Unable to load active staff devices.");
        return;
      }
      setDevices(Array.isArray(data.devices) ? data.devices : []);
      setCurrentDeviceId(typeof data.currentDeviceId === "string" ? data.currentDeviceId : null);
    } catch {
      setError("Network error while loading staff devices.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDevices();
  }, [loadDevices]);

  async function handleRevoke(deviceId: string) {
    setRevokingId(deviceId);
    setError(null);
    try {
      const res = await fetch(`/api/portal/admin/devices/${encodeURIComponent(deviceId)}/revoke`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        cache: "no-store",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setError(data?.message || "Failed to revoke device session.");
        return;
      }
      setConfirmDeviceId(null);
      await loadDevices();
    } catch {
      setError("Network error while revoking device session.");
    } finally {
      setRevokingId(null);
    }
  }

  async function handleClearRevoked() {
    setClearingRevoked(true);
    setError(null);
    try {
      const res = await fetch("/api/portal/admin/devices", {
        method: "DELETE",
        cache: "no-store",
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok) {
        setError(data?.message || "Failed to clear revoked device history.");
        return;
      }
      setConfirmClearRevoked(false);
      await loadDevices();
    } catch {
      setError("Network error while clearing revoked device history.");
    } finally {
      setClearingRevoked(false);
    }
  }

  const activeCount = devices.filter((d) => !d.revoked_at).length;
  const revokedCount = devices.length - activeCount;
  const visibleDevices = devices.filter((d) =>
    viewFilter === "active" ? !d.revoked_at : Boolean(d.revoked_at)
  );

  return (
    <div className="rounded-2xl border border-[#E2E8F0] dark:border-white/10 bg-white dark:bg-[#121215] p-5 space-y-4 shadow-sm">
      <div className="flex flex-wrap justify-between items-center gap-3">
        <div className="flex items-center gap-2">
          <span className="text-lg">📱</span>
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider text-[#0F172A] dark:text-white">
              Active Staff Devices
            </h3>
            <p className="text-[11px] text-[#475569] dark:text-zinc-400">
              Live mobile & web sessions with instant 1-tap Super Admin revocation
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-xl border border-[#CBD5E1] dark:border-white/15 bg-[#F8FAFC] dark:bg-[#09090B] p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => {
                setViewFilter("active");
                setConfirmClearRevoked(false);
              }}
              className={`px-2.5 py-1 rounded-lg font-bold transition ${
                viewFilter === "active"
                  ? "bg-[#F5951C] text-[#0F172A]"
                  : "text-[#475569] dark:text-zinc-400 hover:text-[#0F172A] dark:hover:text-white"
              }`}
            >
              Active ({activeCount})
            </button>
            <button
              type="button"
              onClick={() => setViewFilter("revoked")}
              className={`px-2.5 py-1 rounded-lg font-bold transition ${
                viewFilter === "revoked"
                  ? "bg-[#F5951C] text-[#0F172A]"
                  : "text-[#475569] dark:text-zinc-400 hover:text-[#0F172A] dark:hover:text-white"
              }`}
            >
              Revoked ({revokedCount})
            </button>
          </div>

          {revokedCount > 0 &&
            (confirmClearRevoked ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={clearingRevoked}
                  onClick={() => void handleClearRevoked()}
                  className="rounded-xl bg-rose-600 hover:bg-rose-500 px-3 py-1 text-xs font-semibold text-white disabled:opacity-50 transition"
                >
                  {clearingRevoked ? "Clearing..." : "Confirm Clear"}
                </button>
                <button
                  type="button"
                  disabled={clearingRevoked}
                  onClick={() => setConfirmClearRevoked(false)}
                  className="rounded-xl border border-[#CBD5E1] dark:border-white/20 px-2.5 py-1 text-xs font-semibold text-[#475569] dark:text-zinc-300 transition"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClearRevoked(true)}
                className="rounded-xl border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 px-3 py-1 text-xs font-semibold text-rose-700 dark:text-rose-300 transition"
              >
                Clear Revoked
              </button>
            ))}

          <button
            type="button"
            onClick={() => void loadDevices()}
            disabled={loading}
            className="rounded-xl border border-[#CBD5E1] dark:border-white/20 bg-black/5 dark:bg-white/5 px-3 py-1 text-xs font-semibold text-[#0F172A] dark:text-white hover:border-[#F5951C] disabled:opacity-50 transition"
          >
            {loading ? "Refreshing..." : "↻ Refresh"}
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-700 dark:text-rose-300 text-xs flex justify-between items-center">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError(null)}
            className="text-[#475569] dark:text-white/40 hover:text-[#0F172A] dark:hover:text-white"
          >
            ✕
          </button>
        </div>
      )}

      {loading && devices.length === 0 ? (
        <div className="p-6 text-center text-xs text-[#64748B] dark:text-zinc-400">
          Loading active staff devices...
        </div>
      ) : visibleDevices.length === 0 ? (
        <div className="p-6 text-center text-xs text-[#64748B] dark:text-zinc-400 rounded-xl bg-[#F8FAFC] dark:bg-[#09090B] border border-[#E2E8F0] dark:border-white/5">
          {viewFilter === "active"
            ? "No active staff device sessions."
            : "No revoked device history."}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
          {visibleDevices.map((d) => {
            const isRevoked = Boolean(d.revoked_at);
            const isSelf = Boolean(currentDeviceId && d.id === currentDeviceId);
            const badge = platformBadge(d.platform);
            const staffEmail = emailByUserId.get(d.user_id);

            return (
              <div
                key={d.id}
                className={`p-3.5 rounded-xl border flex flex-col justify-between space-y-2.5 transition ${
                  isRevoked
                    ? "bg-[#F1F5F9]/60 dark:bg-[#09090B]/50 border-[#E2E8F0] dark:border-white/5 opacity-65"
                    : "bg-[#F8FAFC] dark:bg-[#09090B] border-[#E2E8F0] dark:border-white/10"
                }`}
              >
                <div className="flex justify-between items-start gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <p className="font-bold text-[#0F172A] dark:text-white text-sm truncate">
                        {d.staffName}
                      </p>
                      {isSelf && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30 text-[9px] font-bold">
                          This Device
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-[#475569] dark:text-zinc-400 truncate">
                      {staffEmail || d.staffRole.replace("_", " ")}
                    </p>
                    <p className="text-[10px] text-[#64748B] dark:text-zinc-500 mt-1">
                      {[d.device_model, d.os_version, d.app_version ? `v${d.app_version}` : null]
                        .filter(Boolean)
                        .join(" · ") || "Standard browser / device"}
                    </p>
                  </div>

                  <span
                    className={`shrink-0 text-[10px] font-semibold px-2.5 py-0.5 rounded-full border flex items-center gap-1 ${badge.cls}`}
                  >
                    <span>{badge.icon}</span>
                    <span>{badge.label}</span>
                  </span>
                </div>

                <div className="pt-2 border-t border-[#E2E8F0] dark:border-white/5 flex flex-wrap justify-between items-center gap-2 text-[10px]">
                  <span className="text-[#64748B] dark:text-zinc-500">
                    Last active: <strong className="text-[#0F172A] dark:text-zinc-300">{formatTimestamp(d.last_active_at)}</strong>
                  </span>

                  {isRevoked ? (
                    <span className="px-2 py-0.5 rounded bg-rose-500/10 text-rose-700 dark:text-rose-300 border border-rose-500/20 font-semibold">
                      Revoked ({d.revoke_reason || "revoked"})
                    </span>
                  ) : isSelf ? (
                    <span className="text-emerald-600 dark:text-emerald-400 font-semibold">
                      ● Current Session
                    </span>
                  ) : confirmDeviceId === d.id ? (
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={revokingId === d.id}
                        onClick={() => void handleRevoke(d.id)}
                        className="px-2 py-0.5 rounded bg-rose-600 hover:bg-rose-500 text-white font-semibold disabled:opacity-50 transition"
                      >
                        {revokingId === d.id ? "Revoking..." : "Confirm Revoke"}
                      </button>
                      <button
                        type="button"
                        disabled={revokingId === d.id}
                        onClick={() => setConfirmDeviceId(null)}
                        className="px-2 py-0.5 rounded border border-[#CBD5E1] dark:border-white/15 text-[#475569] dark:text-zinc-300 hover:text-[#0F172A] dark:hover:text-white transition"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeviceId(d.id)}
                      className="px-2.5 py-0.5 rounded bg-rose-500/10 hover:bg-rose-500/20 text-rose-700 dark:text-rose-300 border border-rose-500/30 font-semibold transition"
                    >
                      Revoke Session
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
