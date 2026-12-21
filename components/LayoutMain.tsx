"use client";

import React from "react";
import { usePathname } from "next/navigation";

export function LayoutMain({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isHome = pathname === "/";

  if (isHome) {
    return <main className="w-full">{children}</main>;
  }

  return (
    <div className="relative w-full overflow-x-clip">
      {/* Subtle top-right coffee beans & steam accent on non-hero pages */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/images/cream-beans-accent.webp"
        alt=""
        aria-hidden="true"
        width={324}
        height={300}
        decoding="async"
        className="pointer-events-none fixed right-0 top-[70px] z-0 h-auto w-[220px] select-none opacity-85 sm:w-[300px]"
      />
      <main className="relative z-10 mx-auto max-w-7xl px-3 py-4 sm:px-6 sm:py-6">
        {children}
      </main>
    </div>
  );
}
