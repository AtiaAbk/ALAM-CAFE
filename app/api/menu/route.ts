import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/lib/settings";
import { compareByPopularity, getMenuItemRatingSummaries } from "@/lib/ratings";

export const runtime = "nodejs";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const [categories, settings, ratingSummaries] = await Promise.all([
    prisma.category.findMany({
      orderBy: { sortOrder: "asc" },
      include: {
        items: {
          orderBy: { sortOrder: "asc" },
          include: { variants: true },
        },
      },
    }),
    getSettings(),
    getMenuItemRatingSummaries(),
  ]);

  const enrichedCategories = categories.map((cat) => ({
    ...cat,
    items: cat.items.map((item) => {
      const summary = ratingSummaries.get(item.id);
      return {
        ...item,
        averageStars: summary?.averageStars ?? null,
        ratingCount: summary?.ratingCount ?? 0,
        weightedScore: summary?.weightedScore ?? -1,
      };
    }),
  }));

  const allItems = enrichedCategories.flatMap((c) =>
    c.items.map((item) => ({
      ...item,
      categoryName: c.name,
    }))
  );

  const sortedByPopularity = [...allItems].sort((a, b) =>
    compareByPopularity(a, b, ratingSummaries)
  );

  const topItems = sortedByPopularity.filter((i) => i.ratingCount > 0).slice(0, 6);

  return NextResponse.json({
    categories: enrichedCategories,
    topItems,
    allSortedItems: sortedByPopularity,
    settings: {
      cafeName: settings.cafeName,
      cafeContact: settings.cafeContact,
      pickupHoursStart: settings.pickupHoursStart,
      pickupHoursEnd: settings.pickupHoursEnd,
      cafeOpen: settings.cafeOpen,
      paymentQrPath: settings.paymentQrPath,
      paymentInstructions: settings.paymentInstructions,
      refreshIntervalSec: settings.refreshIntervalSec,
      dataRetentionDays: settings.dataRetentionDays,
    },
    user: {
      id: session.id,
      name: session.name,
      email: session.email,
      alamId: session.alamId,
      isBlacklisted: session.isBlacklisted,
      blacklistReason: session.blacklistReason,
    },
  });
}
