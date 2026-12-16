import { NextRequest, NextResponse } from "next/server";
import { isAdminSetupRequired } from "@/lib/admin-setup";
import { hashPassword, setSessionCookie } from "@/lib/auth";
import { ensureBootstrap } from "@/lib/bootstrap";
import { getCfEnv } from "@/lib/cf-env";
import { prisma } from "@/lib/prisma";
import { validateEmail, validateFullName } from "@/lib/validation";

export const runtime = "nodejs";

export async function GET() {
  try {
    const needsSetup = await isAdminSetupRequired();
    return NextResponse.json(
      { needsSetup },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    console.error("Setup status check error:", error);
    return NextResponse.json(
      { error: "Unable to check setup status." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    await ensureBootstrap();
    const body = await request.json();

    const rawName =
      typeof body?.name === "string" && body.name.trim().length > 0
        ? body.name
        : "Cafe Admin";
    const nameCheck = validateFullName(rawName);
    if (!nameCheck.valid) {
      return NextResponse.json({ error: nameCheck.error }, { status: 400 });
    }

    const emailCheck = validateEmail(
      typeof body?.email === "string" ? body.email : ""
    );
    if (!emailCheck.valid) {
      return NextResponse.json({ error: emailCheck.error }, { status: 400 });
    }

    const password = typeof body?.password === "string" ? body.password : "";
    if (password.length < 8 || password.length > 128) {
      return NextResponse.json(
        { error: "Admin password must be between 8 and 128 characters." },
        { status: 400 }
      );
    }

    if (
      body?.confirmPassword !== undefined &&
      body.confirmPassword !== password
    ) {
      return NextResponse.json(
        { error: "Passwords do not match." },
        { status: 400 }
      );
    }

    const existingAdmin = await prisma.user.findFirst({
      where: { role: "ADMIN" },
      select: { id: true },
    });
    if (existingAdmin) {
      return NextResponse.json(
        { error: "Admin account has already been configured. Please sign in." },
        { status: 409 }
      );
    }

    const existingEmail = await prisma.user.findUnique({
      where: { email: emailCheck.value },
      select: { id: true },
    });
    if (existingEmail) {
      return NextResponse.json(
        { error: "An account with this email already exists." },
        { status: 409 }
      );
    }

    const passwordHash = await hashPassword(password);
    const db = getCfEnv().DB;

    let createdUser: { id: string; name: string; email: string };
    if (db) {
      const id = crypto.randomUUID();
      const createdAt = new Date().toISOString();
      // Atomic single-admin guard prevents race conditions on a fresh database.
      const insertRes = await db
        .prepare(
          'INSERT INTO "User" ("id", "name", "email", "phone", "role", "passwordHash", "isFavorite", "isBlacklisted", "createdAt") SELECT ?, ?, ?, NULL, \'ADMIN\', ?, 0, 0, ? WHERE NOT EXISTS (SELECT 1 FROM "User" WHERE "role" = \'ADMIN\') AND NOT EXISTS (SELECT 1 FROM "User" WHERE "email" = ?)'
        )
        .bind(
          id,
          nameCheck.value,
          emailCheck.value,
          passwordHash,
          createdAt,
          emailCheck.value
        )
        .run();

      if ((insertRes.meta?.changes ?? 0) !== 1) {
        return NextResponse.json(
          { error: "Admin account has already been configured or email is in use." },
          { status: 409 }
        );
      }

      createdUser = {
        id,
        name: nameCheck.value,
        email: emailCheck.value,
      };
    } else {
      const user = await prisma.user.create({
        data: {
          name: nameCheck.value,
          email: emailCheck.value,
          role: "ADMIN",
          passwordHash,
        },
        select: { id: true, name: true, email: true },
      });
      createdUser = user;
    }

    await setSessionCookie({
      userId: createdUser.id,
      role: "ADMIN",
      email: createdUser.email,
      name: createdUser.name,
    });

    return NextResponse.json(
      {
        user: {
          id: createdUser.id,
          name: createdUser.name,
          email: createdUser.email,
          role: "ADMIN",
        },
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Admin setup error:", error);
    return NextResponse.json(
      { error: "Unable to complete initial admin setup right now." },
      { status: 500 }
    );
  }
}
