import { NextRequest, NextResponse } from "next/server";
import { hashPassword } from "@/lib/auth";
import { ensureBootstrap } from "@/lib/bootstrap";
import {
  constantTimeEqual,
  hashResetCode,
  MAX_RESET_ATTEMPTS,
} from "@/lib/password-reset";
import { prisma } from "@/lib/prisma";
import { validateEmail } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    await ensureBootstrap();
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") {
      return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
    }

    const emailCheck = validateEmail(typeof body?.email === "string" ? body.email : "");
    if (!emailCheck.valid) {
      return NextResponse.json({ error: emailCheck.error }, { status: 400 });
    }

    const code = typeof body?.code === "string" ? body.code.trim() : "";
    if (!/^\d{6}$/.test(code)) {
      return NextResponse.json(
        { error: "Please enter the 6-digit verification code sent to your email." },
        { status: 400 }
      );
    }

    const newPassword = typeof body?.newPassword === "string" ? body.newPassword : "";
    const confirmPassword =
      typeof body?.confirmPassword === "string" ? body.confirmPassword : "";

    if (newPassword.length < 6 || newPassword.length > 128) {
      return NextResponse.json(
        { error: "New password must be between 6 and 128 characters." },
        { status: 400 }
      );
    }

    if (newPassword !== confirmPassword) {
      return NextResponse.json(
        { error: "Passwords do not match." },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { email: emailCheck.value },
      select: { id: true },
    });
    if (!user) {
      return NextResponse.json(
        { error: "Invalid or expired verification code." },
        { status: 400 }
      );
    }

    const record = await prisma.passwordResetCode.findFirst({
      where: { userId: user.id, usedAt: null },
      orderBy: { createdAt: "desc" },
    });

    if (!record || record.expiresAt <= new Date() || record.attempts >= MAX_RESET_ATTEMPTS) {
      return NextResponse.json(
        { error: "Verification code is invalid or expired. Please request a new code." },
        { status: 400 }
      );
    }

    const candidateHash = await hashResetCode(user.id, code);
    if (!constantTimeEqual(candidateHash, record.codeHash)) {
      const nextAttempts = record.attempts + 1;
      await prisma.passwordResetCode.update({
        where: { id: record.id },
        data: {
          attempts: nextAttempts,
          ...(nextAttempts >= MAX_RESET_ATTEMPTS ? { usedAt: new Date() } : {}),
        },
      });
      return NextResponse.json(
        {
          error:
            nextAttempts >= MAX_RESET_ATTEMPTS
              ? "Too many incorrect attempts. Please request a new code."
              : "Invalid verification code.",
        },
        { status: 400 }
      );
    }

    const passwordHash = await hashPassword(newPassword);
    await Promise.all([
      prisma.user.update({
        where: { id: user.id },
        data: { passwordHash },
      }),
      prisma.passwordResetCode.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      }),
    ]);

    return NextResponse.json({
      ok: true,
      message: "Password reset successfully. You can now sign in.",
    });
  } catch (error) {
    console.error("Reset password error:", error);
    return NextResponse.json(
      { error: "Unable to reset password right now." },
      { status: 500 }
    );
  }
}
