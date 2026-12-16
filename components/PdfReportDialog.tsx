"use client";

import React, { useEffect, useState } from "react";
import { AlertTriangle, FileDown, X } from "lucide-react";
import { ORDER_STATUS, ORDER_STATUS_LABELS, OrderStatus } from "@/lib/constants";
import { useInteractionLock } from "@/lib/useAutoRefresh";

interface CustomerOption {
  id: string;
  name: string;
  email: string;
  alamId: string | null;
  isFavorite: boolean;
}

interface PdfReportDialogProps {
  isOpen: boolean;
  onClose: () => void;
  customers: CustomerOption[];
}

function getTodayDateString(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

const ALL_STATUSES = Object.values(ORDER_STATUS);

export function PdfReportDialog({
  isOpen,
  onClose,
  customers,
}: PdfReportDialogProps) {
  useInteractionLock(isOpen);

  const [from, setFrom] = useState(getTodayDateString);
  const [to, setTo] = useState(getTodayDateString);
  const [selectedStatuses, setSelectedStatuses] = useState<OrderStatus[]>(ALL_STATUSES);
  const [customerFilter, setCustomerFilter] = useState("all");
  const [includeScreenshots, setIncludeScreenshots] = useState(true);
  const [includeRatings, setIncludeRatings] = useState(true);
  const [includeTimeline, setIncludeTimeline] = useState(true);
  const [includeNotes, setIncludeNotes] = useState(true);
  const [matchInfo, setMatchInfo] = useState<{
    totalMatchingCount: number;
    capped: boolean;
  } | null>(null);

  useEffect(() => {
    if (!isOpen || selectedStatuses.length === 0) {
      setMatchInfo(null);
      return;
    }
    let cancelled = false;
    const params = new URLSearchParams({
      check: "1",
      from,
      to,
      statuses: selectedStatuses.join(","),
      customer: customerFilter,
    });
    fetch(`/api/admin/reports/pdf?${params.toString()}`, { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data && typeof data.totalMatchingCount === "number") {
          setMatchInfo({
            totalMatchingCount: data.totalMatchingCount,
            capped: Boolean(data.capped),
          });
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [isOpen, from, to, selectedStatuses, customerFilter]);

  if (!isOpen) return null;

  const toggleStatus = (status: OrderStatus) => {
    setSelectedStatuses((prev) =>
      prev.includes(status) ? prev.filter((s) => s !== status) : [...prev, status]
    );
  };

  const handleDownload = (e: React.FormEvent) => {
    e.preventDefault();
    const params = new URLSearchParams({
      from,
      to,
      statuses: selectedStatuses.join(","),
      customer: customerFilter,
      screenshots: includeScreenshots ? "1" : "0",
      ratings: includeRatings ? "1" : "0",
      timeline: includeTimeline ? "1" : "0",
      notes: includeNotes ? "1" : "0",
    });

    window.location.href = `/api/admin/reports/pdf?${params.toString()}`;
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-stone-200 bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold text-stone-900">
              Generate PDF Activity Report
            </h3>
            <p className="text-xs text-stone-500">
              Exports orders, snapshots, timestamps, notes, timeline, and screenshots (max 500 orders).
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-stone-500 hover:bg-stone-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleDownload} className="space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-stone-700">
                From Date
              </label>
              <input
                type="date"
                required
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-stone-700">
                To Date
              </label>
              <input
                type="date"
                required
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label className="text-xs font-medium text-stone-700">
                Statuses
              </label>
              <button
                type="button"
                onClick={() =>
                  setSelectedStatuses(
                    selectedStatuses.length === ALL_STATUSES.length ? [] : ALL_STATUSES
                  )
                }
                className="text-xs font-semibold text-amber-700 hover:underline"
              >
                {selectedStatuses.length === ALL_STATUSES.length
                  ? "Unselect all"
                  : "Select all"}
              </button>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {ALL_STATUSES.map((status) => {
                const active = selectedStatuses.includes(status);
                return (
                  <button
                    key={status}
                    type="button"
                    onClick={() => toggleStatus(status)}
                    className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${
                      active
                        ? "border-amber-700 bg-amber-50 text-amber-900"
                        : "border-stone-200 bg-stone-50 text-stone-500"
                    }`}
                  >
                    {ORDER_STATUS_LABELS[status]}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-medium text-stone-700">
              Customer Filter
            </label>
            <select
              value={customerFilter}
              onChange={(e) => setCustomerFilter(e.target.value)}
              className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
            >
              <option value="all">All Customers</option>
              <option value="favorites">Favorites Only</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.alamId || c.email})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-2.5 rounded-xl border border-stone-200 bg-stone-50 p-3 text-xs">
            <label className="flex items-center gap-2 font-medium text-stone-800">
              <input
                type="checkbox"
                checked={includeScreenshots}
                onChange={(e) => setIncludeScreenshots(e.target.checked)}
                className="accent-amber-700"
              />
              Payment screenshots
            </label>
            <label className="flex items-center gap-2 font-medium text-stone-800">
              <input
                type="checkbox"
                checked={includeRatings}
                onChange={(e) => setIncludeRatings(e.target.checked)}
                className="accent-amber-700"
              />
              Customer ratings
            </label>
            <label className="flex items-center gap-2 font-medium text-stone-800">
              <input
                type="checkbox"
                checked={includeTimeline}
                onChange={(e) => setIncludeTimeline(e.target.checked)}
                className="accent-amber-700"
              />
              Order timeline
            </label>
            <label className="flex items-center gap-2 font-medium text-stone-800">
              <input
                type="checkbox"
                checked={includeNotes}
                onChange={(e) => setIncludeNotes(e.target.checked)}
                className="accent-amber-700"
              />
              Admin & customer notes
            </label>
          </div>

          {matchInfo ? (
            <div
              className={`rounded-xl border px-3 py-2 text-xs ${
                matchInfo.capped
                  ? "border-amber-300 bg-amber-50 text-amber-950"
                  : "border-stone-200 bg-stone-50 text-stone-600"
              }`}
            >
              {matchInfo.capped ? (
                <div className="flex items-start gap-2 font-medium">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                  <span>
                    {matchInfo.totalMatchingCount} orders match this filter. The PDF
                    report is capped at the newest 500 orders; narrow your date range
                    to export all orders.
                  </span>
                </div>
              ) : (
                <span>
                  Matching orders in selected range:{" "}
                  <strong className="text-stone-900">
                    {matchInfo.totalMatchingCount}
                  </strong>
                </span>
              )}
            </div>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={selectedStatuses.length === 0}
              className="inline-flex items-center gap-2 rounded-xl bg-amber-700 px-5 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-50"
            >
              <FileDown className="h-4 w-4" />
              Download PDF
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
