import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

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
      isFavorite: true,
      isBlacklisted: true,
      blacklistReason: true,
      createdAt: true,
      orders: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          status: true,
          total: true,
          customerNameSnapshot: true,
          alamIdSnapshot: true,
          proposedPickupTime: true,
          createdAt: true,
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

  const formatted = filtered.map((c) => {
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

    return {
      id: c.id,
      name: c.name,
      email: c.email,
      phone: c.phone,
      alamId: c.alamId,
      isFavorite: c.isFavorite,
      isBlacklisted: c.isBlacklisted,
      blacklistReason: c.blacklistReason,
      createdAt: c.createdAt,
      orderCount,
      totalSpent,
      avgRatingGiven,
      recentOrders: c.orders.slice(0, 20),
    };
  });

  return NextResponse.json({ customers: formatted });
}
