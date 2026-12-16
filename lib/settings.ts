import { prisma } from "./prisma";
import { DEFAULT_SETTINGS } from "./constants";

export interface CafeSettings {
  cafeName: string;
  cafeContact: string;
  pickupHoursStart: string;
  pickupHoursEnd: string;
  cafeOpen: boolean;
  paymentQrPath: string;
  paymentInstructions: string;
  refreshIntervalSec: number;
  dataRetentionDays: number;
  lastCleanupAt: string;
  nextCleanupAt: string;
  notifyBrowser: boolean;
  notifySound: boolean;
}

export async function ensureDefaultSettings(): Promise<void> {
  const existing = await prisma.setting.findMany();
  await insertMissingDefaultSettings(existing);
}

async function insertMissingDefaultSettings(
  existing: { key: string; value: string }[]
): Promise<{ key: string; value: string }[]> {
  const existingKeys = new Set(existing.map((s) => s.key));

  const missingEntries: [string, string][] = Object.entries(DEFAULT_SETTINGS).filter(
    ([key]) => !existingKeys.has(key)
  );
  if (!existingKeys.has("lastCleanupAt")) {
    missingEntries.push(["lastCleanupAt", String(Date.now())]);
  }

  if (missingEntries.length > 0) {
    await Promise.all(
      missingEntries.map(([key, value]) =>
        prisma.setting.upsert({
          where: { key },
          update: {},
          create: { key, value },
        })
      )
    );
    return [
      ...existing,
      ...missingEntries.map(([key, value]) => ({ key, value })),
    ];
  }

  return existing;
}

export async function getSettings(): Promise<CafeSettings> {
  const initialRows = await prisma.setting.findMany();
  const rows = await insertMissingDefaultSettings(initialRows);
  const map = new Map(rows.map((r) => [r.key, r.value]));

  const get = (key: string) => map.get(key) ?? DEFAULT_SETTINGS[key] ?? "";

  const refreshRaw = Number.parseInt(get("refreshIntervalSec"), 10);
  const refreshIntervalSec = Number.isFinite(refreshRaw)
    ? Math.max(3, Math.min(120, refreshRaw))
    : 10;

  const retentionRaw = Number.parseInt(get("dataRetentionDays"), 10);
  const dataRetentionDays = Number.isFinite(retentionRaw)
    ? Math.max(1, Math.min(30, retentionRaw))
    : 7;

  const lastCleanupRaw = get("lastCleanupAt");
  const lastCleanupDate = /^\d+$/.test(lastCleanupRaw)
    ? new Date(Number(lastCleanupRaw))
    : new Date(lastCleanupRaw);
  const validLastCleanup =
    !lastCleanupRaw || Number.isNaN(lastCleanupDate.getTime())
      ? new Date()
      : lastCleanupDate;
  const nextCleanupDate = new Date(
    validLastCleanup.getTime() + dataRetentionDays * 24 * 60 * 60 * 1000
  );

  return {
    cafeName: get("cafeName"),
    cafeContact: get("cafeContact"),
    pickupHoursStart: get("pickupHoursStart"),
    pickupHoursEnd: get("pickupHoursEnd"),
    cafeOpen: get("cafeOpen") !== "false",
    paymentQrPath: get("paymentQrPath"),
    paymentInstructions: get("paymentInstructions"),
    refreshIntervalSec,
    dataRetentionDays,
    lastCleanupAt: validLastCleanup.toISOString(),
    nextCleanupAt: nextCleanupDate.toISOString(),
    notifyBrowser: get("notifyBrowser") !== "false",
    notifySound: get("notifySound") !== "false",
  };
}

export async function updateSettings(
  updates: Partial<Record<string, string>>
): Promise<CafeSettings> {
  const entries = Object.entries(updates).filter(
    ([, val]) => typeof val === "string"
  ) as [string, string][];

  await Promise.all(
    entries.map(([key, value]) =>
      prisma.setting.upsert({
        where: { key },
        update: { value },
        create: { key, value },
      })
    )
  );

  return getSettings();
}
