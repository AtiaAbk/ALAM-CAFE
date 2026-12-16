"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Coffee, LogOut, ShoppingBag, Menu as MenuIcon, X, BellRing } from "lucide-react";
import { CART_UPDATED_EVENT, getCartCount, readCart } from "@/lib/cart";
import { NotificationBell } from "./NotificationBell";
import { useToast } from "./ToastProvider";

export interface HeaderUser {
  id: string;
  name: string;
  email: string;
  role: "CUSTOMER" | "ADMIN";
}

interface AppHeaderProps {
  user: HeaderUser | null;
  cafeName: string;
  refreshIntervalSec?: number;
}

const HEADER_USER_CACHE_KEY = "alam_header_user_v1";

function readCachedHeaderUser(): HeaderUser | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(HEADER_USER_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<HeaderUser>;
    if (
      parsed &&
      typeof parsed.id === "string" &&
      typeof parsed.name === "string" &&
      typeof parsed.email === "string" &&
      (parsed.role === "ADMIN" || parsed.role === "CUSTOMER")
    ) {
      return parsed as HeaderUser;
    }
    return null;
  } catch {
    return null;
  }
}

function writeCachedHeaderUser(u: HeaderUser | null): void {
  if (typeof window === "undefined") return;
  try {
    if (u) {
      window.sessionStorage.setItem(HEADER_USER_CACHE_KEY, JSON.stringify(u));
    } else {
      window.sessionStorage.removeItem(HEADER_USER_CACHE_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

export function AppHeader({
  user,
  cafeName,
  refreshIntervalSec = 10,
}: AppHeaderProps) {
  const pathname = usePathname();
  const { addToast } = useToast();
  const isAuthPage = pathname === "/login" || pathname === "/register";

  const [currentUser, setCurrentUser] = useState<HeaderUser | null>(() => {
    if (user) return user;
    return null;
  });
  const [cartCount, setCartCount] = useState(0);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [ringingBell, setRingingBell] = useState(false);

  // Sync SSR prop -> state and session cache without ever wiping a logged-in user due to transient SSR misses
  useEffect(() => {
    if (user) {
      setCurrentUser(user);
      writeCachedHeaderUser(user);
      return;
    }
    if (isAuthPage) {
      setCurrentUser(null);
      writeCachedHeaderUser(null);
      return;
    }
    const cached = readCachedHeaderUser();
    if (cached) {
      setCurrentUser((prev) => prev ?? cached);
    }
  }, [user, isAuthPage]);

  // Only verify session when SSR did not supply a user (e.g. client transition or missing prop).
  // Never clear currentUser on 5xx / 429 / network errors — only on explicit 401.
  useEffect(() => {
    if (user || isAuthPage) return;

    let cancelled = false;
    fetch("/api/auth/session", { cache: "no-store" })
      .then(async (res) => {
        if (res.status === 401) {
          if (!cancelled) {
            setCurrentUser(null);
            writeCachedHeaderUser(null);
          }
          return;
        }
        if (!res.ok) return;
        const data = await res.json().catch(() => null);
        const sessionUser = (data?.user ?? null) as HeaderUser | null;
        if (!cancelled && sessionUser) {
          setCurrentUser(sessionUser);
          writeCachedHeaderUser(sessionUser);
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [user, isAuthPage, pathname]);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    const syncCart = () => setCartCount(getCartCount(readCart()));
    syncCart();
    window.addEventListener(CART_UPDATED_EVENT, syncCart);
    window.addEventListener("storage", syncCart);
    return () => {
      window.removeEventListener(CART_UPDATED_EVENT, syncCart);
      window.removeEventListener("storage", syncCart);
    };
  }, []);

  const handleLogout = async () => {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
    setCurrentUser(null);
    writeCachedHeaderUser(null);
    window.location.assign("/login");
  };

  const handleRingBell = async () => {
    if (ringingBell) return;
    setRingingBell(true);
    try {
      const res = await fetch("/api/customer/bell", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        addToast(data?.error || "Could not ring bell.", "warning");
        return;
      }
      addToast("Cafe admin alerted! Your name and payment details will pop up.", "success");
    } catch {
      addToast("Network error while ringing bell.", "error");
    } finally {
      setRingingBell(false);
    }
  };

  const customerLinks = [
    { href: "/dashboard", label: "Dashboard" },
    { href: "/menu", label: "Menu" },
    { href: "/checkout", label: `Cart & Checkout${cartCount > 0 ? ` (${cartCount})` : ""}` },
    { href: "/orders", label: "My Orders" },
  ];

  const adminLinks = [
    { href: "/admin/dashboard", label: "Dashboard" },
    { href: "/admin/menu", label: "Menu" },
    { href: "/admin/customers", label: "Customers" },
    { href: "/admin/reviews", label: "Reviews" },
    { href: "/admin/settings", label: "Settings" },
  ];

  const links =
    currentUser?.role === "ADMIN"
      ? adminLinks
      : currentUser
        ? customerLinks
        : [];

  return (
    <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/95 backdrop-blur-xs">
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-2 px-3 sm:gap-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-3 lg:gap-6">
          <Link
            href={
              currentUser?.role === "ADMIN"
                ? "/admin/dashboard"
                : currentUser
                  ? "/menu"
                  : "/login"
            }
            className="flex min-w-0 items-center gap-2 font-bold text-stone-900"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-amber-700 text-white">
              <Coffee className="h-4 w-4" />
            </span>
            <span className="max-w-[125px] truncate text-sm tracking-tight sm:max-w-[200px] sm:text-base">
              {cafeName}
            </span>
          </Link>

          {links.length > 0 ? (
            <nav className="hidden items-center gap-1 lg:flex" aria-label="Main navigation">
              {links.map((link) => {
                const active =
                  pathname === link.href || pathname.startsWith(`${link.href}/`);
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-sm font-medium transition ${
                      active
                        ? "bg-amber-50 text-amber-800"
                        : "text-stone-600 hover:bg-stone-100 hover:text-stone-900"
                    }`}
                  >
                    {link.label}
                  </Link>
                );
              })}
            </nav>
          ) : null}
        </div>

        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
          {currentUser ? (
            <>
              {currentUser.role === "CUSTOMER" ? (
                <>
                  <Link
                    href="/checkout"
                    className="relative flex h-9 items-center gap-1 rounded-lg border border-stone-200 bg-white px-2 text-xs font-medium text-stone-700 hover:bg-stone-50 lg:hidden"
                    aria-label="Cart and checkout"
                  >
                    <ShoppingBag className="h-4 w-4" />
                    <span>{cartCount}</span>
                  </Link>
                  <button
                    type="button"
                    onClick={handleRingBell}
                    disabled={ringingBell}
                    title="Ring bell to alert cafe admin"
                    aria-label="Ring cafe admin bell"
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 disabled:opacity-60"
                  >
                    <BellRing className={`h-4 w-4 text-amber-700 ${ringingBell ? "animate-bounce" : ""}`} />
                    <span className="hidden sm:inline">Ring Bell</span>
                  </button>
                </>
              ) : null}

              <NotificationBell
                userId={currentUser.id}
                role={currentUser.role}
                initialIntervalSec={refreshIntervalSec}
              />

              <div className="hidden items-center gap-2 rounded-lg border border-stone-200 bg-stone-50 px-2.5 py-1 text-xs sm:flex">
                <span className="max-w-32 truncate font-semibold text-stone-900">
                  {currentUser.name}
                </span>
                <span
                  className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                    currentUser.role === "ADMIN"
                      ? "bg-amber-200/80 text-amber-900"
                      : "bg-stone-200 text-stone-700"
                  }`}
                >
                  {currentUser.role}
                </span>
              </div>

              <button
                type="button"
                onClick={handleLogout}
                className="hidden h-9 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 text-xs font-medium text-stone-700 hover:bg-stone-50 sm:inline-flex"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Logout</span>
              </button>

              <button
                type="button"
                onClick={() => setMobileOpen((v) => !v)}
                className="flex h-9 items-center gap-1 rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-medium text-stone-700 lg:hidden"
                aria-label="Toggle navigation menu"
                aria-expanded={mobileOpen}
              >
                {mobileOpen ? <X className="h-4 w-4" /> : <MenuIcon className="h-4 w-4" />}
                <span className="hidden xs:inline sm:inline">Menu</span>
              </button>
            </>
          ) : (
            <div className="flex items-center gap-1.5 sm:gap-2">
              <Link
                href="/login"
                className="rounded-lg px-2.5 py-1.5 text-sm font-medium text-stone-700 hover:bg-stone-100 sm:px-3"
              >
                Login
              </Link>
              <Link
                href="/register"
                className="rounded-lg bg-amber-700 px-2.5 py-1.5 text-sm font-semibold text-white hover:bg-amber-800 sm:px-3"
              >
                Register
              </Link>
            </div>
          )}
        </div>
      </div>

      {currentUser && mobileOpen ? (
        <nav className="border-t border-stone-200 bg-white px-4 py-3 shadow-md lg:hidden">
          <div className="mb-2.5 flex items-center justify-between rounded-lg bg-stone-50 px-3 py-2 text-xs">
            <span className="truncate font-semibold text-stone-900">{currentUser.name}</span>
            <span
              className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                currentUser.role === "ADMIN"
                  ? "bg-amber-200/80 text-amber-900"
                  : "bg-stone-200 text-stone-700"
              }`}
            >
              {currentUser.role}
            </span>
          </div>
          <div className="flex flex-col gap-1">
            {links.map((link) => {
              const active =
                pathname === link.href || pathname.startsWith(`${link.href}/`);
              return (
                <Link
                  key={link.href}
                  href={link.href}
                  onClick={() => setMobileOpen(false)}
                  className={`rounded-lg px-3 py-2.5 text-sm font-medium ${
                    active
                      ? "bg-amber-50 text-amber-800"
                      : "text-stone-700 hover:bg-stone-100"
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
            <button
              type="button"
              onClick={handleLogout}
              className="mt-1 flex items-center gap-2 rounded-lg border border-stone-200 px-3 py-2.5 text-left text-sm font-medium text-red-700 hover:bg-red-50 sm:hidden"
            >
              <LogOut className="h-4 w-4" />
              Logout
            </button>
          </div>
        </nav>
      ) : null}
    </header>
  );
}
