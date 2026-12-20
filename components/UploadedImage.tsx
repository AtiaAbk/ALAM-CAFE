"use client";

import React, { useEffect, useState } from "react";
import { toUploadSrc } from "@/lib/upload-url";
import { PlaceholderBox } from "./PlaceholderBox";

export { toUploadSrc };

interface UploadedImageProps {
  path: string | null | undefined;
  alt: string;
  label?: string;
  sublabel?: string;
  className?: string;
  imgClassName?: string;
  onClick?: () => void;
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
