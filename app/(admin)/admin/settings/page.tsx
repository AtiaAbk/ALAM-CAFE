"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Save, ShieldCheck, Trash2, KeyRound, Loader2, Clock, Mail, Send } from "lucide-react";
import { ImageUploader } from "@/components/ImageUploader";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { useToast } from "@/components/ToastProvider";
import { RefreshStatusBar } from "@/components/RefreshStatusBar";
import { markUserInteraction, useAutoRefresh } from "@/lib/useAutoRefresh";

interface SettingsData {
  cafeName: string;
  cafeContact: string;
  pickupHoursStart: string;
  pickupHoursEnd: string;
  cafeOpen: boolean;
  paymentQrPath: string;
  paymentInstructions: string;
  refreshIntervalSec: number;
  dataRetentionDays: number;
  lastCleanupAt: string;
  nextCleanupAt: string;
  notifyBrowser: boolean;
  notifySound: boolean;
  emailProvider?: "auto" | "resend" | "brevo";
  emailFrom?: string;
  emailConfigured?: boolean;
  emailSource?: "env" | "settings" | "none";
}

export default function AdminSettingsPage() {
  const router = useRouter();
  const { addToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [cafeName, setCafeName] = useState("");
  const [cafeContact, setCafeContact] = useState("");
  const [pickupHoursStart, setPickupHoursStart] = useState("08:00");
  const [pickupHoursEnd, setPickupHoursEnd] = useState("21:20");
  const [cafeOpen, setCafeOpen] = useState(true);
  const [paymentQrPath, setPaymentQrPath] = useState<string | null>(null);
  const [paymentInstructions, setPaymentInstructions] = useState("");
  const [refreshIntervalSec, setRefreshIntervalSec] = useState(10);
  const [dataRetentionDays, setDataRetentionDays] = useState(7);
  const [lastCleanupAt, setLastCleanupAt] = useState("");
  const [nextCleanupAt, setNextCleanupAt] = useState("");
  const [notifyBrowser, setNotifyBrowser] = useState(true);
  const [notifySound, setNotifySound] = useState(true);

  // Email reset service
  const [emailProvider, setEmailProvider] = useState<"auto" | "resend" | "brevo">("auto");
  const [emailFrom, setEmailFrom] = useState("");
  const [emailApiKey, setEmailApiKey] = useState("");
  const [emailConfigured, setEmailConfigured] = useState(false);
  const [emailSource, setEmailSource] = useState<"env" | "settings" | "none">("none");
  const [testEmailTo, setTestEmailTo] = useState("");
  const [sendingTestEmail, setSendingTestEmail] = useState(false);

  // Admin account email & password
  const [adminEmail, setAdminEmail] = useState("");
  const [emailPassword, setEmailPassword] = useState("");
  const [updatingEmail, setUpdatingEmail] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [changingPassword, setChangingPassword] = useState(false);

  // Cleanup dialog
  const [cleanupDialogOpen, setCleanupDialogOpen] = useState(false);
  const [runningCleanup, setRunningCleanup] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const isDirtyRef = useRef(false);
  const initializedRef = useRef(false);

  const markDirty = useCallback(() => {
    isDirtyRef.current = true;
    setIsDirty(true);
  }, []);

  const applySettings = useCallback((s: SettingsData, forceAll = false) => {
    setLastCleanupAt(s.lastCleanupAt);
    setNextCleanupAt(s.nextCleanupAt);
    setRefreshIntervalSec(s.refreshIntervalSec);

    if (forceAll || !initializedRef.current || !isDirtyRef.current) {
      setCafeName(s.cafeName);
      setCafeContact(s.cafeContact);
      setPickupHoursStart(s.pickupHoursStart);
      setPickupHoursEnd(s.pickupHoursEnd);
      setCafeOpen(s.cafeOpen);
      setPaymentQrPath(s.paymentQrPath ? s.paymentQrPath : null);
      setPaymentInstructions(s.paymentInstructions);
      setDataRetentionDays(s.dataRetentionDays);
      setNotifyBrowser(s.notifyBrowser);
      setNotifySound(s.notifySound);
      setEmailProvider(s.emailProvider ?? "auto");
      setEmailFrom(s.emailFrom ?? "");
      setEmailConfigured(Boolean(s.emailConfigured));
      setEmailSource(s.emailSource ?? "none");
      initializedRef.current = true;
    }
  }, []);

  const fetchSettings = useCallback(
    async (forceAll = false) => {
      const res = await fetch("/api/admin/settings", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      if (data.settings) {
        applySettings(data.settings, forceAll);
        return data.settings.refreshIntervalSec;
      }
    },
    [applySettings]
  );

  useEffect(() => {
    Promise.all([
      fetchSettings(true),
      fetch("/api/admin/account", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data?.email) {
            setAdminEmail(data.email);
            setTestEmailTo((prev) => prev || data.email);
          }
        })
        .catch(() => undefined),
    ]).finally(() => setLoading(false));
  }, [fetchSettings]);

  const { lastUpdated, isRefreshing, isPaused, refreshNow } = useAutoRefresh({
    onRefresh: fetchSettings,
    intervalSec: refreshIntervalSec,
  });

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/admin/settings", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cafeName,
          cafeContact,
          pickupHoursStart,
          pickupHoursEnd,
          cafeOpen,
          paymentQrPath: paymentQrPath ?? "",
          paymentInstructions,
          refreshIntervalSec: Number(refreshIntervalSec),
          dataRetentionDays: Number(dataRetentionDays),
          notifyBrowser,
          notifySound,
          emailProvider,
          emailFrom,
          ...(emailApiKey.trim() ? { emailApiKey: emailApiKey.trim() } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        addToast(data?.error || "Failed to save settings.", "error");
        return;
      }
      isDirtyRef.current = false;
      setIsDirty(false);
      setEmailApiKey("");
      applySettings(data.settings, true);
      addToast("Settings saved.", "success");
    } catch {
      addToast("Network error while saving settings.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleEmailUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setUpdatingEmail(true);
    try {
      const res = await fetch("/api/admin/account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: adminEmail, currentPassword: emailPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        addToast(data?.error || "Unable to update admin email.", "error");
        return;
      }
      if (data?.email) {
        setAdminEmail(data.email);
      }
      setEmailPassword("");
      router.refresh();
      addToast("Admin email updated successfully.", "success");
    } catch {
      addToast("Network error while updating admin email.", "error");
    } finally {
      setUpdatingEmail(false);
    }
  };

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) {
      addToast("New passwords do not match.", "error");
      return;
    }
    setChangingPassword(true);
    try {
      const res = await fetch("/api/admin/password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        addToast(data?.error || "Unable to update password.", "error");
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      addToast("Admin password updated successfully.", "success");
    } catch {
      addToast("Network error while changing password.", "error");
    } finally {
      setChangingPassword(false);
    }
  };

  const handleSendTestEmail = async () => {
    setSendingTestEmail(true);
    try {
      const res = await fetch("/api/admin/email-test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to: testEmailTo || adminEmail }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        addToast(data?.error || "Failed to send test email.", "error");
        return;
      }
      addToast(data?.message || "Test email sent!", "success");
    } catch {
      addToast("Network error while sending test email.", "error");
    } finally {
      setSendingTestEmail(false);
    }
  };

  const handleRunCleanup = async () => {
    setRunningCleanup(true);
    try {
      const res = await fetch("/api/admin/cleanup", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        addToast(data?.error || "Cleanup failed.", "error");
        return;
      }
      const r = data.result;
      addToast(
        `Cleanup complete: ${r.deletedOrders} orders and ${r.deletedFiles} screenshots deleted.`,
        "success"
      );
      setCleanupDialogOpen(false);
      await fetchSettings(false);
    } catch {
      addToast("Network error during cleanup.", "error");
    } finally {
      setRunningCleanup(false);
    }
  };

  const cutoffDateStr = new Date(
    Date.now() - dataRetentionDays * 24 * 60 * 60 * 1000
  ).toLocaleDateString();

  if (loading) {
    return (
      <div className="py-12 text-center text-sm text-stone-500">
        Loading cafe settings...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">Cafe Settings</h1>
          <p className="text-sm text-stone-500">
            Configure cafe hours, payment QR code, refresh cadence, and data retention.
          </p>
        </div>
        <RefreshStatusBar
          lastUpdated={lastUpdated}
          isRefreshing={isRefreshing}
          isPaused={isPaused}
          intervalSec={refreshIntervalSec}
          onRefreshNow={refreshNow}
        />
      </div>

      <form onSubmit={handleSaveSettings} className="grid gap-6 lg:grid-cols-2">
        {/* General & Pickup Hours */}
        <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs space-y-4">
          <h2 className="text-base font-semibold text-stone-900">Cafe Profile & Hours</h2>

          <div>
            <label className="mb-1 block text-sm font-medium text-stone-700">
              Cafe Name
            </label>
            <input
              type="text"
              required
              value={cafeName}
              onChange={(e) => {
                markUserInteraction();
                markDirty();
                setCafeName(e.target.value);
              }}
              className="w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm outline-none focus:border-amber-700"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-stone-700">
              Cafe Contact Info
            </label>
            <input
              type="text"
              value={cafeContact}
              onChange={(e) => {
                markUserInteraction();
                markDirty();
                setCafeContact(e.target.value);
              }}
              placeholder="email or extension"
              className="w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm outline-none focus:border-amber-700"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-sm font-medium text-stone-700">
                Pickup Hours Start
              </label>
              <input
                type="time"
                required
                value={pickupHoursStart}
                onChange={(e) => {
                  markUserInteraction();
                  markDirty();
                  setPickupHoursStart(e.target.value);
                }}
                className="w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm outline-none focus:border-amber-700"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium text-stone-700">
                Pickup Hours End
              </label>
              <input
                type="time"
                required
                value={pickupHoursEnd}
                onChange={(e) => {
                  markUserInteraction();
                  markDirty();
                  setPickupHoursEnd(e.target.value);
                }}
                className="w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm outline-none focus:border-amber-700"
              />
            </div>
          </div>

          <label className="flex items-center justify-between rounded-xl border border-stone-200 bg-stone-50 px-4 py-3">
            <div>
              <span className="block text-sm font-medium text-stone-900">
                Cafe Accepting Orders
              </span>
              <span className="text-xs text-stone-500">
                Disable to pause new customer checkouts temporarily.
              </span>
            </div>
            <input
              type="checkbox"
              checked={cafeOpen}
              onChange={(e) => {
                markUserInteraction();
                markDirty();
                setCafeOpen(e.target.checked);
              }}
              className="h-4 w-4 accent-amber-700"
            />
          </label>
        </section>

        {/* Payment QR & Instructions */}
        <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs space-y-4">
          <h2 className="text-base font-semibold text-stone-900">Payment QR & Instructions</h2>

          <div>
            <label className="mb-1.5 block text-sm font-medium text-stone-700">
              Payment QR Code
            </label>
            <ImageUploader
              value={paymentQrPath}
              onChange={(nextPath) => {
                markDirty();
                setPaymentQrPath(nextPath);
              }}
              purpose="qr"
              label="Upload QR Code"
              helperText="Upload payment QR image (PNG, JPG, WEBP, GIF <= 5 MB)"
              className="h-48 w-full"
            />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-stone-700">
              Payment Instructions
            </label>
            <textarea
              rows={3}
              value={paymentInstructions}
              onChange={(e) => {
                markUserInteraction();
                markDirty();
                setPaymentInstructions(e.target.value);
              }}
              className="w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm outline-none focus:border-amber-700"
            />
          </div>
        </section>

        {/* Auto-refresh & Notifications */}
        <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs space-y-4">
          <h2 className="text-base font-semibold text-stone-900">
            Auto-Refresh & Notifications
          </h2>

          <div>
            <label className="mb-1 block text-sm font-medium text-stone-700">
              Auto-Refresh Interval (seconds)
            </label>
            <input
              type="number"
              min={3}
              max={120}
              required
              value={refreshIntervalSec}
              onChange={(e) => {
                markUserInteraction();
                markDirty();
                setRefreshIntervalSec(Number(e.target.value));
              }}
              className="w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm outline-none focus:border-amber-700"
            />
            <p className="mt-1 text-xs text-stone-500">
              Default is 10 seconds. Connected clients pick up updates on their next poll.
            </p>
          </div>

          <label className="flex items-center justify-between rounded-xl border border-stone-200 bg-stone-50 px-4 py-3">
            <div>
              <span className="block text-sm font-medium text-stone-900">
                Browser Notifications
              </span>
              <span className="text-xs text-stone-500">
                Allow browser notification alerts when orders are ready.
              </span>
            </div>
            <input
              type="checkbox"
              checked={notifyBrowser}
              onChange={(e) => {
                markUserInteraction();
                markDirty();
                setNotifyBrowser(e.target.checked);
              }}
              className="h-4 w-4 accent-amber-700"
            />
          </label>

          <label className="flex items-center justify-between rounded-xl border border-stone-200 bg-stone-50 px-4 py-3">
            <div>
              <span className="block text-sm font-medium text-stone-900">
                Sound Chime (Web Audio)
              </span>
              <span className="text-xs text-stone-500">
                Play a short chime when a READY_FOR_PICKUP notification arrives.
              </span>
            </div>
            <input
              type="checkbox"
              checked={notifySound}
              onChange={(e) => {
                markUserInteraction();
                markDirty();
                setNotifySound(e.target.checked);
              }}
              className="h-4 w-4 accent-amber-700"
            />
          </label>
        </section>

        {/* Storage & Data Retention */}
        <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-stone-900">
              Storage & Data Retention
            </h2>
            <Clock className="h-4 w-4 text-stone-400" />
          </div>

          <div>
            <label className="mb-1 block text-sm font-medium text-stone-700">
              Data Retention Days (1–30)
            </label>
            <input
              type="number"
              min={1}
              max={30}
              required
              value={dataRetentionDays}
              onChange={(e) => {
                markUserInteraction();
                markDirty();
                setDataRetentionDays(Number(e.target.value));
              }}
              className="w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm outline-none focus:border-amber-700"
            />
            <p className="mt-1 text-xs text-stone-500">
              Completed and cancelled orders older than this are auto-deleted. Active orders and user accounts are never deleted.
            </p>
          </div>

          <div className="grid gap-2 rounded-xl border border-stone-200 bg-stone-50 p-3.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-stone-500">Last cleanup:</span>
              <span className="font-medium text-stone-900">
                {lastCleanupAt ? new Date(lastCleanupAt).toLocaleString() : "Never"}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-stone-500">Next scheduled cleanup:</span>
              <span className="font-medium text-stone-900">
                {nextCleanupAt ? new Date(nextCleanupAt).toLocaleString() : "—"}
              </span>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={() => setCleanupDialogOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
            >
              <Trash2 className="h-4 w-4" />
              Run cleanup now
            </button>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-60"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {isDirty ? "Save All Settings*" : "Save All Settings"}
            </button>
          </div>
        </section>

        {/* Password Reset Email Service */}
        <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs space-y-4 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-stone-900">
                Password Reset Email Service
              </h2>
              <p className="text-xs text-stone-500">
                Required for &ldquo;Forgot password?&rdquo; 6-digit verification emails. Supports Resend or Brevo (free Gmail-friendly sender).
              </p>
            </div>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                emailConfigured
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-red-100 text-red-800"
              }`}
            >
              {emailConfigured
                ? `Configured (${emailSource === "env" ? "Cloudflare Secret" : "Saved in Settings"})`
                : "Not Configured"}
            </span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-stone-700">
                Email Provider
              </label>
              <select
                value={emailProvider}
                onChange={(e) => {
                  markUserInteraction();
                  markDirty();
                  setEmailProvider(e.target.value as "auto" | "resend" | "brevo");
                }}
                className="w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm outline-none focus:border-amber-700"
              >
                <option value="auto">Auto-detect from API key</option>
                <option value="brevo">Brevo (300 free emails/day)</option>
                <option value="resend">Resend (requires verified domain)</option>
              </select>
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-stone-700">
                API Key {emailConfigured ? "(leave blank to keep current)" : ""}
              </label>
              <input
                type="password"
                value={emailApiKey}
                onChange={(e) => {
                  markUserInteraction();
                  markDirty();
                  setEmailApiKey(e.target.value);
                }}
                placeholder={emailConfigured ? "••••••••••••" : "re_... or xkeysib-..."}
                className="w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm outline-none focus:border-amber-700"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-1">
              <label className="mb-1 block text-xs font-medium text-stone-700">
                Sender Email (From)
              </label>
              <input
                type="text"
                value={emailFrom}
                onChange={(e) => {
                  markUserInteraction();
                  markDirty();
                  setEmailFrom(e.target.value);
                }}
                placeholder="Institute Cafe <your-email@gmail.com>"
                className="w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm outline-none focus:border-amber-700"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-stone-100 pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <input
                type="email"
                value={testEmailTo}
                onChange={(e) => {
                  markUserInteraction();
                  setTestEmailTo(e.target.value);
                }}
                placeholder="Test recipient email"
                className="w-56 max-w-full rounded-xl border border-stone-300 px-3 py-1.5 text-xs outline-none focus:border-amber-700"
              />
              <button
                type="button"
                disabled={sendingTestEmail}
                onClick={handleSendTestEmail}
                className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-stone-800 hover:bg-stone-50 disabled:opacity-60"
              >
                {sendingTestEmail ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Send className="h-3.5 w-3.5 text-amber-700" />
                )}
                Send Test Email
              </button>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-700 px-5 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-60"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              {isDirty ? "Save Email & Cafe Settings*" : "Save Email & Cafe Settings"}
            </button>
          </div>
        </section>
      </form>

      {/* Admin Email & Password */}
      <section className="space-y-6 rounded-2xl border border-stone-200 bg-white p-6 shadow-xs">
        <div className="flex items-center gap-2">
          <KeyRound className="h-5 w-5 text-amber-700" />
          <h2 className="text-base font-semibold text-stone-900">Admin Email &amp; Password</h2>
        </div>

        <form
          onSubmit={handleEmailUpdate}
          className="grid gap-4 border-b border-stone-100 pb-6 sm:grid-cols-3 sm:items-end"
        >
          <div>
            <label className="mb-1 block text-xs font-medium text-stone-700">
              Admin Login Email
            </label>
            <input
              type="email"
              required
              value={adminEmail}
              onChange={(e) => setAdminEmail(e.target.value)}
              placeholder="admin@example.com"
              className="w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm outline-none focus:border-amber-700"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-stone-700">
              Current Password (Required)
            </label>
            <input
              type="password"
              required
              value={emailPassword}
              onChange={(e) => setEmailPassword(e.target.value)}
              placeholder="Confirm with password"
              className="w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm outline-none focus:border-amber-700"
            />
          </div>
          <button
            type="submit"
            disabled={updatingEmail}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-800 hover:bg-stone-50 disabled:opacity-60"
          >
            {updatingEmail ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Mail className="h-4 w-4 text-amber-700" />
            )}
            Update Admin Email
          </button>
        </form>

        <form onSubmit={handlePasswordChange} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
          <div>
            <label className="mb-1 block text-xs font-medium text-stone-700">
              Current Password
            </label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm outline-none focus:border-amber-700"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-stone-700">
              New Password
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm outline-none focus:border-amber-700"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-stone-700">
              Confirm New Password
            </label>
            <input
              type="password"
              required
              minLength={6}
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm outline-none focus:border-amber-700"
            />
          </div>
          <button
            type="submit"
            disabled={changingPassword}
            className="inline-flex items-center justify-center gap-2 rounded-xl border border-stone-300 bg-stone-900 px-4 py-2 text-sm font-semibold text-white hover:bg-stone-800 disabled:opacity-60"
          >
            {changingPassword ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ShieldCheck className="h-4 w-4" />
            )}
            Update Password
          </button>
        </form>
      </section>

      <ConfirmDialog
        isOpen={cleanupDialogOpen}
        title="Run Storage Cleanup Now"
        message={`This will permanently delete orders older than ${cutoffDateStr} and their screenshots. This cannot be undone.`}
        confirmLabel="Delete Old Orders"
        loading={runningCleanup}
        onConfirm={handleRunCleanup}
        onCancel={() => setCleanupDialogOpen(false)}
      />
    </div>
  );
}
