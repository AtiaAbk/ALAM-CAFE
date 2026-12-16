import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

interface VariantInput {
  label: string;
  price: number;
}

function parseVariants(raw: unknown): VariantInput[] {
  if (!Array.isArray(raw)) return [];
  const clean: VariantInput[] = [];
  for (const v of raw) {
    if (
      v &&
      typeof v.label === "string" &&
      v.label.trim().length > 0 &&
      typeof v.price === "number" &&
      Number.isFinite(v.price) &&
      v.price >= 0
    ) {
      clean.push({
        label: v.label.trim(),
        price: Number(v.price.toFixed(2)),
      });
    }
  }
  return clean;
}

export async function POST(request: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  try {
    const body = await request.json();
    const categoryId = typeof body?.categoryId === "string" ? body.categoryId : "";
    const name = typeof body?.name === "string" ? body.name.trim() : "";
    const description =
      typeof body?.description === "string" ? body.description.trim() : null;
    const basePrice = Number(body?.basePrice);
    const isAvailable =
      typeof body?.isAvailable === "boolean" ? body.isAvailable : true;
    const imagePath =
      typeof body?.imagePath === "string" && body.imagePath.trim()
        ? body.imagePath.trim()
        : null;
    const variants = parseVariants(body?.variants);

    if (!categoryId || !name) {
      return NextResponse.json(
        { error: "Category and item name are required." },
        { status: 400 }
      );
    }

    if (!Number.isFinite(basePrice) || basePrice < 0) {
      return NextResponse.json(
        { error: "Base price must be a non-negative number." },
        { status: 400 }
      );
    }

    const maxSort = await prisma.menuItem.aggregate({
      where: { categoryId },
      _max: { sortOrder: true },
    });
    const sortOrder = (maxSort._max.sortOrder ?? -1) + 1;

    const item = await prisma.menuItem.create({
      data: {
        categoryId,
        name,
        description: description || null,
        basePrice: Number(basePrice.toFixed(2)),
        imagePath,
        isAvailable,
        sortOrder,
        variants: variants.length > 0 ? { create: variants } : undefined,
      },
      include: { variants: true },
    });

    return NextResponse.json({ item }, { status: 201 });
  } catch (error) {
    console.error("Create menu item error:", error);
    return NextResponse.json(
      { error: "Failed to create menu item." },
      { status: 500 }
    );
  }
}
