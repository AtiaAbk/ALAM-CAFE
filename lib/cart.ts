"use client";

export interface CartItem {
  key: string; // `${menuItemId}:${variantId || "base"}`
  menuItemId: string;
  variantId: string | null;
  name: string;
  variantLabel: string | null;
  unitPrice: number;
  quantity: number;
  imagePath: string | null;
}

const CART_STORAGE_KEY = "alam_cafe_cart_v1";
export const CART_UPDATED_EVENT = "alam-cafe-cart-updated";

export function readCart(): CartItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is CartItem =>
        item &&
        typeof item.key === "string" &&
        typeof item.menuItemId === "string" &&
        typeof item.name === "string" &&
        typeof item.unitPrice === "number" &&
        typeof item.quantity === "number" &&
        item.quantity > 0
    );
  } catch {
    return [];
  }
}

export function writeCart(items: CartItem[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
    window.dispatchEvent(new CustomEvent(CART_UPDATED_EVENT));
  } catch {
    // Ignore storage quota errors
  }
}

export function addToCart(
  item: Omit<CartItem, "key" | "quantity">,
  qty = 1
): CartItem[] {
  const cart = readCart();
  const key = `${item.menuItemId}:${item.variantId || "base"}`;
  const existing = cart.find((c) => c.key === key);
  if (existing) {
    existing.quantity += qty;
    existing.unitPrice = item.unitPrice;
    existing.name = item.name;
    existing.variantLabel = item.variantLabel;
    existing.imagePath = item.imagePath;
  } else {
    cart.push({ ...item, key, quantity: qty });
  }
  writeCart(cart);
  return cart;
}

export function updateCartQuantity(key: string, quantity: number): CartItem[] {
  const cart = readCart();
  const next =
    quantity <= 0
      ? cart.filter((c) => c.key !== key)
      : cart.map((c) => (c.key === key ? { ...c, quantity } : c));
  writeCart(next);
  return next;
}

export function clearCart(): void {
  writeCart([]);
}

export function getCartTotal(items: CartItem[]): number {
  return Number(
    items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0).toFixed(2)
  );
}

export function getCartCount(items: CartItem[]): number {
  return items.reduce((sum, item) => sum + item.quantity, 0);
}
