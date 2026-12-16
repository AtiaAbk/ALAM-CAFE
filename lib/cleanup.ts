import { ACTIVE_ORDER_STATUSES, TERMINAL_ORDER_STATUSES } from "./constants";
import { getPrisma } from "./prisma";
import { getSettings, updateSettings } from "./settings";
import { deleteUploadedFile } from "./uploads";

export interface CleanupResult {
  skipped: boolean;
  reason?: string;
  cutoffDate?: string;
  deletedOrders: number;
  deletedItems: number;
  deletedEvents: number;
  deletedRatings: number;
  deletedNotifications: number;
  deletedFiles: number;
  lastCleanupAt?: string;
  nextCleanupAt?: string;
}

const globalForCleanup = globalThis as unknown as {
  __alamCleanupRunning?: boolean;
};

export async function runStorageCleanup(options?: {
  force?: boolean;
}): Promise<CleanupResult> {
  const force = Boolean(options?.force);

  if (globalForCleanup.__alamCleanupRunning) {
    return {
      skipped: true,
      reason: "Cleanup is already running.",
      deletedOrders: 0,
      deletedItems: 0,
      deletedEvents: 0,
      deletedRatings: 0,
      deletedNotifications: 0,
      deletedFiles: 0,
    };
  }

  globalForCleanup.__alamCleanupRunning = true;

  try {
    const prisma = getPrisma();
    const settings = await getSettings();
    const retentionMs = settings.dataRetentionDays * 24 * 60 * 60 * 1000;
    const now = new Date();
    const lastCleanupMs = new Date(settings.lastCleanupAt).getTime();

    if (
      !force &&
      Number.isFinite(lastCleanupMs) &&
      now.getTime() - lastCleanupMs < retentionMs
    ) {
      return {
        skipped: true,
        reason: "Cleanup interval has not elapsed yet.",
        deletedOrders: 0,
        deletedItems: 0,
        deletedEvents: 0,
        deletedRatings: 0,
        deletedNotifications: 0,
        deletedFiles: 0,
        lastCleanupAt: settings.lastCleanupAt,
        nextCleanupAt: settings.nextCleanupAt,
      };
    }

    const cutoffDate = new Date(now.getTime() - retentionMs);
    console.log("[StorageCleanup] Starting cleanup", {
      force,
      dataRetentionDays: settings.dataRetentionDays,
      cutoffDate: cutoffDate.toISOString(),
    });

    const ordersToDelete = await prisma.order.findMany({
      where: {
        status: { in: TERMINAL_ORDER_STATUSES },
        createdAt: { lt: cutoffDate },
      },
      select: {
        id: true,
        paymentScreenshotPath: true,
      },
    });

    const orderIds = ordersToDelete.map((o) => o.id);
    const activeOrders = await prisma.order.findMany({
      where: { status: { in: ACTIVE_ORDER_STATUSES } },
      select: { id: true },
    });
    const activeOrderIds = activeOrders.map((o) => o.id);

    let deletedItems = 0;
    let deletedEvents = 0;
    let deletedRatings = 0;
    let deletedOrders = 0;

    if (orderIds.length > 0) {
      const itemsRes = await prisma.orderItem.deleteMany({
        where: { orderId: { in: orderIds } },
      });
      const eventsRes = await prisma.orderEvent.deleteMany({
        where: { orderId: { in: orderIds } },
      });
      const ratingsRes = await prisma.rating.deleteMany({
        where: { orderId: { in: orderIds } },
      });
      const ordersRes = await prisma.order.deleteMany({
        where: { id: { in: orderIds } },
      });
      deletedItems = itemsRes.count;
      deletedEvents = eventsRes.count;
      deletedRatings = ratingsRes.count;
      deletedOrders = ordersRes.count;
    }

    const notifRes = await prisma.notification.deleteMany({
      where: {
        OR: [
          ...(orderIds.length > 0 ? [{ orderId: { in: orderIds } }] : []),
          {
            AND: [
              { createdAt: { lt: cutoffDate } },
              activeOrderIds.length > 0
                ? {
                    OR: [
                      { orderId: null },
                      { orderId: { notIn: activeOrderIds } },
                    ],
                  }
                : {},
            ],
          },
        ],
      },
    });

    const txResult = {
      deletedItems,
      deletedEvents,
      deletedRatings,
      deletedOrders,
      deletedNotifications: notifRes.count,
    };

    let deletedFiles = 0;
    for (const order of ordersToDelete) {
      if (order.paymentScreenshotPath) {
        const removed = await deleteUploadedFile(order.paymentScreenshotPath);
        if (removed) deletedFiles += 1;
      }
    }

    const updated = await updateSettings({
      lastCleanupAt: String(now.getTime()),
    });

    console.log("[StorageCleanup] Completed cleanup", {
      ...txResult,
      deletedFiles,
      lastCleanupAt: updated.lastCleanupAt,
      nextCleanupAt: updated.nextCleanupAt,
    });

    return {
      skipped: false,
      cutoffDate: cutoffDate.toISOString(),
      ...txResult,
      deletedFiles,
      lastCleanupAt: updated.lastCleanupAt,
      nextCleanupAt: updated.nextCleanupAt,
    };
  } finally {
    globalForCleanup.__alamCleanupRunning = false;
  }
}
