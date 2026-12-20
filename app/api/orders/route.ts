import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getPrisma } from "@/lib/prisma";
import { getSettings } from "@/lib/settings";
import { ORDER_STATUS } from "@/lib/constants";
import { extractUploadFilename, saveUploadedImage, uploadedFileExists } from "@/lib/uploads";
import {
  validateAlamId,
  validateFullName,
  validatePickupTimeWithinHours,
} from "@/lib/validation";

export const runtime = "nodejs";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const prisma = getPrisma();
  const [orders, settings] = await Promise.all([
    prisma.order.findMany({
      where: { customerId: session.id },
      orderBy: { createdAt: "desc" },
      include: {
        items: true,
        events: { orderBy: { createdAt: "asc" } },
      },
    }),
    getSettings(),
  ]);

  return NextResponse.json({
    orders,
    dataRetentionDays: settings.dataRetentionDays,
    refreshIntervalSec: settings.refreshIntervalSec,
  });
}

interface IncomingOrderItem {
  menuItemId: string;
  variantId?: string | null;
  quantity: number;
}

export async function POST(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  if (session.isBlacklisted) {
    return NextResponse.json(
      { error: "Your account is blacklisted — contact the cafe." },
      { status: 403 }
    );
  }

  const settings = await getSettings();
  if (!settings.cafeOpen) {
    return NextResponse.json(
      { error: "The cafe is currently closed for new orders." },
      { status: 400 }
    );
  }

  try {
    let customerName = "";
    let alamId = "";
    let identityConfirmed = false;
    let customerNote: string | null = null;
    let proposedPickupTimeRaw = "";
    let proposedPickupLocalTime: string | undefined;
    let paymentScreenshotPath: string | null = null;
    let rawItems: IncomingOrderItem[] = [];

    const contentType = request.headers.get("content-type") || "";
    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      customerName = String(formData.get("customerName") ?? "");
      alamId = String(formData.get("alamId") ?? "");
      identityConfirmed = formData.get("identityConfirmed") === "true";
      const noteVal = formData.get("customerNote");
      customerNote = typeof noteVal === "string" && noteVal.trim() ? noteVal.trim() : null;
      proposedPickupTimeRaw = String(formData.get("proposedPickupTime") ?? "");
      const localTimeVal = formData.get("proposedPickupLocalTime");
      proposedPickupLocalTime =
        typeof localTimeVal === "string" ? localTimeVal : undefined;

      const itemsJson = String(formData.get("items") ?? "[]");
      try {
        const parsedItems = JSON.parse(itemsJson);
        rawItems = Array.isArray(parsedItems) ? parsedItems : [];
      } catch {
        return NextResponse.json({ error: "Invalid items payload." }, { status: 400 });
      }

      const file = formData.get("screenshot");
      if (file instanceof File) {
        const uploaded = await saveUploadedImage(file, "payment");
        if (!uploaded.ok) {
          return NextResponse.json({ error: uploaded.error }, { status: 400 });
        }
        paymentScreenshotPath = uploaded.publicPath;
      } else {
        const existingPath = formData.get("paymentScreenshotPath");
        paymentScreenshotPath =
          typeof existingPath === "string" ? existingPath.trim() : null;
      }
    } else {
      const body = await request.json().catch(() => null);
      if (!body || typeof body !== "object") {
        return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
      }
      customerName = typeof body?.customerName === "string" ? body.customerName : "";
      alamId = typeof body?.alamId === "string" ? body.alamId : "";
      identityConfirmed = body?.identityConfirmed === true;
      customerNote =
        typeof body?.customerNote === "string" && body.customerNote.trim()
          ? body.customerNote.trim()
          : null;
      proposedPickupTimeRaw =
        typeof body?.proposedPickupTime === "string" ? body.proposedPickupTime : "";
      proposedPickupLocalTime =
        typeof body?.proposedPickupLocalTime === "string"
          ? body.proposedPickupLocalTime
          : undefined;
      paymentScreenshotPath =
        typeof body?.paymentScreenshotPath === "string"
          ? body.paymentScreenshotPath.trim()
          : null;
      rawItems = Array.isArray(body?.items) ? body.items : [];
    }

    // 1. Identity validation
    const nameCheck = validateFullName(customerName);
    if (!nameCheck.valid) {
      return NextResponse.json({ error: nameCheck.error }, { status: 400 });
    }
    const alamCheck = validateAlamId(alamId);
    if (!alamCheck.valid) {
      return NextResponse.json({ error: alamCheck.error }, { status: 400 });
    }
    if (!identityConfirmed) {
      return NextResponse.json(
        { error: "Please confirm your Name and ALAM ID before submitting." },
        { status: 400 }
      );
    }

    // 2. Pickup time validation
    const pickupCheck = validatePickupTimeWithinHours(
      proposedPickupTimeRaw,
      settings.pickupHoursStart,
      settings.pickupHoursEnd,
      proposedPickupLocalTime
    );
    if (!pickupCheck.valid || !pickupCheck.date) {
      return NextResponse.json(
        { error: pickupCheck.error ?? "Invalid pickup time." },
        { status: 400 }
      );
    }

    if (customerNote && customerNote.length > 500) {
      return NextResponse.json(
        { error: "Order note must be 500 characters or fewer." },
        { status: 400 }
      );
    }

    // 3. Payment screenshot validation (mandatory, must exist in upload storage)
    const screenshotFilename = extractUploadFilename(paymentScreenshotPath);
    const hasScreenshot =
      Boolean(screenshotFilename?.startsWith("payment-")) &&
      (await uploadedFileExists(paymentScreenshotPath));
    if (!hasScreenshot) {
      return NextResponse.json(
        { error: "A valid payment screenshot upload is required before submitting." },
        { status: 400 }
      );
    }

    // 4. Items validation against authoritative DB prices
    if (!Array.isArray(rawItems) || rawItems.length === 0) {
      return NextResponse.json(
        { error: "Your cart must contain at least one item." },
        { status: 400 }
      );
    }

    const sanitizedItems = rawItems.filter(
      (i): i is IncomingOrderItem =>
        Boolean(i) && typeof i === "object" && typeof i.menuItemId === "string" && i.menuItemId.length > 0
    );
    if (sanitizedItems.length !== rawItems.length) {
      return NextResponse.json(
        { error: "Each cart item must include a valid menuItemId." },
        { status: 400 }
      );
    }

    const prisma = getPrisma();

    const menuItemIds = [...new Set(sanitizedItems.map((i) => i.menuItemId))];
    const dbItems = await prisma.menuItem.findMany({
      where: { id: { in: menuItemIds } },
      include: { variants: true },
    });
    const dbItemMap = new Map(dbItems.map((item) => [item.id, item]));

    const orderItemsData: {
      menuItemId: string;
      variantId: string | null;
      quantity: number;
      unitPrice: number;
      itemNameSnapshot: string;
      variantLabelSnapshot: string | null;
    }[] = [];

    let total = 0;

    for (const reqItem of sanitizedItems) {
      const qty = Number(reqItem?.quantity);
      if (!Number.isInteger(qty) || qty < 1 || qty > 100) {
        return NextResponse.json(
          { error: "Each item quantity must be between 1 and 100." },
          { status: 400 }
        );
      }

      const dbItem = dbItemMap.get(reqItem.menuItemId);
      if (!dbItem) {
        return NextResponse.json(
          { error: "One or more items in your cart no longer exist." },
          { status: 400 }
        );
      }

      if (!dbItem.isAvailable) {
        return NextResponse.json(
          { error: `"${dbItem.name}" is currently sold out.` },
          { status: 400 }
        );
      }

      let unitPrice = dbItem.basePrice;
      let variantId: string | null = null;
      let variantLabelSnapshot: string | null = null;

      if (reqItem.variantId) {
        const variant = dbItem.variants.find((v) => v.id === reqItem.variantId);
        if (!variant) {
          return NextResponse.json(
            { error: `Invalid option selected for "${dbItem.name}".` },
            { status: 400 }
          );
        }
        unitPrice = variant.price;
        variantId = variant.id;
        variantLabelSnapshot = variant.label;
      } else if (dbItem.variants.length > 0) {
        // Default to first variant if item requires variants
        const firstVariant = dbItem.variants[0];
        unitPrice = firstVariant.price;
        variantId = firstVariant.id;
        variantLabelSnapshot = firstVariant.label;
      }

      total += unitPrice * qty;
      orderItemsData.push({
        menuItemId: dbItem.id,
        variantId,
        quantity: qty,
        unitPrice: Number(unitPrice.toFixed(2)),
        itemNameSnapshot: dbItem.name,
        variantLabelSnapshot,
      });
    }

    total = Number(total.toFixed(2));

    // Save ALAM ID back to User profile (§7.2)
    await prisma.user.update({
      where: { id: session.id },
      data: { alamId: alamCheck.value },
    });

    const order = await prisma.order.create({
      data: {
        customerId: session.id,
        customerNameSnapshot: nameCheck.value,
        alamIdSnapshot: alamCheck.value,
        status: ORDER_STATUS.AWAITING_PAYMENT_REVIEW,
        customerNote,
        proposedPickupTime: pickupCheck.date!,
        paymentScreenshotPath,
        total,
        items: {
          create: orderItemsData,
        },
        events: {
          create: {
            status: ORDER_STATUS.AWAITING_PAYMENT_REVIEW,
            note: "Order submitted with payment screenshot.",
            actorRole: "CUSTOMER",
          },
        },
      },
      include: {
        items: true,
        events: true,
      },
    });

    return NextResponse.json({ order }, { status: 201 });
  } catch (error) {
    console.error("Create order error:", error);
    return NextResponse.json(
      { error: "Unable to submit order." },
      { status: 500 }
    );
  }
}
