import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { ORDER_STATUS } from "@/lib/constants";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

export function summarizeLatestOrderPayment(
  latestOrder:
    | {
        id: string;
        status: string;
        total: number;
        paymentScreenshotPath: string | null;
        createdAt: Date;
        items: {
          id: string;
          quantity: number;
          unitPrice: number;
          itemNameSnapshot: string;
          variantLabelSnapshot: string | null;
        }[];
      }
    | undefined
) {
  if (!latestOrder) {
    return {
      hasMadePayment: false,
      paymentStatusLabel: "No payment yet",
      orderId: null,
      orderStatus: null,
      total: null,
      paidAt: null,
      paymentScreenshotPath: null,
      foodItems: [] as {
        name: string;
        variant: string | null;
        quantity: number;
        unitPrice: number;
      }[],
    };
  }

  let hasMadePayment = false;
  let paymentStatusLabel = "No payment";

  if (latestOrder.status === ORDER_STATUS.PAYMENT_REJECTED) {
    hasMadePayment = false;
    paymentStatusLabel = "Payment Rejected";
  } else if (latestOrder.status === ORDER_STATUS.CANCELLED) {
    hasMadePayment = Boolean(latestOrder.paymentScreenshotPath);
    paymentStatusLabel = latestOrder.paymentScreenshotPath
      ? "Paid (Order Cancelled)"
      : "Cancelled (Unpaid)";
  } else if (latestOrder.status === ORDER_STATUS.AWAITING_PAYMENT_REVIEW) {
    hasMadePayment = Boolean(latestOrder.paymentScreenshotPath);
    paymentStatusLabel = "Paid — Awaiting Review";
  } else {
    hasMadePayment = true;
    paymentStatusLabel = "Paid — Verified";
  }

  return {
    hasMadePayment,
    paymentStatusLabel,
    orderId: latestOrder.id,
    orderStatus: latestOrder.status,
    total: latestOrder.total,
    paidAt: latestOrder.createdAt,
    paymentScreenshotPath: latestOrder.paymentScreenshotPath,
    foodItems: latestOrder.items.map((it) => ({
      name: it.itemNameSnapshot,
      variant: it.variantLabelSnapshot,
      quantity: it.quantity,
      unitPrice: it.unitPrice,
    })),
  };
}

export async function GET(request: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  const q = request.nextUrl.searchParams.get("q")?.trim().toLowerCase() ?? "";

  const customers = await prisma.user.findMany({
    where: { role: "CUSTOMER" },
    orderBy: [{ isFavorite: "desc" }, { createdAt: "desc" }],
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
      createdAt: true,
      bellRings: {
        where: { acknowledgedAt: null },
        orderBy: { createdAt: "desc" },
        take: 1,
        select: {
          id: true,
          orderId: true,
          note: true,
          createdAt: true,
        },
      },
      orders: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          status: true,
          total: true,
          customerNameSnapshot: true,
          alamIdSnapshot: true,
          proposedPickupTime: true,
          paymentScreenshotPath: true,
          createdAt: true,
          items: {
            select: {
              id: true,
              quantity: true,
              unitPrice: true,
              itemNameSnapshot: true,
              variantLabelSnapshot: true,
            },
          },
        },
      },
      ratings: {
        select: {
          stars: true,
        },
      },
    },
  });

  const filtered = q
    ? customers.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.email.toLowerCase().includes(q) ||
          (c.alamId ?? "").toLowerCase().includes(q)
      )
    : customers;

  const formatted = filtered
    .map((c) => {
      const orderCount = c.orders.length;
      const totalSpent = Number(
        c.orders
          .filter((o) => o.status !== "CANCELLED" && o.status !== "PAYMENT_REJECTED")
          .reduce((sum, o) => sum + o.total, 0)
          .toFixed(2)
      );
      const avgRatingGiven =
        c.ratings.length > 0
          ? Number(
              (
                c.ratings.reduce((sum, r) => sum + r.stars, 0) / c.ratings.length
              ).toFixed(1)
            )
          : null;
      const activeBellRing = c.bellRings[0] ?? null;
      const targetOrder =
        (activeBellRing?.orderId
          ? c.orders.find((o) => o.id === activeBellRing.orderId)
          : undefined) ?? c.orders[0];

      return {
        id: c.id,
        name: c.name,
        email: c.email,
        phone: c.phone,
        alamId: c.alamId,
        refundQrPath: c.refundQrPath,
        isFavorite: c.isFavorite,
        isBlacklisted: c.isBlacklisted,
        blacklistReason: c.blacklistReason,
        createdAt: c.createdAt,
        orderCount,
        totalSpent,
        avgRatingGiven,
        activeBellRing,
        latestPayment: summarizeLatestOrderPayment(targetOrder),
        recentOrders: c.orders.slice(0, 20),
      };
    })
    .sort((a, b) => {
      const aRing = a.activeBellRing ? new Date(a.activeBellRing.createdAt).getTime() : 0;
      const bRing = b.activeBellRing ? new Date(b.activeBellRing.createdAt).getTime() : 0;
      if (aRing !== bRing) return bRing - aRing;
      if (a.isFavorite !== b.isFavorite) return a.isFavorite ? -1 : 1;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

  return NextResponse.json(
    { customers: formatted },
    { headers: { "Cache-Control": "no-store" } }
  );
}
