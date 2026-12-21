import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { CUSTOMER_CANCEL_WINDOW_MS, ORDER_STATUS } from "@/lib/constants";
import { getSettings } from "@/lib/settings";
import { deleteUploadedFile, extractUploadFilename, uploadedFileExists } from "@/lib/uploads";
import { validatePickupTimeWithinHours } from "@/lib/validation";

export const runtime = "nodejs";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const { id } = await context.params;
  const [order, settings] = await Promise.all([
    prisma.order.findUnique({
      where: { id },
      include: {
        items: true,
        events: { orderBy: { createdAt: "asc" } },
        ratings: true,
        customer: {
          select: {
            id: true,
            name: true,
            email: true,
            phone: true,
            alamId: true,
          },
        },
      },
    }),
    getSettings(),
  ]);

  if (!order) {
    return NextResponse.json({ error: "Order not found." }, { status: 404 });
  }

  if (session.role !== "ADMIN" && order.customerId !== session.id) {
    return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  }

  return NextResponse.json({
    order,
    settings: {
      pickupHoursStart: settings.pickupHoursStart,
      pickupHoursEnd: settings.pickupHoursEnd,
      paymentQrPath: settings.paymentQrPath,
      paymentInstructions: settings.paymentInstructions,
      refreshIntervalSec: settings.refreshIntervalSec,
      dataRetentionDays: settings.dataRetentionDays,
    },
  });
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  try {
    const { id } = await context.params;
    const order = await prisma.order.findUnique({ where: { id } });
    if (!order) {
      return NextResponse.json({ error: "Order not found." }, { status: 404 });
    }

    if (order.customerId !== session.id) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }
    const action = typeof body?.action === "string" ? body.action : "";
    const settings = await getSettings();

    if (action === "reupload_screenshot") {
      if (order.status !== ORDER_STATUS.PAYMENT_REJECTED) {
        return NextResponse.json(
          { error: "Screenshot re-upload is only allowed when payment was rejected." },
          { status: 400 }
        );
      }

      const nextPath =
        typeof body?.paymentScreenshotPath === "string"
          ? body.paymentScreenshotPath.trim()
          : "";
      const nextFilename = extractUploadFilename(nextPath);
      const exists =
        Boolean(nextFilename?.startsWith("payment-")) &&
        (await uploadedFileExists(nextPath));
      if (!exists) {
        return NextResponse.json(
          { error: "Please upload a valid payment screenshot." },
          { status: 400 }
        );
      }

      if (order.paymentScreenshotPath && order.paymentScreenshotPath !== nextPath) {
        await deleteUploadedFile(order.paymentScreenshotPath);
      }

      const updated = await prisma.order.update({
        where: { id },
        data: {
          paymentScreenshotPath: nextPath,
          status: ORDER_STATUS.AWAITING_PAYMENT_REVIEW,
          events: {
            create: {
              status: ORDER_STATUS.AWAITING_PAYMENT_REVIEW,
              note: "Customer re-uploaded payment screenshot.",
              actorRole: "CUSTOMER",
            },
          },
        },
        include: { items: true, events: { orderBy: { createdAt: "asc" } }, ratings: true },
      });

      return NextResponse.json({ order: updated });
    }

    if (action === "accept_suggested_time") {
      if (order.status !== ORDER_STATUS.TIME_CHANGE_PROPOSED) {
        return NextResponse.json(
          { error: "No proposed time change to accept." },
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
              note: `Customer accepted suggested pickup time (${
                order.approvedPickupTime
                  ? order.approvedPickupTime.toLocaleString()
                  : "confirmed"
              }).`,
              actorRole: "CUSTOMER",
            },
          },
        },
        include: { items: true, events: { orderBy: { createdAt: "asc" } }, ratings: true },
      });

      return NextResponse.json({ order: updated });
    }

    if (action === "propose_another_time") {
      if (order.status !== ORDER_STATUS.TIME_CHANGE_PROPOSED) {
        return NextResponse.json(
          { error: "Can only propose another time when a time change was suggested." },
          { status: 400 }
        );
      }

      const pickupCheck = validatePickupTimeWithinHours(
        typeof body?.proposedPickupTime === "string" ? body.proposedPickupTime : "",
        settings.pickupHoursStart,
        settings.pickupHoursEnd,
        typeof body?.proposedPickupLocalTime === "string"
          ? body.proposedPickupLocalTime
          : undefined
      );
      if (!pickupCheck.valid || !pickupCheck.date) {
        return NextResponse.json(
          { error: pickupCheck.error ?? "Invalid pickup time." },
          { status: 400 }
        );
      }

      const updated = await prisma.order.update({
        where: { id },
        data: {
          status: ORDER_STATUS.ACCEPTED,
          proposedPickupTime: pickupCheck.date,
          approvedPickupTime: null,
          events: {
            create: {
              status: ORDER_STATUS.ACCEPTED,
              note: `Customer proposed new pickup time: ${pickupCheck.date.toLocaleString()}`,
              actorRole: "CUSTOMER",
            },
          },
        },
        include: { items: true, events: { orderBy: { createdAt: "asc" } }, ratings: true },
      });

      return NextResponse.json({ order: updated });
    }

    if (action === "cancel") {
      if (
        order.status === ORDER_STATUS.COMPLETED ||
        order.status === ORDER_STATUS.CANCELLED ||
        order.status === ORDER_STATUS.PREPARING ||
        order.status === ORDER_STATUS.READY_FOR_PICKUP
      ) {
        return NextResponse.json(
          { error: "This order can no longer be cancelled by customer." },
          { status: 400 }
        );
      }

      if (Date.now() - order.createdAt.getTime() > CUSTOMER_CANCEL_WINDOW_MS) {
        return NextResponse.json(
          {
            error:
              "Cancellation window expired. Orders can only be cancelled within 5 minutes of placement.",
          },
          { status: 400 }
        );
      }

      const reason = typeof body?.reason === "string" ? body.reason.trim() : "";
      if (!reason) {
        return NextResponse.json(
          { error: "Please provide a cancellation reason." },
          { status: 400 }
        );
      }

      const updated = await prisma.order.update({
        where: { id },
        data: {
          status: ORDER_STATUS.CANCELLED,
          events: {
            create: {
              status: ORDER_STATUS.CANCELLED,
              note: `Cancelled by customer: ${reason}`,
              actorRole: "CUSTOMER",
            },
          },
        },
        include: { items: true, events: { orderBy: { createdAt: "asc" } }, ratings: true },
      });

      return NextResponse.json({ order: updated });
    }

    return NextResponse.json({ error: "Unknown customer action." }, { status: 400 });
  } catch (error) {
    console.error("Customer order update error:", error);
    return NextResponse.json(
      { error: "Failed to update order." },
      { status: 500 }
    );
  }
}
