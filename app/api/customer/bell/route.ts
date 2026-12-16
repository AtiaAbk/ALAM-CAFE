import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

const BELL_COOLDOWN_MS = 15 * 1000;

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const rawNote = typeof body?.note === "string" ? body.note.trim() : "";
    const note = rawNote ? rawNote.slice(0, 200) : null;
    const requestedOrderId =
      typeof body?.orderId === "string" ? body.orderId.trim() : "";

    const recentRing = await prisma.customerBellRing.findFirst({
      where: { customerId: session.id },
      orderBy: { createdAt: "desc" },
    });

    if (
      recentRing &&
      Date.now() - recentRing.createdAt.getTime() < BELL_COOLDOWN_MS
    ) {
      return NextResponse.json(
        { error: "Bell already rung. Please wait a few seconds before ringing again." },
        { status: 429 }
      );
    }

    const latestOrder = requestedOrderId
      ? await prisma.order.findFirst({
          where: { id: requestedOrderId, customerId: session.id },
          include: { items: true },
        })
      : await prisma.order.findFirst({
          where: { customerId: session.id },
          orderBy: { createdAt: "desc" },
          include: { items: true },
        });

    const ring = await prisma.customerBellRing.create({
      data: {
        customerId: session.id,
        orderId: latestOrder?.id ?? null,
        note,
      },
    });

    const admins = await prisma.user.findMany({
      where: { role: "ADMIN" },
      select: { id: true },
    });

    const itemsSummary = latestOrder?.items
      .map((it) => `${it.quantity}x ${it.itemNameSnapshot}`)
      .join(", ");
    const notifMessage = latestOrder
      ? `${session.name} rang the bell! Latest order #${latestOrder.id.slice(-8)} (${itemsSummary}) — ${latestOrder.status.replace(/_/g, " ").toLowerCase()}.`
      : `${session.name} rang the bell (no order placed yet).`;

    if (admins.length > 0) {
      await prisma.notification.createMany({
        data: admins.map((admin) => ({
          userId: admin.id,
          orderId: latestOrder?.id ?? null,
          type: "CUSTOMER_BELL",
          message: notifMessage,
        })),
      });
    }

    return NextResponse.json(
      {
        ring,
        message: "Bell rung! Cafe admin has been notified.",
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Customer bell error:", error);
    return NextResponse.json(
      { error: "Unable to ring cafe bell right now." },
      { status: 500 }
    );
  }
}
