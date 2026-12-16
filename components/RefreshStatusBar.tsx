"use client";

import React from "react";
import { RefreshCw } from "lucide-react";

interface RefreshStatusBarProps {
  lastUpdated: Date;
  isRefreshing: boolean;
  isPaused?: boolean;
  intervalSec: number;
  onRefreshNow: () => void;
}

export function RefreshStatusBar({
  lastUpdated,
  isRefreshing,
  isPaused = false,
  intervalSec,
  onRefreshNow,
}: RefreshStatusBarProps) {
  const formattedTime = lastUpdated.toLocaleTimeString("en-GB", {
    hour12: false,
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });

  return (
    <div className="inline-flex flex-wrap items-center gap-2 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs text-stone-600 shadow-2xs">
      <span>
        Last updated:{" "}
        <span suppressHydrationWarning className="font-mono font-medium text-stone-900">
          {formattedTime}
        </span>
      </span>
      <span className="text-stone-300">·</span>
      <span className="text-stone-500">
        {isPaused ? "Paused while editing" : `Every ${intervalSec}s`}
      </span>
      <button
        type="button"
        onClick={onRefreshNow}
        disabled={isRefreshing}
        className="inline-flex items-center gap-1 rounded-md border border-stone-200 bg-stone-50 px-2 py-0.5 font-medium text-stone-700 hover:bg-stone-100 disabled:opacity-60"
      >
        <RefreshCw className={`h-3 w-3 ${isRefreshing ? "animate-spin" : ""}`} />
        Refresh
      </button>
    </div>
  );
}
