import { NextRequest, NextResponse } from "next/server";
import { hashPassword, requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { validateEmail, validateFullName } from "@/lib/validation";

export const runtime = "nodejs";

export async function GET() {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  try {
    const admins = await prisma.user.findMany({
      where: { role: "ADMIN" },
      select: {
        id: true,
        name: true,
        email: true,
        createdAt: true,
      },
      orderBy: { createdAt: "asc" },
    });

    return NextResponse.json(
      { admins, currentAdminId: admin.id },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("List admins error:", error);
    return NextResponse.json(
      { error: "Unable to load admin accounts." },
      { status: 500 }
    );
  }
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

    const password = typeof body?.password === "string" ? body.password : "";
    if (password.length < 6 || password.length > 128) {
      return NextResponse.json(
        { error: "Password must be between 6 and 128 characters." },
        { status: 400 }
      );
    }

    const rawName =
      typeof body?.name === "string" && body.name.trim().length > 0
        ? body.name
        : "Cafe Admin";
    const nameCheck = validateFullName(rawName);
    if (!nameCheck.valid) {
      return NextResponse.json({ error: nameCheck.error }, { status: 400 });
    }

    const existing = await prisma.user.findUnique({
      where: { email: emailCheck.value },
      select: { id: true },
    });
    if (existing) {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 }
      );
    }

    const passwordHash = await hashPassword(password);
    const created = await prisma.user.create({
      data: {
        name: nameCheck.value,
        email: emailCheck.value,
        role: "ADMIN",
        passwordHash,
      },
      select: {
        id: true,
        name: true,
        email: true,
        createdAt: true,
      },
    });

    return NextResponse.json({ admin: created }, { status: 201 });
  } catch (error) {
    console.error("Create admin error:", error);
    return NextResponse.json(
      { error: "Failed to add admin account." },
      { status: 500 }
    );
  }
}
