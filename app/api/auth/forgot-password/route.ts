import { NextRequest, NextResponse } from "next/server";
import { ensureBootstrap } from "@/lib/bootstrap";
import { getEnvVar } from "@/lib/cf-env";
import { sendPasswordResetCodeEmail } from "@/lib/email";
import {
  generateSixDigitResetCode,
  hashResetCode,
  RESET_CODE_EXPIRY_MINUTES,
  RESET_CODE_RESEND_COOLDOWN_MS,
} from "@/lib/password-reset";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/lib/settings";
import { validateEmail } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    await ensureBootstrap();
    const body = await request.json();

    const emailCheck = validateEmail(typeof body?.email === "string" ? body.email : "");
    if (!emailCheck.valid) {
      return NextResponse.json({ error: emailCheck.error }, { status: 400 });
    }

    if (!getEnvVar("RESEND_API_KEY")?.trim()) {
      return NextResponse.json(
        {
          error:
            "Password reset emails are not configured yet. Please ask the administrator to set RESEND_API_KEY (and EMAIL_FROM) in Cloudflare Secrets.",
        },
        { status: 503 }
      );
    }

    const email = emailCheck.value;
    const user = await prisma.user.findUnique({
      where: { email },
      select: { id: true, name: true, email: true, role: true },
    });

    if (!user) {
      return NextResponse.json({
        ok: true,
        message: "If an account exists for that email, a 6-digit reset code has been sent.",
      });
    }

    const recentCode = await prisma.passwordResetCode.findFirst({
      where: { userId: user.id, usedAt: null },
      orderBy: { createdAt: "desc" },
    });
    if (
      recentCode &&
      Date.now() - recentCode.createdAt.getTime() < RESET_CODE_RESEND_COOLDOWN_MS
    ) {
      return NextResponse.json(
        { error: "Please wait 1 minute before requesting another verification code." },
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
      message: "If an account exists for that email, a 6-digit reset code has been sent.",
    });
  } catch (error) {
    console.error("Forgot password error:", error);
    return NextResponse.json(
      { error: "Unable to process password reset request right now." },
      { status: 500 }
    );
  }
}
