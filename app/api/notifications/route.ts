import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/lib/settings";

export const runtime = "nodejs";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const [notifications, settings] = await Promise.all([
    prisma.notification.findMany({
      where: { userId: session.id },
      orderBy: { createdAt: "desc" },
      take: 30,
    }),
    getSettings(),
  ]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  return NextResponse.json({
    notifications,
    unreadCount,
    refreshIntervalSec: settings.refreshIntervalSec,
    notifyBrowser: settings.notifyBrowser,
    notifySound: settings.notifySound,
  });
}

export async function PATCH(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const id = typeof body?.id === "string" ? body.id : null;
  const markAll = body?.markAll === true;

  if (markAll) {
    await prisma.notification.updateMany({
      where: { userId: session.id, isRead: false },
      data: { isRead: true },
    });
  } else if (id) {
    await prisma.notification.updateMany({
      where: { id, userId: session.id },
      data: { isRead: true },
    });
  } else {
    return NextResponse.json({ error: "Provide id or markAll: true" }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const id = typeof body?.id === "string" ? body.id : null;
  const clearRead = body?.clearRead === true;

  if (clearRead) {
    await prisma.notification.deleteMany({
      where: { userId: session.id, isRead: true },
    });
  } else if (id) {
    await prisma.notification.deleteMany({
      where: { id, userId: session.id, isRead: true },
    });
  } else {
    return NextResponse.json({ error: "Provide id or clearRead: true" }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
