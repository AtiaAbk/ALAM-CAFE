import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ORDER_STATUS } from "@/lib/constants";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }
    const orderId = typeof body?.orderId === "string" ? body.orderId : "";
    const menuItemId = typeof body?.menuItemId === "string" ? body.menuItemId : "";
    const stars = Number(body?.stars);
    const reviewText =
      typeof body?.reviewText === "string" && body.reviewText.trim()
        ? body.reviewText.trim()
        : null;

    if (!orderId || !menuItemId) {
      return NextResponse.json(
        { error: "orderId and menuItemId are required." },
        { status: 400 }
      );
    }

    if (reviewText && reviewText.length > 1000) {
      return NextResponse.json(
        { error: "Review text must be 1000 characters or fewer." },
        { status: 400 }
      );
    }

    if (!Number.isInteger(stars) || stars < 1 || stars > 5) {
      return NextResponse.json(
        { error: "Rating must be 1 to 5 stars." },
        { status: 400 }
      );
    }

    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { items: true },
    });

    if (!order || order.customerId !== session.id) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    if (order.status !== ORDER_STATUS.COMPLETED) {
      return NextResponse.json(
        { error: "Items can only be rated after the order is completed." },
        { status: 400 }
      );
    }

    const orderedItem = order.items.find((i) => i.menuItemId === menuItemId);
    if (!orderedItem) {
      return NextResponse.json(
        { error: "This item was not part of the order." },
        { status: 400 }
      );
    }

    const existing = await prisma.rating.findUnique({
      where: {
        orderId_menuItemId: {
          orderId,
          menuItemId,
        },
      },
    });

    if (existing) {
      const hoursElapsed =
        (Date.now() - existing.createdAt.getTime()) / (1000 * 60 * 60);
      if (hoursElapsed > 24) {
        return NextResponse.json(
          { error: "Ratings can only be edited within 24 hours of submission." },
          { status: 400 }
        );
      }

      const updated = await prisma.rating.update({
        where: { id: existing.id },
        data: { stars, reviewText },
      });

      return NextResponse.json({ rating: updated });
    }

    // Verify menu item still exists before creating rating FK
    const menuItemExists = await prisma.menuItem.findUnique({
      where: { id: menuItemId },
      select: { id: true },
    });
    if (!menuItemExists) {
      return NextResponse.json(
        { error: "This menu item is no longer available for rating." },
        { status: 404 }
      );
    }

    const created = await prisma.rating.create({
      data: {
        orderId,
        menuItemId,
        customerId: session.id,
        stars,
        reviewText,
      },
    });

    return NextResponse.json({ rating: created }, { status: 201 });
  } catch (error) {
    console.error("Submit rating error:", error);
    return NextResponse.json(
      { error: "Failed to save rating." },
      { status: 500 }
    );
  }
}
