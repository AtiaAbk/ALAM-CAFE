"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, FileDown, Star, Ban } from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { UploadedImage } from "@/components/UploadedImage";
import { Lightbox } from "@/components/Lightbox";
import { AdminOrderActions } from "@/components/AdminOrderActions";
import { RefreshStatusBar } from "@/components/RefreshStatusBar";
import { useAutoRefresh } from "@/lib/useAutoRefresh";
import { formatCurrency } from "@/lib/constants";

interface AdminOrderDetail {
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
  customer: {
    id: string;
    name: string;
    email: string;
    phone: string | null;
    alamId: string | null;
    refundQrPath: string | null;
    isFavorite: boolean;
    isBlacklisted: boolean;
  };
  items: {
    id: string;
    quantity: number;
    unitPrice: number;
    itemNameSnapshot: string;
    variantLabelSnapshot: string | null;
  }[];
  events: {
    id: string;
    status: string;
    note: string | null;
    actorRole: string;
    createdAt: string;
  }[];
  ratings: {
    id: string;
    stars: number;
    reviewText: string | null;
    isHidden?: boolean;
    createdAt: string;
    menuItem?: { name: string } | null;
  }[];
}

export default function AdminOrderDetailPage() {
  const params = useParams<{ id: string }>();
  const orderId = params.id;

  const [order, setOrder] = useState<AdminOrderDetail | null>(null);
  const [intervalSec, setIntervalSec] = useState(10);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [refundQrLightboxOpen, setRefundQrLightboxOpen] = useState(false);

  const fetchOrder = useCallback(async () => {
    const res = await fetch(`/api/admin/orders/${orderId}`, { cache: "no-store" });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      setError(d?.error || "Order not found.");
      return;
    }
    const data = await res.json();
    setOrder(data.order);
    if (typeof data.settings?.refreshIntervalSec === "number") {
      setIntervalSec(data.settings.refreshIntervalSec);
      return data.settings.refreshIntervalSec;
    }
  }, [orderId]);

  useEffect(() => {
    fetchOrder().finally(() => setLoading(false));
  }, [fetchOrder]);

  const { lastUpdated, isRefreshing, isPaused, refreshNow } = useAutoRefresh({
    onRefresh: fetchOrder,
    intervalSec,
  });

  if (loading) {
    return (
      <div className="py-12 text-center text-sm text-stone-500">
        Loading order detail...
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-red-200 bg-red-50 p-6 text-center">
        <p className="font-semibold text-red-900">{error || "Order not found."}</p>
        <Link
          href="/admin/dashboard"
          className="mt-3 inline-flex items-center gap-1.5 text-sm font-semibold text-amber-800 hover:underline"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Dashboard
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link
            href="/admin/dashboard"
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
              Submitted {new Date(order.createdAt).toLocaleString()}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <RefreshStatusBar
            lastUpdated={lastUpdated}
            isRefreshing={isRefreshing}
            isPaused={isPaused}
            intervalSec={intervalSec}
            onRefreshNow={refreshNow}
          />
          <a
            href={`/api/admin/reports/pdf?orderId=${encodeURIComponent(order.id)}`}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-800 hover:bg-stone-50"
          >
            <FileDown className="h-4 w-4" />
            Generate Single Order PDF
          </a>
        </div>
      </div>

      {/* Customer Identity & Actions */}
      <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-stone-500">
              Account: {order.customer.name} ({order.customer.email}
              {order.customer.phone ? ` · ${order.customer.phone}` : ""})
            </p>
            <div className="mt-1 flex flex-wrap items-center gap-2.5">
              <h2 className="text-2xl font-extrabold text-stone-900">
                {order.customerNameSnapshot}
              </h2>
              <span className="rounded-lg bg-stone-900 px-3 py-1 font-mono text-sm font-bold text-white">
                ALAM ID: {order.alamIdSnapshot}
              </span>
              {order.customer.isFavorite ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                  <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
                  Favorite
                </span>
              ) : null}
              {order.customer.isBlacklisted ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-800">
                  <Ban className="h-3.5 w-3.5" />
                  Blacklisted
                </span>
              ) : null}
            </div>
          </div>

          <span className="font-mono text-2xl font-extrabold text-amber-800">
            {formatCurrency(order.total)}
          </span>
        </div>

        <div className="border-t border-stone-100 pt-4">
          <AdminOrderActions order={order} onUpdated={fetchOrder} />
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          {/* Items */}
          <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs space-y-4">
            <h3 className="text-base font-bold text-stone-900">Items Ordered</h3>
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

            <div className="grid gap-3 rounded-xl bg-stone-50 p-4 text-xs sm:grid-cols-2">
              <div>
                <span className="block text-stone-500">Proposed Pickup Time</span>
                <span className="font-semibold text-stone-900">
                  {new Date(order.proposedPickupTime).toLocaleString()}
                </span>
              </div>
              <div>
                <span className="block text-stone-500">Approved / Suggested Time</span>
                <span className="font-semibold text-stone-900">
                  {order.approvedPickupTime
                    ? new Date(order.approvedPickupTime).toLocaleString()
                    : "Not confirmed yet"}
                </span>
              </div>
            </div>

            {order.customerNote ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950">
                <span className="block text-xs font-bold">Customer Note</span>
                <p className="mt-0.5">{order.customerNote}</p>
              </div>
            ) : null}

            {order.adminNote ? (
              <div className="rounded-xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-950">
                <span className="block text-xs font-bold">Admin Note</span>
                <p className="mt-0.5">{order.adminNote}</p>
              </div>
            ) : null}
          </section>

          {/* Ratings */}
          {order.ratings.length > 0 ? (
            <section className="rounded-2xl border border-stone-200 bg-white p-6 shadow-xs space-y-3">
              <h3 className="text-base font-bold text-stone-900">Customer Ratings</h3>
              <div className="space-y-2">
                {order.ratings.map((r) => (
                  <div
                    key={r.id}
                    className="rounded-xl border border-stone-200 bg-stone-50 p-3 text-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-stone-900">
                        {r.menuItem?.name || "Menu Item"}
                      </span>
                      <span className="font-semibold text-amber-700">
                        {"★".repeat(r.stars)}
                        {"☆".repeat(5 - r.stars)} ({r.stars}/5)
                      </span>
                    </div>
                    {r.reviewText ? (
                      <p className="mt-1 text-xs text-stone-700">{r.reviewText}</p>
                    ) : null}
                  </div>
                ))}
              </div>
            </section>
          ) : null}
        </div>

        {/* Right: Screenshot & Timeline */}
        <div className="space-y-6">
          <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs space-y-3">
            <h3 className="text-base font-bold text-stone-900">
              Payment Screenshot
            </h3>
            <UploadedImage
              path={order.paymentScreenshotPath}
              alt="Payment screenshot"
              label="No screenshot uploaded"
              className="h-60 w-full"
              imgClassName="h-full w-full object-contain bg-stone-50"
              onClick={
                order.paymentScreenshotPath
                  ? () => setLightboxOpen(true)
                  : undefined
              }
            />
            {order.paymentScreenshotPath ? (
              <p className="text-center text-xs text-stone-500">
                Click screenshot to enlarge
              </p>
            ) : null}
          </section>

          <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs space-y-3">
            <h3 className="text-base font-bold text-stone-900">
              Customer Refund QR
            </h3>
            <UploadedImage
              path={order.customer.refundQrPath}
              alt="Customer Refund QR"
              label="No refund QR uploaded by customer"
              className="h-44 w-full"
              imgClassName="h-full w-full object-contain bg-stone-50"
              onClick={
                order.customer.refundQrPath
                  ? () => setRefundQrLightboxOpen(true)
                  : undefined
              }
            />
            {order.customer.refundQrPath ? (
              <p className="text-center text-xs text-stone-500">
                Click QR to enlarge for refund
              </p>
            ) : null}
          </section>

          <section className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs space-y-3">
            <h3 className="text-base font-bold text-stone-900">Order Timeline</h3>
            <div className="space-y-3">
              {order.events.map((ev) => (
                <div
                  key={ev.id}
                  className="border-l-2 border-amber-300 pl-3.5 text-xs"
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
      <Lightbox
        isOpen={refundQrLightboxOpen}
        path={order.customer.refundQrPath}
        onClose={() => setRefundQrLightboxOpen(false)}
      />
    </div>
  );
}
