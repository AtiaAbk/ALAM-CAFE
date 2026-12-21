"use client";

import React from "react";

export function HeroFrontLeaf() {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/assets/hero-leaf-front.webp"
      alt=""
      aria-hidden="true"
      width={900}
      height={1123}
      decoding="async"
      fetchPriority="high"
      onError={(e) => {
        e.currentTarget.style.opacity = "0";
      }}
      className="hero-front-leaf-layer hero-leaf-front pointer-events-none select-none"
    />
  );
}
