import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getCfEnv } from "@/lib/cf-env";
import { summarizeLatestOrderPayment } from "@/lib/payment-summary";
import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  const q = request.nextUrl.searchParams.get("q")?.trim().toLowerCase() ?? "";
  const db = getCfEnv().DB;

  const [customers, orderStatsRes, ratingStatsRes] = await Promise.all([
    prisma.user.findMany({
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
          take: 20,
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
      },
    }),
    db
      ? db
          .prepare(
            'SELECT "customerId", COUNT(*) AS cnt, COALESCE(SUM(CASE WHEN "status" NOT IN (\'CANCELLED\', \'PAYMENT_REJECTED\') THEN "total" ELSE 0 END), 0) AS totalSpent FROM "Order" GROUP BY "customerId"'
          )
          .all<{ customerId: string; cnt: number; totalSpent: number }>()
      : Promise.resolve(null),
    db
      ? db
          .prepare(
            'SELECT "customerId", AVG("stars") AS avgStars, COUNT(*) AS cnt FROM "Rating" GROUP BY "customerId"'
          )
          .all<{ customerId: string; avgStars: number; cnt: number }>()
      : Promise.resolve(null),
  ]);

  const orderStatsMap = new Map<string, { count: number; totalSpent: number }>();
  if (orderStatsRes) {
    for (const row of orderStatsRes.results ?? []) {
      orderStatsMap.set(row.customerId, {
        count: Number(row.cnt) || 0,
        totalSpent: Number((Number(row.totalSpent) || 0).toFixed(2)),
      });
    }
  }

  const ratingStatsMap = new Map<string, number>();
  if (ratingStatsRes) {
    for (const row of ratingStatsRes.results ?? []) {
      if (Number(row.cnt) > 0 && row.avgStars !== null) {
        ratingStatsMap.set(row.customerId, Number(Number(row.avgStars).toFixed(1)));
      }
    }
  }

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
      const stats = orderStatsMap.get(c.id);
      const orderCount = stats ? stats.count : c.orders.length;
      const totalSpent = stats
        ? stats.totalSpent
        : Number(
            c.orders
              .filter((o) => o.status !== "CANCELLED" && o.status !== "PAYMENT_REJECTED")
              .reduce((sum, o) => sum + o.total, 0)
              .toFixed(2)
          );
      const avgRatingGiven = ratingStatsMap.get(c.id) ?? null;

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
        recentOrders: c.orders,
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
