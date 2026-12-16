"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Search,
  Star,
  Ban,
  CheckCircle2,
  Edit2,
  History,
  Users,
  X,
  BellRing,
  QrCode,
  CreditCard,
  Check,
  Receipt,
} from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { StatusBadge } from "@/components/StatusBadge";
import { RefreshStatusBar } from "@/components/RefreshStatusBar";
import { Lightbox } from "@/components/Lightbox";
import { UploadedImage } from "@/components/UploadedImage";
import { useToast } from "@/components/ToastProvider";
import { useAutoRefresh, useInteractionLock } from "@/lib/useAutoRefresh";
import { formatCurrency } from "@/lib/constants";

interface CustomerOrderSummary {
  id: string;
  status: string;
  total: number;
  customerNameSnapshot: string;
  alamIdSnapshot: string;
  proposedPickupTime: string;
  createdAt: string;
}

interface CustomerRow {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  alamId: string | null;
  refundQrPath: string | null;
  isFavorite: boolean;
  isBlacklisted: boolean;
  blacklistReason: string | null;
  orderCount: number;
  totalSpent: number;
  avgRatingGiven: number | null;
  activeBellRing: {
    id: string;
    orderId: string | null;
    note: string | null;
    createdAt: string;
  } | null;
  latestPayment: {
    hasMadePayment: boolean;
    paymentStatusLabel: string;
    orderId: string | null;
    orderStatus: string | null;
    total: number | null;
    paidAt: string | null;
    paymentScreenshotPath: string | null;
    foodItems: {
      name: string;
      variant: string | null;
      quantity: number;
      unitPrice: number;
    }[];
  };
  recentOrders: CustomerOrderSummary[];
}

export default function AdminCustomersPage() {
  const { addToast } = useToast();
  const [customers, setCustomers] = useState<CustomerRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [intervalSec, setIntervalSec] = useState(10);

  // Inline ALAM ID edit
  const [editingAlamUserId, setEditingAlamUserId] = useState<string | null>(null);
  const [alamDraft, setAlamDraft] = useState("");

  // Blacklist dialog
  const [blacklistTarget, setBlacklistTarget] = useState<CustomerRow | null>(null);
  const [blacklistReason, setBlacklistReason] = useState("");
  const [savingBlacklist, setSavingBlacklist] = useState(false);

  // Order history modal & image lightbox
  const [historyCustomer, setHistoryCustomer] = useState<CustomerRow | null>(null);
  const [lightboxPath, setLightboxPath] = useState<string | null>(null);
  const [acknowledgingBellId, setAcknowledgingBellId] = useState<string | null>(null);
  useInteractionLock(Boolean(historyCustomer) || Boolean(lightboxPath));

  const fetchCustomers = useCallback(async () => {
    const [custRes, settingsRes] = await Promise.all([
      fetch(`/api/admin/customers?q=${encodeURIComponent(search)}`, {
        cache: "no-store",
      }),
      fetch("/api/admin/settings", { cache: "no-store" }),
    ]);

    if (!custRes.ok) {
      return false;
    }
    const data = await custRes.json();
    setCustomers(data.customers ?? []);
    if (settingsRes.ok) {
      const sData = await settingsRes.json();
      if (typeof sData?.settings?.refreshIntervalSec === "number") {
        setIntervalSec(sData.settings.refreshIntervalSec);
        return sData.settings.refreshIntervalSec;
      }
    }
  }, [search]);

  useEffect(() => {
    fetchCustomers().finally(() => setLoading(false));
  }, [fetchCustomers]);

  const { lastUpdated, isRefreshing, isPaused, refreshNow } = useAutoRefresh({
    onRefresh: fetchCustomers,
    intervalSec,
  });

  const handleSaveAlamId = async (customerId: string) => {
    const res = await fetch(`/api/admin/customers/${customerId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ alamId: alamDraft }),
    });
    const data = await res.json();
    if (!res.ok) {
      addToast(data?.error || "Invalid ALAM ID.", "error");
      return;
    }
    setEditingAlamUserId(null);
    addToast("ALAM ID updated.", "success");
    await fetchCustomers();
  };

  const handleToggleFavorite = async (c: CustomerRow) => {
    const res = await fetch(`/api/admin/customers/${c.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isFavorite: !c.isFavorite }),
    });
    if (res.ok) {
      addToast(
        !c.isFavorite ? `${c.name} marked as favorite.` : `${c.name} unfavorited.`,
        "info"
      );
      await fetchCustomers();
    }
  };

  const handleBlacklistSubmit = async () => {
    if (!blacklistTarget) return;
    if (!blacklistReason.trim()) {
      addToast("Please enter a blacklist reason.", "error");
      return;
    }
    setSavingBlacklist(true);
    try {
      const res = await fetch(`/api/admin/customers/${blacklistTarget.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          isBlacklisted: true,
          blacklistReason: blacklistReason.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        addToast(data?.error || "Failed to blacklist customer.", "error");
        return;
      }
      addToast(`${blacklistTarget.name} blacklisted.`, "warning");
      setBlacklistTarget(null);
      setBlacklistReason("");
      await fetchCustomers();
    } finally {
      setSavingBlacklist(false);
    }
  };

  const handleUnblacklist = async (c: CustomerRow) => {
    const res = await fetch(`/api/admin/customers/${c.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isBlacklisted: false }),
    });
    if (res.ok) {
      addToast(`${c.name} removed from blacklist.`, "success");
      await fetchCustomers();
    }
  };

  const handleAcknowledgeBell = async (bellId: string, customerName: string) => {
    setAcknowledgingBellId(bellId);
    try {
      const res = await fetch(`/api/admin/bell/${bellId}`, {
        method: "PATCH",
      });
      if (!res.ok) {
        addToast("Failed to dismiss bell alert.", "error");
        return;
      }
      addToast(`Acknowledged bell from ${customerName}.`, "info");
      await fetchCustomers();
    } finally {
      setAcknowledgingBellId(null);
    }
  };

  const ringingCustomers = customers.filter((c) => Boolean(c.activeBellRing));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">Customers</h1>
          <p className="text-sm text-stone-500">
            Search customers, edit ALAM IDs, mark favorites, or manage blacklisting.
          </p>
        </div>
        <RefreshStatusBar
          lastUpdated={lastUpdated}
          isRefreshing={isRefreshing}
          isPaused={isPaused}
          intervalSec={intervalSec}
          onRefreshNow={refreshNow}
        />
      </div>

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by name, email, or ALAM ID..."
          className="w-full rounded-xl border border-stone-300 bg-white py-2.5 pl-10 pr-4 text-sm outline-none focus:border-amber-700"
        />
      </div>

      {ringingCustomers.length > 0 ? (
        <div className="space-y-3 rounded-2xl border-2 border-amber-400 bg-amber-50/90 p-4 shadow-md">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-flex h-8 w-8 animate-bounce items-center justify-center rounded-full bg-amber-600 text-white">
                <BellRing className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-sm font-bold text-amber-950">
                  Customers Ringing Bell ({ringingCustomers.length})
                </h2>
                <p className="text-xs text-amber-800">
                  Review their payment status, ordered food, payment timestamp, or refund QR below.
                </p>
              </div>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {ringingCustomers.map((c) => {
              const ring = c.activeBellRing!;
              const lp = c.latestPayment;
              return (
                <div
                  key={ring.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-amber-300 bg-white p-4 shadow-xs"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-base font-bold text-stone-900">
                            {c.name}
                          </span>
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                            ALAM ID: {c.alamId || "Not set"}
                          </span>
                        </div>
                        <p className="text-[11px] text-stone-500">
                          Rang at {new Date(ring.createdAt).toLocaleString()}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={acknowledgingBellId === ring.id}
                        onClick={() => handleAcknowledgeBell(ring.id, c.name)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-stone-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-stone-800 disabled:opacity-60"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Dismiss
                      </button>
                    </div>

                    <div className="rounded-lg bg-stone-50 p-2.5 text-xs space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                            lp.hasMadePayment
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-red-100 text-red-800"
                          }`}
                        >
                          <CreditCard className="h-3 w-3" />
                          {lp.hasMadePayment ? "Payment Made" : "Not Paid"} —{" "}
                          {lp.paymentStatusLabel}
                        </span>
                        {lp.total !== null ? (
                          <span className="font-mono font-bold text-stone-900">
                            {formatCurrency(lp.total)}
                          </span>
                        ) : null}
                      </div>

                      {lp.foodItems.length > 0 ? (
                        <p className="text-stone-700">
                          <span className="font-semibold">Food: </span>
                          {lp.foodItems
                            .map(
                              (it) =>
                                `${it.quantity}× ${it.name}${it.variant ? ` (${it.variant})` : ""}`
                            )
                            .join(", ")}
                        </p>
                      ) : (
                        <p className="text-stone-500">No food order found yet.</p>
                      )}

                      {lp.paidAt ? (
                        <p className="text-[11px] text-stone-500">
                          Payment Date &amp; Time: {new Date(lp.paidAt).toLocaleString()}
                        </p>
                      ) : null}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    {lp.orderId ? (
                      <Link
                        href={`/admin/orders/${lp.orderId}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50"
                      >
                        Order #{lp.orderId.slice(-8)}
                      </Link>
                    ) : null}
                    {lp.paymentScreenshotPath ? (
                      <button
                        type="button"
                        onClick={() => setLightboxPath(lp.paymentScreenshotPath)}
                        className="inline-flex items-center gap-1 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-800 hover:bg-sky-100"
                      >
                        <Receipt className="h-3.5 w-3.5" />
                        Payment Proof
                      </button>
                    ) : null}
                    {c.refundQrPath ? (
                      <button
                        type="button"
                        onClick={() => setLightboxPath(c.refundQrPath)}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100"
                      >
                        <QrCode className="h-3.5 w-3.5" />
                        Refund QR
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {loading ? (
        <div className="py-12 text-center text-sm text-stone-500">
          Loading customers...
        </div>
      ) : customers.length === 0 ? (
        <EmptyState
          icon={Users}
          title="No customers found"
          description="Registered customers will appear here."
        />
      ) : (
        <>
          {/* Mobile & Tablet Cards */}
          <div className="space-y-3 lg:hidden">
            {customers.map((c) => (
              <div
                key={c.id}
                className={`rounded-2xl border p-4 shadow-xs space-y-3 ${
                  c.activeBellRing
                    ? "border-amber-400 bg-amber-50/70"
                    : "border-stone-200 bg-white"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-stone-900">{c.name}</span>
                      {c.activeBellRing ? (
                        <span className="inline-flex animate-pulse items-center gap-1 rounded-full bg-amber-600 px-2 py-0.5 text-[10px] font-bold uppercase text-white">
                          <BellRing className="h-3 w-3" />
                          Ringing
                        </span>
                      ) : null}
                      {c.isFavorite ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                          <Star className="h-3 w-3 fill-amber-500 text-amber-500" />
                          Favorite
                        </span>
                      ) : null}
                      {c.isBlacklisted ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-[10px] font-semibold text-red-800">
                          <Ban className="h-3 w-3" />
                          Blacklisted
                        </span>
                      ) : null}
                    </div>
                    <p className="truncate text-xs text-stone-500">
                      {c.email} {c.phone ? `· ${c.phone}` : ""}
                    </p>
                  </div>

                  <div className="text-right text-xs">
                    <p className="font-mono font-bold text-stone-900">
                      {formatCurrency(c.totalSpent)}
                    </p>
                    <p className="text-stone-500">
                      {c.orderCount} orders{c.avgRatingGiven !== null ? ` · ${c.avgRatingGiven.toFixed(1)}★` : ""}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-stone-50 px-3 py-2 text-xs">
                  {editingAlamUserId === c.id ? (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <input
                        type="text"
                        value={alamDraft}
                        onChange={(e) => setAlamDraft(e.target.value)}
                        placeholder="ALAM ID"
                        className="w-32 rounded-lg border border-stone-300 bg-white px-2 py-1 font-mono text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveAlamId(c.id)}
                        className="rounded-lg bg-amber-700 px-2.5 py-1 text-xs font-semibold text-white"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingAlamUserId(null)}
                        className="rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-xs"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center gap-1.5">
                      <span className="text-stone-500">ALAM ID:</span>
                      <span className="font-mono font-semibold text-stone-800">
                        {c.alamId || "Not set"}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingAlamUserId(c.id);
                          setAlamDraft(c.alamId ?? "");
                        }}
                        className="rounded p-1 text-stone-400 hover:bg-stone-200 hover:text-stone-700"
                        title="Edit ALAM ID"
                      >
                        <Edit2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  )}

                  {c.refundQrPath ? (
                    <button
                      type="button"
                      onClick={() => setLightboxPath(c.refundQrPath)}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800"
                    >
                      <QrCode className="h-3.5 w-3.5" />
                      Refund QR
                    </button>
                  ) : (
                    <span className="text-stone-400">No Refund QR</span>
                  )}
                </div>

                {c.latestPayment.orderId ? (
                  <div className="rounded-xl border border-stone-200 bg-white p-2.5 text-xs space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                          c.latestPayment.hasMadePayment
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-red-100 text-red-800"
                        }`}
                      >
                        {c.latestPayment.hasMadePayment ? "Paid" : "Unpaid"}
                      </span>
                      <span className="text-[11px] text-stone-600">
                        {c.latestPayment.paymentStatusLabel}
                      </span>
                    </div>
                    {c.latestPayment.foodItems.length > 0 ? (
                      <p className="text-stone-700">
                        {c.latestPayment.foodItems
                          .map((it) => `${it.quantity}× ${it.name}`)
                          .join(", ")}
                      </p>
                    ) : null}
                    {c.latestPayment.paidAt ? (
                      <p className="text-[11px] text-stone-400">
                        {new Date(c.latestPayment.paidAt).toLocaleString()}
                      </p>
                    ) : null}
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <button
                    type="button"
                    onClick={() => handleToggleFavorite(c)}
                    className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium ${
                      c.isFavorite
                        ? "border-amber-300 bg-amber-50 text-amber-800"
                        : "border-stone-200 bg-white text-stone-700"
                    }`}
                  >
                    <Star className="h-3.5 w-3.5" />
                    {c.isFavorite ? "Unfavorite" : "Favorite"}
                  </button>

                  {c.isBlacklisted ? (
                    <button
                      type="button"
                      onClick={() => handleUnblacklist(c)}
                      className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-xs font-medium text-emerald-800"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Unblacklist
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setBlacklistTarget(c);
                        setBlacklistReason("");
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5 text-xs font-medium text-red-700"
                    >
                      <Ban className="h-3.5 w-3.5" />
                      Blacklist
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setHistoryCustomer(c)}
                    className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1.5 text-xs font-medium text-stone-700"
                  >
                    <History className="h-3.5 w-3.5" />
                    Orders
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Desktop Table */}
          <div className="hidden overflow-x-auto rounded-2xl border border-stone-200 bg-white shadow-xs lg:block">
          <table className="min-w-full divide-y divide-stone-200 text-sm">
            <thead className="bg-stone-50 text-left text-xs font-semibold uppercase tracking-wide text-stone-500">
              <tr>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3">ALAM ID</th>
                <th className="px-4 py-3">Latest Payment &amp; Food</th>
                <th className="px-4 py-3">Refund QR</th>
                <th className="px-4 py-3">Orders</th>
                <th className="px-4 py-3">Total Spent</th>
                <th className="px-4 py-3">Avg Rating</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {customers.map((c) => (
                <tr
                  key={c.id}
                  className={
                    c.activeBellRing
                      ? "bg-amber-50/90 ring-1 ring-inset ring-amber-300 hover:bg-amber-100/70"
                      : "hover:bg-stone-50/70"
                  }
                >
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-stone-900">{c.name}</span>
                      {c.activeBellRing ? (
                        <span className="inline-flex animate-pulse items-center gap-1 rounded-full bg-amber-600 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-white shadow-xs">
                          <BellRing className="h-3 w-3" />
                          Ringing
                        </span>
                      ) : null}
                    </div>
                    <div className="text-xs text-stone-500">{c.email}</div>
                  </td>
                  <td className="px-4 py-3 text-stone-600">{c.phone || "—"}</td>
                  <td className="px-4 py-3">
                    {editingAlamUserId === c.id ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={alamDraft}
                          onChange={(e) => setAlamDraft(e.target.value)}
                          placeholder="ALAM ID"
                          className="w-32 rounded-lg border border-stone-300 px-2 py-1 text-xs font-mono"
                        />
                        <button
                          type="button"
                          onClick={() => handleSaveAlamId(c.id)}
                          className="rounded-lg bg-amber-700 px-2 py-1 text-xs font-semibold text-white"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingAlamUserId(null)}
                          className="rounded-lg border border-stone-200 px-2 py-1 text-xs"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <span className="font-mono text-xs font-medium text-stone-800">
                          {c.alamId || "Not set"}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingAlamUserId(c.id);
                            setAlamDraft(c.alamId ?? "");
                          }}
                          className="rounded p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
                          title="Edit ALAM ID"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {c.latestPayment.orderId ? (
                      <div className="max-w-xs space-y-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                              c.latestPayment.hasMadePayment
                                ? "bg-emerald-100 text-emerald-800"
                                : "bg-red-100 text-red-800"
                            }`}
                          >
                            {c.latestPayment.hasMadePayment ? "Paid" : "Unpaid"}
                          </span>
                          <span className="text-[11px] text-stone-600">
                            {c.latestPayment.paymentStatusLabel}
                          </span>
                        </div>
                        {c.latestPayment.foodItems.length > 0 ? (
                          <p className="truncate text-xs text-stone-700" title={c.latestPayment.foodItems.map((it) => `${it.quantity}× ${it.name}`).join(", ")}>
                            {c.latestPayment.foodItems
                              .map((it) => `${it.quantity}× ${it.name}`)
                              .join(", ")}
                          </p>
                        ) : null}
                        {c.latestPayment.paidAt ? (
                          <p className="text-[11px] text-stone-400">
                            {new Date(c.latestPayment.paidAt).toLocaleString()}
                          </p>
                        ) : null}
                      </div>
                    ) : (
                      <span className="text-xs text-stone-400">No orders yet</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {c.refundQrPath ? (
                      <button
                        type="button"
                        onClick={() => setLightboxPath(c.refundQrPath)}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                      >
                        <QrCode className="h-3.5 w-3.5" />
                        View QR
                      </button>
                    ) : (
                      <span className="text-xs text-stone-400">Not uploaded</span>
                    )}
                  </td>
                  <td className="px-4 py-3 font-medium text-stone-800">{c.orderCount}</td>
                  <td className="px-4 py-3 font-mono font-medium text-stone-800">
                    {formatCurrency(c.totalSpent)}
                  </td>
                  <td className="px-4 py-3 text-stone-700">
                    {c.avgRatingGiven !== null ? `${c.avgRatingGiven.toFixed(1)} ★` : "—"}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-wrap gap-1.5">
                      {c.isFavorite ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800">
                          <Star className="h-3 w-3 fill-amber-500 text-amber-500" />
                          Favorite
                        </span>
                      ) : null}
                      {c.isBlacklisted ? (
                        <span
                          title={c.blacklistReason ?? undefined}
                          className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800"
                        >
                          <Ban className="h-3 w-3" />
                          Blacklisted
                        </span>
                      ) : null}
                      {!c.isFavorite && !c.isBlacklisted ? (
                        <span className="text-xs text-stone-400">Standard</span>
                      ) : null}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleToggleFavorite(c)}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium ${
                          c.isFavorite
                            ? "border-amber-300 bg-amber-50 text-amber-800"
                            : "border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
                        }`}
                      >
                        <Star className="h-3.5 w-3.5" />
                        {c.isFavorite ? "Unfavorite" : "Favorite"}
                      </button>

                      {c.isBlacklisted ? (
                        <button
                          type="button"
                          onClick={() => handleUnblacklist(c)}
                          className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800 hover:bg-emerald-100"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Unblacklist
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => {
                            setBlacklistTarget(c);
                            setBlacklistReason("");
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-100"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          Blacklist
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setHistoryCustomer(c)}
                        className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50"
                      >
                        <History className="h-3.5 w-3.5" />
                        Orders
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          </div>
        </>
      )}

      <ConfirmDialog
        isOpen={Boolean(blacklistTarget)}
        title={`Blacklist ${blacklistTarget?.name}`}
        message="Blacklisted customers are blocked from placing orders and see a warning banner. Please provide a reason."
        confirmLabel="Blacklist Customer"
        loading={savingBlacklist}
        onConfirm={handleBlacklistSubmit}
        onCancel={() => setBlacklistTarget(null)}
      >
        <textarea
          rows={3}
          required
          value={blacklistReason}
          onChange={(e) => setBlacklistReason(e.target.value)}
          placeholder="Enter reason (e.g. Repeated unpaid screenshots)"
          className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm outline-none focus:border-red-600"
        />
      </ConfirmDialog>

      {historyCustomer ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-stone-200 bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-stone-900">
                  Order History — {historyCustomer.name}
                </h3>
                <p className="text-xs text-stone-500">
                  {historyCustomer.email} · ALAM ID: {historyCustomer.alamId || "Not set"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryCustomer(null)}
                className="rounded-lg p-1 text-stone-500 hover:bg-stone-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {historyCustomer.refundQrPath ? (
              <div className="mb-4 rounded-xl border border-amber-200 bg-amber-50/70 p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-amber-900">
                    <QrCode className="h-4 w-4" />
                    Customer Refund QR Code (Click to enlarge)
                  </span>
                </div>
                <UploadedImage
                  path={historyCustomer.refundQrPath}
                  alt={`${historyCustomer.name} Refund QR`}
                  className="h-36 w-full"
                  imgClassName="h-full w-full object-contain bg-white p-1"
                  onClick={() => setLightboxPath(historyCustomer.refundQrPath)}
                />
              </div>
            ) : null}

            {historyCustomer.recentOrders.length === 0 ? (
              <p className="py-8 text-center text-sm text-stone-500">
                No orders placed yet.
              </p>
            ) : (
              <div className="divide-y divide-stone-100">
                {historyCustomer.recentOrders.map((o) => (
                  <div
                    key={o.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
                  >
                    <div>
                      <Link
                        href={`/admin/orders/${o.id}`}
                        className="font-mono text-xs font-semibold text-amber-700 hover:underline"
                      >
                        #{o.id.slice(-8)}
                      </Link>
                      <div className="text-xs text-stone-600">
                        Snapshot: {o.customerNameSnapshot} ({o.alamIdSnapshot})
                      </div>
                      <div className="text-[11px] text-stone-400">
                        {new Date(o.createdAt).toLocaleString()}
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono font-semibold text-stone-900">
                        {formatCurrency(o.total)}
                      </span>
                      <StatusBadge status={o.status} />
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : null}

      <Lightbox
        isOpen={Boolean(lightboxPath)}
        path={lightboxPath}
        onClose={() => setLightboxPath(null)}
      />
    </div>
  );
}
