import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/lib/settings";
import { buildActivityReportPdf } from "@/lib/pdf";
import type { Prisma } from "@/lib/generated/prisma/client";

export const runtime = "nodejs";

const MAX_ORDERS_PER_PDF = 500;

function sanitizeDateSlug(raw: string | null): string {
  if (!raw) return "";
  return raw.trim().replace(/[^0-9-]/g, "");
}

function getTodayDateString(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export async function GET(request: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  try {
    const sp = request.nextUrl.searchParams;
    const orderId = sp.get("orderId")?.trim() || "";
    const checkOnly = sp.get("check") === "1";

    const includeScreenshots = sp.get("screenshots") !== "0";
    const includeRatings = sp.get("ratings") !== "0";
    const includeTimeline = sp.get("timeline") !== "0";
    const includeNotes = sp.get("notes") !== "0";

    const settings = await getSettings();

    if (orderId) {
      const order = await prisma.order.findUnique({
        where: { id: orderId },
        include: {
          customer: { select: { name: true, email: true, phone: true } },
          items: true,
          events: { orderBy: { createdAt: "asc" } },
          ratings: {
            include: { menuItem: { select: { name: true } } },
            orderBy: { createdAt: "asc" },
          },
        },
      });

      if (!order) {
        return NextResponse.json({ error: "Order not found." }, { status: 404 });
      }

      const dateSlug = order.createdAt.toISOString().slice(0, 10);
      const pdfBytes = await buildActivityReportPdf({
        cafeName: settings.cafeName,
        generatedBy: admin.name,
        dateRangeLabel: `Order #${order.id.slice(-8)} (${dateSlug})`,
        orders: [order],
        totalMatchingCount: 1,
        isCapped: false,
        includeScreenshots,
        includeRatings,
        includeTimeline,
        includeNotes,
        isSingleOrder: true,
      });

      const filename = `cafe-activity-report-order-${order.id.slice(-8)}.pdf`;
      return new NextResponse(new Uint8Array(pdfBytes), {
        status: 200,
        headers: {
          "Content-Type": "application/pdf",
          "Content-Disposition": `attachment; filename=${filename}`,
          "Cache-Control": "no-store",
        },
      });
    }

    const fromParam = sanitizeDateSlug(sp.get("from"));
    const toParam = sanitizeDateSlug(sp.get("to"));
    const statusesParam = sp.get("statuses")?.trim() ?? "";
    const customerParam = sp.get("customer")?.trim() ?? "all";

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

    const where: Prisma.OrderWhereInput = {
      ...(statusFilter.length > 0 ? { status: { in: statusFilter } } : {}),
      ...(createdAtFilter.gte || createdAtFilter.lte
        ? { createdAt: createdAtFilter }
        : {}),
      ...(customerParam === "favorites"
        ? { customer: { isFavorite: true } }
        : customerParam && customerParam !== "all"
          ? { customerId: customerParam }
          : {}),
    };

    const totalMatchingCount = await prisma.order.count({ where });
    const isCapped = totalMatchingCount > MAX_ORDERS_PER_PDF;

    if (checkOnly) {
      return NextResponse.json({
        totalMatchingCount,
        capped: isCapped,
        limit: MAX_ORDERS_PER_PDF,
      });
    }

    const orders = await prisma.order.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: MAX_ORDERS_PER_PDF,
      include: {
        customer: {
          select: { name: true, email: true, phone: true },
        },
        items: true,
        events: { orderBy: { createdAt: "asc" } },
        ratings: {
          include: { menuItem: { select: { name: true } } },
          orderBy: { createdAt: "asc" },
        },
      },
    });

    const today = getTodayDateString();
    const fromSlug = fromParam || today;
    const toSlug = toParam || today;
    const dateRangeLabel =
      fromParam || toParam
        ? `${fromParam || "Start"} to ${toParam || "Now"}`
        : "All Dates";

    const pdfBytes = await buildActivityReportPdf({
      cafeName: settings.cafeName,
      generatedBy: admin.name,
      dateRangeLabel,
      orders,
      totalMatchingCount,
      isCapped,
      includeScreenshots,
      includeRatings,
      includeTimeline,
      includeNotes,
    });

    const filename = `cafe-activity-report-${fromSlug}-to-${toSlug}.pdf`;

    return new NextResponse(new Uint8Array(pdfBytes), {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename=${filename}`,
        "Cache-Control": "no-store",
        "X-Report-Total-Matching": String(totalMatchingCount),
        "X-Report-Capped": isCapped ? "true" : "false",
      },
    });
  } catch (error) {
    console.error("PDF generation error:", error);
    return NextResponse.json(
      { error: "Failed to generate PDF report." },
      { status: 500 }
    );
  }
}
