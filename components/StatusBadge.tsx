"use client";

import React from "react";
import { ORDER_STATUS_LABELS, OrderStatus } from "@/lib/constants";

const STATUS_STYLES: Record<string, string> = {
  AWAITING_PAYMENT_REVIEW: "border-amber-200 bg-amber-50 text-amber-800",
  PAYMENT_REJECTED: "border-red-200 bg-red-50 text-red-800",
  ACCEPTED: "border-sky-200 bg-sky-50 text-sky-800",
  TIME_CHANGE_PROPOSED: "border-orange-200 bg-orange-50 text-orange-800",
  PREPARING: "border-indigo-200 bg-indigo-50 text-indigo-800",
  READY_FOR_PICKUP: "border-emerald-300 bg-emerald-100 text-emerald-900",
  COMPLETED: "border-stone-200 bg-stone-100 text-stone-700",
  CANCELLED: "border-rose-200 bg-rose-50 text-rose-800",
};

export function StatusBadge({ status }: { status: string }) {
  const label = ORDER_STATUS_LABELS[status as OrderStatus] ?? status;
  const style = STATUS_STYLES[status] ?? "border-stone-200 bg-stone-100 text-stone-700";

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap ${style}`}
    >
      {label}
    </span>
  );
}
