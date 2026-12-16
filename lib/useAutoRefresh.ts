"use client";

import { useCallback, useEffect, useRef, useState } from "react";

// Anchored per browser tab/session when the client first loads the app
const CLIENT_OPENED_AT = Date.now();
const INTERACTION_COOLDOWN_MS = 3000;

let activeModalLocks = 0;
let activeUploadLocks = 0;
let lastInteractionAt = 0;
let listenersAttached = false;

function handleGlobalInteraction() {
  lastInteractionAt = Date.now();
}

function attachGlobalListeners() {
  if (typeof window === "undefined" || listenersAttached) return;
  listenersAttached = true;
  window.addEventListener("keydown", handleGlobalInteraction, { passive: true });
  window.addEventListener("input", handleGlobalInteraction, { passive: true });
  window.addEventListener("pointerdown", handleGlobalInteraction, { passive: true });
  window.addEventListener("touchstart", handleGlobalInteraction, { passive: true });
}

export function markUserInteraction() {
  lastInteractionAt = Date.now();
}

export function acquireModalInteractionLock(): () => void {
  activeModalLocks += 1;
  lastInteractionAt = Date.now();
  let released = false;
  return () => {
    if (!released) {
      released = true;
      activeModalLocks = Math.max(0, activeModalLocks - 1);
      lastInteractionAt = Date.now();
    }
  };
}

export function acquireUploadInteractionLock(): () => void {
  activeUploadLocks += 1;
  lastInteractionAt = Date.now();
  let released = false;
  return () => {
    if (!released) {
      released = true;
      activeUploadLocks = Math.max(0, activeUploadLocks - 1);
      lastInteractionAt = Date.now();
    }
  };
}

export function useInteractionLock(active: boolean) {
  useEffect(() => {
    if (!active) return;
    return acquireModalInteractionLock();
  }, [active]);
}

function isTypingInFormControl(): boolean {
  if (typeof document === "undefined") return false;
  const el = document.activeElement;
  if (!el) return false;
  const tag = el.tagName.toLowerCase();
  if (tag === "textarea" || tag === "select") return true;
  if (tag === "input") {
    const inputType = (el as HTMLInputElement).type.toLowerCase();
    return !["button", "submit", "reset", "checkbox", "radio"].includes(inputType);
  }
  return (el as HTMLElement).isContentEditable === true;
}

function isUserInteracting(): boolean {
  if (activeModalLocks > 0 || activeUploadLocks > 0) return true;
  if (isTypingInFormControl()) return true;
  if (Date.now() - lastInteractionAt < INTERACTION_COOLDOWN_MS) return true;
  return false;
}

export interface UseAutoRefreshOptions {
  /** Callback invoked on each refresh tick. Can return a new intervalSec, or false to signal a transient failure. */
  onRefresh: () => Promise<number | boolean | void> | number | boolean | void;
  /** Initial polling interval in seconds (defaults to 10). */
  intervalSec?: number;
  /** Whether auto-refresh is enabled (defaults to true). */
  enabled?: boolean;
}

export function useAutoRefresh({
  onRefresh,
  intervalSec: initialIntervalSec = 10,
  enabled = true,
}: UseAutoRefreshOptions) {
  const [lastUpdated, setLastUpdated] = useState<Date>(() => new Date());
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [intervalSec, setIntervalSec] = useState<number>(initialIntervalSec);

  const onRefreshRef = useRef(onRefresh);
  onRefreshRef.current = onRefresh;

  const intervalMsRef = useRef(Math.max(3, initialIntervalSec) * 1000);
  const anchorRef = useRef(CLIENT_OPENED_AT);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inFlightRef = useRef(false);
  const unmountedRef = useRef(false);
  const deferredRef = useRef(false);
  const consecutiveErrorsRef = useRef(0);
  const lastSuccessAtRef = useRef(Date.now());

  useEffect(() => {
    setIntervalSec(initialIntervalSec);
    intervalMsRef.current = Math.max(3, initialIntervalSec) * 1000;
  }, [initialIntervalSec]);

  const clearScheduledTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const executeRefresh = useCallback(async () => {
    if (inFlightRef.current || unmountedRef.current) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return;
    }
    inFlightRef.current = true;
    setIsRefreshing(true);
    try {
      const nextInterval = await onRefreshRef.current();
      if (nextInterval === false) {
        consecutiveErrorsRef.current = Math.min(4, consecutiveErrorsRef.current + 1);
        return;
      }
      consecutiveErrorsRef.current = 0;
      lastSuccessAtRef.current = Date.now();
      if (!unmountedRef.current) {
        setLastUpdated(new Date());
        if (typeof nextInterval === "number" && Number.isFinite(nextInterval) && nextInterval >= 3) {
          setIntervalSec(nextInterval);
          intervalMsRef.current = nextInterval * 1000;
        }
      }
    } catch (err) {
      consecutiveErrorsRef.current = Math.min(4, consecutiveErrorsRef.current + 1);
      console.error("[AutoRefresh] Refresh error:", err);
    } finally {
      inFlightRef.current = false;
      if (!unmountedRef.current) {
        setIsRefreshing(false);
      }
    }
  }, []);

  const scheduleNextTick = useCallback(() => {
    clearScheduledTimer();
    if (!enabled || unmountedRef.current) return;

    // Pause polling completely while tab is hidden/minimized to conserve Worker CPU 24/7
    if (typeof document !== "undefined" && document.visibilityState === "hidden") {
      return;
    }

    const baseMs = intervalMsRef.current;
    const backoffFactor = Math.pow(2, consecutiveErrorsRef.current);
    const effectiveIntervalMs = Math.min(60_000, baseMs * backoffFactor);

    const now = Date.now();
    const elapsed = Math.max(0, now - anchorRef.current);
    const remainder = elapsed % effectiveIntervalMs;
    const rawDelay = remainder === 0 ? effectiveIntervalMs : effectiveIntervalMs - remainder;
    const delayMs = Math.max(1000, rawDelay);

    timerRef.current = setTimeout(async () => {
      if (unmountedRef.current || !enabled) return;

      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        return;
      }

      if (isUserInteracting()) {
        deferredRef.current = true;
        setIsPaused(true);
        // Check again every 1s until user interaction ends
        const waitForIdle = () => {
          clearScheduledTimer();
          if (unmountedRef.current || !enabled) return;
          if (typeof document !== "undefined" && document.visibilityState === "hidden") {
            return;
          }
          timerRef.current = setTimeout(async () => {
            if (unmountedRef.current || !enabled) return;
            if (isUserInteracting()) {
              waitForIdle();
              return;
            }
            deferredRef.current = false;
            setIsPaused(false);
            await executeRefresh();
            // Resume cadence anchored from when deferred refresh completed
            anchorRef.current = Date.now();
            scheduleNextTick();
          }, 1000);
        };
        waitForIdle();
        return;
      }

      setIsPaused(false);
      await executeRefresh();
      scheduleNextTick();
    }, delayMs);
  }, [clearScheduledTimer, enabled, executeRefresh]);

  const refreshNow = useCallback(async () => {
    clearScheduledTimer();
    deferredRef.current = false;
    consecutiveErrorsRef.current = 0;
    setIsPaused(false);
    await executeRefresh();
    anchorRef.current = Date.now();
    scheduleNextTick();
  }, [clearScheduledTimer, executeRefresh, scheduleNextTick]);

  useEffect(() => {
    unmountedRef.current = false;
    attachGlobalListeners();

    if (enabled) {
      scheduleNextTick();
    }

    const handleVisibilityOrOnline = () => {
      if (unmountedRef.current || !enabled) return;
      if (document.visibilityState === "hidden") {
        clearScheduledTimer();
        return;
      }
      // Tab became visible or network reconnected: immediately catch up if stale
      const staleMs = Date.now() - lastSuccessAtRef.current;
      if (staleMs >= Math.min(3000, intervalMsRef.current) && !isUserInteracting()) {
        void executeRefresh().then(() => {
          anchorRef.current = Date.now();
          scheduleNextTick();
        });
      } else {
        scheduleNextTick();
      }
    };

    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleVisibilityOrOnline);
    }
    if (typeof window !== "undefined") {
      window.addEventListener("online", handleVisibilityOrOnline);
    }

    return () => {
      unmountedRef.current = true;
      clearScheduledTimer();
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", handleVisibilityOrOnline);
      }
      if (typeof window !== "undefined") {
        window.removeEventListener("online", handleVisibilityOrOnline);
      }
    };
  }, [enabled, scheduleNextTick, clearScheduledTimer, executeRefresh]);

  return {
    lastUpdated,
    isRefreshing,
    isPaused,
    intervalSec,
    refreshNow,
  };
}
