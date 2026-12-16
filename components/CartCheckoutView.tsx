"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Ban,
  CheckCircle2,
  Clock,
  Loader2,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import {
  CART_UPDATED_EVENT,
  CartItem,
  clearCart,
  getCartTotal,
  readCart,
  updateCartQuantity,
} from "@/lib/cart";
import { ImageUploader } from "@/components/ImageUploader";
import { UploadedImage } from "@/components/UploadedImage";
import { EmptyState } from "@/components/EmptyState";
import { RefreshStatusBar } from "@/components/RefreshStatusBar";
import { useToast } from "@/components/ToastProvider";
import { markUserInteraction, useAutoRefresh } from "@/lib/useAutoRefresh";
import {
  validateAlamId,
  validateFullName,
  validatePickupTimeWithinHours,
} from "@/lib/validation";
import { requestBrowserNotificationPermission } from "@/lib/browser-notify";
import { formatCurrency, formatTime12h } from "@/lib/constants";

function getTodayDateString(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function pickDefaultPickupTime(start: string, end: string): string {
  const now = new Date();
  const plus20 = new Date(now.getTime() + 20 * 60 * 1000);
  const hh = String(plus20.getHours()).padStart(2, "0");
  const mm = String(plus20.getMinutes()).padStart(2, "0");
  const candidate = `${hh}:${mm}`;
  if (candidate >= start && candidate <= end) {
    return candidate;
  }
  return start;
}

export function CartCheckoutView() {
  const router = useRouter();
  const { addToast } = useToast();

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Settings & profile
  const [cafeOpen, setCafeOpen] = useState(true);
  const [cafeContact, setCafeContact] = useState("");
  const [pickupHoursStart, setPickupHoursStart] = useState("08:00");
  const [pickupHoursEnd, setPickupHoursEnd] = useState("21:20");
  const [paymentQrPath, setPaymentQrPath] = useState("");
  const [paymentInstructions, setPaymentInstructions] = useState("");
  const [refreshIntervalSec, setRefreshIntervalSec] = useState(10);
  const [isBlacklisted, setIsBlacklisted] = useState(false);
  const [blacklistReason, setBlacklistReason] = useState<string | null>(null);

  // 1. Identity block (pre-filled once on initial load, preserved across polls)
  const [identityInitialized, setIdentityInitialized] = useState(false);
  const [customerName, setCustomerName] = useState("");
  const [alamId, setAlamId] = useState("");
  const [identityConfirmed, setIdentityConfirmed] = useState(false);

  // 2. Cart items
  const [cart, setCart] = useState<CartItem[]>([]);

  // 3. Customer note
  const [customerNote, setCustomerNote] = useState("");

  // 4. Proposed pickup time
  const [pickupDate, setPickupDate] = useState(getTodayDateString);
  const [pickupTime, setPickupTime] = useState("10:00");
  const [pickupInitialized, setPickupInitialized] = useState(false);

  // 5. Payment screenshot
  const [paymentScreenshotPath, setPaymentScreenshotPath] = useState<string | null>(null);

  useEffect(() => {
    const sync = () => setCart(readCart());
    sync();
    window.addEventListener(CART_UPDATED_EVENT, sync);
    return () => window.removeEventListener(CART_UPDATED_EVENT, sync);
  }, []);

  const fetchCheckoutContext = useCallback(async () => {
    const res = await fetch("/api/menu", { cache: "no-store" });
    if (!res.ok) return false;
    const json = await res.json();

    const s = json.settings;
    if (s) {
      setCafeOpen(Boolean(s.cafeOpen));
      setCafeContact(s.cafeContact ?? "");
      setPickupHoursStart(s.pickupHoursStart ?? "08:00");
      setPickupHoursEnd(s.pickupHoursEnd ?? "21:20");
      setPaymentQrPath(s.paymentQrPath ?? "");
      setPaymentInstructions(s.paymentInstructions ?? "");
      if (typeof s.refreshIntervalSec === "number") {
        setRefreshIntervalSec(s.refreshIntervalSec);
      }
      if (!pickupInitialized) {
        setPickupTime(
          pickDefaultPickupTime(
            s.pickupHoursStart ?? "08:00",
            s.pickupHoursEnd ?? "21:20"
          )
        );
        setPickupInitialized(true);
      }
    }

    const u = json.user;
    if (u) {
      setIsBlacklisted(Boolean(u.isBlacklisted));
      setBlacklistReason(u.blacklistReason ?? null);
      if (!identityInitialized) {
        setCustomerName(u.name ?? "");
        setAlamId(u.alamId ?? "");
        setIdentityInitialized(true);
      }
    }

    return typeof s?.refreshIntervalSec === "number" ? s.refreshIntervalSec : undefined;
  }, [identityInitialized, pickupInitialized]);

  useEffect(() => {
    fetchCheckoutContext().finally(() => setLoading(false));
  }, [fetchCheckoutContext]);

  const { lastUpdated, isRefreshing, isPaused, refreshNow } = useAutoRefresh({
    onRefresh: fetchCheckoutContext,
    intervalSec: refreshIntervalSec,
  });

  const nameValidation = useMemo(() => validateFullName(customerName), [customerName]);
  const alamValidation = useMemo(() => validateAlamId(alamId), [alamId]);

  const pickupValidation = useMemo(() => {
    if (!pickupDate || !pickupTime) {
      return { valid: false, date: null, error: "Select a pickup date and time." };
    }
    const localCombined = `${pickupDate}T${pickupTime}:00`;
    return validatePickupTimeWithinHours(
      localCombined,
      pickupHoursStart,
      pickupHoursEnd,
      pickupTime
    );
  }, [pickupDate, pickupTime, pickupHoursStart, pickupHoursEnd]);

  const total = useMemo(() => getCartTotal(cart), [cart]);

  const canSubmit =
    !submitting &&
    !isBlacklisted &&
    cafeOpen &&
    nameValidation.valid &&
    alamValidation.valid &&
    identityConfirmed &&
    cart.length > 0 &&
    Boolean(paymentScreenshotPath) &&
    pickupValidation.valid;

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit || !pickupValidation.date) return;

    // Ask browser notification permission on first order gesture (§7.5)
    void requestBrowserNotificationPermission();

    setSubmitting(true);
    try {
      const res = await fetch("/api/orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          customerName: nameValidation.value,
          alamId: alamValidation.value,
          identityConfirmed,
          customerNote,
          proposedPickupTime: pickupValidation.date.toISOString(),
          proposedPickupLocalTime: pickupTime,
          paymentScreenshotPath,
          items: cart.map((c) => ({
            menuItemId: c.menuItemId,
            variantId: c.variantId,
            quantity: c.quantity,
          })),
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        addToast(data?.error || "Could not submit order.", "error");
        return;
      }

      clearCart();
      addToast("Order submitted! Payment is awaiting review.", "success");
      router.push(`/orders/${data.order.id}`);
    } catch {
      addToast("Network error while submitting order.", "error");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="py-12 text-center text-sm text-stone-500">
        Loading cart and checkout...
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">Cart & Checkout</h1>
          <p className="text-sm text-stone-500">
            Verify your identity, choose pickup time, and upload payment proof before submitting.
          </p>
        </div>
        <RefreshStatusBar
          lastUpdated={lastUpdated}
          isRefreshing={isRefreshing}
          isPaused={isPaused}
          intervalSec={refreshIntervalSec}
          onRefreshNow={refreshNow}
        />
      </div>

      {isBlacklisted ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-red-300 bg-red-50 p-4 text-red-900"
        >
          <Ban className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
          <div>
            <p className="font-bold">Your account is blacklisted — contact the cafe</p>
            {blacklistReason ? (
              <p className="mt-0.5 text-sm">Reason: {blacklistReason}</p>
            ) : null}
            <p className="mt-0.5 text-xs text-red-700">Contact: {cafeContact}</p>
          </div>
        </div>
      ) : null}

      {!cafeOpen ? (
        <div className="flex items-center gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm font-medium text-amber-950">
          <Clock className="h-5 w-5 shrink-0 text-amber-700" />
          <span>The cafe is currently closed and not accepting new orders.</span>
        </div>
      ) : null}

      <form onSubmit={handleSubmitOrder} className="space-y-6">
        {/* 1. Confirm Your Identity (at the very top per §7.2) */}
        <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs space-y-4 sm:p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-stone-900">
              1. Confirm Your Identity
            </h2>
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
              Mandatory
            </span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium text-stone-700">
                Full Name *
              </label>
              <input
                type="text"
                required
                minLength={2}
                value={customerName}
                onChange={(e) => {
                  markUserInteraction();
                  setCustomerName(e.target.value);
                }}
                placeholder="Enter your full name"
                className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm outline-none focus:border-amber-700"
              />
              {!nameValidation.valid && customerName.length > 0 ? (
                <p className="mt-1 text-xs text-red-600">{nameValidation.error}</p>
              ) : null}
            </div>

            <div>
              <label className="mb-1 block text-sm font-medium text-stone-700">
                ALAM ID *
              </label>
              <input
                type="text"
                required
                value={alamId}
                onChange={(e) => {
                  markUserInteraction();
                  setAlamId(e.target.value);
                }}
                placeholder="4–30 alphanumeric characters"
                className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 font-mono text-sm outline-none focus:border-amber-700"
              />
              {!alamValidation.valid && alamId.length > 0 ? (
                <p className="mt-1 text-xs text-red-600">{alamValidation.error}</p>
              ) : (
                <p className="mt-1 text-xs text-stone-400">
                  Saved to your profile for future orders.
                </p>
              )}
            </div>
          </div>

          <label className="flex cursor-pointer items-center gap-2.5 rounded-xl border border-stone-200 bg-stone-50 px-4 py-3 text-sm font-medium text-stone-800">
            <input
              type="checkbox"
              checked={identityConfirmed}
              onChange={(e) => {
                markUserInteraction();
                setIdentityConfirmed(e.target.checked);
              }}
              className="h-4 w-4 accent-amber-700"
            />
            <span>I confirm this is my correct name and ALAM ID.</span>
          </label>
        </section>

        {/* 2. Cart summary */}
        <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs space-y-4 sm:p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-stone-900">2. Cart Summary</h2>
            <Link
              href="/menu"
              className="text-xs font-semibold text-amber-700 hover:underline"
            >
              + Add more items
            </Link>
          </div>

          {cart.length === 0 ? (
            <EmptyState
              icon={ShoppingBag}
              title="Your cart is empty"
              description="Browse the cafe menu to add drinks, snacks, or meals."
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
            <div className="divide-y divide-stone-100">
              {cart.map((item) => (
                <div
                  key={item.key}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-stone-900">
                      {item.name}
                      {item.variantLabel ? (
                        <span className="ml-1.5 text-xs font-medium text-stone-500">
                          ({item.variantLabel})
                        </span>
                      ) : null}
                    </p>
                    <p className="text-xs text-stone-500">
                      {formatCurrency(item.unitPrice)} each
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => updateCartQuantity(item.key, item.quantity - 1)}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 text-stone-700 hover:bg-stone-50"
                      aria-label="Decrease quantity"
                    >
                      <Minus className="h-3.5 w-3.5" />
                    </button>
                    <input
                      type="number"
                      min={1}
                      step={1}
                      value={item.quantity}
                      onChange={(e) => {
                        markUserInteraction();
                        const parsed = Number.parseInt(e.target.value, 10);
                        if (Number.isFinite(parsed) && parsed >= 1) {
                          updateCartQuantity(item.key, parsed);
                        }
                      }}
                      aria-label={`Quantity for ${item.name}`}
                      className="h-8 w-14 rounded-lg border border-stone-200 text-center text-sm font-semibold outline-none focus:border-amber-700"
                    />
                    <button
                      type="button"
                      onClick={() => updateCartQuantity(item.key, item.quantity + 1)}
                      className="flex h-8 w-8 items-center justify-center rounded-lg border border-stone-200 text-stone-700 hover:bg-stone-50"
                      aria-label="Increase quantity"
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                    <span className="ml-auto w-24 text-right font-mono text-sm font-bold text-stone-900 sm:ml-0">
                      {formatCurrency(item.unitPrice * item.quantity)}
                    </span>
                    <button
                      type="button"
                      onClick={() => updateCartQuantity(item.key, 0)}
                      className="rounded-lg p-1.5 text-red-600 hover:bg-red-50"
                      aria-label="Remove item"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              ))}

              <div className="flex items-center justify-between pt-4 text-base font-bold text-stone-900">
                <span>Order Total</span>
                <span className="font-mono text-lg text-amber-800">
                  {formatCurrency(total)}
                </span>
              </div>
            </div>
          )}
        </section>

        {/* 3. Customer Note */}
        <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs space-y-2 sm:p-6">
          <h2 className="text-lg font-bold text-stone-900">
            3. Order Note <span className="text-sm font-normal text-stone-400">(Optional)</span>
          </h2>
          <textarea
            rows={2}
            value={customerNote}
            onChange={(e) => {
              markUserInteraction();
              setCustomerNote(e.target.value);
            }}
            placeholder="Allergies, extra napkins, sugar preference..."
            className="w-full rounded-xl border border-stone-300 px-3.5 py-2 text-sm outline-none focus:border-amber-700"
          />
        </section>

        {/* 4. Proposed Pickup Time */}
        <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs space-y-3 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-bold text-stone-900">
              4. Proposed Pickup Time
            </h2>
            <span className="text-xs font-medium text-stone-500">
              Allowed hours: {formatTime12h(pickupHoursStart)} – {formatTime12h(pickupHoursEnd)}
            </span>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-stone-700">
                Pickup Date
              </label>
              <input
                type="date"
                required
                value={pickupDate}
                onChange={(e) => {
                  markUserInteraction();
                  setPickupDate(e.target.value);
                }}
                className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm outline-none focus:border-amber-700"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-stone-700">
                Pickup Time
              </label>
              <input
                type="time"
                required
                value={pickupTime}
                onChange={(e) => {
                  markUserInteraction();
                  setPickupTime(e.target.value);
                }}
                className="w-full rounded-xl border border-stone-300 px-3.5 py-2.5 text-sm outline-none focus:border-amber-700"
              />
            </div>
          </div>

          {!pickupValidation.valid ? (
            <p className="text-xs font-medium text-red-600">{pickupValidation.error}</p>
          ) : null}
        </section>

        {/* 5. Payment block */}
        <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs space-y-4 sm:p-6">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-bold text-stone-900">5. Payment & Proof</h2>
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
              Payment Required Before Submit
            </span>
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                Cafe Payment QR
              </p>
              <UploadedImage
                path={paymentQrPath || null}
                alt="Cafe Payment QR"
                label="Payment QR not configured — contact cafe"
                sublabel={cafeContact || undefined}
                className="h-56 w-full"
                imgClassName="h-full w-full object-contain bg-stone-50 p-2"
              />
              {paymentInstructions ? (
                <p className="rounded-xl bg-stone-50 p-3 text-xs leading-relaxed text-stone-700">
                  {paymentInstructions}
                </p>
              ) : null}
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-stone-500">
                Upload Payment Screenshot *
              </p>
              <ImageUploader
                value={paymentScreenshotPath}
                onChange={setPaymentScreenshotPath}
                purpose="payment"
                label="Upload Payment Screenshot"
                helperText="Image only (PNG, JPG, WEBP, GIF), max 5 MB"
                className="h-56 w-full"
                disabled={isBlacklisted}
              />
            </div>
          </div>
        </section>

        {/* 6. Submit button */}
        <div className="rounded-2xl border border-stone-200 bg-white p-4 shadow-xs space-y-3 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500">
            <span>Checklist before submitting:</span>
            <div className="flex flex-wrap gap-2">
              <span className={nameValidation.valid && alamValidation.valid && identityConfirmed ? "text-emerald-700 font-semibold" : ""}>
                Identity {nameValidation.valid && alamValidation.valid && identityConfirmed ? "✓" : "○"}
              </span>
              <span className={cart.length > 0 ? "text-emerald-700 font-semibold" : ""}>
                Items {cart.length > 0 ? "✓" : "○"}
              </span>
              <span className={pickupValidation.valid ? "text-emerald-700 font-semibold" : ""}>
                Pickup Time {pickupValidation.valid ? "✓" : "○"}
              </span>
              <span className={paymentScreenshotPath ? "text-emerald-700 font-semibold" : ""}>
                Screenshot {paymentScreenshotPath ? "✓" : "○"}
              </span>
            </div>
          </div>

          <button
            type="submit"
            disabled={!canSubmit}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-700 px-6 py-3.5 text-base font-bold text-white shadow-sm transition hover:bg-amber-800 disabled:cursor-not-allowed disabled:bg-stone-300 disabled:text-stone-500"
          >
            {submitting ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <CheckCircle2 className="h-5 w-5" />
            )}
            {submitting
              ? "Submitting Order..."
              : `Submit Order (${formatCurrency(total)})`}
          </button>
        </div>
      </form>
    </div>
  );
}
