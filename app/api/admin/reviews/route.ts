import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/lib/settings";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  const sp = request.nextUrl.searchParams;
  const visibility = sp.get("visibility") || "all"; // all | visible | hidden
  const q = sp.get("q")?.trim().toLowerCase() ?? "";

  const [reviews, settings] = await Promise.all([
    prisma.rating.findMany({
      where:
        visibility === "visible"
          ? { isHidden: false }
          : visibility === "hidden"
            ? { isHidden: true }
            : undefined,
      orderBy: { createdAt: "desc" },
      include: {
        menuItem: {
          select: {
            id: true,
            name: true,
          },
        },
        customer: {
          select: {
            id: true,
            name: true,
            email: true,
            alamId: true,
          },
        },
        order: {
          select: {
            id: true,
            customerNameSnapshot: true,
            alamIdSnapshot: true,
            createdAt: true,
          },
        },
      },
    }),
    getSettings(),
  ]);

  const filtered = q
    ? reviews.filter(
        (r) =>
          r.menuItem.name.toLowerCase().includes(q) ||
          r.customer.name.toLowerCase().includes(q) ||
          r.customer.email.toLowerCase().includes(q) ||
          r.order.customerNameSnapshot.toLowerCase().includes(q) ||
          r.order.alamIdSnapshot.toLowerCase().includes(q) ||
          (r.reviewText ?? "").toLowerCase().includes(q)
      )
    : reviews;

  return NextResponse.json({
    reviews: filtered,
    refreshIntervalSec: settings.refreshIntervalSec,
  });
}
