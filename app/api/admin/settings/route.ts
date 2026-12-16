import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { getSettings, updateSettings } from "@/lib/settings";
import { parseTimeToMinutes } from "@/lib/validation";
import { deleteUploadedFile } from "@/lib/uploads";

export const runtime = "nodejs";

export async function GET() {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }
  const settings = await getSettings();
  return NextResponse.json({ settings });
}

export async function PATCH(request: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  try {
    const body = await request.json();
    const current = await getSettings();
    const updates: Record<string, string> = {};

    if (typeof body.cafeName === "string") {
      const trimmed = body.cafeName.trim();
      if (trimmed.length < 1) {
        return NextResponse.json({ error: "Cafe name cannot be empty." }, { status: 400 });
      }
      updates.cafeName = trimmed;
    }

    if (typeof body.cafeContact === "string") {
      updates.cafeContact = body.cafeContact.trim();
    }

    if (typeof body.pickupHoursStart === "string") {
      if (parseTimeToMinutes(body.pickupHoursStart) === null) {
        return NextResponse.json(
          { error: "Pickup start time must be in HH:MM format." },
          { status: 400 }
        );
      }
      updates.pickupHoursStart = body.pickupHoursStart.trim();
    }

    if (typeof body.pickupHoursEnd === "string") {
      if (parseTimeToMinutes(body.pickupHoursEnd) === null) {
        return NextResponse.json(
          { error: "Pickup end time must be in HH:MM format." },
          { status: 400 }
        );
      }
      updates.pickupHoursEnd = body.pickupHoursEnd.trim();
    }

    if (typeof body.cafeOpen === "boolean") {
      updates.cafeOpen = body.cafeOpen ? "true" : "false";
    }

    if (typeof body.paymentQrPath === "string" || body.paymentQrPath === null) {
      const nextQr = typeof body.paymentQrPath === "string" ? body.paymentQrPath.trim() : "";
      if (current.paymentQrPath && current.paymentQrPath !== nextQr) {
        await deleteUploadedFile(current.paymentQrPath);
      }
      updates.paymentQrPath = nextQr;
    }

    if (typeof body.paymentInstructions === "string") {
      updates.paymentInstructions = body.paymentInstructions.trim();
    }

    if (body.refreshIntervalSec !== undefined) {
      const val = Number(body.refreshIntervalSec);
      if (!Number.isInteger(val) || val < 3 || val > 120) {
        return NextResponse.json(
          { error: "Refresh interval must be an integer between 3 and 120 seconds." },
          { status: 400 }
        );
      }
      updates.refreshIntervalSec = String(val);
    }

    if (body.dataRetentionDays !== undefined) {
      const val = Number(body.dataRetentionDays);
      if (!Number.isInteger(val) || val < 1 || val > 30) {
        return NextResponse.json(
          { error: "Data retention days must be an integer between 1 and 30." },
          { status: 400 }
        );
      }
      updates.dataRetentionDays = String(val);
    }

    if (typeof body.notifyBrowser === "boolean") {
      updates.notifyBrowser = body.notifyBrowser ? "true" : "false";
    }

    if (typeof body.notifySound === "boolean") {
      updates.notifySound = body.notifySound ? "true" : "false";
    }

    if (typeof body.emailProvider === "string") {
      const p = body.emailProvider.trim().toLowerCase();
      if (p === "auto" || p === "resend" || p === "brevo") {
        updates.emailProvider = p;
      }
    }

    if (typeof body.emailFrom === "string") {
      updates.emailFrom = body.emailFrom.trim();
    }

    if (typeof body.emailApiKey === "string" && body.emailApiKey.trim().length > 0) {
      updates.emailApiKey = body.emailApiKey.trim();
    } else if (body.clearEmailApiKey === true) {
      updates.emailApiKey = "";
    }

    const settings = await updateSettings(updates);
    return NextResponse.json({ settings });
  } catch (error) {
    console.error("Update settings error:", error);
    return NextResponse.json({ error: "Failed to update settings." }, { status: 500 });
  }
}
