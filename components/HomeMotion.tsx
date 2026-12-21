"use client";

import React, { useEffect, useRef, useState } from "react";

interface ScrollRevealProps {
  children: React.ReactNode;
  className?: string;
  delayMs?: number;
}

/**
 * Lightweight IntersectionObserver reveal wrapper.
 * Renders visibly by default and only transitions once hydrated below the fold,
 * respecting `prefers-reduced-motion`.
 */
export function ScrollReveal({
  children,
  className = "",
  delayMs = 0,
}: ScrollRevealProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [state, setState] = useState<"visible" | "hidden">("visible");

  useEffect(() => {
    const el = ref.current;
    if (!el || typeof window === "undefined") return;

    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced || typeof IntersectionObserver === "undefined") {
      setState("visible");
      return;
    }

    const rect = el.getBoundingClientRect();
    // Elements already near/inside the viewport stay visible immediately
    if (rect.top < window.innerHeight * 0.92) {
      setState("visible");
      return;
    }

    setState("hidden");

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setState("visible");
            observer.disconnect();
            break;
          }
        }
      },
      { threshold: 0.1, rootMargin: "0px 0px -32px 0px" }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      data-state={state}
      style={delayMs > 0 ? { transitionDelay: `${delayMs}ms` } : undefined}
      className={`reveal-block ${className}`}
    >
      {children}
    </div>
  );
}

interface HeroParallaxFrameProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * Subtle scroll-linked vertical shift (+/-10px) for the hero photograph.
 * Disabled automatically on small viewports and `prefers-reduced-motion`.
 */
export function HeroParallaxFrame({
  children,
  className = "",
}: HeroParallaxFrameProps) {
  const frameRef = useRef<HTMLDivElement | null>(null);
  const [offsetY, setOffsetY] = useState(0);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const prefersReduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced || window.innerWidth < 768) return;

    let rafId = 0;

    const update = () => {
      rafId = 0;
      const el = frameRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      // Only compute while hero is visible
      if (rect.bottom < 0 || rect.top > window.innerHeight) return;
      const scrollProgress = Math.max(0, Math.min(1, -rect.top / Math.max(rect.height, 1)));
      setOffsetY(Number((scrollProgress * 16).toFixed(2)));
    };

    const onScroll = () => {
      if (!rafId) {
        rafId = window.requestAnimationFrame(update);
      }
    };

    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div ref={frameRef} className={`relative h-full w-full overflow-hidden ${className}`}>
      <div
        className="h-full w-full will-change-transform"
        style={
          offsetY !== 0
            ? { transform: `translate3d(0, ${offsetY}px, 0) scale(1.03)` }
            : undefined
        }
      >
        {children}
      </div>
    </div>
  );
}
