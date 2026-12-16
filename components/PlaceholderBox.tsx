"use client";

import React from "react";
import { ImageOff } from "lucide-react";

interface PlaceholderBoxProps {
  label?: string;
  sublabel?: string;
  className?: string;
}

export function PlaceholderBox({
  label = "No image",
  sublabel,
  className = "h-40 w-full",
}: PlaceholderBoxProps) {
  return (
    <div
      className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-stone-300 bg-stone-50 px-3 py-4 text-center text-stone-500 select-none ${className}`}
    >
      <ImageOff className="mb-1.5 h-6 w-6 text-stone-400" strokeWidth={1.6} />
      <span className="text-xs font-medium text-stone-600">{label}</span>
      {sublabel ? (
        <span className="mt-0.5 text-[11px] text-stone-400">{sublabel}</span>
      ) : null}
    </div>
  );
}
