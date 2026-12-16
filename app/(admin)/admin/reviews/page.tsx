"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Eye, EyeOff, MessageSquareOff, Search, Star, Trash2 } from "lucide-react";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { EmptyState } from "@/components/EmptyState";
import { RefreshStatusBar } from "@/components/RefreshStatusBar";
import { useToast } from "@/components/ToastProvider";
import { useAutoRefresh } from "@/lib/useAutoRefresh";

interface ReviewRow {
  id: string;
  stars: number;
  reviewText: string | null;
  isHidden: boolean;
  createdAt: string;
  menuItem: {
    id: string;
    name: string;
  };
  customer: {
    id: string;
    name: string;
    email: string;
    alamId: string | null;
  };
  order: {
    id: string;
    customerNameSnapshot: string;
    alamIdSnapshot: string;
    createdAt: string;
  };
}

export default function AdminReviewsPage() {
  const { addToast } = useToast();
  const [reviews, setReviews] = useState<ReviewRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [visibility, setVisibility] = useState<"all" | "visible" | "hidden">("all");
  const [search, setSearch] = useState("");
  const [intervalSec, setIntervalSec] = useState(10);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ReviewRow | null>(null);
  const [deleting, setDeleting] = useState(false);

  const fetchReviews = useCallback(async () => {
    const params = new URLSearchParams({ visibility });
    if (search.trim()) params.set("q", search.trim());

    const res = await fetch(`/api/admin/reviews?${params.toString()}`, {
      cache: "no-store",
    });
    if (!res.ok) return;
    const data = await res.json();
    setReviews(data.reviews ?? []);
    if (typeof data.refreshIntervalSec === "number") {
      setIntervalSec(data.refreshIntervalSec);
      return data.refreshIntervalSec;
    }
  }, [visibility, search]);

  useEffect(() => {
    fetchReviews().finally(() => setLoading(false));
  }, [fetchReviews]);

  const { lastUpdated, isRefreshing, isPaused, refreshNow } = useAutoRefresh({
    onRefresh: fetchReviews,
    intervalSec,
  });

  const handleToggleHidden = async (review: ReviewRow) => {
    setBusyId(review.id);
    try {
      const nextHidden = !review.isHidden;
      const res = await fetch(`/api/admin/reviews/${review.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ isHidden: nextHidden }),
      });
      const data = await res.json();
      if (!res.ok) {
        addToast(data?.error || "Failed to update review visibility.", "error");
        return;
      }
      addToast(
        nextHidden
          ? "Review hidden and excluded from item scoring."
          : "Review restored to item scoring.",
        "info"
      );
      await fetchReviews();
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteConfirmed = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/admin/reviews/${deleteTarget.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        addToast(data?.error || "Failed to delete review.", "error");
        return;
      }
      addToast("Review permanently deleted.", "success");
      setDeleteTarget(null);
      await fetchReviews();
    } finally {
      setDeleting(false);
    }
  };

  const visibleCount = reviews.filter((r) => !r.isHidden).length;
  const hiddenCount = reviews.filter((r) => r.isHidden).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">Reviews Moderation</h1>
          <p className="text-sm text-stone-500">
            Moderate customer ratings. Hidden or deleted reviews are automatically
            excluded from popularity scoring.
          </p>
        </div>
        <RefreshStatusBar
          lastUpdated={lastUpdated}
          isRefreshing={isRefreshing}
          isPaused={isPaused}
          intervalSec={intervalSec}
          onRefreshNow={refreshNow}
        />
      </div>

      {/* Filters */}
      <div className="flex flex-col gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-md flex-1">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-stone-400" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search by item, customer, ALAM ID, or comment..."
            className="w-full rounded-xl border border-stone-300 bg-white py-2 pl-10 pr-4 text-sm outline-none focus:border-amber-700"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(["all", "visible", "hidden"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setVisibility(tab)}
              className={`rounded-full px-3.5 py-1.5 text-xs font-semibold capitalize transition ${
                visibility === tab
                  ? "bg-amber-700 text-white"
                  : "border border-stone-200 bg-stone-50 text-stone-700 hover:bg-stone-100"
              }`}
            >
              {tab}
              {tab === "all" && reviews.length > 0 ? ` (${reviews.length})` : ""}
              {tab === "visible" && visibility === "all" && reviews.length > 0
                ? ` (${visibleCount})`
                : ""}
              {tab === "hidden" && visibility === "all" && reviews.length > 0
                ? ` (${hiddenCount})`
                : ""}
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <div className="py-12 text-center text-sm text-stone-500">
          Loading customer reviews...
        </div>
      ) : reviews.length === 0 ? (
        <EmptyState
          icon={MessageSquareOff}
          title="No reviews match your filters"
          description="Ratings submitted by customers on completed orders will appear here."
        />
      ) : (
        <div className="space-y-3">
          {reviews.map((review) => (
            <article
              key={review.id}
              className={`rounded-2xl border p-4 shadow-xs transition ${
                review.isHidden
                  ? "border-stone-200 bg-stone-100/80 opacity-85"
                  : "border-stone-200 bg-white"
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="min-w-0 flex-1 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-base font-bold text-stone-900">
                      {review.menuItem.name}
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-900">
                      <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
                      {review.stars} / 5
                    </span>
                    {review.isHidden ? (
                      <span className="rounded-full bg-stone-200 px-2.5 py-0.5 text-xs font-semibold text-stone-700">
                        Hidden from Ranking
                      </span>
                    ) : (
                      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-800">
                        Visible
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-stone-500">
                    By{" "}
                    <span className="font-semibold text-stone-800">
                      {review.order.customerNameSnapshot}
                    </span>{" "}
                    ({review.customer.email} · ALAM ID:{" "}
                    <span className="font-mono">{review.order.alamIdSnapshot}</span>) ·{" "}
                    <Link
                      href={`/admin/orders/${review.order.id}`}
                      className="font-mono font-semibold text-amber-700 hover:underline"
                    >
                      Order #{review.order.id.slice(-8)}
                    </Link>{" "}
                    · {new Date(review.createdAt).toLocaleString()}
                  </p>

                  {review.reviewText ? (
                    <p className="rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm text-stone-800">
                      &ldquo;{review.reviewText}&rdquo;
                    </p>
                  ) : (
                    <p className="text-xs italic text-stone-400">
                      No written comment provided.
                    </p>
                  )}
                </div>

                <div className="flex shrink-0 items-center gap-2">
                  <button
                    type="button"
                    disabled={busyId === review.id}
                    onClick={() => handleToggleHidden(review)}
                    className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
                      review.isHidden
                        ? "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                        : "border-stone-300 bg-white text-stone-700 hover:bg-stone-50"
                    }`}
                  >
                    {review.isHidden ? (
                      <>
                        <Eye className="h-3.5 w-3.5" />
                        Unhide
                      </>
                    ) : (
                      <>
                        <EyeOff className="h-3.5 w-3.5" />
                        Hide
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={busyId === review.id}
                    onClick={() => setDeleteTarget(review)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-semibold text-red-700 hover:bg-red-100 disabled:opacity-50"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title="Delete Customer Review"
        message={`Permanently delete the ${deleteTarget?.stars}-star review for "${deleteTarget?.menuItem.name}"? Item ratings will recompute automatically.`}
        confirmLabel="Delete Review"
        loading={deleting}
        onConfirm={handleDeleteConfirmed}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
