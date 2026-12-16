import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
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
    const { id } = await context.params;
    const body = await request.json();

    const data: { name?: string; sortOrder?: number } = {};
    if (typeof body?.name === "string") {
      const trimmed = body.name.trim();
      if (!trimmed) {
        return NextResponse.json({ error: "Category name cannot be empty." }, { status: 400 });
      }
      data.name = trimmed;
    }
    if (typeof body?.sortOrder === "number" && Number.isInteger(body.sortOrder)) {
      data.sortOrder = body.sortOrder;
    }

    const category = await prisma.category.update({
      where: { id },
      data,
    });

    return NextResponse.json({ category });
  } catch (error) {
    console.error("Update category error:", error);
    return NextResponse.json({ error: "Failed to update category." }, { status: 500 });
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
    const { id } = await context.params;
    const items = await prisma.menuItem.findMany({
      where: { categoryId: id },
      select: { imagePath: true },
    });

    await prisma.category.delete({ where: { id } });

    for (const item of items) {
      if (item.imagePath) {
        await deleteUploadedFile(item.imagePath);
      }
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Delete category error:", error);
    return NextResponse.json({ error: "Failed to delete category." }, { status: 500 });
  }
}
