"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  FileDown,
  Search,
  Star,
  ClipboardList,
  Clock,
  ExternalLink,
  Award,
  UserPlus,
  UtensilsCrossed,
  Trash2,
  BellRing,
  CreditCard,
  QrCode,
  Receipt,
  Check,
} from "lucide-react";
import { ORDER_STATUS, ORDER_STATUS_LABELS, OrderStatus } from "@/lib/constants";
import { StorageCleanupBanner } from "@/components/StorageCleanupBanner";
import { PdfReportDialog } from "@/components/PdfReportDialog";
import { ManageAdminsDialog } from "@/components/ManageAdminsDialog";
import { AdminOrderActions } from "@/components/AdminOrderActions";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { StatusBadge } from "@/components/StatusBadge";
import { UploadedImage } from "@/components/UploadedImage";
import { Lightbox } from "@/components/Lightbox";
import { EmptyState } from "@/components/EmptyState";
import { RefreshStatusBar } from "@/components/RefreshStatusBar";
import { useToast } from "@/components/ToastProvider";
import { formatCurrency } from "@/lib/constants";
import { useAutoRefresh } from "@/lib/useAutoRefresh";

interface OrderItemRow {
  id: string;
  quantity: number;
  unitPrice: number;
  itemNameSnapshot: string;
  variantLabelSnapshot: string | null;
}

interface OrderRow {
  id: string;
  status: string;
  customerNameSnapshot: string;
  alamIdSnapshot: string;
  customerNote: string | null;
  adminNote: string | null;
  proposedPickupTime: string;
  approvedPickupTime: string | null;
  paymentScreenshotPath: string | null;
  total: number;
  createdAt: string;
  items: OrderItemRow[];
  customer: {
    id: string;
    name: string;
    email: string;
    phone: string | null;
    isFavorite: boolean;
    isBlacklisted: boolean;
  };
}

interface SummaryData {
  awaitingReview: number;
  inProgress: number;
  readyForPickup: number;
  todayRevenue: number;
  topRatedItem: {
    id: string;
    name: string;
    averageStars: number | null;
    ratingCount: number;
  } | null;
}

interface LeaderboardItem {
  id: string;
  name: string;
  basePrice: number;
  averageStars: number | null;
  ratingCount: number;
}

interface CustomerOption {
  id: string;
  name: string;
  email: string;
  alamId: string | null;
  isFavorite: boolean;
}

interface BellAlertRow {
  id: string;
  createdAt: string;
  customer: {
    id: string;
    name: string;
    email: string;
    alamId: string | null;
    refundQrPath: string | null;
  };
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
}

const ALL_STATUSES = Object.values(ORDER_STATUS);

export default function AdminDashboardPage() {
  const { addToast } = useToast();
  const [loading, setLoading] = useState(true);
  const [orders, setOrders] = useState<OrderRow[]>([]);
  const [bellAlerts, setBellAlerts] = useState<BellAlertRow[]>([]);
  const [acknowledgingBellId, setAcknowledgingBellId] = useState<string | null>(null);
  const [summary, setSummary] = useState<SummaryData>({
    awaitingReview: 0,
    inProgress: 0,
    readyForPickup: 0,
    todayRevenue: 0,
    topRatedItem: null,
  });
  const [leaderboard, setLeaderboard] = useState<LeaderboardItem[]>([]);
  const [customers, setCustomers] = useState<CustomerOption[]>([]);
  const [settings, setSettings] = useState({
    refreshIntervalSec: 10,
    dataRetentionDays: 7,
    nextCleanupAt: new Date(Date.now() + 7 * 86400_000).toISOString(),
  });

  // Filters
  const [selectedStatuses, setSelectedStatuses] = useState<OrderStatus[]>([]);
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [customerFilter, setCustomerFilter] = useState("all");
  const [search, setSearch] = useState("");

  // Dialogs
  const [pdfDialogOpen, setPdfDialogOpen] = useState(false);
  const [adminsDialogOpen, setAdminsDialogOpen] = useState(false);
  const [lightboxPath, setLightboxPath] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<OrderRow | null>(null);
  const [deletingOrder, setDeletingOrder] = useState(false);

  const fetchDashboard = useCallback(async () => {
    const params = new URLSearchParams();
    if (selectedStatuses.length > 0) {
      params.set("statuses", selectedStatuses.join(","));
    }
    if (fromDate) params.set("from", fromDate);
    if (toDate) params.set("to", toDate);
    if (customerFilter !== "all") params.set("customer", customerFilter);
    if (search.trim()) params.set("q", search.trim());

    const res = await fetch(`/api/admin/orders?${params.toString()}`, {
      cache: "no-store",
    });
    if (!res.ok) return false;
    const data = await res.json();
    setOrders(data.orders ?? []);
    setBellAlerts(data.bellAlerts ?? []);
    if (data.summary) setSummary(data.summary);
    if (data.leaderboard) setLeaderboard(data.leaderboard);
    if (data.customers) setCustomers(data.customers);
    if (data.settings) {
      setSettings(data.settings);
      return data.settings.refreshIntervalSec;
    }
  }, [selectedStatuses, fromDate, toDate, customerFilter, search]);

  useEffect(() => {
    fetchDashboard().finally(() => setLoading(false));
  }, [fetchDashboard]);

  const { lastUpdated, isRefreshing, isPaused, refreshNow } = useAutoRefresh({
    onRefresh: fetchDashboard,
    intervalSec: settings.refreshIntervalSec,
  });

  const toggleStatusFilter = (st: OrderStatus) => {
    setSelectedStatuses((prev) =>
      prev.includes(st) ? prev.filter((s) => s !== st) : [...prev, st]
    );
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
      await fetchDashboard();
    } finally {
      setAcknowledgingBellId(null);
    }
  };

  return (
    <div className="space-y-6">
      {/* a) Storage Cleanup Banner (top of page, full-width) */}
      <StorageCleanupBanner
        nextCleanupAt={settings.nextCleanupAt}
        dataRetentionDays={settings.dataRetentionDays}
        onOpenPdfDialog={() => setPdfDialogOpen(true)}
        onCleanupComplete={fetchDashboard}
      />

      {/* Header + Auto-refresh + Generate PDF Report */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">Admin Order Queue</h1>
          <p className="text-sm text-stone-500">
            Review payment screenshots, manage pickup times, and fulfill live orders.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <RefreshStatusBar
            lastUpdated={lastUpdated}
            isRefreshing={isRefreshing}
            isPaused={isPaused}
            intervalSec={settings.refreshIntervalSec}
            onRefreshNow={refreshNow}
          />
          <Link
            href="/admin/menu"
            className="inline-flex items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-800 shadow-xs hover:bg-stone-50"
          >
            <UtensilsCrossed className="h-4 w-4 text-amber-700" />
            Manage Menu
          </Link>
          <button
            type="button"
            onClick={() => setAdminsDialogOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-800 shadow-xs hover:bg-stone-50"
          >
            <UserPlus className="h-4 w-4 text-amber-700" />
            Add Admin
          </button>
          <button
            type="button"
            onClick={() => setPdfDialogOpen(true)}
            className="inline-flex items-center gap-2 rounded-xl bg-amber-700 px-4 py-2 text-sm font-semibold text-white shadow-xs hover:bg-amber-800"
          >
            <FileDown className="h-4 w-4" />
            Generate PDF Report
          </button>
        </div>
      </div>

      {/* Live Customer Bell Alerts */}
      {bellAlerts.length > 0 ? (
        <section className="space-y-3 rounded-2xl border-2 border-amber-400 bg-amber-50/90 p-4 shadow-md">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-8 w-8 shrink-0 animate-bounce items-center justify-center rounded-full bg-amber-600 text-white">
                <BellRing className="h-4 w-4" />
              </span>
              <div>
                <h2 className="text-sm font-bold text-amber-950">
                  Customers Ringing Bell ({bellAlerts.length})
                </h2>
                <p className="text-xs text-amber-800">
                  See payment status, ordered food, payment date &amp; time, or refund QR.
                </p>
              </div>
            </div>
            <Link
              href="/admin/customers"
              className="rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-semibold text-amber-900 hover:bg-amber-100"
            >
              View in Customers →
            </Link>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            {bellAlerts.map((ring) => {
              const lp = ring.latestPayment;
              return (
                <div
                  key={ring.id}
                  className="flex flex-col justify-between gap-3 rounded-xl border border-amber-300 bg-white p-3.5 shadow-xs"
                >
                  <div className="space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-base font-bold text-stone-900">
                            {ring.customer.name}
                          </span>
                          <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-bold text-amber-900">
                            ALAM ID: {ring.customer.alamId || "Not set"}
                          </span>
                        </div>
                        <p className="text-[11px] text-stone-500">
                          Rang at {new Date(ring.createdAt).toLocaleString()}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={acknowledgingBellId === ring.id}
                        onClick={() => handleAcknowledgeBell(ring.id, ring.customer.name)}
                        className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-stone-900 px-2.5 py-1 text-xs font-semibold text-white hover:bg-stone-800 disabled:opacity-60"
                      >
                        <Check className="h-3.5 w-3.5" />
                        Dismiss
                      </button>
                    </div>

                    <div className="space-y-1 rounded-lg bg-stone-50 p-2.5 text-xs">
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

                  <div className="flex flex-wrap items-center gap-2">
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
                    {ring.customer.refundQrPath ? (
                      <button
                        type="button"
                        onClick={() => setLightboxPath(ring.customer.refundQrPath)}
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
        </section>
      ) : null}

      {/* b) Summary cards */}
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
        <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
            Awaiting Review
          </p>
          <p className="mt-1 text-2xl font-extrabold text-amber-950">
            {summary.awaitingReview}
          </p>
        </div>
        <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-indigo-800">
            In Progress
          </p>
          <p className="mt-1 text-2xl font-extrabold text-indigo-950">
            {summary.inProgress}
          </p>
        </div>
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-emerald-800">
            Ready for Pickup
          </p>
          <p className="mt-1 text-2xl font-extrabold text-emerald-950">
            {summary.readyForPickup}
          </p>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
            Today&apos;s Revenue
          </p>
          <p className="mt-1 font-mono text-2xl font-extrabold text-stone-900">
            {formatCurrency(summary.todayRevenue)}
          </p>
        </div>
        <div className="rounded-2xl border border-stone-200 bg-white p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
            Top-Rated Item
          </p>
          {summary.topRatedItem ? (
            <div className="mt-1">
              <p className="truncate text-sm font-bold text-stone-900">
                {summary.topRatedItem.name}
              </p>
              <p className="text-xs text-amber-700 font-semibold">
                {summary.topRatedItem.averageStars?.toFixed(1)} ★ (
                {summary.topRatedItem.ratingCount})
              </p>
            </div>
          ) : (
            <p className="mt-1 text-sm text-stone-400">No ratings yet</p>
          )}
        </div>
      </div>

      {/* Best / Most Popular Leaderboard (§10) */}
      {leaderboard.length > 0 ? (
        <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs">
          <div className="mb-3 flex items-center gap-2">
            <Award className="h-4 w-4 text-amber-700" />
            <h2 className="text-sm font-bold text-stone-900">
              Best / Most Popular Items
            </h2>
          </div>
          <div className="flex flex-wrap gap-3">
            {leaderboard.map((item, idx) => (
              <div
                key={item.id}
                className="flex items-center gap-2.5 rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-xs"
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-amber-700 font-bold text-white">
                  #{idx + 1}
                </span>
                <div>
                  <p className="font-semibold text-stone-900">{item.name}</p>
                  <p className="text-amber-800">
                    {item.averageStars?.toFixed(1)} ★ ({item.ratingCount} ratings)
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* d) Live order queue filters */}
      <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs space-y-4">
        <div className="grid gap-3 md:grid-cols-4">
          <div className="relative md:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by customer Name, ALAM ID, email, or order #..."
              className="w-full rounded-xl border border-stone-300 py-2 pl-9 pr-3 text-sm outline-none focus:border-amber-700"
            />
          </div>

          <select
            value={customerFilter}
            onChange={(e) => setCustomerFilter(e.target.value)}
            className="rounded-xl border border-stone-300 px-3 py-2 text-sm"
          >
            <option value="all">All Customers</option>
            <option value="favorites">Favorite Customers</option>
            {customers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name} ({c.alamId || c.email})
              </option>
            ))}
          </select>

          <div className="grid grid-cols-2 gap-2">
            <input
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              aria-label="From date"
              className="rounded-xl border border-stone-300 px-2.5 py-2 text-xs"
            />
            <input
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              aria-label="To date"
              className="rounded-xl border border-stone-300 px-2.5 py-2 text-xs"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="mr-1 text-xs font-semibold text-stone-500">Status:</span>
          {ALL_STATUSES.map((st) => {
            const active = selectedStatuses.includes(st);
            return (
              <button
                key={st}
                type="button"
                onClick={() => toggleStatusFilter(st)}
                className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                  active
                    ? "border-amber-700 bg-amber-100 text-amber-900"
                    : "border-stone-200 bg-stone-50 text-stone-600 hover:bg-stone-100"
                }`}
              >
                {ORDER_STATUS_LABELS[st]}
              </button>
            );
          })}
          {(selectedStatuses.length > 0 ||
            fromDate ||
            toDate ||
            customerFilter !== "all" ||
            search) ? (
            <button
              type="button"
              onClick={() => {
                setSelectedStatuses([]);
                setFromDate("");
                setToDate("");
                setCustomerFilter("all");
                setSearch("");
              }}
              className="ml-2 text-xs font-semibold text-amber-700 hover:underline"
            >
              Clear filters
            </button>
          ) : null}
        </div>
      </section>

      {/* Live Order Queue Cards */}
      {loading ? (
        <div className="py-12 text-center text-sm text-stone-500">
          Loading order queue...
        </div>
      ) : orders.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="No orders match your filters"
          description="Incoming customer orders with payment screenshots will appear here automatically."
        />
      ) : (
        <div className="space-y-4">
          {orders.map((order) => (
            <article
              key={order.id}
              className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs"
            >
              <div className="grid gap-5 lg:grid-cols-12">
                {/* Left / Main Order Details */}
                <div className="space-y-3 lg:col-span-9">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500">
                        <span className="font-mono font-bold text-stone-700">
                          #{order.id.slice(-8)}
                        </span>
                        <span>·</span>
                        <span>Account: {order.customer?.name ?? "Customer"}</span>
                        {order.customer?.isFavorite ? (
                          <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900">
                            <Star className="h-3 w-3 fill-amber-500 text-amber-500" />
                            Favorite
                          </span>
                        ) : null}
                        <span>·</span>
                        <span>{new Date(order.createdAt).toLocaleString()}</span>
                      </div>

                      {/* §8.1 Customer entered Name + ALAM ID (big, right under account name) */}
                      <div className="mt-1 flex flex-wrap items-baseline gap-2.5">
                        <h3 className="text-lg font-extrabold text-stone-900">
                          {order.customerNameSnapshot}
                        </h3>
                        <span className="rounded-lg bg-stone-900 px-2.5 py-0.5 font-mono text-sm font-bold text-white">
                          ALAM ID: {order.alamIdSnapshot}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                      <StatusBadge status={order.status} />
                      <span className="font-mono text-lg font-extrabold text-amber-800">
                        {formatCurrency(order.total)}
                      </span>
                      <Link
                        href={`/admin/orders/${order.id}`}
                        className="inline-flex items-center gap-1 rounded-lg border border-stone-200 px-2.5 py-1 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                      >
                        Detail <ExternalLink className="h-3 w-3" />
                      </Link>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(order)}
                        className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-100"
                        title="Remove order from queue"
                      >
                        <Trash2 className="h-3 w-3" />
                        Remove
                      </button>
                    </div>
                  </div>

                  {/* Items & totals */}
                  <div className="rounded-xl bg-stone-50 p-3 text-sm">
                    <ul className="space-y-1">
                      {(order.items ?? []).map((item) => (
                        <li
                          key={item.id}
                          className="flex items-center justify-between text-stone-800"
                        >
                          <span>
                            <span className="font-semibold">{item.quantity}×</span>{" "}
                            {item.itemNameSnapshot}
                            {item.variantLabelSnapshot ? (
                              <span className="text-xs text-stone-500">
                                {" "}
                                ({item.variantLabelSnapshot})
                              </span>
                            ) : null}
                          </span>
                          <span className="font-mono text-xs font-semibold">
                            {formatCurrency(item.unitPrice * item.quantity)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  {/* Pickup times & notes */}
                  <div className="flex flex-wrap gap-4 text-xs text-stone-600">
                    <span className="inline-flex items-center gap-1.5 font-medium text-stone-800">
                      <Clock className="h-3.5 w-3.5 text-amber-700" />
                      Proposed Pickup:{" "}
                      {new Date(order.proposedPickupTime).toLocaleString()}
                    </span>
                    {order.approvedPickupTime ? (
                      <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-800">
                        Approved / Suggested:{" "}
                        {new Date(order.approvedPickupTime).toLocaleString()}
                      </span>
                    ) : null}
                  </div>

                  {order.customerNote ? (
                    <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3 py-2 text-xs text-amber-950">
                      <span className="font-bold">Customer Note: </span>
                      {order.customerNote}
                    </div>
                  ) : null}

                  {order.adminNote ? (
                    <div className="rounded-xl border border-sky-200 bg-sky-50 px-3 py-2 text-xs text-sky-950">
                      <span className="font-bold">Admin Note: </span>
                      {order.adminNote}
                    </div>
                  ) : null}

                  <div className="pt-1">
                    <AdminOrderActions order={order} onUpdated={fetchDashboard} />
                  </div>
                </div>

                {/* Right: Payment screenshot */}
                <div className="lg:col-span-3">
                  <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-stone-500">
                    Payment Screenshot
                  </p>
                  <UploadedImage
                    path={order.paymentScreenshotPath}
                    alt={`Payment for ${order.customerNameSnapshot}`}
                    label="No screenshot"
                    className="h-40 w-full"
                    imgClassName="h-full w-full object-contain bg-stone-50"
                    onClick={
                      order.paymentScreenshotPath
                        ? () => setLightboxPath(order.paymentScreenshotPath)
                        : undefined
                    }
                  />
                  {order.paymentScreenshotPath ? (
                    <p className="mt-1 text-center text-[11px] text-stone-400">
                      Click to zoom
                    </p>
                  ) : null}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <PdfReportDialog
        isOpen={pdfDialogOpen}
        onClose={() => setPdfDialogOpen(false)}
        customers={customers}
      />

      <ManageAdminsDialog
        isOpen={adminsDialogOpen}
        onClose={() => setAdminsDialogOpen(false)}
      />

      <Lightbox
        isOpen={Boolean(lightboxPath)}
        path={lightboxPath}
        onClose={() => setLightboxPath(null)}
      />

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title={`Remove order #${deleteTarget?.id.slice(-8) ?? ""}?`}
        message={`This will permanently remove ${deleteTarget?.customerNameSnapshot ?? "this customer"}'s order from the Admin Order Queue.`}
        confirmLabel="Remove Order"
        loading={deletingOrder}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={async () => {
          if (!deleteTarget) return;
          setDeletingOrder(true);
          try {
            const res = await fetch(`/api/admin/orders/${deleteTarget.id}`, {
              method: "DELETE",
            });
            if (!res.ok) {
              const data = await res.json().catch(() => ({}));
              addToast(data?.error || "Failed to remove order.", "error");
              return;
            }
            addToast(`Order #${deleteTarget.id.slice(-8)} removed.`, "info");
            setDeleteTarget(null);
            await fetchDashboard();
          } finally {
            setDeletingOrder(false);
          }
        }}
      />
    </div>
  );
}
