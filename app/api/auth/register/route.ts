import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { hashPassword, setSessionCookie } from "@/lib/auth";
import { isAdminSetupRequired } from "@/lib/admin-setup";
import { validateEmail, validateFullName } from "@/lib/validation";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    if (await isAdminSetupRequired()) {
      return NextResponse.json(
        { error: "Initial admin setup must be completed before creating customer accounts." },
        { status: 403 }
      );
    }

    const body = await request.json();

    const nameCheck = validateFullName(typeof body?.name === "string" ? body.name : "");
    if (!nameCheck.valid) {
      return NextResponse.json({ error: nameCheck.error }, { status: 400 });
    }

    const emailCheck = validateEmail(typeof body?.email === "string" ? body.email : "");
    if (!emailCheck.valid) {
      return NextResponse.json({ error: emailCheck.error }, { status: 400 });
    }

    const email = emailCheck.value;
    const phone = typeof body?.phone === "string" ? body.phone.trim() : "";
    const password = typeof body?.password === "string" ? body.password : "";

    if (password.length < 6) {
      return NextResponse.json(
        { error: "Password must be at least 6 characters." },
        { status: 400 }
      );
    }

    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 }
      );
    }

    const passwordHash = await hashPassword(password);
    const user = await prisma.user.create({
      data: {
        name: nameCheck.value,
        email,
        phone: phone || null,
        role: "CUSTOMER",
        passwordHash,
      },
    });

    await setSessionCookie({
      userId: user.id,
      role: "CUSTOMER",
      email: user.email,
      name: user.name,
    });

    return NextResponse.json(
      {
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          phone: user.phone,
          role: "CUSTOMER",
          alamId: user.alamId,
          isFavorite: user.isFavorite,
          isBlacklisted: user.isBlacklisted,
          blacklistReason: user.blacklistReason,
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Registration error:", error);
    return NextResponse.json(
      { error: "Unable to create account right now." },
      { status: 500 }
    );
  }
}
