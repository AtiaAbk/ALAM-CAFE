"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  BellRing,
  Ban,
  ChevronRight,
  Clock,
  CreditCard,
  Loader2,
  QrCode,
  Save,
  Star,
  User as UserIcon,
} from "lucide-react";
import { formatCurrency } from "@/lib/constants";
import { ImageUploader } from "@/components/ImageUploader";
import { UploadedImage } from "@/components/UploadedImage";
import { Lightbox } from "@/components/Lightbox";
import { StatusBadge } from "@/components/StatusBadge";
import { EmptyState } from "@/components/EmptyState";
import { RefreshStatusBar } from "@/components/RefreshStatusBar";
import { useToast } from "@/components/ToastProvider";
import { markUserInteraction, useAutoRefresh } from "@/lib/useAutoRefresh";
import { validateAlamId, validateFullName } from "@/lib/validation";

interface CustomerProfile {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  alamId: string | null;
  refundQrPath: string | null;
  isFavorite: boolean;
  isBlacklisted: boolean;
  blacklistReason: string | null;
  createdAt: string;
}

interface DashboardOrder {
  id: string;
  status: string;
  total: number;
  proposedPickupTime: string;
  approvedPickupTime: string | null;
  paymentScreenshotPath: string | null;
  createdAt: string;
  updatedAt: string;
  items: {
    id: string;
    quantity: number;
    unitPrice: number;
    itemNameSnapshot: string;
    variantLabelSnapshot: string | null;
  }[];
}

interface DashboardSummary {
  totalOrders: number;
  activeOrders: number;
  completedOrders: number;
  totalSpent: number;
}

export default function CustomerDashboardPage() {
  const { addToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [orders, setOrders] = useState<DashboardOrder[]>([]);
  const [summary, setSummary] = useState<DashboardSummary>({
    totalOrders: 0,
    activeOrders: 0,
    completedOrders: 0,
    totalSpent: 0,
  });
  const [lastBellAt, setLastBellAt] = useState<string | null>(null);
  const [intervalSec, setIntervalSec] = useState(10);
  const [cafeContact, setCafeContact] = useState("");

  // Editable fields (initialized once so polling does not wipe unsaved edits)
  const [formInitialized, setFormInitialized] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [alamId, setAlamId] = useState("");
  const [refundQrPath, setRefundQrPath] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [ringing, setRinging] = useState(false);
  const [qrLightboxOpen, setQrLightboxOpen] = useState(false);

  const fetchDashboard = useCallback(async () => {
    const res = await fetch("/api/customer/profile", { cache: "no-store" });
    if (!res.ok) return false;
    const data = await res.json();

    if (data.profile) {
      setProfile(data.profile);
      if (!formInitialized) {
        setName(data.profile.name ?? "");
        setPhone(data.profile.phone ?? "");
        setAlamId(data.profile.alamId ?? "");
        setRefundQrPath(data.profile.refundQrPath ?? null);
        setFormInitialized(true);
      }
    }
    setOrders(data.orders ?? []);
    if (data.summary) setSummary(data.summary);
    setLastBellAt(data.lastBellRing?.createdAt ?? null);
    if (data.settings?.cafeContact) setCafeContact(data.settings.cafeContact);
    if (typeof data.settings?.refreshIntervalSec === "number") {
      setIntervalSec(data.settings.refreshIntervalSec);
      return data.settings.refreshIntervalSec;
    }
  }, [formInitialized]);

  useEffect(() => {
    fetchDashboard().finally(() => setLoading(false));
  }, [fetchDashboard]);

  const { lastUpdated, isRefreshing, isPaused, refreshNow } = useAutoRefresh({
    onRefresh: fetchDashboard,
    intervalSec,
  });

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();

    const nameCheck = validateFullName(name);
    if (!nameCheck.valid) {
      addToast(nameCheck.error || "Invalid full name.", "error");
      return;
    }

    if (alamId.trim()) {
      const alamCheck = validateAlamId(alamId);
      if (!alamCheck.valid) {
        addToast(alamCheck.error || "Invalid ALAM ID.", "error");
        return;
      }
    }

    setSaving(true);
    try {
      const res = await fetch("/api/customer/profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: nameCheck.value,
          phone: phone.trim(),
          alamId: alamId.trim() || null,
          refundQrPath: refundQrPath ?? "",
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        addToast(data?.error || "Could not update profile.", "error");
        return;
      }
      setProfile(data.profile);
      setName(data.profile.name ?? "");
      setPhone(data.profile.phone ?? "");
      setAlamId(data.profile.alamId ?? "");
      setRefundQrPath(data.profile.refundQrPath ?? null);
      addToast("Dashboard profile and refund QR updated!", "success");
    } catch {
      addToast("Network error while saving profile.", "error");
    } finally {
      setSaving(false);
    }
  };

  const handleRingBell = async () => {
    if (ringing) return;
    setRinging(true);
    try {
      const res = await fetch("/api/customer/bell", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json();
      if (!res.ok) {
        addToast(data?.error || "Could not ring bell.", "warning");
        return;
      }
      setLastBellAt(data.ring?.createdAt ?? new Date().toISOString());
      addToast("Bell rung! Cafe admin will see your name and payment details.", "success");
    } catch {
      addToast("Network error while ringing bell.", "error");
    } finally {
      setRinging(false);
    }
  };

  if (loading) {
    return (
      <div className="py-12 text-center text-sm text-stone-500">
        Loading your dashboard...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">Customer Dashboard</h1>
          <p className="text-sm text-stone-500">
            Manage your profile, upload your refund QR code, ring the cafe bell, and view your order history.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <RefreshStatusBar
            lastUpdated={lastUpdated}
            isRefreshing={isRefreshing}
            isPaused={isPaused}
            intervalSec={intervalSec}
            onRefreshNow={refreshNow}
          />
          <button
            type="button"
            onClick={handleRingBell}
            disabled={ringing}
            className="inline-flex items-center gap-2 rounded-xl bg-amber-700 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-amber-800 disabled:opacity-60"
          >
            <BellRing className={`h-4 w-4 ${ringing ? "animate-bounce" : ""}`} />
            Ring Cafe Bell
          </button>
        </div>
      </div>

      {profile?.isBlacklisted ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-red-300 bg-red-50 p-4 text-red-900"
        >
          <Ban className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
          <div>
            <p className="font-bold">Your account is blacklisted — contact the cafe</p>
            {profile.blacklistReason ? (
              <p className="mt-0.5 text-sm">Reason: {profile.blacklistReason}</p>
            ) : null}
            {cafeContact ? (
              <p className="mt-0.5 text-xs text-red-700">Contact: {cafeContact}</p>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* Summary KPIs */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
            Total Orders
          </p>
          <p className="mt-1 text-2xl font-extrabold text-stone-900">
            {summary.totalOrders}
          </p>
        </div>
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
            Active Orders
          </p>
          <p className="mt-1 text-2xl font-extrabold text-amber-950">
            {summary.activeOrders}
          </p>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
            Total Spent
          </p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-stone-900">
            {formatCurrency(summary.totalSpent)}
          </p>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
            Refund QR Code
          </p>
          <p
            className={`mt-1 text-sm font-bold ${
              profile?.refundQrPath ? "text-emerald-700" : "text-stone-400"
            }`}
          >
            {profile?.refundQrPath ? "Uploaded & Ready" : "Not uploaded yet"}
          </p>
          {lastBellAt ? (
            <p className="mt-1 text-[11px] text-stone-500">
              Last bell: {new Date(lastBellAt).toLocaleTimeString()}
            </p>
          ) : null}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Customer Info & Refund QR */}
        <section className="space-y-4 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:p-6 lg:col-span-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <UserIcon className="h-5 w-5 text-amber-700" />
              <h2 className="text-base font-bold text-stone-900">Your Information &amp; Refund QR</h2>
            </div>
            {profile?.isFavorite ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                <Star className="h-3 w-3 fill-amber-500 text-amber-500" />
                Favorite
              </span>
            ) : null}
          </div>

          <form onSubmit={handleSaveProfile} className="space-y-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-stone-700">
                Email
              </label>
              <input
                type="email"
                disabled
                value={profile?.email ?? ""}
                className="w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2 text-sm text-stone-500"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-stone-700">
                Full Name *
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={name}
                onChange={(e) => {
                  markUserInteraction();
                  setName(e.target.value);
                }}
                className="w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm outline-none focus:border-amber-700"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-medium text-stone-700">
                  Phone
                </label>
                <input
                  type="tel"
                  value={phone}
                  onChange={(e) => {
                    markUserInteraction();
                    setPhone(e.target.value);
                  }}
                  placeholder="+60 12-345 6789"
                  className="w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm outline-none focus:border-amber-700"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-stone-700">
                  ALAM ID
                </label>
                <input
                  type="text"
                  value={alamId}
                  onChange={(e) => {
                    markUserInteraction();
                    setAlamId(e.target.value);
                  }}
                  placeholder="4–30 alphanumeric"
                  className="w-full rounded-xl border border-stone-300 px-3.5 py-2 font-mono text-sm outline-none focus:border-amber-700"
                />
              </div>
            </div>

            <div className="space-y-2 rounded-xl border border-stone-200 bg-stone-50/70 p-4">
              <div className="flex items-center gap-2">
                <QrCode className="h-4 w-4 text-amber-700" />
                <span className="text-sm font-semibold text-stone-900">
                  Your Refund QR Code
                </span>
              </div>
              <p className="text-xs leading-relaxed text-stone-500">
                Upload your personal bank / DuitNow / e-wallet QR code so the cafe admin can view it and refund your money if needed.
              </p>

              <ImageUploader
                value={refundQrPath}
                onChange={(nextPath) => {
                  markUserInteraction();
                  setRefundQrPath(nextPath);
                }}
                purpose="refund_qr"
                label="Upload Refund QR Code"
                helperText="PNG, JPG, WEBP, GIF (max 5 MB)"
                className="h-44 w-full"
              />

              {profile?.refundQrPath ? (
                <div className="pt-1">
                  <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-stone-500">
                    Saved Refund QR Preview (Click to zoom)
                  </p>
                  <UploadedImage
                    path={profile.refundQrPath}
                    alt="Saved Refund QR"
                    className="h-32 w-full"
                    imgClassName="h-full w-full object-contain bg-white p-1"
                    onClick={() => setQrLightboxOpen(true)}
                  />
                </div>
              ) : null}
            </div>

            <button
              type="submit"
              disabled={saving}
              className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-60"
            >
              {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
              Save Profile &amp; Refund QR
            </button>
          </form>
        </section>

        {/* Right: Order History */}
        <section className="space-y-4 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-bold text-stone-900">Order History</h2>
              <p className="text-xs text-stone-500">
                Click any order to view details, upload screenshots, or cancel within 5 minutes.
              </p>
            </div>
            <Link
              href="/menu"
              className="rounded-lg bg-stone-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-stone-800"
            >
              Order Food
            </Link>
          </div>

          {orders.length === 0 ? (
            <EmptyState
              icon={CreditCard}
              title="No order history yet"
              description="Once you place an order, your items, payment timestamps, and status updates will appear here."
              action={
                <Link
                  href="/menu"
                  className="inline-flex rounded-xl bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800"
                >
                  Browse Menu
                </Link>
              }
            />
          ) : (
            <div className="space-y-3">
              {orders.map((order) => (
                <Link
                  key={order.id}
                  href={`/orders/${order.id}`}
                  className="block rounded-xl border border-stone-200 bg-stone-50/40 p-4 transition hover:border-amber-600 hover:bg-white hover:shadow-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-xs font-bold text-stone-600">
                          #{order.id.slice(-8)}
                        </span>
                        <StatusBadge status={order.status} />
                      </div>
                      <p className="text-sm font-semibold text-stone-900">
                        {order.items
                          .map(
                            (i) =>
                              `${i.quantity}× ${i.itemNameSnapshot}${
                                i.variantLabelSnapshot ? ` (${i.variantLabelSnapshot})` : ""
                              }`
                          )
                          .join(", ")}
                      </p>
                      <div className="flex flex-wrap items-center gap-4 text-xs text-stone-500">
                        <span className="inline-flex items-center gap-1">
                          <Clock className="h-3.5 w-3.5" />
                          Paid / Placed: {new Date(order.createdAt).toLocaleString()}
                        </span>
                        <span>
                          Pickup:{" "}
                          {new Date(
                            order.approvedPickupTime ?? order.proposedPickupTime
                          ).toLocaleString()}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      <span className="font-mono text-base font-bold text-amber-800">
                        {formatCurrency(order.total)}
                      </span>
                      <ChevronRight className="h-4 w-4 text-stone-400" />
                    </div>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>

      <Lightbox
        isOpen={qrLightboxOpen}
        path={profile?.refundQrPath ?? null}
        onClose={() => setQrLightboxOpen(false)}
      />
    </div>
  );
}
