import { NextRequest, NextResponse } from "next/server";
import { ensureBootstrap } from "@/lib/bootstrap";
import { sendPasswordResetCodeEmail } from "@/lib/email";
import {
  generateSixDigitResetCode,
  hashResetCode,
  RESET_CODE_EXPIRY_MINUTES,
  RESET_CODE_RESEND_COOLDOWN_MS,
} from "@/lib/password-reset";
import { prisma } from "@/lib/prisma";
import { getEmailCredentials, getSettings } from "@/lib/settings";
import { validateEmail } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    await ensureBootstrap();
    const body = await request.json().catch(() => null);

    const emailCheck = validateEmail(typeof body?.email === "string" ? body.email : "");
    if (!emailCheck.valid) {
      return NextResponse.json({ error: emailCheck.error }, { status: 400 });
    }

    const email = emailCheck.value;
    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true, name: true, email: true, role: true },
    });

    if (!user) {
      return NextResponse.json(
        {
          error:
            "No account found with this email address. Please check for typos or register first.",
        },
        { status: 404 }
      );
    }

    const creds = await getEmailCredentials();
    if (!creds) {
      return NextResponse.json(
        {
          error:
            "Password reset emails are not configured yet. Please ask the admin to configure an email API key (Resend or Brevo) in Admin → Settings.",
        },
        { status: 503 }
      );
    }

    const recentCode = await prisma.passwordResetCode.findFirst({
      where: { userId: user.id, usedAt: null },
      orderBy: { createdAt: "desc" },
    });
    if (
      recentCode &&
      Date.now() - recentCode.createdAt.getTime() < RESET_CODE_RESEND_COOLDOWN_MS
    ) {
      const waitSec = Math.max(
        1,
        Math.ceil(
          (RESET_CODE_RESEND_COOLDOWN_MS - (Date.now() - recentCode.createdAt.getTime())) /
            1000
        )
      );
      return NextResponse.json(
        { error: `Please wait ${waitSec}s before requesting another verification code.` },
        { status: 429 }
      );
    }

    const code = generateSixDigitResetCode();
    const codeHash = await hashResetCode(user.id, code);
    const expiresAt = new Date(Date.now() + RESET_CODE_EXPIRY_MINUTES * 60 * 1000);

    await prisma.passwordResetCode.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: new Date() },
    });

    const created = await prisma.passwordResetCode.create({
      data: {
        userId: user.id,
        email: user.email,
        codeHash,
        expiresAt,
      },
    });

    const settings = await getSettings();
    const sendResult = await sendPasswordResetCodeEmail({
      to: user.email,
      name: user.name,
      code,
      cafeName: settings.cafeName,
      role: user.role === "ADMIN" ? "ADMIN" : "CUSTOMER",
    });

    if (!sendResult.ok) {
      await prisma.passwordResetCode.delete({ where: { id: created.id } }).catch(() => {});
      return NextResponse.json(
        { error: sendResult.error },
        { status: sendResult.notConfigured ? 503 : 502 }
      );
    }

    return NextResponse.json({
      ok: true,
      message: `A 6-digit verification code has been sent to ${user.email}. Check your inbox and spam folder.`,
    });
  } catch (error) {
    console.error("Forgot password error:", error);
    const detail = error instanceof Error ? error.message : "";
    return NextResponse.json(
      {
        error: detail
          ? `Unable to send password reset email: ${detail}`
          : "Unable to process password reset request right now.",
      },
      { status: 500 }
    );
  }
}
