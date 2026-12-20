"use client";

import React from "react";
import { usePathname } from "next/navigation";

export function LayoutMain({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isHome = pathname === "/";

  return (
    <main
      className={
        isHome ? "w-full" : "mx-auto max-w-7xl px-3 py-4 sm:px-6 sm:py-6"
      }
    >
      {children}
    </main>
  );
}
