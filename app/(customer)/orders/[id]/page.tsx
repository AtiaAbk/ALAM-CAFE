"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Star,
  AlertCircle,
  Loader2,
  XCircle,
} from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { UploadedImage } from "@/components/UploadedImage";
import { ImageUploader } from "@/components/ImageUploader";
import { Lightbox } from "@/components/Lightbox";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { RefreshStatusBar } from "@/components/RefreshStatusBar";
import { useToast } from "@/components/ToastProvider";
import { markUserInteraction, useAutoRefresh } from "@/lib/useAutoRefresh";
import { validatePickupTimeWithinHours } from "@/lib/validation";
import {
  CUSTOMER_CANCEL_WINDOW_MS,
  formatCurrency,
  formatTime12h,
} from "@/lib/constants";

interface OrderItemRow {
  id: string;
  menuItemId: string;
  variantId: string | null;
  quantity: number;
  unitPrice: number;
  itemNameSnapshot: string;
  variantLabelSnapshot: string | null;
}

interface OrderEventRow {
  id: string;
  status: string;
  note: string | null;
  actorRole: string;
  createdAt: string;
}

interface RatingRow {
  id: string;
  menuItemId: string;
  stars: number;
  reviewText: string | null;
  createdAt: string;
}

interface OrderDetail {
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
  updatedAt: string;
  items: OrderItemRow[];
  events: OrderEventRow[];
  ratings: RatingRow[];
}

interface OrderSettings {
  pickupHoursStart: string;
  pickupHoursEnd: string;
  refreshIntervalSec: number;
}

export default function CustomerOrderDetailPage() {
  const params = useParams<{ id: string }>();
  const orderId = params.id;
  const { addToast } = useToast();

  const [order, setOrder] = useState<OrderDetail | null>(null);
  const [settings, setSettings] = useState<OrderSettings>({
    pickupHoursStart: "08:00",
    pickupHoursEnd: "21:20",
    refreshIntervalSec: 10,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  // Payment re-upload
  const [reuploadPath, setReuploadPath] = useState<string | null>(null);
  const [submittingReupload, setSubmittingReupload] = useState(false);

  // Propose another time
  const [showProposePicker, setShowProposePicker] = useState(false);
  const [newPickupDate, setNewPickupDate] = useState(() =>
    new Date().toISOString().slice(0, 10)
  );
  const [newPickupTime, setNewPickupTime] = useState("10:00");
  const [submittingTimeAction, setSubmittingTimeAction] = useState(false);

  // Cancel dialog & 5-minute countdown timer
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Rating drafts keyed by menuItemId (preserved across polls)
  const [ratingDrafts, setRatingDrafts] = useState<
    Record<string, { stars: number; reviewText: string }>
  >({});
  const [savingRatingId, setSavingRatingId] = useState<string | null>(null);

  const fetchOrder = useCallback(async () => {
    const res = await fetch(`/api/orders/${orderId}`, { cache: "no-store" });
    if (!res.ok) {
      if (res.status === 404 || res.status === 403 || !order) {
        const d = await res.json().catch(() => ({}));
        setError(d?.error || "Unable to load order.");
      }
      return false;
    }
    const data = await res.json();
    const fetchedOrder: OrderDetail = data.order;
    setOrder(fetchedOrder);
    if (data.settings) {
      setSettings(data.settings);
    }

    // Initialize rating drafts only for items not already in local draft state
    setRatingDrafts((prev) => {
      const next = { ...prev };
      for (const item of fetchedOrder.items) {
        if (!next[item.menuItemId]) {
          const existing = fetchedOrder.ratings.find(
            (r) => r.menuItemId === item.menuItemId
          );
          next[item.menuItemId] = {
            stars: existing?.stars ?? 5,
            reviewText: existing?.reviewText ?? "",
          };
        }
      }
      return next;
    });

    return typeof data.settings?.refreshIntervalSec === "number"
      ? data.settings.refreshIntervalSec
      : undefined;
  }, [orderId]);

  useEffect(() => {
    fetchOrder().finally(() => setLoading(false));
  }, [fetchOrder]);

  useEffect(() => {
    if (!order) return;
    const createdMs = new Date(order.createdAt).getTime();
    const expiresAtMs = createdMs + CUSTOMER_CANCEL_WINDOW_MS;
    if (Date.now() >= expiresAtMs) return;

    const timer = window.setInterval(() => {
      const current = Date.now();
      setNowMs(current);
      if (current >= expiresAtMs) {
        window.clearInterval(timer);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [order]);

  const { lastUpdated, isRefreshing, isPaused, refreshNow } = useAutoRefresh({
    onRefresh: fetchOrder,
    intervalSec: settings.refreshIntervalSec,
  });

  // Deduplicate items by menuItemId for rating ("1 rating per item per order")
  const uniqueItemsForRating = useMemo(() => {
    if (!order) return [];
    const seen = new Set<string>();
    const list: OrderItemRow[] = [];
    for (const item of order.items) {
      if (!seen.has(item.menuItemId)) {
        seen.add(item.menuItemId);
        list.push(item);
      }
    }
    return list;
  }, [order]);

  const pickupTimeValidation = useMemo(() => {
    return validatePickupTimeWithinHours(
      `${newPickupDate}T${newPickupTime}:00`,
      settings.pickupHoursStart,
      settings.pickupHoursEnd,
      newPickupTime
    );
  }, [newPickupDate, newPickupTime, settings.pickupHoursStart, settings.pickupHoursEnd]);

  const handleReuploadSubmit = async () => {
    if (!reuploadPath) return;
    setSubmittingReupload(true);
    try {
      const res = await fetch(`/api/orders/${orderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reupload_screenshot",
          paymentScreenshotPath: reuploadPath,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        addToast(data?.error || "Failed to submit screenshot.", "error");
        return;
      }
      setReuploadPath(null);
      addToast("Screenshot re-uploaded! Awaiting admin payment review.", "success");
      await fetchOrder();
    } finally {
      setSubmittingReupload(false);
    }
  };

  const handleAcceptSuggestedTime = async () => {
    setSubmittingTimeAction(true);
    try {
      const res = await fetch(`/api/orders/${orderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "accept_suggested_time" }),
      });
      const data = await res.json();
      if (!res.ok) {
        addToast(data?.error || "Failed to accept time.", "error");
        return;
      }
      addToast("Suggested pickup time accepted.", "success");
      await fetchOrder();
    } finally {
      setSubmittingTimeAction(false);
    }
  };

  const handleProposeAnotherTime = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pickupTimeValidation.valid || !pickupTimeValidation.date) {
      addToast(pickupTimeValidation.error ?? "Invalid pickup time.", "error");
      return;
    }
    setSubmittingTimeAction(true);
    try {
      const res = await fetch(`/api/orders/${orderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "propose_another_time",
          proposedPickupTime: pickupTimeValidation.date.toISOString(),
          proposedPickupLocalTime: newPickupTime,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        addToast(data?.error || "Failed to propose pickup time.", "error");
        return;
      }
      setShowProposePicker(false);
      addToast("New proposed pickup time sent to cafe.", "success");
      await fetchOrder();
    } finally {
      setSubmittingTimeAction(false);
    }
  };

  const handleCancelOrder = async () => {
    if (!cancelReason.trim()) {
      addToast("Please enter a cancellation reason.", "error");
      return;
    }
    setCancelling(true);
    try {
      const res = await fetch(`/api/orders/${orderId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "cancel", reason: cancelReason.trim() }),
      });
      const data = await res.json();
      if (!res.ok) {
        addToast(data?.error || "Failed to cancel order.", "error");
        return;
      }
      setCancelOpen(false);
      addToast("Order cancelled.", "info");
      await fetchOrder();
    } finally {
      setCancelling(false);
    }
  };

  const handleSaveRating = async (menuItemId: string) => {
    const draft = ratingDrafts[menuItemId];
    if (!draft) return;
    setSavingRatingId(menuItemId);
    try {
      const res = await fetch("/api/ratings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderId,
          menuItemId,
          stars: draft.stars,
          reviewText: draft.reviewText,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        addToast(data?.error || "Could not save rating.", "error");
        return;
      }
      addToast("Rating saved! Popularity ranking updated.", "success");
      await fetchOrder();
    } finally {
      setSavingRatingId(null);
    }
  };

  if (loading) {
    return (
      <div className="py-12 text-center text-sm text-stone-500">
        Loading order details...
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
        <p className="font-semibold text-red-900">{error || "Order not found."}</p>
        <Link
          href="/orders"
          className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-amber-800 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" /> Back to My Orders
        </Link>
      </div>
    );
  }

  const isCancellableStatus = [
    "AWAITING_PAYMENT_REVIEW",
    "PAYMENT_REJECTED",
    "ACCEPTED",
    "TIME_CHANGE_PROPOSED",
  ].includes(order.status);
  const remainingCancelMs = Math.max(
    0,
    CUSTOMER_CANCEL_WINDOW_MS - (nowMs - new Date(order.createdAt).getTime())
  );
  const canCustomerCancel = isCancellableStatus && remainingCancelMs > 0;
  const remainingSec = Math.ceil(remainingCancelMs / 1000);
  const countdownText = `${Math.floor(remainingSec / 60)}:${String(remainingSec % 60).padStart(2, "0")}`;

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            href="/orders"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl font-bold text-stone-900">
                Order #{order.id.slice(-8)}
              </h1>
              <StatusBadge status={order.status} />
            </div>
            <p className="text-xs text-stone-500">
              Placed on {new Date(order.createdAt).toLocaleString()}
            </p>
          </div>
        </div>

        <RefreshStatusBar
          lastUpdated={lastUpdated}
          isRefreshing={isRefreshing}
          isPaused={isPaused}
          intervalSec={settings.refreshIntervalSec}
          onRefreshNow={refreshNow}
        />
      </div>

      {/* §7.4 Big green banner for READY_FOR_PICKUP */}
      {order.status === "READY_FOR_PICKUP" ? (
        <div className="flex items-center gap-4 rounded-2xl border-2 border-emerald-400 bg-emerald-600 p-5 text-white shadow-md">
          <CheckCircle2 className="h-9 w-9 shrink-0" />
          <div>
            <h2 className="text-xl font-extrabold">Ready for pickup!</h2>
            <p className="text-sm text-emerald-50">
              Your order is ready at the Institute Cafe counter. Present your ALAM ID (
              {order.alamIdSnapshot}) at pickup.
            </p>
          </div>
        </div>
      ) : null}

      {/* §7.4 TIME_CHANGE_PROPOSED banner */}
      {order.status === "TIME_CHANGE_PROPOSED" ? (
        <div className="space-y-4 rounded-2xl border-2 border-orange-300 bg-orange-50 p-5 text-orange-950">
          <div className="flex items-start gap-3">
            <Clock className="mt-0.5 h-6 w-6 shrink-0 text-orange-600" />
            <div>
              <h2 className="text-base font-bold">Pickup Time Change Suggested</h2>
              <p className="mt-1 text-sm">
                Suggested time:{" "}
                <span className="font-bold">
                  {order.approvedPickupTime
                    ? new Date(order.approvedPickupTime).toLocaleString()
                    : "See admin note"}
                </span>
              </p>
              {order.adminNote ? (
                <p className="mt-1 rounded-lg bg-white/80 px-3 py-2 text-sm">
                  Admin note: {order.adminNote}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={handleAcceptSuggestedTime}
              disabled={submittingTimeAction}
              className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800 disabled:opacity-60"
            >
              <CheckCircle2 className="h-4 w-4" />
              Accept new time
            </button>
            <button
              type="button"
              onClick={() => setShowProposePicker((v) => !v)}
              disabled={submittingTimeAction}
              className="rounded-xl border border-orange-300 bg-white px-4 py-2 text-sm font-semibold text-orange-900 hover:bg-orange-100"
            >
              Propose another
            </button>
          </div>

          {showProposePicker ? (
            <form
              onSubmit={handleProposeAnotherTime}
              className="rounded-xl border border-orange-200 bg-white p-4 space-y-3"
            >
              <p className="text-xs font-semibold text-stone-700">
                Choose another pickup time ({formatTime12h(settings.pickupHoursStart)} –{" "}
                {formatTime12h(settings.pickupHoursEnd)})
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <input
                  type="date"
                  required
                  value={newPickupDate}
                  onChange={(e) => {
                    markUserInteraction();
                    setNewPickupDate(e.target.value);
                  }}
                  className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
                />
                <input
                  type="time"
                  required
                  value={newPickupTime}
                  onChange={(e) => {
                    markUserInteraction();
                    setNewPickupTime(e.target.value);
                  }}
                  className="rounded-lg border border-stone-300 px-3 py-2 text-sm"
                />
              </div>
              {!pickupTimeValidation.valid ? (
                <p className="text-xs text-red-600">{pickupTimeValidation.error}</p>
              ) : null}
              <button
                type="submit"
                disabled={submittingTimeAction || !pickupTimeValidation.valid}
                className="rounded-lg bg-amber-700 px-4 py-2 text-xs font-semibold text-white hover:bg-amber-800 disabled:opacity-60"
              >
                Send Proposed Time
              </button>
            </form>
          ) : null}
        </div>
      ) : null}

      {/* §7.4 PAYMENT_REJECTED banner & re-upload */}
      {order.status === "PAYMENT_REJECTED" ? (
        <div className="space-y-4 rounded-2xl border-2 border-red-300 bg-red-50 p-5 text-red-950">
          <div className="flex items-start gap-3">
            <AlertCircle className="mt-0.5 h-6 w-6 shrink-0 text-red-600" />
            <div>
              <h2 className="text-base font-bold">Payment Screenshot Rejected</h2>
              <p className="mt-1 text-sm">
                Reason: {order.adminNote || "Please upload a clearer payment screenshot."}
              </p>
            </div>
          </div>

          <div className="rounded-xl border border-red-200 bg-white p-4 space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
              Re-upload Payment Screenshot
            </p>
            <ImageUploader
              value={reuploadPath}
              onChange={setReuploadPath}
              purpose="payment"
              label="Re-upload screenshot"
              className="h-44 w-full"
            />
            <button
              type="button"
              onClick={handleReuploadSubmit}
              disabled={!reuploadPath || submittingReupload}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
            >
              {submittingReupload ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : null}
              Submit New Screenshot
            </button>
          </div>
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Order summary & items */}
        <div className="space-y-6 lg:col-span-2">
          <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs space-y-4">
            <h2 className="text-base font-bold text-stone-900">Order Details</h2>

            <div className="grid gap-3 rounded-xl bg-stone-50 p-3.5 text-sm sm:grid-cols-2">
              <div>
                <span className="block text-xs text-stone-500">Customer Name</span>
                <span className="font-semibold text-stone-900">
                  {order.customerNameSnapshot}
                </span>
              </div>
              <div>
                <span className="block text-xs text-stone-500">ALAM ID</span>
                <span className="font-mono font-semibold text-stone-900">
                  {order.alamIdSnapshot}
                </span>
              </div>
              <div>
                <span className="block text-xs text-stone-500">Proposed Pickup</span>
                <span className="font-medium text-stone-800">
                  {new Date(order.proposedPickupTime).toLocaleString()}
                </span>
              </div>
              <div>
                <span className="block text-xs text-stone-500">Approved Pickup</span>
                <span className="font-medium text-stone-800">
                  {order.approvedPickupTime
                    ? new Date(order.approvedPickupTime).toLocaleString()
                    : "Pending confirmation"}
                </span>
              </div>
            </div>

            <div className="divide-y divide-stone-100">
              {order.items.map((item) => (
                <div
                  key={item.id}
                  className="flex items-center justify-between py-2.5 text-sm"
                >
                  <div>
                    <span className="font-semibold text-stone-900">
                      {item.quantity}× {item.itemNameSnapshot}
                    </span>
                    {item.variantLabelSnapshot ? (
                      <span className="ml-1.5 text-xs text-stone-500">
                        ({item.variantLabelSnapshot})
                      </span>
                    ) : null}
                    <p className="text-xs text-stone-500">
                      {formatCurrency(item.unitPrice)} each
                    </p>
                  </div>
                  <span className="font-mono font-semibold text-stone-900">
                    {formatCurrency(item.unitPrice * item.quantity)}
                  </span>
                </div>
              ))}
              <div className="flex items-center justify-between pt-3 text-base font-bold text-stone-900">
                <span>Total</span>
                <span className="font-mono text-amber-800">
                  {formatCurrency(order.total)}
                </span>
              </div>
            </div>

            {order.customerNote ? (
              <div className="rounded-xl border border-stone-200 bg-stone-50 p-3 text-sm">
                <span className="block text-xs font-semibold text-stone-500">
                  Your Note
                </span>
                <p className="mt-0.5 text-stone-800">{order.customerNote}</p>
              </div>
            ) : null}

            {order.adminNote ? (
              <div className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm">
                <span className="block text-xs font-semibold text-sky-800">
                  Cafe Admin Note
                </span>
                <p className="mt-0.5 text-sky-950">{order.adminNote}</p>
              </div>
            ) : null}

            {isCancellableStatus ? (
              <div className="pt-2">
                {canCustomerCancel ? (
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setCancelReason("");
                        setCancelOpen(true);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
                    >
                      <XCircle className="h-4 w-4" />
                      Cancel Order ({countdownText} left)
                    </button>
                    <span className="text-xs text-stone-500">
                      Orders can only be cancelled within 5 minutes of placement.
                    </span>
                  </div>
                ) : (
                  <p className="rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2 text-xs text-stone-500">
                    Cancellation window expired (available only within 5 minutes of placing the order).
                  </p>
                )}
              </div>
            ) : null}
          </section>

          {/* §7.4 Ratings when COMPLETED */}
          {order.status === "COMPLETED" ? (
            <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs space-y-4">
              <div>
                <h2 className="text-base font-bold text-stone-900">
                  Rate Each Item
                </h2>
                <p className="text-xs text-stone-500">
                  1–5 stars per item. Ratings can be edited within 24 hours of submission.
                </p>
              </div>

              <div className="space-y-4">
                {uniqueItemsForRating.map((item) => {
                  const existing = order.ratings.find(
                    (r) => r.menuItemId === item.menuItemId
                  );
                  const within24h =
                    !existing ||
                    Date.now() - new Date(existing.createdAt).getTime() <=
                      24 * 60 * 60 * 1000;
                  const draft = ratingDrafts[item.menuItemId] ?? {
                    stars: 5,
                    reviewText: "",
                  };

                  return (
                    <div
                      key={item.menuItemId}
                      className="rounded-xl border border-stone-200 bg-stone-50 p-4 space-y-3"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-stone-900">
                          {item.itemNameSnapshot}
                        </span>
                        {existing ? (
                          <span className="text-xs text-emerald-700 font-medium">
                            Submitted {new Date(existing.createdAt).toLocaleString()}
                          </span>
                        ) : null}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {[1, 2, 3, 4, 5].map((starVal) => (
                          <button
                            key={starVal}
                            type="button"
                            disabled={!within24h}
                            onClick={() => {
                              markUserInteraction();
                              setRatingDrafts((prev) => ({
                                ...prev,
                                [item.menuItemId]: {
                                  ...draft,
                                  stars: starVal,
                                },
                              }));
                            }}
                            className="rounded p-1 disabled:cursor-not-allowed"
                            aria-label={`${starVal} stars`}
                          >
                            <Star
                              className={`h-6 w-6 ${
                                starVal <= draft.stars
                                  ? "fill-amber-400 text-amber-400"
                                  : "text-stone-300"
                              }`}
                            />
                          </button>
                        ))}
                        <span className="ml-2 text-xs font-semibold text-stone-700">
                          {draft.stars} / 5
                        </span>
                      </div>

                      <textarea
                        rows={2}
                        disabled={!within24h}
                        value={draft.reviewText}
                        onChange={(e) => {
                          markUserInteraction();
                          setRatingDrafts((prev) => ({
                            ...prev,
                            [item.menuItemId]: {
                              ...draft,
                              reviewText: e.target.value,
                            },
                          }));
                        }}
                        placeholder="Optional review comment..."
                        className="w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-xs outline-none focus:border-amber-700 disabled:bg-stone-100"
                      />

                      {within24h ? (
                        <button
                          type="button"
                          onClick={() => handleSaveRating(item.menuItemId)}
                          disabled={savingRatingId === item.menuItemId}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-amber-700 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
                        >
                          {savingRatingId === item.menuItemId ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : null}
                          {existing ? "Update Rating" : "Submit Rating"}
                        </button>
                      ) : (
                        <p className="text-xs text-stone-400">
                          24-hour edit window has closed.
                        </p>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>
          ) : null}
        </div>

        {/* Right column: Payment screenshot & Timeline */}
        <div className="space-y-6">
          <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs space-y-3">
            <h2 className="text-base font-bold text-stone-900">Payment Screenshot</h2>
            <UploadedImage
              path={order.paymentScreenshotPath}
              alt="Payment screenshot"
              label="No screenshot uploaded"
              className="h-56 w-full"
              imgClassName="h-full w-full object-contain bg-stone-50"
              onClick={
                order.paymentScreenshotPath ? () => setLightboxOpen(true) : undefined
              }
            />
            {order.paymentScreenshotPath ? (
              <p className="text-center text-xs text-stone-500">
                Click image to zoom
              </p>
            ) : null}
          </section>

          <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs space-y-3">
            <h2 className="text-base font-bold text-stone-900">Order Timeline</h2>
            <div className="space-y-3">
              {order.events.map((ev) => (
                <div
                  key={ev.id}
                  className="relative border-l-2 border-amber-300 pl-3.5 text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <StatusBadge status={ev.status} />
                    <span className="text-[10px] font-semibold uppercase text-stone-400">
                      {ev.actorRole}
                    </span>
                  </div>
                  {ev.note ? (
                    <p className="mt-1 text-stone-700">{ev.note}</p>
                  ) : null}
                  <p className="mt-0.5 text-[11px] text-stone-400">
                    {new Date(ev.createdAt).toLocaleString()}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>

      <Lightbox
        isOpen={lightboxOpen}
        path={order.paymentScreenshotPath}
        onClose={() => setLightboxOpen(false)}
      />

      <ConfirmDialog
        isOpen={cancelOpen}
        title="Cancel Order"
        message="Please provide a reason for cancelling this order."
        confirmLabel="Confirm Cancellation"
        loading={cancelling}
        onConfirm={handleCancelOrder}
        onCancel={() => setCancelOpen(false)}
      >
        <textarea
          rows={3}
          required
          value={cancelReason}
          onChange={(e) => setCancelReason(e.target.value)}
          placeholder="Reason for cancellation..."
          className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
        />
      </ConfirmDialog>
    </div>
  );
}
