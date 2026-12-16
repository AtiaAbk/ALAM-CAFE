"use client";

import React, { useCallback, useEffect, useState } from "react";
import { Loader2, ShieldCheck, Trash2, UserPlus, X } from "lucide-react";
import { useToast } from "@/components/ToastProvider";
import { useInteractionLock } from "@/lib/useAutoRefresh";

interface AdminAccountRow {
  id: string;
  name: string;
  email: string;
  createdAt: string;
}

interface ManageAdminsDialogProps {
  isOpen: boolean;
  onClose: () => void;
}

export function ManageAdminsDialog({ isOpen, onClose }: ManageAdminsDialogProps) {
  const { addToast } = useToast();
  useInteractionLock(isOpen);

  const [admins, setAdmins] = useState<AdminAccountRow[]>([]);
  const [currentAdminId, setCurrentAdminId] = useState("");
  const [loadingList, setLoadingList] = useState(false);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAdmins = useCallback(async () => {
    setLoadingList(true);
    try {
      const res = await fetch("/api/admin/admins", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setAdmins(data.admins ?? []);
      if (data.currentAdminId) setCurrentAdminId(data.currentAdminId);
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      setError(null);
      loadAdmins();
    }
  }, [isOpen, loadAdmins]);

  if (!isOpen) return null;

  const handleAddAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const res = await fetch("/api/admin/admins", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email,
          password,
          name: name.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        const msg = data?.error || "Failed to add admin.";
        setError(msg);
        addToast(msg, "error");
        return;
      }

      addToast(`Admin added for ${data.admin.email}.`, "success");
      setEmail("");
      setPassword("");
      setName("");
      await loadAdmins();
    } catch {
      const msg = "Network error while adding admin.";
      setError(msg);
      addToast(msg, "error");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRemoveAdmin = async (target: AdminAccountRow) => {
    setRemovingId(target.id);
    try {
      const res = await fetch(`/api/admin/admins/${target.id}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        addToast(data?.error || "Unable to remove admin.", "error");
        return;
      }
      addToast(`Removed admin ${target.email}.`, "info");
      await loadAdmins();
    } catch {
      addToast("Network error while removing admin.", "error");
    } finally {
      setRemovingId(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="manage-admins-title"
    >
      <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-stone-200 bg-white p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between border-b border-stone-100 pb-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-amber-700" />
            <h2 id="manage-admins-title" className="text-lg font-bold text-stone-900">
              Manage Admins
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-stone-500 hover:bg-stone-100"
            aria-label="Close dialog"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <form onSubmit={handleAddAdmin} className="space-y-3 rounded-xl border border-stone-200 bg-stone-50/70 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-600">
            Add Another Admin
          </p>

          <div>
            <label className="mb-1 block text-xs font-medium text-stone-700">
              Admin Email
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="new-admin@example.com"
              className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-amber-700"
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-stone-700">
                Password (min 6 chars)
              </label>
              <input
                type="password"
                required
                minLength={6}
                maxLength={128}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Enter password"
                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-amber-700"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-stone-700">
                Name (optional)
              </label>
              <input
                type="text"
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Cafe Admin"
                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-amber-700"
              />
            </div>
          </div>

          {error ? (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {error}
            </div>
          ) : null}

          <button
            type="submit"
            disabled={submitting}
            className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-60"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <UserPlus className="h-4 w-4" />
            )}
            Add Admin
          </button>
        </form>

        <div className="mt-5">
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-stone-500">
            Current Admins ({admins.length})
          </p>
          {loadingList && admins.length === 0 ? (
            <p className="py-4 text-center text-xs text-stone-400">Loading admins...</p>
          ) : (
            <div className="divide-y divide-stone-100 rounded-xl border border-stone-200">
              {admins.map((row) => (
                <div
                  key={row.id}
                  className="flex items-center justify-between gap-3 px-3.5 py-2.5 text-sm"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="truncate font-semibold text-stone-900">
                        {row.name}
                      </span>
                      {row.id === currentAdminId ? (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-amber-800">
                          You
                        </span>
                      ) : null}
                    </div>
                    <p className="truncate text-xs text-stone-500">{row.email}</p>
                  </div>

                  {row.id !== currentAdminId && admins.length > 1 ? (
                    <button
                      type="button"
                      disabled={removingId === row.id}
                      onClick={() => handleRemoveAdmin(row)}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-red-200 px-2.5 py-1 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
