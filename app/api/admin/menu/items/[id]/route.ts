import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getPrisma } from "@/lib/prisma";
import { deleteUploadedFile } from "@/lib/uploads";

export const runtime = "nodejs";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  try {
    const prisma = getPrisma();
    const { id } = await context.params;
    const existing = await prisma.menuItem.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Menu item not found." }, { status: 404 });
    }

    const body = await request.json();
    const updateData: {
      categoryId?: string;
      name?: string;
      description?: string | null;
      basePrice?: number;
      isAvailable?: boolean;
      imagePath?: string | null;
      sortOrder?: number;
    } = {};

    if (typeof body?.categoryId === "string" && body.categoryId) {
      updateData.categoryId = body.categoryId;
    }

    if (typeof body?.name === "string") {
      const trimmed = body.name.trim();
      if (!trimmed) {
        return NextResponse.json({ error: "Name cannot be empty." }, { status: 400 });
      }
      updateData.name = trimmed;
    }

    if (body?.description !== undefined) {
      updateData.description =
        typeof body.description === "string" && body.description.trim()
          ? body.description.trim()
          : null;
    }

    if (body?.basePrice !== undefined) {
      const bp = Number(body.basePrice);
      if (!Number.isFinite(bp) || bp < 0) {
        return NextResponse.json(
          { error: "Base price must be non-negative." },
          { status: 400 }
        );
      }
      updateData.basePrice = Number(bp.toFixed(2));
    }

    if (typeof body?.isAvailable === "boolean") {
      updateData.isAvailable = body.isAvailable;
    }

    if (body?.imagePath !== undefined) {
      const nextImg =
        typeof body.imagePath === "string" && body.imagePath.trim()
          ? body.imagePath.trim()
          : null;
      if (existing.imagePath && existing.imagePath !== nextImg) {
        await deleteUploadedFile(existing.imagePath);
      }
      updateData.imagePath = nextImg;
    }

    if (typeof body?.sortOrder === "number" && Number.isInteger(body.sortOrder)) {
      updateData.sortOrder = body.sortOrder;
    }

    const hasVariantsUpdate = Array.isArray(body?.variants);
    const variants = hasVariantsUpdate
      ? body.variants
          .filter(
            (v: unknown): v is { label: string; price: number } =>
              Boolean(v) &&
              typeof (v as { label?: unknown }).label === "string" &&
              (v as { label: string }).label.trim().length > 0 &&
              typeof (v as { price?: unknown }).price === "number" &&
              Number.isFinite((v as { price: number }).price) &&
              (v as { price: number }).price >= 0
          )
          .map((v: { label: string; price: number }) => ({
            label: v.label.trim(),
            price: Number(v.price.toFixed(2)),
          }))
      : null;

    if (variants !== null) {
      await prisma.menuItemVariant.deleteMany({ where: { menuItemId: id } });
    }
    const item = await prisma.menuItem.update({
      where: { id },
      data: {
        ...updateData,
        variants:
          variants && variants.length > 0 ? { create: variants } : undefined,
      },
      include: { variants: true },
    });

    return NextResponse.json({ item });
  } catch (error) {
    console.error("Update menu item error:", error);
    return NextResponse.json(
      { error: "Failed to update menu item." },
      { status: 500 }
    );
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  try {
    const prisma = getPrisma();
    const { id } = await context.params;
    const item = await prisma.menuItem.findUnique({ where: { id } });
    if (!item) {
      return NextResponse.json({ error: "Menu item not found." }, { status: 404 });
    }

    await prisma.menuItem.delete({ where: { id } });
    if (item.imagePath) {
      await deleteUploadedFile(item.imagePath);
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Delete menu item error:", error);
    return NextResponse.json(
      { error: "Failed to delete menu item." },
      { status: 500 }
    );
  }
}
