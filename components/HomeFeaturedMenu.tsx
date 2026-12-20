"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Minus, Plus, Star } from "lucide-react";
import {
  addToCart,
  CART_UPDATED_EVENT,
  CartItem,
  readCart,
  updateCartQuantity,
} from "@/lib/cart";
import { formatCurrency } from "@/lib/constants";
import { useToast } from "./ToastProvider";

export interface FeaturedMenuItem {
  id: string;
  name: string;
  description: string | null;
  categoryName: string;
  basePrice: number;
  imagePath: string | null;
  resolvedImageSrc: string;
  resolvedImageAlt: string;
  isAvailable: boolean;
  variants: Array<{ id: string; label: string; price: number }>;
  averageStars: number | null;
  ratingCount: number;
}

interface HomeFeaturedMenuProps {
  items: FeaturedMenuItem[];
  viewerRole: "GUEST" | "CUSTOMER" | "ADMIN";
  isBlacklisted: boolean;
}

export function HomeFeaturedMenu({
  items,
  viewerRole,
  isBlacklisted,
}: HomeFeaturedMenuProps) {
  const { addToast } = useToast();
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>({});
  const [cartItems, setCartItems] = useState<CartItem[]>([]);

  useEffect(() => {
    const sync = () => setCartItems(readCart());
    sync();
    window.addEventListener(CART_UPDATED_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(CART_UPDATED_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  const handleAdd = (item: FeaturedMenuItem) => {
    if (viewerRole !== "CUSTOMER") return;
    if (isBlacklisted) {
      addToast("Your account is blacklisted — contact the cafe.", "error");
      return;
    }

    const chosenVariantId =
      selectedVariants[item.id] ??
      (item.variants.length > 0 ? item.variants[0].id : null);
    const chosenVariant = item.variants.find((v) => v.id === chosenVariantId) ?? null;
    const unitPrice = chosenVariant ? chosenVariant.price : item.basePrice;

    addToCart({
      menuItemId: item.id,
      variantId: chosenVariant?.id ?? null,
      name: item.name,
      variantLabel: chosenVariant?.label ?? null,
      unitPrice,
      imagePath: item.imagePath,
    });

    addToast(
      `Added ${item.name}${chosenVariant ? ` (${chosenVariant.label})` : ""} to cart`,
      "success"
    );
  };

  return (
    <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {items.map((item) => {
        const chosenVariantId =
          selectedVariants[item.id] ??
          (item.variants.length > 0 ? item.variants[0].id : null);
        const chosenVariant = item.variants.find((v) => v.id === chosenVariantId) ?? null;
        const displayPrice = chosenVariant ? chosenVariant.price : item.basePrice;
        const cartKey = `${item.id}:${chosenVariantId || "base"}`;
        const inCartQty =
          viewerRole === "CUSTOMER"
            ? cartItems.find((c) => c.key === cartKey)?.quantity ?? 0
            : 0;
        const disabled = !item.isAvailable || isBlacklisted;

        return (
          <article
            key={item.id}
            className="group flex flex-col overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-xs transition-all duration-300 hover:-translate-y-0.5 hover:border-amber-300/80 hover:shadow-md"
          >
            <div className="relative aspect-[4/3] w-full overflow-hidden bg-stone-100">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={item.resolvedImageSrc}
                alt={item.resolvedImageAlt}
                width={800}
                height={600}
                loading="lazy"
                decoding="async"
                className="h-full w-full object-cover transition-transform duration-500 ease-out group-hover:scale-[1.035]"
              />
              <div className="absolute left-3 top-3 flex items-center gap-1.5">
                <span className="rounded-full bg-white/95 px-2.5 py-0.5 text-[11px] font-bold text-stone-800 shadow-xs">
                  {item.categoryName}
                </span>
                {item.ratingCount > 0 && item.averageStars !== null ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-amber-700 px-2.5 py-0.5 text-[11px] font-bold text-white shadow-xs">
                    <Star className="h-3 w-3 fill-white" />
                    <span>{item.averageStars.toFixed(1)}</span>
                  </span>
                ) : null}
              </div>
            </div>

            <div className="flex flex-1 flex-col justify-between p-5">
              <div className="space-y-3">
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <h3 className="text-base font-bold text-stone-900 transition-colors group-hover:text-amber-800">
                      {item.name}
                    </h3>
                    <span className="shrink-0 font-mono text-sm font-bold text-amber-800">
                      {formatCurrency(displayPrice)}
                    </span>
                  </div>
                  {item.description ? (
                    <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-stone-600">
                      {item.description}
                    </p>
                  ) : null}
                </div>

                {item.variants.length > 0 ? (
                  <div className="flex flex-wrap gap-1.5 pt-0.5" role="group" aria-label={`Options for ${item.name}`}>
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
                          aria-pressed={active}
                          className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700/30 ${
                            active
                              ? "border-amber-700 bg-amber-50 text-amber-900"
                              : "border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100"
                          }`}
                        >
                          {v.label}
                        </button>
                      );
                    })}
                  </div>
                ) : null}
              </div>

              <div className="mt-4 border-t border-stone-100 pt-3.5">
                {viewerRole === "CUSTOMER" ? (
                  inCartQty > 0 && !disabled ? (
                    <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-300 bg-amber-50 p-1">
                      <button
                        type="button"
                        onClick={() => updateCartQuantity(cartKey, inCartQty - 1)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg bg-white text-stone-800 shadow-2xs transition hover:bg-stone-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700/30"
                        aria-label={`Remove one ${item.name}`}
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="text-xs font-bold text-amber-950">
                        {inCartQty} in cart
                      </span>
                      <button
                        type="button"
                        onClick={() => handleAdd(item)}
                        className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-700 text-white shadow-2xs transition hover:bg-amber-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700/30"
                        aria-label={`Add one more ${item.name}`}
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleAdd(item)}
                      disabled={disabled}
                      className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-amber-700 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-amber-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700/30 disabled:cursor-not-allowed disabled:bg-stone-300 disabled:text-stone-500"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>
                        {!item.isAvailable
                          ? "Sold Out"
                          : isBlacklisted
                            ? "Ordering Blocked"
                            : "Add to Cart"}
                      </span>
                    </button>
                  )
                ) : (
                  <div className="flex items-center justify-between">
                    <span className="text-xs text-stone-500">
                      {item.variants.length > 0
                        ? `${item.variants.length} sizes available`
                        : "Prepared fresh to order"}
                    </span>
                    <Link
                      href={viewerRole === "ADMIN" ? "/admin/menu" : "/login?next=/menu"}
                      className="group/link inline-flex items-center gap-1 text-xs font-bold text-amber-700 transition-colors hover:text-amber-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-700/30"
                    >
                      <span>{viewerRole === "ADMIN" ? "Edit Item" : "Order"}</span>
                      <ArrowRight className="h-3.5 w-3.5 transition-transform duration-200 group-hover/link:translate-x-0.5" />
                    </Link>
                  </div>
                )}
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
