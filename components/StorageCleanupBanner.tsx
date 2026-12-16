"use client";

import React, { useState } from "react";
import { AlertTriangle, FileDown, Info, Trash2 } from "lucide-react";
import { ConfirmDialog } from "./ConfirmDialog";
import { useToast } from "./ToastProvider";

interface StorageCleanupBannerProps {
  nextCleanupAt: string;
  dataRetentionDays: number;
  onOpenPdfDialog: () => void;
  onCleanupComplete: () => Promise<void> | void;
}

export function StorageCleanupBanner({
  nextCleanupAt,
  dataRetentionDays,
  onOpenPdfDialog,
  onCleanupComplete,
}: StorageCleanupBannerProps) {
  const { addToast } = useToast();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [running, setRunning] = useState(false);

  const nextDate = new Date(nextCleanupAt);
  const msUntil = nextDate.getTime() - Date.now();
  const hoursUntil = Math.max(0, Math.ceil(msUntil / (1000 * 60 * 60)));

  const scheduledCutoff = new Date(
    nextDate.getTime() - dataRetentionDays * 24 * 60 * 60 * 1000
  ).toLocaleDateString();
  const immediateCutoff = new Date(
    Date.now() - dataRetentionDays * 24 * 60 * 60 * 1000
  ).toLocaleDateString();

  let styleClasses = "border-sky-200 bg-sky-50 text-sky-950";
  let headline = `Next cleanup: ${nextDate.toLocaleDateString()}`;
  let isUrgent = false;

  if (msUntil <= 0) {
    styleClasses = "border-red-300 bg-red-50 text-red-950";
    headline = "Storage cleanup is overdue — will run on next server check";
    isUrgent = true;
  } else if (msUntil < 24 * 60 * 60 * 1000) {
    styleClasses = "border-red-300 bg-red-50 text-red-950";
    headline = `Storage cleanup in ${hoursUntil} hours — generate a PDF report now`;
    isUrgent = true;
  } else if (msUntil <= 48 * 60 * 60 * 1000) {
    styleClasses = "border-amber-300 bg-amber-50 text-amber-950";
    headline = `Storage cleanup in ${hoursUntil} hours — archive your data now`;
  }

  const handleConfirmCleanup = async () => {
    setRunning(true);
    try {
      const res = await fetch("/api/admin/cleanup", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        addToast(data?.error || "Cleanup failed.", "error");
        return;
      }
      const r = data.result;
      addToast(
        `Cleanup finished: deleted ${r.deletedOrders} orders and ${r.deletedFiles} screenshots.`,
        "success"
      );
      setConfirmOpen(false);
      await onCleanupComplete();
    } catch {
      addToast("Network error while running cleanup.", "error");
    } finally {
      setRunning(false);
    }
  };

  return (
    <>
      <div
        className={`flex flex-col gap-4 rounded-2xl border p-4 shadow-xs lg:flex-row lg:items-center lg:justify-between ${styleClasses}`}
      >
        <div className="flex items-start gap-3">
          {isUrgent ? (
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" />
          ) : (
            <Info className="mt-0.5 h-5 w-5 shrink-0" />
          )}
          <div className="space-y-1 text-sm">
            <p suppressHydrationWarning className="font-bold">
              {headline}
            </p>
            <p suppressHydrationWarning className="text-xs opacity-90">
              Storage cleanup scheduled for {nextDate.toLocaleString()}.
            </p>
            <p suppressHydrationWarning className="text-xs opacity-90">
              Orders older than {scheduledCutoff} will be permanently deleted on that
              date. Generate a PDF report first if you need to keep the data.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenPdfDialog}
            className="inline-flex items-center gap-1.5 rounded-xl border border-stone-300 bg-white px-3.5 py-2 text-xs font-semibold text-stone-900 shadow-2xs hover:bg-stone-50"
          >
            <FileDown className="h-4 w-4" />
            Generate PDF Report
          </button>
          <button
            type="button"
            onClick={() => setConfirmOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-stone-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-stone-800"
          >
            <Trash2 className="h-4 w-4" />
            Run cleanup now
          </button>
        </div>
      </div>

      <ConfirmDialog
        isOpen={confirmOpen}
        title="Run Storage Cleanup Now"
        message={`This will permanently delete orders older than ${immediateCutoff} and their screenshots. This cannot be undone.`}
        confirmLabel="Permanently Delete"
        loading={running}
        onConfirm={handleConfirmCleanup}
        onCancel={() => setConfirmOpen(false)}
      />
    </>
  );
}
