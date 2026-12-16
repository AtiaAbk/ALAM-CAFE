"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  Plus,
  Trash2,
  Edit3,
  ArrowUp,
  ArrowDown,
  UtensilsCrossed,
  X,
  Loader2,
} from "lucide-react";
import { ImageUploader } from "@/components/ImageUploader";
import { UploadedImage } from "@/components/UploadedImage";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { EmptyState } from "@/components/EmptyState";
import { RefreshStatusBar } from "@/components/RefreshStatusBar";
import { useToast } from "@/components/ToastProvider";
import { useAutoRefresh, useInteractionLock } from "@/lib/useAutoRefresh";
import { formatCurrency } from "@/lib/constants";

interface Variant {
  id?: string;
  label: string;
  price: number;
}

interface MenuItem {
  id: string;
  categoryId: string;
  name: string;
  description: string | null;
  basePrice: number;
  imagePath: string | null;
  isAvailable: boolean;
  sortOrder: number;
  variants: Variant[];
}

interface Category {
  id: string;
  name: string;
  sortOrder: number;
  items: MenuItem[];
}

export default function AdminMenuPage() {
  const { addToast } = useToast();
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [intervalSec, setIntervalSec] = useState(10);

  // Category creation / rename
  const [newCategoryName, setNewCategoryName] = useState("");
  const [renamingCatId, setRenamingCatId] = useState<string | null>(null);
  const [renameCatValue, setRenameCatValue] = useState("");

  // Item modal state
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [itemCategoryId, setItemCategoryId] = useState("");
  const [itemName, setItemName] = useState("");
  const [itemDesc, setItemDesc] = useState("");
  const [itemBasePrice, setItemBasePrice] = useState("0");
  const [itemAvailable, setItemAvailable] = useState(true);
  const [itemImagePath, setItemImagePath] = useState<string | null>(null);
  const [itemVariants, setItemVariants] = useState<{ label: string; price: string }[]>([]);
  const [savingItem, setSavingItem] = useState(false);

  // Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<
    { type: "category" | "item"; id: string; name: string } | null
  >(null);
  const [deleting, setDeleting] = useState(false);

  useInteractionLock(itemModalOpen);

  const fetchMenu = useCallback(async () => {
    const [menuRes, settingsRes] = await Promise.all([
      fetch("/api/admin/menu/categories", { cache: "no-store" }),
      fetch("/api/admin/settings", { cache: "no-store" }),
    ]);

    if (menuRes.ok) {
      const data = await menuRes.json();
      setCategories(data.categories ?? []);
    }
    if (settingsRes.ok) {
      const sData = await settingsRes.json();
      if (typeof sData?.settings?.refreshIntervalSec === "number") {
        setIntervalSec(sData.settings.refreshIntervalSec);
        return sData.settings.refreshIntervalSec;
      }
    }
  }, []);

  useEffect(() => {
    fetchMenu().finally(() => setLoading(false));
  }, [fetchMenu]);

  const { lastUpdated, isRefreshing, isPaused, refreshNow } = useAutoRefresh({
    onRefresh: fetchMenu,
    intervalSec,
  });

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCategoryName.trim()) return;
    const res = await fetch("/api/admin/menu/categories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newCategoryName.trim() }),
    });
    const data = await res.json();
    if (!res.ok) {
      addToast(data?.error || "Failed to add category.", "error");
      return;
    }
    setNewCategoryName("");
    addToast("Category created.", "success");
    await fetchMenu();
  };

  const handleRenameCategory = async (id: string) => {
    if (!renameCatValue.trim()) return;
    const res = await fetch(`/api/admin/menu/categories/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: renameCatValue.trim() }),
    });
    if (!res.ok) {
      addToast("Failed to rename category.", "error");
      return;
    }
    setRenamingCatId(null);
    addToast("Category renamed.", "success");
    await fetchMenu();
  };

  const moveCategory = async (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= categories.length) return;
    const next = [...categories];
    const [moved] = next.splice(index, 1);
    next.splice(targetIndex, 0, moved);
    setCategories(next);
    await fetch("/api/admin/menu/categories/reorder", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderedIds: next.map((c) => c.id) }),
    });
    await fetchMenu();
  };

  const moveItem = async (cat: Category, index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= cat.items.length) return;
    const nextItems = [...cat.items];
    const [moved] = nextItems.splice(index, 1);
    nextItems.splice(targetIndex, 0, moved);
    await fetch("/api/admin/menu/items/reorder", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderedIds: nextItems.map((i) => i.id) }),
    });
    await fetchMenu();
  };

  const openCreateItem = (categoryId: string) => {
    setEditingItem(null);
    setItemCategoryId(categoryId);
    setItemName("");
    setItemDesc("");
    setItemBasePrice("3.00");
    setItemAvailable(true);
    setItemImagePath(null);
    setItemVariants([]);
    setItemModalOpen(true);
  };

  const openEditItem = (item: MenuItem) => {
    setEditingItem(item);
    setItemCategoryId(item.categoryId);
    setItemName(item.name);
    setItemDesc(item.description ?? "");
    setItemBasePrice(String(item.basePrice));
    setItemAvailable(item.isAvailable);
    setItemImagePath(item.imagePath);
    setItemVariants(
      item.variants.map((v) => ({ label: v.label, price: String(v.price) }))
    );
    setItemModalOpen(true);
  };

  const handleSaveItem = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingItem(true);

    const parsedVariants = itemVariants
      .filter((v) => v.label.trim().length > 0)
      .map((v) => ({
        label: v.label.trim(),
        price: Number(v.price),
      }))
      .filter((v) => Number.isFinite(v.price) && v.price >= 0);

    const payload = {
      categoryId: itemCategoryId,
      name: itemName.trim(),
      description: itemDesc.trim(),
      basePrice: Number(itemBasePrice),
      isAvailable: itemAvailable,
      imagePath: itemImagePath,
      variants: parsedVariants,
    };

    try {
      const url = editingItem
        ? `/api/admin/menu/items/${editingItem.id}`
        : "/api/admin/menu/items";
      const method = editingItem ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        addToast(data?.error || "Failed to save item.", "error");
        return;
      }

      addToast(editingItem ? "Menu item updated." : "Menu item added.", "success");
      setItemModalOpen(false);
      await fetchMenu();
    } catch {
      addToast("Network error while saving item.", "error");
    } finally {
      setSavingItem(false);
    }
  };

  const toggleAvailability = async (item: MenuItem) => {
    const res = await fetch(`/api/admin/menu/items/${item.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isAvailable: !item.isAvailable }),
    });
    if (res.ok) {
      addToast(
        `${item.name} marked ${!item.isAvailable ? "available" : "sold out"}.`,
        "info"
      );
      await fetchMenu();
    }
  };

  const handleDeleteConfirmed = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      const url =
        deleteTarget.type === "category"
          ? `/api/admin/menu/categories/${deleteTarget.id}`
          : `/api/admin/menu/items/${deleteTarget.id}`;
      const res = await fetch(url, { method: "DELETE" });
      if (!res.ok) {
        addToast("Delete failed.", "error");
        return;
      }
      addToast(`Deleted ${deleteTarget.name}.`, "success");
      setDeleteTarget(null);
      await fetchMenu();
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-stone-900">Menu Management</h1>
          <p className="text-sm text-stone-500">
            Manage categories, items, variants, pricing, availability, and food photos.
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

      {/* Add category */}
      <form
        onSubmit={handleAddCategory}
        className="flex flex-wrap items-center gap-3 rounded-2xl border border-stone-200 bg-white p-4 shadow-xs"
      >
        <input
          type="text"
          value={newCategoryName}
          onChange={(e) => setNewCategoryName(e.target.value)}
          placeholder="New category name (e.g. Breakfast, Cold Brew)"
          className="w-full flex-1 rounded-xl border border-stone-300 px-3.5 py-2 text-sm outline-none focus:border-amber-700 sm:min-w-60"
        />
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 rounded-xl bg-amber-700 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-800"
        >
          <Plus className="h-4 w-4" />
          Add Category
        </button>
      </form>

      {loading ? (
        <div className="py-12 text-center text-sm text-stone-500">Loading menu...</div>
      ) : categories.length === 0 ? (
        <EmptyState
          icon={UtensilsCrossed}
          title="No menu categories yet"
          description="Add your first category above to begin creating items."
        />
      ) : (
        <div className="space-y-6">
          {categories.map((cat, catIdx) => (
            <section
              key={cat.id}
              className="rounded-2xl border border-stone-200 bg-white p-5 shadow-xs"
            >
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-stone-100 pb-3">
                <div className="flex items-center gap-2">
                  {renamingCatId === cat.id ? (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={renameCatValue}
                        onChange={(e) => setRenameCatValue(e.target.value)}
                        className="rounded-lg border border-stone-300 px-2.5 py-1 text-sm font-semibold"
                      />
                      <button
                        type="button"
                        onClick={() => handleRenameCategory(cat.id)}
                        className="rounded-lg bg-amber-700 px-2.5 py-1 text-xs font-semibold text-white"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setRenamingCatId(null)}
                        className="rounded-lg border border-stone-200 px-2.5 py-1 text-xs"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <>
                      <h2 className="text-lg font-bold text-stone-900">{cat.name}</h2>
                      <span className="rounded-full bg-stone-100 px-2 py-0.5 text-xs font-medium text-stone-600">
                        {cat.items.length} items
                      </span>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => moveCategory(catIdx, -1)}
                    disabled={catIdx === 0}
                    className="rounded-lg border border-stone-200 p-1.5 text-stone-600 hover:bg-stone-50 disabled:opacity-40"
                    title="Move category up"
                  >
                    <ArrowUp className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveCategory(catIdx, 1)}
                    disabled={catIdx === categories.length - 1}
                    className="rounded-lg border border-stone-200 p-1.5 text-stone-600 hover:bg-stone-50 disabled:opacity-40"
                    title="Move category down"
                  >
                    <ArrowDown className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRenamingCatId(cat.id);
                      setRenameCatValue(cat.name);
                    }}
                    className="rounded-lg border border-stone-200 px-2.5 py-1.5 text-xs font-medium text-stone-700 hover:bg-stone-50"
                  >
                    Rename
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDeleteTarget({ type: "category", id: cat.id, name: cat.name })
                    }
                    className="rounded-lg border border-red-200 px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50"
                  >
                    Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => openCreateItem(cat.id)}
                    className="inline-flex items-center gap-1 rounded-lg bg-stone-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-stone-800"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Item
                  </button>
                </div>
              </div>

              {cat.items.length === 0 ? (
                <p className="py-4 text-center text-sm text-stone-400">
                  No items in this category yet.
                </p>
              ) : (
                <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
                  {cat.items.map((item, itemIdx) => (
                    <div
                      key={item.id}
                      className="flex flex-col justify-between rounded-xl border border-stone-200 bg-stone-50/40 p-3.5"
                    >
                      <div className="space-y-3">
                        <UploadedImage
                          path={item.imagePath}
                          alt={item.name}
                          label="No food photo"
                          className="h-36 w-full"
                        />
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <h3 className="font-semibold text-stone-900">{item.name}</h3>
                            <span className="font-mono text-sm font-bold text-amber-800">
                              {formatCurrency(item.basePrice)}
                            </span>
                          </div>
                          {item.description ? (
                            <p className="mt-1 text-xs text-stone-600 line-clamp-2">
                              {item.description}
                            </p>
                          ) : null}
                          {item.variants.length > 0 ? (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {item.variants.map((v, vi) => (
                                <span
                                  key={v.id ?? vi}
                                  className="rounded-md border border-stone-200 bg-white px-2 py-0.5 text-[11px] font-medium text-stone-700"
                                >
                                  {v.label}: {formatCurrency(v.price)}
                                </span>
                              ))}
                            </div>
                          ) : null}
                        </div>
                      </div>

                      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-stone-200 pt-3">
                        <button
                          type="button"
                          onClick={() => toggleAvailability(item)}
                          className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            item.isAvailable
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-red-100 text-red-800"
                          }`}
                        >
                          {item.isAvailable ? "Available" : "Sold Out"}
                        </button>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => moveItem(cat, itemIdx, -1)}
                            disabled={itemIdx === 0}
                            className="rounded-lg border border-stone-200 bg-white p-1 text-stone-600 disabled:opacity-40"
                            title="Move up"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveItem(cat, itemIdx, 1)}
                            disabled={itemIdx === cat.items.length - 1}
                            className="rounded-lg border border-stone-200 bg-white p-1 text-stone-600 disabled:opacity-40"
                            title="Move down"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => openEditItem(item)}
                            className="inline-flex items-center gap-1 rounded-lg border border-stone-200 bg-white px-2 py-1 text-xs font-medium text-stone-700 hover:bg-stone-50"
                          >
                            <Edit3 className="h-3.5 w-3.5" />
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              setDeleteTarget({ type: "item", id: item.id, name: item.name })
                            }
                            className="rounded-lg border border-red-200 bg-white p-1 text-red-600 hover:bg-red-50"
                            title="Delete item"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          ))}
        </div>
      )}

      {/* Item Create / Edit Modal */}
      {itemModalOpen ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl border border-stone-200 bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-bold text-stone-900">
                {editingItem ? `Edit ${editingItem.name}` : "Add Menu Item"}
              </h3>
              <button
                type="button"
                onClick={() => setItemModalOpen(false)}
                className="rounded-lg p-1 text-stone-500 hover:bg-stone-100"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form onSubmit={handleSaveItem} className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-stone-700">
                    Category
                  </label>
                  <select
                    value={itemCategoryId}
                    onChange={(e) => setItemCategoryId(e.target.value)}
                    required
                    className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1 block text-xs font-medium text-stone-700">
                    Base Price (RM)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    required
                    value={itemBasePrice}
                    onChange={(e) => setItemBasePrice(e.target.value)}
                    className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-stone-700">
                  Item Name
                </label>
                <input
                  type="text"
                  required
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-stone-700">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={itemDesc}
                  onChange={(e) => setItemDesc(e.target.value)}
                  className="w-full rounded-xl border border-stone-300 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-medium text-stone-700">
                  Food Photo (optional)
                </label>
                <ImageUploader
                  value={itemImagePath}
                  onChange={setItemImagePath}
                  purpose="menu"
                  label="Upload Food Photo"
                  className="h-36 w-full"
                />
              </div>

              <label className="flex items-center gap-2 text-sm font-medium text-stone-700">
                <input
                  type="checkbox"
                  checked={itemAvailable}
                  onChange={(e) => setItemAvailable(e.target.checked)}
                  className="h-4 w-4 accent-amber-700"
                />
                Item is available for ordering
              </label>

              {/* Customize price sections / Variants */}
              <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-sm font-semibold text-stone-900">
                      Customize Price Sections (Variants)
                    </h4>
                    <p className="text-xs text-stone-500">
                      Add size or portion options with individual prices.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setItemVariants((prev) => [...prev, { label: "", price: itemBasePrice }])
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1 text-xs font-semibold text-stone-700 hover:bg-stone-100"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Add Variant
                  </button>
                </div>

                {itemVariants.length === 0 ? (
                  <p className="text-xs text-stone-500">
                    No variants configured — customers will pay the base price.
                  </p>
                ) : (
                  <div className="space-y-2">
                    {itemVariants.map((variant, idx) => (
                      <div key={idx} className="flex flex-wrap items-center gap-2 sm:flex-nowrap">
                        <input
                          type="text"
                          placeholder="Label (e.g. Large)"
                          value={variant.label}
                          onChange={(e) => {
                            const next = [...itemVariants];
                            next[idx] = { ...next[idx], label: e.target.value };
                            setItemVariants(next);
                          }}
                          className="min-w-36 flex-1 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-sm"
                        />
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="Price"
                          value={variant.price}
                          onChange={(e) => {
                            const next = [...itemVariants];
                            next[idx] = { ...next[idx], price: e.target.value };
                            setItemVariants(next);
                          }}
                          className="w-24 rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-sm sm:w-28"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setItemVariants((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="rounded-lg p-1.5 text-red-600 hover:bg-red-50"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setItemModalOpen(false)}
                  className="rounded-xl border border-stone-300 px-4 py-2 text-sm font-medium text-stone-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingItem}
                  className="inline-flex items-center gap-2 rounded-xl bg-amber-700 px-5 py-2 text-sm font-semibold text-white hover:bg-amber-800 disabled:opacity-60"
                >
                  {savingItem ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  {editingItem ? "Save Changes" : "Create Item"}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        title={`Delete ${deleteTarget?.type === "category" ? "Category" : "Menu Item"}`}
        message={
          deleteTarget?.type === "category"
            ? `Delete "${deleteTarget.name}" and all items inside it? This cannot be undone.`
            : `Delete "${deleteTarget?.name}" from the menu?`
        }
        confirmLabel="Delete"
        loading={deleting}
        onConfirm={handleDeleteConfirmed}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
