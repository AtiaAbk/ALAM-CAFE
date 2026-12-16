import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getPrisma } from "@/lib/prisma";
import { ORDER_STATUS, TERMINAL_ORDER_STATUSES } from "@/lib/constants";
import { getSettings } from "@/lib/settings";

export const runtime = "nodejs";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  const { id } = await context.params;
  const prisma = getPrisma();
  const [order, settings] = await Promise.all([
    prisma.order.findUnique({
      where: { id },
      include: {
        items: true,
        events: { orderBy: { createdAt: "asc" } },
        ratings: {
          include: { menuItem: { select: { name: true } } },
          orderBy: { createdAt: "asc" },
        },
        customer: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            alamId: true,
            refundQrPath: true,
            isFavorite: true,
            isBlacklisted: true,
            blacklistReason: true,
          },
        },
      },
    }),
    getSettings(),
  ]);

  if (!order) {
    return NextResponse.json({ error: "Order not found." }, { status: 404 });
  }

  return NextResponse.json({
    order,
    settings: {
      pickupHoursStart: settings.pickupHoursStart,
      pickupHoursEnd: settings.pickupHoursEnd,
      refreshIntervalSec: settings.refreshIntervalSec,
    },
  });
}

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
    const order = await prisma.order.findUnique({ where: { id } });
    if (!order) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    const body = await request.json();
    const action = typeof body?.action === "string" ? body.action : "";

    if (action === "add_note") {
      const note = typeof body?.note === "string" ? body.note.trim() : "";
      if (!note) {
        return NextResponse.json({ error: "Note text is required." }, { status: 400 });
      }
      const updated = await prisma.order.update({
        where: { id },
        data: {
          adminNote: note,
          events: {
            create: {
              status: order.status,
              note: `Admin note: ${note}`,
              actorRole: "ADMIN",
            },
          },
        },
        include: { items: true, events: { orderBy: { createdAt: "asc" } } },
      });
      return NextResponse.json({ order: updated });
    }

    if (action === "accept_payment") {
      if (
        order.status !== ORDER_STATUS.AWAITING_PAYMENT_REVIEW &&
        order.status !== ORDER_STATUS.PAYMENT_REJECTED
      ) {
        return NextResponse.json(
          { error: `Cannot accept payment from status ${order.status}.` },
          { status: 400 }
        );
      }

      const updated = await prisma.order.update({
        where: { id },
        data: {
          status: ORDER_STATUS.ACCEPTED,
          events: {
            create: {
              status: ORDER_STATUS.ACCEPTED,
              note: "Payment screenshot verified and accepted.",
              actorRole: "ADMIN",
            },
          },
        },
        include: { items: true, events: { orderBy: { createdAt: "asc" } } },
      });
      return NextResponse.json({ order: updated });
    }

    if (action === "reject_payment") {
      if (order.status !== ORDER_STATUS.AWAITING_PAYMENT_REVIEW) {
        return NextResponse.json(
          { error: `Cannot reject payment from status ${order.status}.` },
          { status: 400 }
        );
      }
      const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
      if (!reason) {
        return NextResponse.json(
          { error: "A rejection reason is required." },
          { status: 400 }
        );
      }

      const updated = await prisma.order.update({
        where: { id },
        data: {
          status: ORDER_STATUS.PAYMENT_REJECTED,
          adminNote: reason,
          events: {
            create: {
              status: ORDER_STATUS.PAYMENT_REJECTED,
              note: `Payment rejected: ${reason}`,
              actorRole: "ADMIN",
            },
          },
        },
        include: { items: true, events: { orderBy: { createdAt: "asc" } } },
      });

      await prisma.notification.create({
        data: {
          userId: order.customerId,
          orderId: order.id,
          type: ORDER_STATUS.PAYMENT_REJECTED,
          message: `Payment rejected for Order #${order.id.slice(-8)}: ${reason}`,
        },
      });

      return NextResponse.json({ order: updated });
    }

    if (action === "accept_pickup_time") {
      if (
        order.status !== ORDER_STATUS.ACCEPTED &&
        order.status !== ORDER_STATUS.TIME_CHANGE_PROPOSED
      ) {
        return NextResponse.json(
          { error: "Accept payment first before confirming pickup time." },
          { status: 400 }
        );
      }

      const confirmedTime = order.approvedPickupTime ?? order.proposedPickupTime;
      const updated = await prisma.order.update({
        where: { id },
        data: {
          status: ORDER_STATUS.ACCEPTED,
          approvedPickupTime: confirmedTime,
          events: {
            create: {
              status: ORDER_STATUS.ACCEPTED,
              note: `Pickup time accepted (${confirmedTime.toLocaleString()}).`,
              actorRole: "ADMIN",
            },
          },
        },
        include: { items: true, events: { orderBy: { createdAt: "asc" } } },
      });

      return NextResponse.json({ order: updated });
    }

    if (action === "decline_pickup_time") {
      if (
        order.status !== ORDER_STATUS.ACCEPTED &&
        order.status !== ORDER_STATUS.TIME_CHANGE_PROPOSED
      ) {
        return NextResponse.json(
          { error: "Payment must be accepted before proposing a time change." },
          { status: 400 }
        );
      }

      const suggestedTimeRaw =
        typeof body?.suggestedTime === "string" ? body.suggestedTime : "";
      const note = typeof body?.note === "string" ? body.note.trim() : "";

      const suggestedDate = new Date(suggestedTimeRaw);
      if (!suggestedTimeRaw || Number.isNaN(suggestedDate.getTime())) {
        return NextResponse.json(
          { error: "Please choose a valid suggested pickup time." },
          { status: 400 }
        );
      }
      if (!note) {
        return NextResponse.json(
          { error: "A note explaining the suggested pickup time is required." },
          { status: 400 }
        );
      }

      const updated = await prisma.order.update({
        where: { id },
        data: {
          status: ORDER_STATUS.TIME_CHANGE_PROPOSED,
          approvedPickupTime: suggestedDate,
          adminNote: note,
          events: {
            create: {
              status: ORDER_STATUS.TIME_CHANGE_PROPOSED,
              note: `${note} (Suggested: ${suggestedDate.toLocaleString()})`,
              actorRole: "ADMIN",
            },
          },
        },
        include: { items: true, events: { orderBy: { createdAt: "asc" } } },
      });

      await prisma.notification.create({
        data: {
          userId: order.customerId,
          orderId: order.id,
          type: ORDER_STATUS.TIME_CHANGE_PROPOSED,
          message: `New pickup time proposed for Order #${order.id.slice(-8)}: ${note}`,
        },
      });

      return NextResponse.json({ order: updated });
    }

    if (action === "mark_preparing") {
      if (
        order.status !== ORDER_STATUS.ACCEPTED &&
        order.status !== ORDER_STATUS.TIME_CHANGE_PROPOSED
      ) {
        return NextResponse.json(
          { error: `Cannot move to Preparing from status ${order.status}.` },
          { status: 400 }
        );
      }

      const confirmedTime = order.approvedPickupTime ?? order.proposedPickupTime;
      const updated = await prisma.order.update({
        where: { id },
        data: {
          status: ORDER_STATUS.PREPARING,
          approvedPickupTime: confirmedTime,
          events: {
            create: {
              status: ORDER_STATUS.PREPARING,
              note: "Order is now being prepared.",
              actorRole: "ADMIN",
            },
          },
        },
        include: { items: true, events: { orderBy: { createdAt: "asc" } } },
      });
      return NextResponse.json({ order: updated });
    }

    if (action === "mark_ready") {
      if (order.status !== ORDER_STATUS.PREPARING) {
        return NextResponse.json(
          { error: `Order must be Preparing before Ready for Pickup.` },
          { status: 400 }
        );
      }

      const updated = await prisma.order.update({
        where: { id },
        data: {
          status: ORDER_STATUS.READY_FOR_PICKUP,
          events: {
            create: {
              status: ORDER_STATUS.READY_FOR_PICKUP,
              note: "Order is ready for pickup! Customer notified.",
              actorRole: "ADMIN",
            },
          },
        },
        include: { items: true, events: { orderBy: { createdAt: "asc" } } },
      });

      await prisma.notification.create({
        data: {
          userId: order.customerId,
          orderId: order.id,
          type: ORDER_STATUS.READY_FOR_PICKUP,
          message: `Order #${order.id.slice(-8)} (${order.customerNameSnapshot}) is READY FOR PICKUP!`,
        },
      });

      return NextResponse.json({ order: updated });
    }

    if (action === "mark_completed") {
      if (order.status !== ORDER_STATUS.READY_FOR_PICKUP) {
        return NextResponse.json(
          { error: "Order must be Ready for Pickup before marking Completed." },
          { status: 400 }
        );
      }

      const updated = await prisma.order.update({
        where: { id },
        data: {
          status: ORDER_STATUS.COMPLETED,
          events: {
            create: {
              status: ORDER_STATUS.COMPLETED,
              note: "Order picked up and completed.",
              actorRole: "ADMIN",
            },
          },
        },
        include: { items: true, events: { orderBy: { createdAt: "asc" } } },
      });
      return NextResponse.json({ order: updated });
    }

    if (action === "cancel") {
      if ((TERMINAL_ORDER_STATUSES as string[]).includes(order.status)) {
        return NextResponse.json(
          { error: "Order is already in a final state." },
          { status: 400 }
        );
      }
      const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
      if (!reason) {
        return NextResponse.json(
          { error: "Cancellation reason is required." },
          { status: 400 }
        );
      }

      const updated = await prisma.order.update({
        where: { id },
        data: {
          status: ORDER_STATUS.CANCELLED,
          adminNote: reason,
          events: {
            create: {
              status: ORDER_STATUS.CANCELLED,
              note: `Cancelled by admin: ${reason}`,
              actorRole: "ADMIN",
            },
          },
        },
        include: { items: true, events: { orderBy: { createdAt: "asc" } } },
      });

      await prisma.notification.create({
        data: {
          userId: order.customerId,
          orderId: order.id,
          type: ORDER_STATUS.CANCELLED,
          message: `Order #${order.id.slice(-8)} was cancelled: ${reason}`,
        },
      });

      return NextResponse.json({ order: updated });
    }

    return NextResponse.json({ error: "Unknown admin action." }, { status: 400 });
  } catch (error) {
    console.error("Admin order action error:", error);
    return NextResponse.json(
      { error: "Failed to update order." },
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
    const order = await prisma.order.findUnique({ where: { id } });
    if (!order) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    await prisma.notification.deleteMany({ where: { orderId: id } });
    await prisma.customerBellRing.deleteMany({ where: { orderId: id } });
    await prisma.order.delete({ where: { id } });

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Admin delete order error:", error);
    return NextResponse.json(
      { error: "Failed to remove order." },
      { status: 500 }
    );
  }
}
