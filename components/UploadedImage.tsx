"use client";

import React, { useEffect, useState } from "react";
import { PlaceholderBox } from "./PlaceholderBox";

interface UploadedImageProps {
  path: string | null | undefined;
  alt: string;
  label?: string;
  sublabel?: string;
  className?: string;
  imgClassName?: string;
  onClick?: () => void;
}

export function toUploadSrc(path: string | null | undefined): string | null {
  if (!path || typeof path !== "string") return null;
  const trimmed = path.trim();
  if (!trimmed) return null;
  // Never load external URLs or data URIs
  if (
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("data:")
  ) {
    return null;
  }
  if (trimmed.startsWith("/uploads/")) {
    const file = trimmed.slice("/uploads/".length);
    if (!file || file.includes("/") || file.includes("..")) return null;
    return `/api/uploads/${encodeURIComponent(file)}`;
  }
  if (trimmed.startsWith("/api/uploads/")) {
    return trimmed;
  }
  return null;
}

export function UploadedImage({
  path,
  alt,
  label = "No image",
  sublabel,
  className = "h-40 w-full",
  imgClassName = "h-full w-full object-cover",
  onClick,
}: UploadedImageProps) {
  const [hasError, setHasError] = useState(false);
  const src = toUploadSrc(path);

  useEffect(() => {
    setHasError(false);
  }, [path]);

  if (!src || hasError) {
    return <PlaceholderBox label={label} sublabel={sublabel} className={className} />;
  }

  return (
    <div
      className={`overflow-hidden rounded-xl border border-stone-200 bg-stone-100 ${
        onClick ? "cursor-zoom-in" : ""
      } ${className}`}
      onClick={onClick}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt}
        className={imgClassName}
        onError={() => setHasError(true)}
      />
    </div>
  );
}
