import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { ORDER_STATUS } from "@/lib/constants";
import { getSettings } from "@/lib/settings";
import { compareByPopularity, getMenuItemRatingSummaries } from "@/lib/ratings";
import { summarizeLatestOrderPayment } from "@/app/api/admin/customers/route";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  const sp = request.nextUrl.searchParams;
  const statusesParam = sp.get("statuses")?.trim() ?? "";
  const fromParam = sp.get("from")?.trim() ?? "";
  const toParam = sp.get("to")?.trim() ?? "";
  const customerParam = sp.get("customer")?.trim() ?? "";
  const q = sp.get("q")?.trim().toLowerCase() ?? "";

  const statusFilter = statusesParam
    ? statusesParam.split(",").map((s) => s.trim()).filter(Boolean)
    : [];

  const createdAtFilter: { gte?: Date; lte?: Date } = {};
  if (fromParam) {
    const fromDate = new Date(`${fromParam}T00:00:00`);
    if (!Number.isNaN(fromDate.getTime())) createdAtFilter.gte = fromDate;
  }
  if (toParam) {
    const toDate = new Date(`${toParam}T23:59:59.999`);
    if (!Number.isNaN(toDate.getTime())) createdAtFilter.lte = toDate;
  }

  const [allOrders, filteredOrders, customers, menuItems, ratingSummaries, settings, activeBellRings] =
    await Promise.all([
      prisma.order.findMany({
        select: {
          id: true,
          status: true,
          total: true,
          createdAt: true,
        },
      }),
      prisma.order.findMany({
        where: {
          ...(statusFilter.length > 0 ? { status: { in: statusFilter } } : {}),
          ...(createdAtFilter.gte || createdAtFilter.lte
            ? { createdAt: createdAtFilter }
            : {}),
          ...(customerParam === "favorites"
            ? { customer: { isFavorite: true } }
            : customerParam && customerParam !== "all"
              ? { customerId: customerParam }
              : {}),
        },
        orderBy: { createdAt: "desc" },
        include: {
          items: true,
          events: { orderBy: { createdAt: "asc" } },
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
            },
          },
        },
      }),
      prisma.user.findMany({
        where: { role: "CUSTOMER" },
        orderBy: { name: "asc" },
        select: {
          id: true,
          name: true,
          email: true,
          alamId: true,
          isFavorite: true,
        },
      }),
      prisma.menuItem.findMany({
        select: {
          id: true,
          name: true,
          sortOrder: true,
          basePrice: true,
          isAvailable: true,
        },
      }),
      getMenuItemRatingSummaries(),
      getSettings(),
      prisma.customerBellRing.findMany({
        where: { acknowledgedAt: null },
        orderBy: { createdAt: "desc" },
        take: 15,
        include: {
          customer: {
            select: {
              id: true,
              name: true,
              email: true,
              alamId: true,
              refundQrPath: true,
              orders: {
                orderBy: { createdAt: "desc" },
                take: 3,
                select: {
                  id: true,
                  status: true,
                  total: true,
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
          },
        },
      }),
    ]);

  const searchedOrders = q
    ? filteredOrders.filter(
        (o) =>
          o.customerNameSnapshot.toLowerCase().includes(q) ||
          o.alamIdSnapshot.toLowerCase().includes(q) ||
          o.customer.name.toLowerCase().includes(q) ||
          o.customer.email.toLowerCase().includes(q) ||
          o.id.toLowerCase().includes(q)
      )
    : filteredOrders;

  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);

  const awaitingReview = allOrders.filter(
    (o) => o.status === ORDER_STATUS.AWAITING_PAYMENT_REVIEW
  ).length;
  const inProgress = allOrders.filter(
    (o) =>
      o.status === ORDER_STATUS.ACCEPTED ||
      o.status === ORDER_STATUS.TIME_CHANGE_PROPOSED ||
      o.status === ORDER_STATUS.PREPARING
  ).length;
  const readyForPickup = allOrders.filter(
    (o) => o.status === ORDER_STATUS.READY_FOR_PICKUP
  ).length;
  const todayRevenue = Number(
    allOrders
      .filter(
        (o) =>
          o.createdAt >= startOfToday &&
          o.status !== ORDER_STATUS.CANCELLED &&
          o.status !== ORDER_STATUS.PAYMENT_REJECTED
      )
      .reduce((sum, o) => sum + o.total, 0)
      .toFixed(2)
  );

  const sortedMenu = [...menuItems].sort((a, b) =>
    compareByPopularity(a, b, ratingSummaries)
  );

  const leaderboard = sortedMenu
    .map((item) => {
      const s = ratingSummaries.get(item.id);
      return {
        id: item.id,
        name: item.name,
        basePrice: item.basePrice,
        isAvailable: item.isAvailable,
        averageStars: s?.averageStars ?? null,
        ratingCount: s?.ratingCount ?? 0,
      };
    })
    .filter((i) => i.ratingCount > 0)
    .slice(0, 5);

  const topRatedItem = leaderboard[0] ?? null;

  const bellAlerts = activeBellRings.map((ring) => {
    const targetOrder =
      (ring.orderId
        ? ring.customer.orders.find((o) => o.id === ring.orderId)
        : undefined) ?? ring.customer.orders[0];
    return {
      id: ring.id,
      createdAt: ring.createdAt,
      customer: {
        id: ring.customer.id,
        name: ring.customer.name,
        email: ring.customer.email,
        alamId: ring.customer.alamId,
        refundQrPath: ring.customer.refundQrPath,
      },
      latestPayment: summarizeLatestOrderPayment(targetOrder),
    };
  });

  return NextResponse.json({
    orders: searchedOrders,
    bellAlerts,
    summary: {
      awaitingReview,
      inProgress,
      readyForPickup,
      todayRevenue,
      topRatedItem,
    },
    leaderboard,
    customers,
    settings: {
      cafeName: settings.cafeName,
      pickupHoursStart: settings.pickupHoursStart,
      pickupHoursEnd: settings.pickupHoursEnd,
      refreshIntervalSec: settings.refreshIntervalSec,
      dataRetentionDays: settings.dataRetentionDays,
      lastCleanupAt: settings.lastCleanupAt,
      nextCleanupAt: settings.nextCleanupAt,
    },
  });
}
