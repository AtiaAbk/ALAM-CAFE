"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Search,
  Star,
  Plus,
  Minus,
  ShoppingBag,
  Award,
  Ban,
  Clock,
  UtensilsCrossed,
} from "lucide-react";
import { UploadedImage } from "@/components/UploadedImage";
import { EmptyState } from "@/components/EmptyState";
import { RefreshStatusBar } from "@/components/RefreshStatusBar";
import { useToast } from "@/components/ToastProvider";
import {
  addToCart,
  CART_UPDATED_EVENT,
  CartItem,
  getCartCount,
  getCartTotal,
  readCart,
  updateCartQuantity,
} from "@/lib/cart";
import { formatCurrency, formatTime12h } from "@/lib/constants";
import { useAutoRefresh } from "@/lib/useAutoRefresh";

interface Variant {
  id: string;
  label: string;
  price: number;
}

interface MenuItemData {
  id: string;
  categoryId: string;
  categoryName?: string;
  name: string;
  description: string | null;
  basePrice: number;
  imagePath: string | null;
  isAvailable: boolean;
  sortOrder: number;
  variants: Variant[];
  averageStars: number | null;
  ratingCount: number;
}

interface CategoryData {
  id: string;
  name: string;
  sortOrder: number;
  items: MenuItemData[];
}

interface MenuResponse {
  categories: CategoryData[];
  topItems: MenuItemData[];
  settings: {
    cafeName: string;
    cafeContact: string;
    pickupHoursStart: string;
    pickupHoursEnd: string;
    cafeOpen: boolean;
    refreshIntervalSec: number;
  };
  user: {
    id: string;
    name: string;
    isBlacklisted: boolean;
    blacklistReason: string | null;
  };
}

export default function CustomerMenuPage() {
  const { addToast } = useToast();
  const [data, setData] = useState<MenuResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>("ALL");
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>({});
  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [cartCount, setCartCount] = useState(0);
  const [cartTotal, setCartTotal] = useState(0);
  const [intervalSec, setIntervalSec] = useState(10);

  useEffect(() => {
    const sync = () => {
      const items = readCart();
      setCartItems(items);
      setCartCount(getCartCount(items));
      setCartTotal(getCartTotal(items));
    };
    sync();
    window.addEventListener(CART_UPDATED_EVENT, sync);
    return () => window.removeEventListener(CART_UPDATED_EVENT, sync);
  }, []);

  const fetchMenu = useCallback(async () => {
    const res = await fetch("/api/menu", { cache: "no-store" });
    if (!res.ok) return false;
    const json: MenuResponse = await res.json();
    setData(json);
    if (typeof json.settings?.refreshIntervalSec === "number") {
      setIntervalSec(json.settings.refreshIntervalSec);
      return json.settings.refreshIntervalSec;
    }
  }, []);

  useEffect(() => {
    fetchMenu().finally(() => setLoading(false));
  }, [fetchMenu]);

  const { lastUpdated, isRefreshing, isPaused, refreshNow } = useAutoRefresh({
    onRefresh: fetchMenu,
    intervalSec,
  });

  const filteredCategories = useMemo(() => {
    if (!data) return [];
    const q = search.trim().toLowerCase();
    return data.categories
      .filter((c) => selectedCategoryId === "ALL" || c.id === selectedCategoryId)
      .map((c) => ({
        ...c,
        items: c.items.filter(
          (item) =>
            !q ||
            item.name.toLowerCase().includes(q) ||
            (item.description ?? "").toLowerCase().includes(q)
        ),
      }))
      .filter((c) => c.items.length > 0);
  }, [data, search, selectedCategoryId]);

  const handleAdd = (item: MenuItemData) => {
    if (!item.isAvailable || data?.user.isBlacklisted) return;
    let variant: Variant | undefined;
    if (item.variants.length > 0) {
      const chosenId = selectedVariants[item.id] ?? item.variants[0].id;
      variant = item.variants.find((v) => v.id === chosenId) ?? item.variants[0];
    }

    const unitPrice = variant ? variant.price : item.basePrice;
    addToCart({
      menuItemId: item.id,
      variantId: variant ? variant.id : null,
      name: item.name,
      variantLabel: variant ? variant.label : null,
      unitPrice,
      imagePath: item.imagePath,
    });
    addToast(
      `Added ${item.name}${variant ? ` (${variant.label})` : ""} to cart.`,
      "success"
    );
  };

  const renderItemCard = (item: MenuItemData, rankBadge?: number) => {
    const chosenVariantId =
      item.variants.length > 0
        ? selectedVariants[item.id] ?? item.variants[0].id
        : null;
    const chosenVariant = item.variants.find((v) => v.id === chosenVariantId);
    const displayPrice = chosenVariant ? chosenVariant.price : item.basePrice;
    const disabled = !item.isAvailable || Boolean(data?.user.isBlacklisted);
    const cartKey = `${item.id}:${chosenVariantId || "base"}`;
    const inCartQty = cartItems.find((c) => c.key === cartKey)?.quantity ?? 0;

    return (
      <div
        key={`${rankBadge ?? "cat"}-${item.id}`}
        className="flex flex-col justify-between rounded-2xl border border-stone-200 bg-white p-4 shadow-xs transition hover:shadow-md"
      >
        <div className="space-y-3">
          <div className="relative">
            <UploadedImage
              path={item.imagePath}
              alt={item.name}
              label="No food photo"
              className="h-44 w-full"
            />
            {rankBadge ? (
              <span className="absolute left-2.5 top-2.5 inline-flex items-center gap-1 rounded-full bg-amber-700 px-2.5 py-0.5 text-xs font-bold text-white shadow-xs">
                <Award className="h-3.5 w-3.5" />#{rankBadge} Popular
              </span>
            ) : null}
            <span
              className={`absolute right-2.5 top-2.5 rounded-full px-2.5 py-0.5 text-xs font-semibold shadow-xs ${
                item.isAvailable
                  ? "bg-emerald-100 text-emerald-800"
                  : "bg-red-100 text-red-800"
              }`}
            >
              {item.isAvailable ? "Available" : "Sold Out"}
            </span>
          </div>

          <div>
            <div className="flex items-start justify-between gap-2">
              <h3 className="text-base font-bold text-stone-900">{item.name}</h3>
              <span className="font-mono text-base font-bold text-amber-800">
                {formatCurrency(displayPrice)}
              </span>
            </div>

            <div className="mt-1 flex items-center gap-1.5 text-xs">
              <Star
                className={`h-3.5 w-3.5 ${
                  item.averageStars !== null
                    ? "fill-amber-400 text-amber-400"
                    : "text-stone-300"
                }`}
              />
              {item.averageStars !== null ? (
                <span className="font-semibold text-stone-800">
                  {item.averageStars.toFixed(1)}{" "}
                  <span className="font-normal text-stone-500">
                    ({item.ratingCount} {item.ratingCount === 1 ? "rating" : "ratings"})
                  </span>
                </span>
              ) : (
                <span className="text-stone-400">No ratings yet</span>
              )}
            </div>

            {item.description ? (
              <p className="mt-2 text-xs leading-relaxed text-stone-600">
                {item.description}
              </p>
            ) : null}
          </div>

          {item.variants.length > 0 ? (
            <div className="space-y-1">
              <label className="block text-[11px] font-semibold uppercase tracking-wide text-stone-500">
                Select Option
              </label>
              <div className="flex flex-wrap gap-1.5">
                {item.variants.map((v) => {
                  const active = v.id === chosenVariantId;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() =>
                        setSelectedVariants((prev) => ({
                          ...prev,
                          [item.id]: v.id,
                        }))
                      }
                      className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition ${
                        active
                          ? "border-amber-700 bg-amber-50 text-amber-900"
                          : "border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100"
                      }`}
                    >
                      {v.label} ({formatCurrency(v.price)})
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}
        </div>

        {inCartQty > 0 && !disabled ? (
          <div className="mt-4 flex items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 p-1.5">
            <button
              type="button"
              onClick={() => updateCartQuantity(cartKey, inCartQty - 1)}
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-stone-800 shadow-2xs hover:bg-stone-100"
              aria-label={`Remove one ${item.name}`}
            >
              <Minus className="h-4 w-4" />
            </button>
            <span className="text-sm font-bold text-amber-950">
              {inCartQty} in cart
            </span>
            <button
              type="button"
              onClick={() => handleAdd(item)}
              className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-700 text-white shadow-2xs hover:bg-amber-800"
              aria-label={`Add one more ${item.name}`}
            >
              <Plus className="h-4 w-4" />
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => handleAdd(item)}
            disabled={disabled}
            className="mt-4 flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-700 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-amber-800 disabled:cursor-not-allowed disabled:bg-stone-300 disabled:text-stone-500"
          >
            <Plus className="h-4 w-4" />
            {!item.isAvailable
              ? "Sold Out"
              : data?.user.isBlacklisted
                ? "Ordering Blocked"
                : "Add to Cart"}
          </button>
        )}
      </div>
    );
  };

  if (loading || !data) {
    return (
      <div className="py-12 text-center text-sm text-stone-500">Loading cafe menu...</div>
    );
  }

  return (
    <div className={`space-y-6 ${cartCount > 0 ? "pb-20 lg:pb-0" : ""}`}>
      {/* Blacklist banner */}
      {data.user.isBlacklisted ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-red-300 bg-red-50 p-4 text-red-900"
        >
          <Ban className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
          <div>
            <p className="font-bold">Your account is blacklisted — contact the cafe</p>
            {data.user.blacklistReason ? (
              <p className="mt-0.5 text-sm">Reason: {data.user.blacklistReason}</p>
            ) : null}
            <p className="mt-0.5 text-xs text-red-700">
              Cafe contact: {data.settings.cafeContact}
            </p>
          </div>
        </div>
      ) : null}

      {/* Closed banner */}
      {!data.settings.cafeOpen ? (
        <div className="flex items-center gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm font-medium text-amber-950">
          <Clock className="h-5 w-5 shrink-0 text-amber-700" />
          <span>
            The cafe is currently closed for new orders. Pickup hours are{" "}
            {formatTime12h(data.settings.pickupHoursStart)} –{" "}
            {formatTime12h(data.settings.pickupHoursEnd)}.
          </span>
        </div>
      ) : null}

      {/* Header + Auto-refresh + Cart shortcut */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">Cafe Menu</h1>
          <p className="text-sm text-stone-500">
            Pickup hours: {formatTime12h(data.settings.pickupHoursStart)} –{" "}
            {formatTime12h(data.settings.pickupHoursEnd)}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <RefreshStatusBar
            lastUpdated={lastUpdated}
            isRefreshing={isRefreshing}
            isPaused={isPaused}
            intervalSec={intervalSec}
            onRefreshNow={refreshNow}
          />

          <Link
            href="/checkout"
            className="inline-flex items-center gap-2 rounded-xl bg-stone-900 px-4 py-2 text-sm font-semibold text-white hover:bg-stone-800"
          >
            <ShoppingBag className="h-4 w-4" />
            Cart & Checkout ({cartCount})
          </Link>
        </div>
      </div>

      {/* Search & Category filter */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-md flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search drinks, snacks, meals..."
            className="w-full rounded-xl border border-stone-300 bg-white py-2.5 pl-10 pr-4 text-sm outline-none focus:border-amber-700"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:overflow-visible sm:pb-0">
          <button
            type="button"
            onClick={() => setSelectedCategoryId("ALL")}
            className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
              selectedCategoryId === "ALL"
                ? "bg-amber-700 text-white"
                : "border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
            }`}
          >
            All Categories
          </button>
          {data.categories.map((c) => (
            <button
              key={c.id}
              type="button"
              onClick={() => setSelectedCategoryId(c.id)}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold transition ${
                selectedCategoryId === c.id
                  ? "bg-amber-700 text-white"
                  : "border border-stone-200 bg-white text-stone-700 hover:bg-stone-50"
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>
      </div>

      {/* Top Rated / Most Popular Leaderboard */}
      {selectedCategoryId === "ALL" && !search.trim() && data.topItems.length > 0 ? (
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <Award className="h-5 w-5 text-amber-700" />
            <h2 className="text-lg font-bold text-stone-900">
              Top Rated / Most Popular
            </h2>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {data.topItems.map((item, idx) => renderItemCard(item, idx + 1))}
          </div>
        </section>
      ) : null}

      {/* Categorized menu */}
      {filteredCategories.length === 0 ? (
        <EmptyState
          icon={UtensilsCrossed}
          title="No matching menu items"
          description="Try clearing your search filter or picking another category."
        />
      ) : (
        <div className="space-y-8">
          {filteredCategories.map((cat) => (
            <section key={cat.id} className="space-y-3">
              <h2 className="border-b border-stone-200 pb-2 text-lg font-bold text-stone-900">
                {cat.name}
              </h2>
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {cat.items.map((item) => renderItemCard(item))}
              </div>
            </section>
          ))}
        </div>
      )}

      {cartCount > 0 ? (
        <div className="fixed inset-x-3 bottom-3 z-30 lg:hidden">
          <Link
            href="/checkout"
            className="flex items-center justify-between gap-3 rounded-2xl bg-stone-900 px-4 py-3 text-white shadow-xl"
          >
            <div className="flex items-center gap-2.5">
              <ShoppingBag className="h-5 w-5 text-amber-400" />
              <span className="text-sm font-semibold">
                {cartCount} {cartCount === 1 ? "item" : "items"} in cart
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-sm font-bold text-amber-300">
                {formatCurrency(cartTotal)}
              </span>
              <span className="rounded-lg bg-amber-600 px-2.5 py-1 text-xs font-bold text-white">
                Checkout →
              </span>
            </div>
          </Link>
        </div>
      ) : null}
    </div>
  );
}
