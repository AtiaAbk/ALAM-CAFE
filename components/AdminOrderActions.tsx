"use client";

import React, { useState } from "react";
import {
  CheckCircle2,
  XCircle,
  Clock,
  ChefHat,
  PackageCheck,
  CheckCheck,
  MessageSquarePlus,
  Ban,
  Loader2,
  X,
} from "lucide-react";
import { ORDER_STATUS } from "@/lib/constants";
import { useInteractionLock } from "@/lib/useAutoRefresh";
import { useToast } from "./ToastProvider";

interface AdminOrderActionsProps {
  order: {
    id: string;
    status: string;
    proposedPickupTime: string;
    approvedPickupTime: string | null;
    adminNote: string | null;
  };
  onUpdated: () => Promise<void> | void;
}

function toLocalDateTimeInputs(iso: string): { date: string; time: string } {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    const now = new Date();
    return {
      date: now.toISOString().slice(0, 10),
      time: "10:00",
    };
  }
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const mm = String(d.getMinutes()).padStart(2, "0");
  return { date: `${y}-${m}-${day}`, time: `${hh}:${mm}` };
}

export function AdminOrderActions({ order, onUpdated }: AdminOrderActionsProps) {
  const { addToast } = useToast();
  const [busy, setBusy] = useState(false);

  // Modal states
  const [modalMode, setModalMode] = useState<
    null | "reject_payment" | "decline_time" | "cancel" | "add_note"
  >(null);

  const [reasonOrNote, setReasonOrNote] = useState("");
  const initialDT = toLocalDateTimeInputs(
    order.approvedPickupTime ?? order.proposedPickupTime
  );
  const [suggestedDate, setSuggestedDate] = useState(initialDT.date);
  const [suggestedTime, setSuggestedTime] = useState(initialDT.time);

  useInteractionLock(modalMode !== null);

  const performAction = async (
    action: string,
    payload: Record<string, unknown> = {},
    successMsg?: string
  ) => {
    setBusy(true);
    try {
      const res = await fetch(`/api/admin/orders/${order.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, ...payload }),
      });
      const data = await res.json();
      if (!res.ok) {
        addToast(data?.error || "Action failed.", "error");
        return false;
      }
      if (successMsg) addToast(successMsg, "success");
      await onUpdated();
      return true;
    } catch {
      addToast("Network error while updating order.", "error");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalMode) return;

    if (modalMode === "reject_payment") {
      const ok = await performAction(
        "reject_payment",
        { reason: reasonOrNote.trim() },
        "Payment rejected. Customer can re-upload screenshot."
      );
      if (ok) setModalMode(null);
    } else if (modalMode === "decline_time") {
      const dt = new Date(`${suggestedDate}T${suggestedTime}:00`);
      if (Number.isNaN(dt.getTime())) {
        addToast("Invalid suggested date/time.", "error");
        return;
      }
      const ok = await performAction(
        "decline_pickup_time",
        {
          suggestedTime: dt.toISOString(),
          note: reasonOrNote.trim(),
        },
        "Suggested pickup time sent to customer."
      );
      if (ok) setModalMode(null);
    } else if (modalMode === "cancel") {
      const ok = await performAction(
        "cancel",
        { reason: reasonOrNote.trim() },
        "Order cancelled."
      );
      if (ok) setModalMode(null);
    } else if (modalMode === "add_note") {
      const ok = await performAction(
        "add_note",
        { note: reasonOrNote.trim() },
        "Admin note added."
      );
      if (ok) setModalMode(null);
    }
  };

  const openModal = (
    mode: "reject_payment" | "decline_time" | "cancel" | "add_note"
  ) => {
    if (mode === "decline_time") {
      const dt = toLocalDateTimeInputs(
        order.approvedPickupTime ?? order.proposedPickupTime
      );
      setSuggestedDate(dt.date);
      setSuggestedTime(dt.time);
      setReasonOrNote("");
    } else if (mode === "add_note") {
      setReasonOrNote(order.adminNote ?? "");
    } else {
      setReasonOrNote("");
    }
    setModalMode(mode);
  };

  const isTerminal =
    order.status === ORDER_STATUS.COMPLETED ||
    order.status === ORDER_STATUS.CANCELLED;

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {(order.status === ORDER_STATUS.AWAITING_PAYMENT_REVIEW ||
          order.status === ORDER_STATUS.PAYMENT_REJECTED) ? (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              performAction(
                "accept_payment",
                {},
                "Payment accepted! Order is now ACCEPTED."
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            <CheckCircle2 className="h-3.5 w-3.5" />
            Accept Payment
          </button>
        ) : null}

        {order.status === ORDER_STATUS.AWAITING_PAYMENT_REVIEW ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => openModal("reject_payment")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
          >
            <XCircle className="h-3.5 w-3.5" />
            Reject Payment
          </button>
        ) : null}

        {(order.status === ORDER_STATUS.ACCEPTED ||
          order.status === ORDER_STATUS.TIME_CHANGE_PROPOSED) ? (
          <>
            {!order.approvedPickupTime ||
            order.status === ORDER_STATUS.TIME_CHANGE_PROPOSED ? (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  performAction(
                    "accept_pickup_time",
                    {},
                    "Pickup time confirmed."
                  )
                }
                className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-100 disabled:opacity-50"
              >
                <Clock className="h-3.5 w-3.5" />
                Accept Pickup Time
              </button>
            ) : null}

            <button
              type="button"
              disabled={busy}
              onClick={() => openModal("decline_time")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-orange-200 bg-orange-50 px-3 py-1.5 text-xs font-semibold text-orange-800 hover:bg-orange-100 disabled:opacity-50"
            >
              <Clock className="h-3.5 w-3.5" />
              Decline Pickup Time
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() =>
                performAction("mark_preparing", {}, "Order moved to Preparing.")
              }
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-800 disabled:opacity-50"
            >
              <ChefHat className="h-3.5 w-3.5" />
              Move to Preparing
            </button>
          </>
        ) : null}

        {order.status === ORDER_STATUS.PREPARING ? (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              performAction(
                "mark_ready",
                {},
                "Order marked Ready for Pickup! Customer notified."
              )
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-50"
          >
            <PackageCheck className="h-3.5 w-3.5" />
            Ready for Pickup
          </button>
        ) : null}

        {order.status === ORDER_STATUS.READY_FOR_PICKUP ? (
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              performAction("mark_completed", {}, "Order marked Completed.")
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-stone-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-stone-800 disabled:opacity-50"
          >
            <CheckCheck className="h-3.5 w-3.5" />
            Mark Completed
          </button>
        ) : null}

        <button
          type="button"
          disabled={busy}
          onClick={() => openModal("add_note")}
          className="inline-flex items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
        >
          <MessageSquarePlus className="h-3.5 w-3.5" />
          Add Admin Note
        </button>

        {!isTerminal ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => openModal("cancel")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
          >
            <Ban className="h-3.5 w-3.5" />
            Cancel
          </button>
        ) : null}
      </div>

      {modalMode ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-stone-200 bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-stone-900">
                {modalMode === "reject_payment"
                  ? "Reject Payment Screenshot"
                  : modalMode === "decline_time"
                    ? "Suggest New Pickup Time"
                    : modalMode === "cancel"
                      ? "Cancel Order"
                      : "Admin Note (Visible to Customer)"}
              </h3>
              <button
                type="button"
                onClick={() => setModalMode(null)}
                className="rounded-lg p-1 text-stone-500 hover:bg-stone-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleModalSubmit} className="space-y-4">
              {modalMode === "decline_time" ? (
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-stone-700">
                      Suggested Date
                    </label>
                    <input
                      type="date"
                      required
                      value={suggestedDate}
                      onChange={(e) => setSuggestedDate(e.target.value)}
                      className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-stone-700">
                      Suggested Time
                    </label>
                    <input
                      type="time"
                      required
                      value={suggestedTime}
                      onChange={(e) => setSuggestedTime(e.target.value)}
                      className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              ) : null}

              <div>
                <label className="mb-1 block text-xs font-medium text-stone-700">
                  {modalMode === "decline_time"
                    ? "Note to customer *"
                    : modalMode === "add_note"
                      ? "Admin note *"
                      : "Reason *"}
                </label>
                <textarea
                  rows={3}
                  required
                  value={reasonOrNote}
                  onChange={(e) => setReasonOrNote(e.target.value)}
                  placeholder={
                    modalMode === "decline_time"
                      ? 'e.g. "You can pick up at 10:00 AM"'
                      : modalMode === "reject_payment"
                        ? "e.g. Transaction amount does not match total"
                        : modalMode === "cancel"
                          ? "Reason for cancelling order..."
                          : "Message visible on customer order tracking..."
                  }
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm outline-none focus:border-amber-700"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalMode(null)}
                  className="rounded-xl border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={busy || !reasonOrNote.trim()}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  Confirm
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </>
  );
}
