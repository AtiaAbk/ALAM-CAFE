import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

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
    if (id === admin.id) {
      return NextResponse.json(
        { error: "You cannot remove your own currently signed-in admin account." },
        { status: 400 }
      );
    }

    const target = await prisma.user.findFirst({
      where: { id, role: "ADMIN" },
      select: { id: true },
    });
    if (!target) {
      return NextResponse.json({ error: "Admin account not found." }, { status: 404 });
    }

    const adminCount = await prisma.user.count({ where: { role: "ADMIN" } });
    if (adminCount <= 1) {
      return NextResponse.json(
        { error: "At least one admin account must remain." },
        { status: 400 }
      );
    }

    const orderCount = await prisma.order.count({ where: { customerId: id } });
    if (orderCount > 0) {
      return NextResponse.json(
        { error: "Cannot remove an admin account that has linked orders." },
        { status: 400 }
      );
    }

    await prisma.user.delete({ where: { id } });
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Remove admin error:", error);
    return NextResponse.json(
      { error: "Failed to remove admin account." },
      { status: 500 }
    );
  }
}
