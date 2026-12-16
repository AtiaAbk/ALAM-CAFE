"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell, CheckCheck, Trash2 } from "lucide-react";
import { useAutoRefresh } from "@/lib/useAutoRefresh";
import { fireBrowserNotification, playReadyBeep } from "@/lib/browser-notify";
import { useToast } from "./ToastProvider";

interface NotificationRow {
  id: string;
  orderId: string | null;
  type: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

const ALERTED_KEY = "alam_alerted_ready_notifications";

function getAlertedIds(userId: string): Set<string> {
  if (typeof window === "undefined") return new Set();
  try {
    const raw = window.sessionStorage.getItem(`${ALERTED_KEY}_${userId}`);
    if (!raw) return new Set();
    return new Set(JSON.parse(raw) as string[]);
  } catch {
    return new Set();
  }
}

function saveAlertedIds(userId: string, ids: Set<string>) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(
      `${ALERTED_KEY}_${userId}`,
      JSON.stringify([...ids].slice(-50))
    );
  } catch {
    // ignore
  }
}

export function NotificationBell({
  userId,
  role = "CUSTOMER",
  initialIntervalSec = 10,
}: {
  userId: string;
  role?: "CUSTOMER" | "ADMIN";
  initialIntervalSec?: number;
}) {
  const [open, setOpen] = useState(false);
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [intervalSec, setIntervalSec] = useState(initialIntervalSec);
  const [readyBanner, setReadyBanner] = useState<NotificationRow | null>(null);
  const dropdownRef = useRef<HTMLDivElement | null>(null);
  const { addToast } = useToast();

  const fetchNotifications = useCallback(async () => {
    try {
      const res = await fetch("/api/notifications", { cache: "no-store" });
      if (!res.ok) return false;
      const data = await res.json();
      const rows: NotificationRow[] = Array.isArray(data.notifications)
        ? data.notifications
        : [];
      setNotifications(rows);
      setUnreadCount(typeof data.unreadCount === "number" ? data.unreadCount : 0);

      if (typeof data.refreshIntervalSec === "number") {
        setIntervalSec(data.refreshIntervalSec);
      }

      const unreadReady = rows.filter(
        (n) => !n.isRead && n.type === "READY_FOR_PICKUP"
      );
      setReadyBanner(unreadReady[0] ?? null);

      const unreadCustomerBells =
        role === "ADMIN"
          ? rows.filter((n) => !n.isRead && n.type === "CUSTOMER_BELL")
          : [];

      // Fire toast + browser notification + Web Audio beep once per newly received READY_FOR_PICKUP or CUSTOMER_BELL notification
      const alerted = getAlertedIds(userId);
      let triggeredNew = false;
      for (const notif of unreadReady) {
        if (!alerted.has(notif.id)) {
          alerted.add(notif.id);
          triggeredNew = true;
          addToast(notif.message, "success", "Order Ready for Pickup!");
          if (data.notifyBrowser !== false) {
            fireBrowserNotification("Order Ready for Pickup!", notif.message);
          }
        }
      }
      for (const notif of unreadCustomerBells) {
        if (!alerted.has(notif.id)) {
          alerted.add(notif.id);
          triggeredNew = true;
          addToast(notif.message, "warning", "Customer Rang the Bell!");
          if (data.notifyBrowser !== false) {
            fireBrowserNotification("Customer Rang the Bell!", notif.message);
          }
        }
      }
      if (triggeredNew) {
        saveAlertedIds(userId, alerted);
        if (data.notifySound !== false) {
          playReadyBeep();
        }
      }

      return typeof data.refreshIntervalSec === "number"
        ? data.refreshIntervalSec
        : undefined;
    } catch {
      return false;
    }
  }, [addToast, role, userId]);

  useEffect(() => {
    fetchNotifications();
  }, [userId, fetchNotifications]);

  useAutoRefresh({
    onRefresh: fetchNotifications,
    intervalSec,
    enabled: true,
  });

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  const markRead = async (id: string) => {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    await fetchNotifications();
  };

  const markAllRead = async () => {
    await fetch("/api/notifications", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ markAll: true }),
    });
    await fetchNotifications();
  };

  const removeNotification = async (id: string) => {
    await fetch("/api/notifications", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id }),
    });
    await fetchNotifications();
  };

  const clearReadNotifications = async () => {
    await fetch("/api/notifications", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ clearRead: true }),
    });
    await fetchNotifications();
  };

  const hasReadNotifications = notifications.some((n) => n.isRead);

  const orderHref = (orderId: string) =>
    role === "ADMIN" ? `/admin/orders/${orderId}` : `/orders/${orderId}`;

  return (
    <>
      {readyBanner ? (
        <div
          role="alert"
          className="fixed left-1/2 top-16 z-40 flex w-[calc(100%-1.5rem)] max-w-xl -translate-x-1/2 flex-wrap items-center justify-between gap-2.5 rounded-xl border border-emerald-300 bg-emerald-600 px-4 py-2.5 text-sm font-medium text-white shadow-lg"
        >
          <div className="min-w-0 flex-1">
            <span className="font-bold">Ready for pickup! </span>
            <span>{readyBanner.message}</span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            {readyBanner.orderId ? (
              <Link
                href={orderHref(readyBanner.orderId)}
                onClick={() => markRead(readyBanner.id)}
                className="rounded-lg bg-white px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
              >
                View Order
              </Link>
            ) : null}
            <button
              type="button"
              onClick={() => markRead(readyBanner.id)}
              className="rounded-lg bg-emerald-700 px-2 py-1 text-xs hover:bg-emerald-800"
            >
              Dismiss
            </button>
          </div>
        </div>
      ) : null}

      <div className="relative" ref={dropdownRef}>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
          aria-label="Notifications"
        >
          <Bell className="h-4 w-4" />
          {unreadCount > 0 ? (
            <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold text-white">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          ) : null}
        </button>

        {open ? (
          <div className="fixed left-3 right-3 top-16 z-50 overflow-hidden rounded-xl border border-stone-200 bg-white shadow-xl sm:absolute sm:left-auto sm:right-0 sm:top-full sm:mt-2 sm:w-80">
            <div className="flex items-center justify-between border-b border-stone-100 px-3.5 py-2.5">
              <span className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                Notifications
              </span>
              <div className="flex items-center gap-2">
                {unreadCount > 0 ? (
                  <button
                    type="button"
                    onClick={markAllRead}
                    className="inline-flex items-center gap-1 text-xs font-medium text-amber-700 hover:text-amber-800"
                  >
                    <CheckCheck className="h-3.5 w-3.5" />
                    Mark all read
                  </button>
                ) : null}
                {hasReadNotifications ? (
                  <button
                    type="button"
                    onClick={clearReadNotifications}
                    className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:text-red-700"
                    title="Remove all read notifications"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Clear read
                  </button>
                ) : null}
              </div>
            </div>
            <div className="max-h-80 divide-y divide-stone-100 overflow-y-auto">
              {notifications.length === 0 ? (
                <div className="px-4 py-8 text-center text-xs text-stone-500">
                  No notifications yet.
                </div>
              ) : (
                notifications.map((n) => (
                  <div
                    key={n.id}
                    className={`px-3.5 py-2.5 text-xs ${
                      n.isRead ? "bg-white text-stone-600" : "bg-amber-50/50 text-stone-900"
                    }`}
                  >
                    <p className="font-medium leading-snug">{n.message}</p>
                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-stone-400">
                      <span>{new Date(n.createdAt).toLocaleString()}</span>
                      <div className="flex items-center gap-2">
                        {n.orderId ? (
                          <Link
                            href={orderHref(n.orderId)}
                            onClick={() => {
                              if (!n.isRead) markRead(n.id);
                              setOpen(false);
                            }}
                            className="font-medium text-amber-700 hover:underline"
                          >
                            View
                          </Link>
                        ) : null}
                        {!n.isRead ? (
                          <button
                            type="button"
                            onClick={() => markRead(n.id)}
                            className="font-medium text-stone-600 hover:text-stone-900"
                          >
                            Mark read
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => removeNotification(n.id)}
                            className="inline-flex items-center gap-0.5 font-medium text-red-600 hover:text-red-700"
                            title="Remove notification"
                          >
                            <Trash2 className="h-3 w-3" />
                            Remove
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        ) : null}
      </div>
    </>
  );
}
