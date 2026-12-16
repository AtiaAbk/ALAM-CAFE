"use client";

import React, { useRef, useState } from "react";
import { Upload, Loader2, Trash2 } from "lucide-react";
import { ALLOWED_IMAGE_MIME_TYPES, MAX_UPLOAD_BYTES } from "@/lib/constants";
import { acquireUploadInteractionLock, markUserInteraction } from "@/lib/useAutoRefresh";
import { UploadedImage } from "./UploadedImage";
import { useToast } from "./ToastProvider";

interface ImageUploaderProps {
  value: string | null | undefined;
  onChange: (newPath: string | null) => void;
  purpose: "qr" | "menu" | "payment" | "refund_qr";
  label?: string;
  helperText?: string;
  className?: string;
  allowClear?: boolean;
  disabled?: boolean;
}

export function ImageUploader({
  value,
  onChange,
  purpose,
  label = "Upload Image",
  helperText = "PNG, JPG, WEBP, or GIF up to 5 MB",
  className = "h-44 w-full",
  allowClear = true,
  disabled = false,
}: ImageUploaderProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { addToast } = useToast();

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    markUserInteraction();
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setError(null);

    if (
      !ALLOWED_IMAGE_MIME_TYPES.includes(
        file.type.toLowerCase() as (typeof ALLOWED_IMAGE_MIME_TYPES)[number]
      )
    ) {
      const msg = "Invalid file type. Please choose a PNG, JPEG, WEBP, or GIF image.";
      setError(msg);
      addToast(msg, "error");
      return;
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      const msg = "File exceeds the 5 MB size limit.";
      setError(msg);
      addToast(msg, "error");
      return;
    }

    const releaseLock = acquireUploadInteractionLock();
    setUploading(true);

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch(`/api/uploads?purpose=${encodeURIComponent(purpose)}`, {
        method: "POST",
        body: formData,
      });

      const data = await res.json();
      if (!res.ok) {
        const msg = data?.error || "Image upload failed.";
        setError(msg);
        addToast(msg, "error");
        return;
      }

      onChange(data.path);
      addToast("Image uploaded successfully.", "success");
    } catch {
      const msg = "Network error while uploading image.";
      setError(msg);
      addToast(msg, "error");
    } finally {
      setUploading(false);
      releaseLock();
    }
  };

  return (
    <div className="space-y-2">
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        onChange={handleFileChange}
        disabled={disabled || uploading}
        className="hidden"
      />

      {value ? (
        <div className="space-y-2">
          <UploadedImage
            path={value}
            alt={label}
            label={label}
            className={className}
            imgClassName="h-full w-full object-contain bg-stone-50"
          />
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={disabled || uploading}
              className="inline-flex items-center gap-1.5 rounded-lg border border-stone-300 bg-white px-3 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50"
            >
              {uploading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Upload className="h-3.5 w-3.5" />
              )}
              Replace Image
            </button>
            {allowClear ? (
              <button
                type="button"
                onClick={() => {
                  markUserInteraction();
                  onChange(null);
                }}
                disabled={disabled || uploading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-100 disabled:opacity-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Remove
              </button>
            ) : null}
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={disabled || uploading}
          className={`flex flex-col items-center justify-center rounded-xl border-2 border-dashed border-stone-300 bg-stone-50 px-4 py-6 text-center transition hover:border-amber-600 hover:bg-amber-50/40 disabled:cursor-not-allowed disabled:opacity-60 ${className}`}
        >
          {uploading ? (
            <>
              <Loader2 className="mb-2 h-6 w-6 animate-spin text-amber-700" />
              <span className="text-sm font-medium text-stone-700">Uploading...</span>
            </>
          ) : (
            <>
              <Upload className="mb-2 h-6 w-6 text-stone-400" />
              <span className="text-sm font-semibold text-stone-700">{label}</span>
              <span className="mt-1 text-xs text-stone-500">{helperText}</span>
            </>
          )}
        </button>
      )}

      {error ? <p className="text-xs font-medium text-red-600">{error}</p> : null}
    </div>
  );
}
