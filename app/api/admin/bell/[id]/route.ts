import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

export async function PATCH(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  try {
    const { id } = await context.params;
    const ring = await prisma.customerBellRing.findUnique({ where: { id } });
    if (!ring) {
      return NextResponse.json({ error: "Bell alert not found." }, { status: 404 });
    }

    const updated = await prisma.customerBellRing.update({
      where: { id },
      data: { acknowledgedAt: new Date() },
    });

    if (ring.orderId) {
      await prisma.notification.updateMany({
        where: {
          userId: admin.id,
          type: "CUSTOMER_BELL",
          orderId: ring.orderId,
          isRead: false,
        },
        data: { isRead: true },
      });
    } else {
      await prisma.notification.updateMany({
        where: {
          userId: admin.id,
          type: "CUSTOMER_BELL",
          orderId: null,
          isRead: false,
        },
        data: { isRead: true },
      });
    }

    return NextResponse.json({ ring: updated });
  } catch (error) {
    console.error("Acknowledge bell error:", error);
    return NextResponse.json(
      { error: "Failed to acknowledge customer bell." },
      { status: 500 }
    );
  }
}
