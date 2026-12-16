import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { sendTestResetEmail } from "@/lib/email";
import { getSettings } from "@/lib/settings";
import { validateEmail } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  try {
    const body = await request.json().catch(() => ({}));
    const rawTarget =
      typeof body?.to === "string" && body.to.trim() ? body.to : admin.email;
    const emailCheck = validateEmail(rawTarget);
    if (!emailCheck.valid) {
      return NextResponse.json({ error: emailCheck.error }, { status: 400 });
    }

    const settings = await getSettings();
    const result = await sendTestResetEmail(emailCheck.value, settings.cafeName);
    if (!result.ok) {
      return NextResponse.json(
        { error: result.error },
        { status: result.notConfigured ? 503 : 502 }
      );
    }

    return NextResponse.json({
      ok: true,
      message: `Test email sent to ${emailCheck.value} via ${result.provider}.`,
    });
  } catch (error) {
    console.error("Admin test email error:", error);
    return NextResponse.json(
      { error: "Failed to send test email." },
      { status: 500 }
    );
  }
}
