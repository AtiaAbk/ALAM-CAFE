import { NextRequest, NextResponse } from "next/server";
import { requireAdmin, setSessionCookie, verifyPassword } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { validateEmail } from "@/lib/validation";

export const runtime = "nodejs";

export async function GET() {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }
  return NextResponse.json(
    { email: admin.email, name: admin.name },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: NextRequest) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  try {
    const body = await request.json();
    const emailCheck = validateEmail(typeof body?.email === "string" ? body.email : "");
    if (!emailCheck.valid) {
      return NextResponse.json({ error: emailCheck.error }, { status: 400 });
    }

    const currentPassword =
      typeof body?.currentPassword === "string" ? body.currentPassword : "";
    if (!currentPassword) {
      return NextResponse.json(
        { error: "Current password is required to change admin email." },
        { status: 400 }
      );
    }

    const dbAdmin = await prisma.user.findUnique({ where: { id: admin.id } });
    if (!dbAdmin) {
      return NextResponse.json({ error: "Admin account not found." }, { status: 404 });
    }

    const valid = await verifyPassword(currentPassword, dbAdmin.passwordHash);
    if (!valid) {
      return NextResponse.json(
        { error: "Current password is incorrect." },
        { status: 400 }
      );
    }

    if (emailCheck.value === dbAdmin.email) {
      return NextResponse.json({ ok: true, email: dbAdmin.email });
    }

    const conflict = await prisma.user.findUnique({
      where: { email: emailCheck.value },
      select: { id: true },
    });
    if (conflict && conflict.id !== dbAdmin.id) {
      return NextResponse.json(
        { error: "Another account already uses this email address." },
        { status: 409 }
      );
    }

    const updated = await prisma.user.update({
      where: { id: admin.id },
      data: { email: emailCheck.value },
      select: { id: true, email: true, name: true },
    });

    await setSessionCookie({
      userId: updated.id,
      role: "ADMIN",
      email: updated.email,
      name: updated.name,
    });

    return NextResponse.json({ ok: true, email: updated.email });
  } catch (error) {
    console.error("Admin email update error:", error);
    return NextResponse.json(
      { error: "Failed to update admin email." },
      { status: 500 }
    );
  }
}
