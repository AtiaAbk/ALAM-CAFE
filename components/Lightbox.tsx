"use client";

import React, { useEffect } from "react";
import { X } from "lucide-react";
import { useInteractionLock } from "@/lib/useAutoRefresh";
import { toUploadSrc } from "./UploadedImage";
import { PlaceholderBox } from "./PlaceholderBox";

interface LightboxProps {
  isOpen: boolean;
  path: string | null | undefined;
  alt?: string;
  onClose: () => void;
}

export function Lightbox({
  isOpen,
  path,
  alt = "Payment screenshot preview",
  onClose,
}: LightboxProps) {
  useInteractionLock(isOpen);

  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const src = toUploadSrc(path);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="relative max-h-[90vh] max-w-3xl overflow-hidden rounded-2xl bg-white p-3 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute right-3 top-3 z-10 rounded-full bg-stone-900/80 p-1.5 text-white hover:bg-stone-900"
          aria-label="Close lightbox"
        >
          <X className="h-5 w-5" />
        </button>

        {src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={src}
            alt={alt}
            className="max-h-[82vh] w-auto max-w-full rounded-xl object-contain"
          />
        ) : (
          <PlaceholderBox
            label="Screenshot unavailable"
            className="h-72 w-80 sm:w-96"
          />
        )}
      </div>
    </div>
  );
}
