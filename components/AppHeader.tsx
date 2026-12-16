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

export function AppHeader({
  user,
  cafeName,
  refreshIntervalSec = 10,
}: AppHeaderProps) {
  const pathname = usePathname();
  const { addToast } = useToast();
  const [currentUser, setCurrentUser] = useState<HeaderUser | null>(user);
  const [cartCount, setCartCount] = useState(0);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [ringingBell, setRingingBell] = useState(false);

  useEffect(() => {
    setCurrentUser(user);
  }, [user]);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/auth/session", { cache: "no-store" })
      .then(async (res) => {
        if (!res.ok) return null;
        const data = await res.json();
        return (data?.user ?? null) as HeaderUser | null;
      })
      .then((sessionUser) => {
        if (!cancelled) {
          setCurrentUser(sessionUser);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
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
    await fetch("/api/auth/logout", { method: "POST" });
    setCurrentUser(null);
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
      const data = await res.json();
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
      <div className="mx-auto flex h-14 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-6">
          <Link
            href={
              currentUser?.role === "ADMIN"
                ? "/admin/dashboard"
                : currentUser
                  ? "/menu"
                  : "/login"
            }
            className="flex items-center gap-2 font-bold text-stone-900"
          >
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-700 text-white">
              <Coffee className="h-4 w-4" />
            </span>
            <span className="truncate text-base tracking-tight">{cafeName}</span>
          </Link>

          {links.length > 0 ? (
            <nav className="hidden items-center gap-1 md:flex" aria-label="Main navigation">
              {links.map((link) => {
                const active =
                  pathname === link.href || pathname.startsWith(`${link.href}/`);
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    className={`rounded-lg px-3 py-1.5 text-sm font-medium transition ${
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

        <div className="flex items-center gap-2.5">
          {currentUser ? (
            <>
              {currentUser.role === "CUSTOMER" ? (
                <>
                  <Link
                    href="/checkout"
                    className="relative flex h-9 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-medium text-stone-700 hover:bg-stone-50 md:hidden"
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
                <span className="max-w-36 truncate font-semibold text-stone-900">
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
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-3 text-xs font-medium text-stone-700 hover:bg-stone-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Logout</span>
              </button>

              <button
                type="button"
                onClick={() => setMobileOpen((v) => !v)}
                className="flex h-9 items-center gap-1.5 rounded-lg border border-stone-200 bg-white px-2.5 text-xs font-medium text-stone-700 md:hidden"
                aria-label="Toggle navigation menu"
              >
                {mobileOpen ? <X className="h-4 w-4" /> : <MenuIcon className="h-4 w-4" />}
                <span>Menu</span>
              </button>
            </>
          ) : (
            <div className="flex items-center gap-2">
              <Link
                href="/login"
                className="rounded-lg px-3 py-1.5 text-sm font-medium text-stone-700 hover:bg-stone-100"
              >
                Login
              </Link>
              <Link
                href="/register"
                className="rounded-lg bg-amber-700 px-3 py-1.5 text-sm font-semibold text-white hover:bg-amber-800"
              >
                Register
              </Link>
            </div>
          )}
        </div>
      </div>

      {currentUser && mobileOpen ? (
        <nav className="border-t border-stone-200 bg-white px-4 py-3 md:hidden">
          <div className="mb-2 flex items-center justify-between rounded-lg bg-stone-50 px-3 py-2 text-xs">
            <span className="font-semibold text-stone-900">{currentUser.name}</span>
            <span className="rounded bg-stone-200 px-1.5 py-0.5 text-[10px] font-bold uppercase text-stone-700">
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
                  className={`rounded-lg px-3 py-2 text-sm font-medium ${
                    active
                      ? "bg-amber-50 text-amber-800"
                      : "text-stone-700 hover:bg-stone-100"
                  }`}
                >
                  {link.label}
                </Link>
              );
            })}
          </div>
        </nav>
      ) : null}
    </header>
  );
}
