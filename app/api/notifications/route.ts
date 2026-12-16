import { NextRequest, NextResponse } from "next/server";
import { getSession } from "@/lib/auth";
import { getCfEnv } from "@/lib/cf-env";
import { prisma } from "@/lib/prisma";
import { getSettings } from "@/lib/settings";

export const runtime = "nodejs";

export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const db = getCfEnv().DB;
  if (db) {
    const [notifRes, settings] = await Promise.all([
      db
        .prepare(
          'SELECT "id", "orderId", "type", "message", "isRead", "createdAt" FROM "Notification" WHERE "userId" = ? ORDER BY "createdAt" DESC LIMIT 30'
        )
        .bind(session.id)
        .all<{
          id: string;
          orderId: string | null;
          type: string;
          message: string;
          isRead: number | boolean;
          createdAt: string | number;
        }>(),
      getSettings(),
    ]);

    const notifications = (notifRes.results ?? []).map((n) => ({
      id: n.id,
      orderId: n.orderId ?? null,
      type: n.type,
      message: n.message,
      isRead: Boolean(n.isRead),
      createdAt:
        typeof n.createdAt === "number"
          ? new Date(n.createdAt).toISOString()
          : n.createdAt,
    }));
    const unreadCount = notifications.filter((n) => !n.isRead).length;

    return NextResponse.json(
      {
        notifications,
        unreadCount,
        refreshIntervalSec: settings.refreshIntervalSec,
        notifyBrowser: settings.notifyBrowser,
        notifySound: settings.notifySound,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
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

  return NextResponse.json(
    {
      notifications,
      unreadCount,
      refreshIntervalSec: settings.refreshIntervalSec,
      notifyBrowser: settings.notifyBrowser,
      notifySound: settings.notifySound,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function PATCH(request: NextRequest) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  const body = await request.json().catch(() => ({}));
  const id = typeof body?.id === "string" ? body.id : null;
  const markAll = body?.markAll === true;

  if (!markAll && !id) {
    return NextResponse.json({ error: "Provide id or markAll: true" }, { status: 400 });
  }

  const db = getCfEnv().DB;
  if (db) {
    if (markAll) {
      await db
        .prepare('UPDATE "Notification" SET "isRead" = 1 WHERE "userId" = ? AND "isRead" = 0')
        .bind(session.id)
        .run();
    } else if (id) {
      await db
        .prepare('UPDATE "Notification" SET "isRead" = 1 WHERE "id" = ? AND "userId" = ?')
        .bind(id, session.id)
        .run();
    }
    return NextResponse.json({ ok: true });
  }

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

  if (!clearRead && !id) {
    return NextResponse.json({ error: "Provide id or clearRead: true" }, { status: 400 });
  }

  const db = getCfEnv().DB;
  if (db) {
    if (clearRead) {
      await db
        .prepare('DELETE FROM "Notification" WHERE "userId" = ? AND "isRead" = 1')
        .bind(session.id)
        .run();
    } else if (id) {
      await db
        .prepare('DELETE FROM "Notification" WHERE "id" = ? AND "userId" = ? AND "isRead" = 1')
        .bind(id, session.id)
        .run();
    }
    return NextResponse.json({ ok: true });
  }

  if (clearRead) {
    await prisma.notification.deleteMany({
      where: { userId: session.id, isRead: true },
    });
  } else if (id) {
    await prisma.notification.deleteMany({
      where: { id, userId: session.id, isRead: true },
    });
  }

  return NextResponse.json({ ok: true });
}
