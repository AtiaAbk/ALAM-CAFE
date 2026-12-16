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
} from "lucide-react";
import { EmptyState } from "@/components/EmptyState";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { StatusBadge } from "@/components/StatusBadge";
import { RefreshStatusBar } from "@/components/RefreshStatusBar";
import { useToast } from "@/components/ToastProvider";
import { useAutoRefresh, useInteractionLock } from "@/lib/useAutoRefresh";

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
  isFavorite: boolean;
  isBlacklisted: boolean;
  blacklistReason: string | null;
  orderCount: number;
  totalSpent: number;
  avgRatingGiven: number | null;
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

  // Order history modal
  const [historyCustomer, setHistoryCustomer] = useState<CustomerRow | null>(null);
  useInteractionLock(Boolean(historyCustomer));

  const fetchCustomers = useCallback(async () => {
    const [custRes, settingsRes] = await Promise.all([
      fetch(`/api/admin/customers?q=${encodeURIComponent(search)}`, {
        cache: "no-store",
      }),
      fetch("/api/admin/settings", { cache: "no-store" }),
    ]);

    if (custRes.ok) {
      const data = await custRes.json();
      setCustomers(data.customers ?? []);
    }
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
        <div className="overflow-x-auto rounded-2xl border border-stone-200 bg-white shadow-xs">
          <table className="min-w-full divide-y divide-stone-200 text-sm">
            <thead className="bg-stone-50 text-left text-xs font-semibold uppercase tracking-wide text-stone-500">
              <tr>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Phone</th>
                <th className="px-4 py-3">ALAM ID</th>
                <th className="px-4 py-3">Orders</th>
                <th className="px-4 py-3">Total Spent</th>
                <th className="px-4 py-3">Avg Rating</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {customers.map((c) => (
                <tr key={c.id} className="hover:bg-stone-50/70">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-stone-900">{c.name}</div>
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
                  <td className="px-4 py-3 font-medium text-stone-800">{c.orderCount}</td>
                  <td className="px-4 py-3 font-mono font-medium text-stone-800">
                    ${c.totalSpent.toFixed(2)}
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
                        ${o.total.toFixed(2)}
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
    </div>
  );
}
