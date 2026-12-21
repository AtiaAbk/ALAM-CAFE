"use client";

import React from "react";
import { usePathname } from "next/navigation";

export function LayoutMain({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isHome = pathname === "/";
  const isShortAuthPage = pathname === "/login" || pathname === "/register";

  if (isHome) {
    return <main className="w-full">{children}</main>;
  }

  return (
    <div className="relative w-full overflow-x-clip bg-[#FAF2E9]">
      {/* Subtle top-right peachy-cream swirl & roasted coffee beans on scrollable inner pages */}
      {!isShortAuthPage ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src="/images/cream-swirl-beans-v3.webp"
          alt=""
          aria-hidden="true"
          width={328}
          height={315}
          decoding="async"
          className="pointer-events-none absolute right-0 top-0 z-0 h-auto w-[220px] select-none mix-blend-multiply sm:w-[310px]"
        />
      ) : null}
      <main className="relative z-10 mx-auto max-w-7xl px-3 py-4 sm:px-6 sm:py-6">
        {children}
      </main>
    </div>
  );
}
