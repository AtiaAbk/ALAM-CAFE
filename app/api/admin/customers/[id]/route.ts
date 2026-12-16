import { NextRequest, NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { validateAlamId } from "@/lib/validation";

export const runtime = "nodejs";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const admin = await requireAdmin();
  if (!admin) {
    return NextResponse.json({ error: "Admin access required." }, { status: 403 });
  }

  try {
    const { id } = await context.params;
    const target = await prisma.user.findUnique({ where: { id } });
    if (!target || target.role !== "CUSTOMER") {
      return NextResponse.json({ error: "Customer not found." }, { status: 404 });
    }

    const body = await request.json();
    const data: {
      alamId?: string | null;
      isFavorite?: boolean;
      isBlacklisted?: boolean;
      blacklistReason?: string | null;
    } = {};

    if (body?.alamId !== undefined) {
      if (body.alamId === null || body.alamId === "") {
        data.alamId = null;
      } else if (typeof body.alamId === "string") {
        const check = validateAlamId(body.alamId);
        if (!check.valid) {
          return NextResponse.json({ error: check.error }, { status: 400 });
        }
        data.alamId = check.value;
      }
    }

    if (typeof body?.isFavorite === "boolean") {
      data.isFavorite = body.isFavorite;
    }

    if (typeof body?.isBlacklisted === "boolean") {
      if (body.isBlacklisted) {
        const reason =
          typeof body?.blacklistReason === "string"
            ? body.blacklistReason.trim()
            : "";
        if (!reason) {
          return NextResponse.json(
            { error: "A blacklist reason is required." },
            { status: 400 }
          );
        }
        data.isBlacklisted = true;
        data.blacklistReason = reason;
      } else {
        data.isBlacklisted = false;
        data.blacklistReason = null;
      }
    }

    const updated = await prisma.user.update({
      where: { id },
      data,
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        alamId: true,
        isFavorite: true,
        isBlacklisted: true,
        blacklistReason: true,
      },
    });

    return NextResponse.json({ customer: updated });
  } catch (error) {
    console.error("Update customer error:", error);
    return NextResponse.json(
      { error: "Failed to update customer." },
      { status: 500 }
    );
  }
}
