import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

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
    const existing = await prisma.rating.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Review not found." }, { status: 404 });
    }

    const body = await request.json();
    if (typeof body?.isHidden !== "boolean") {
      return NextResponse.json(
        { error: "isHidden boolean is required." },
        { status: 400 }
      );
    }

    const updated = await prisma.rating.update({
      where: { id },
      data: { isHidden: body.isHidden },
    });

    return NextResponse.json({ review: updated });
  } catch (error) {
    console.error("Update review error:", error);
    return NextResponse.json(
      { error: "Failed to update review." },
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
    const { id } = await context.params;
    const existing = await prisma.rating.findUnique({ where: { id } });
    if (!existing) {
      return NextResponse.json({ error: "Review not found." }, { status: 404 });
    }

    await prisma.rating.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Delete review error:", error);
    return NextResponse.json(
      { error: "Failed to delete review." },
      { status: 500 }
    );
  }
}
