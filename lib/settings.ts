import { getCfEnv, getEnvVar } from "./cf-env";
import { DEFAULT_SETTINGS } from "./constants";
import { prisma } from "./prisma";

export type EmailProviderOption = "auto" | "resend" | "brevo";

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
  emailProvider: EmailProviderOption;
  emailFrom: string;
  emailConfigured: boolean;
  emailSource: "env" | "settings" | "none";
}

export interface EmailCredentials {
  provider: "resend" | "brevo";
  apiKey: string;
  from: string;
}

const SETTINGS_CACHE_TTL_MS = 15_000;

const globalForSettings = globalThis as unknown as {
  __alamSettingsCache?: {
    rows: Map<string, string>;
    expiresAt: number;
  };
};

export function invalidateSettingsCache(): void {
  globalForSettings.__alamSettingsCache = undefined;
}

async function readSettingRows(): Promise<Map<string, string>> {
  const now = Date.now();
  const cached = globalForSettings.__alamSettingsCache;
  if (cached && cached.expiresAt > now) {
    return cached.rows;
  }

  const db = getCfEnv().DB;
  let rows: { key: string; value: string }[];

  if (db) {
    const res = await db
      .prepare('SELECT "key", "value" FROM "Setting"')
      .all<{ key: string; value: string }>();
    rows = res.results ?? [];
  } else {
    rows = await prisma.setting.findMany();
  }

  const map = new Map(rows.map((r) => [r.key, r.value]));
  const missingEntries: [string, string][] = Object.entries(DEFAULT_SETTINGS).filter(
    ([key]) => !map.has(key)
  );
  if (!map.has("lastCleanupAt")) {
    missingEntries.push(["lastCleanupAt", String(now)]);
  }

  if (missingEntries.length > 0) {
    if (db) {
      await db.batch(
        missingEntries.map(([key, value]) =>
          db
            .prepare('INSERT OR IGNORE INTO "Setting" ("key", "value") VALUES (?, ?)')
            .bind(key, value)
        )
      );
    } else {
      await Promise.all(
        missingEntries.map(([key, value]) =>
          prisma.setting.upsert({
            where: { key },
            update: {},
            create: { key, value },
          })
        )
      );
    }
    for (const [k, v] of missingEntries) {
      map.set(k, v);
    }
  }

  globalForSettings.__alamSettingsCache = {
    rows: map,
    expiresAt: now + SETTINGS_CACHE_TTL_MS,
  };

  return map;
}

export async function ensureDefaultSettings(): Promise<void> {
  await readSettingRows();
}

export async function getEmailCredentials(): Promise<EmailCredentials | null> {
  const envResend = getEnvVar("RESEND_API_KEY")?.trim() || "";
  const envBrevo = getEnvVar("BREVO_API_KEY")?.trim() || "";
  const envFrom = getEnvVar("EMAIL_FROM")?.trim() || "";

  const map = await readSettingRows();
  const settingKey = map.get("emailApiKey")?.trim() || "";
  const settingFrom = map.get("emailFrom")?.trim() || "";
  const rawProvider = map.get("emailProvider")?.trim().toLowerCase() || "auto";

  const apiKey = envBrevo || envResend || settingKey;
  if (!apiKey) return null;

  let provider: "resend" | "brevo";
  if (envBrevo && !envResend) {
    provider = "brevo";
  } else if (envResend && !envBrevo) {
    provider = "resend";
  } else if (rawProvider === "brevo" || rawProvider === "resend") {
    provider = rawProvider;
  } else if (apiKey.startsWith("xkeysib-")) {
    provider = "brevo";
  } else {
    provider = "resend";
  }

  const from =
    envFrom ||
    settingFrom ||
    (provider === "resend" ? "Institute Cafe <onboarding@resend.dev>" : "");

  return { provider, apiKey, from };
}

export async function getSettings(): Promise<CafeSettings> {
  const map = await readSettingRows();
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

  const envHasKey = Boolean(
    getEnvVar("RESEND_API_KEY")?.trim() || getEnvVar("BREVO_API_KEY")?.trim()
  );
  const settingsHasKey = Boolean(map.get("emailApiKey")?.trim());
  const rawProvider = (map.get("emailProvider") || "auto").toLowerCase();
  const emailProvider: EmailProviderOption =
    rawProvider === "resend" || rawProvider === "brevo" ? rawProvider : "auto";
  const emailFrom =
    getEnvVar("EMAIL_FROM")?.trim() ||
    map.get("emailFrom")?.trim() ||
    "";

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
    emailProvider,
    emailFrom,
    emailConfigured: envHasKey || settingsHasKey,
    emailSource: envHasKey ? "env" : settingsHasKey ? "settings" : "none",
  };
}

export async function updateSettings(
  updates: Partial<Record<string, string>>
): Promise<CafeSettings> {
  const entries = Object.entries(updates).filter(
    ([, val]) => typeof val === "string"
  ) as [string, string][];

  if (entries.length > 0) {
    const db = getCfEnv().DB;
    if (db) {
      await db.batch(
        entries.map(([key, value]) =>
          db
            .prepare('INSERT OR REPLACE INTO "Setting" ("key", "value") VALUES (?, ?)')
            .bind(key, value)
        )
      );
    } else {
      await Promise.all(
        entries.map(([key, value]) =>
          prisma.setting.upsert({
            where: { key },
            update: { value },
            create: { key, value },
          })
        )
      );
    }
  }

  invalidateSettingsCache();
  return getSettings();
}
