import { NextRequest, NextResponse } from "next/server";
import { getSession, setSessionCookie } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/lib/settings";
import { deleteUploadedFile, extractUploadFilename, uploadedFileExists } from "@/lib/uploads";
import { validateAlamId, validateFullName } from "@/lib/validation";

export const runtime = "nodejs";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const [user, orders, lastBellRing, settings] = await Promise.all([
    prisma.user.findUnique({
      where: { id: session.id },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        alamId: true,
        refundQrPath: true,
        isFavorite: true,
        isBlacklisted: true,
        blacklistReason: true,
        createdAt: true,
      },
    }),
    prisma.order.findMany({
      where: { customerId: session.id },
      orderBy: { createdAt: "desc" },
      include: {
        items: true,
        events: { orderBy: { createdAt: "asc" } },
      },
    }),
    prisma.customerBellRing.findFirst({
      where: { customerId: session.id },
      orderBy: { createdAt: "desc" },
    }),
    getSettings(),
  ]);

  if (!user) {
    return NextResponse.json({ error: "Account not found." }, { status: 404 });
  }

  const activeStatuses = new Set([
    "AWAITING_PAYMENT_REVIEW",
    "PAYMENT_REJECTED",
    "ACCEPTED",
    "TIME_CHANGE_PROPOSED",
    "PREPARING",
    "READY_FOR_PICKUP",
  ]);
  const totalSpent = Number(
    orders
      .filter((o) => o.status !== "CANCELLED" && o.status !== "PAYMENT_REJECTED")
      .reduce((sum, o) => sum + o.total, 0)
      .toFixed(2)
  );

  return NextResponse.json(
    {
      profile: user,
      orders,
      summary: {
        totalOrders: orders.length,
        activeOrders: orders.filter((o) => activeStatuses.has(o.status)).length,
        completedOrders: orders.filter((o) => o.status === "COMPLETED").length,
        totalSpent,
      },
      lastBellRing,
      settings: {
        refreshIntervalSec: settings.refreshIntervalSec,
        dataRetentionDays: settings.dataRetentionDays,
        cafeContact: settings.cafeContact,
      },
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function PATCH(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  try {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }
    const existing = await prisma.user.findUnique({
      where: { id: session.id },
      select: { id: true, name: true, email: true, role: true, refundQrPath: true },
    });
    if (!existing) {
      return NextResponse.json({ error: "Account not found." }, { status: 404 });
    }

    const updates: {
      name?: string;
      phone?: string | null;
      alamId?: string | null;
      refundQrPath?: string | null;
    } = {};

    if (typeof body?.name === "string") {
      const nameCheck = validateFullName(body.name);
      if (!nameCheck.valid) {
        return NextResponse.json({ error: nameCheck.error }, { status: 400 });
      }
      updates.name = nameCheck.value;
    }

    if (body?.phone !== undefined) {
      const phone = typeof body.phone === "string" ? body.phone.trim() : "";
      if (phone.length > 40) {
        return NextResponse.json(
          { error: "Phone number must be 40 characters or fewer." },
          { status: 400 }
        );
      }
      updates.phone = phone || null;
    }

    if (body?.alamId !== undefined) {
      if (body.alamId === null || body.alamId === "") {
        updates.alamId = null;
      } else if (typeof body.alamId === "string") {
        const alamCheck = validateAlamId(body.alamId);
        if (!alamCheck.valid) {
          return NextResponse.json({ error: alamCheck.error }, { status: 400 });
        }
        updates.alamId = alamCheck.value;
      }
    }

    if (body?.refundQrPath !== undefined) {
      const nextQr =
        typeof body.refundQrPath === "string" ? body.refundQrPath.trim() : "";
      if (!nextQr) {
        if (existing.refundQrPath) {
          await deleteUploadedFile(existing.refundQrPath);
        }
        updates.refundQrPath = null;
      } else {
        if (nextQr !== existing.refundQrPath) {
          const qrFilename = extractUploadFilename(nextQr);
          const exists =
            Boolean(qrFilename?.startsWith("refund_qr-")) &&
            (await uploadedFileExists(nextQr));
          if (!exists) {
            return NextResponse.json(
              { error: "Uploaded refund QR image was not found. Please upload again." },
              { status: 400 }
            );
          }
          if (existing.refundQrPath) {
            await deleteUploadedFile(existing.refundQrPath);
          }
        }
        updates.refundQrPath = nextQr;
      }
    }

    const updated = await prisma.user.update({
      where: { id: session.id },
      data: updates,
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        alamId: true,
        refundQrPath: true,
        isFavorite: true,
        isBlacklisted: true,
        blacklistReason: true,
        createdAt: true,
      },
    });

    if (updates.name && updates.name !== existing.name) {
      await setSessionCookie({
        userId: updated.id,
        role: updated.role === "ADMIN" ? "ADMIN" : "CUSTOMER",
        email: updated.email,
        name: updated.name,
      });
    }

    return NextResponse.json({ profile: updated });
  } catch (error) {
    console.error("Update customer profile error:", error);
    return NextResponse.json(
      { error: "Failed to update dashboard profile." },
      { status: 500 }
    );
  }
}
