"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ClipboardList, Clock, ChevronRight, Info } from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { EmptyState } from "@/components/EmptyState";
import { RefreshStatusBar } from "@/components/RefreshStatusBar";
import { useAutoRefresh } from "@/lib/useAutoRefresh";
import { formatCurrency } from "@/lib/constants";

interface OrderListItem {
  id: string;
  status: string;
  total: number;
  customerNameSnapshot: string;
  alamIdSnapshot: string;
  proposedPickupTime: string;
  approvedPickupTime: string | null;
  createdAt: string;
  updatedAt: string;
  items: { id: string; itemNameSnapshot: string; quantity: number }[];
}

export default function CustomerOrdersPage() {
  const [orders, setOrders] = useState<OrderListItem[]>([]);
  const [retentionDays, setRetentionDays] = useState(7);
  const [intervalSec, setIntervalSec] = useState(10);
  const [loading, setLoading] = useState(true);

  const fetchOrders = useCallback(async () => {
    const res = await fetch("/api/orders", { cache: "no-store" });
    if (!res.ok) return false;
    const data = await res.json();
    setOrders(data.orders ?? []);
    if (typeof data.dataRetentionDays === "number") {
      setRetentionDays(data.dataRetentionDays);
    }
    if (typeof data.refreshIntervalSec === "number") {
      setIntervalSec(data.refreshIntervalSec);
      return data.refreshIntervalSec;
    }
  }, []);

  useEffect(() => {
    fetchOrders().finally(() => setLoading(false));
  }, [fetchOrders]);

  const { lastUpdated, isRefreshing, isPaused, refreshNow } = useAutoRefresh({
    onRefresh: fetchOrders,
    intervalSec,
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">My Orders</h1>
          <p className="text-sm text-stone-500">
            Track payment approval, pickup timing, and order readiness in real time.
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

      {/* §12 Customer-facing retention notice */}
      <div className="flex items-center gap-2 rounded-xl border border-stone-200 bg-stone-100/80 px-3.5 py-2 text-xs text-stone-600">
        <Info className="h-4 w-4 shrink-0 text-stone-500" />
        <span>
          Order history older than {retentionDays} days is automatically deleted.
        </span>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-stone-500">
          Loading your orders...
        </div>
      ) : orders.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="No orders yet"
          description="Place an order from the menu to start tracking it here."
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
              className="block rounded-2xl border border-stone-200 bg-white p-4 shadow-xs transition hover:border-amber-600 hover:shadow-md"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono text-xs font-bold text-stone-500">
                      #{order.id.slice(-8)}
                    </span>
                    <StatusBadge status={order.status} />
                  </div>
                  <p className="text-sm font-semibold text-stone-900">
                    {order.items
                      .map((i) => `${i.quantity}× ${i.itemNameSnapshot}`)
                      .join(", ")}
                  </p>
                  <div className="flex flex-wrap items-center gap-4 text-xs text-stone-500">
                    <span className="inline-flex items-center gap-1">
                      <Clock className="h-3.5 w-3.5" />
                      Pickup:{" "}
                      {new Date(
                        order.approvedPickupTime ?? order.proposedPickupTime
                      ).toLocaleString()}
                    </span>
                    <span>
                      Updated: {new Date(order.updatedAt).toLocaleString()}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  <span className="font-mono text-base font-bold text-stone-900">
                    {formatCurrency(order.total)}
                  </span>
                  <ChevronRight className="h-5 w-5 text-stone-400" />
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
