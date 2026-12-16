import { getCfEnv, getEnvVar } from "./cf-env";
import { ensureD1Schema } from "./d1-schema";
import { getPrisma } from "./prisma";
import { seedDatabase } from "./seed-data";

const globalForBootstrap = globalThis as unknown as {
  __alamBootstrapPromise?: Promise<void>;
};

export async function ensureBootstrap(): Promise<void> {
  if (!globalForBootstrap.__alamBootstrapPromise) {
    globalForBootstrap.__alamBootstrapPromise = (async () => {
      try {
        const { DB } = getCfEnv();
        if (DB) {
          await ensureD1Schema(DB);

          // Fast check: skip heavy Prisma seeding on cold start if already initialized
          const [cleanupRow, adminRow] = await Promise.all([
            DB.prepare(`SELECT "value" FROM "Setting" WHERE "key" = 'lastCleanupAt' LIMIT 1`).first<{ value: string }>(),
            DB.prepare(`SELECT "id" FROM "User" WHERE "role" = 'ADMIN' LIMIT 1`).first<{ id: string }>(),
          ]);

          const hasAdminCreds = Boolean(getEnvVar("ADMIN_EMAIL") && getEnvVar("ADMIN_PASSWORD"));
          const wantDemoCustomer = getEnvVar("SEED_DEMO_CUSTOMER") === "true";

          if (cleanupRow && (adminRow || !hasAdminCreds) && !wantDemoCustomer) {
            return;
          }
        }

        await seedDatabase(getPrisma(), {
          adminEmail: getEnvVar("ADMIN_EMAIL"),
          adminPassword: getEnvVar("ADMIN_PASSWORD"),
          seedDemoCustomer: getEnvVar("SEED_DEMO_CUSTOMER") === "true",
        });
      } catch (err) {
        globalForBootstrap.__alamBootstrapPromise = undefined;
        console.error("[Bootstrap] Failed to initialize database:", err);
      }
    })();
  }
  return globalForBootstrap.__alamBootstrapPromise;
}
