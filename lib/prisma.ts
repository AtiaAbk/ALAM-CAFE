import { PrismaClient } from "./generated/prisma/client";
import { PrismaD1 } from "@prisma/adapter-d1";
import { getCfEnv } from "./cf-env";

export function getPrisma(): PrismaClient {
  const db = getCfEnv().DB;
  if (!db) {
    throw new Error(
      "Cloudflare D1 binding `DB` is not configured. Check cloudflare.config.ts."
    );
  }
  const adapter = new PrismaD1(db);
  return new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });
}

export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getPrisma();
    const value = Reflect.get(client, prop, client);
    return typeof value === "function" ? value.bind(client) : value;
  },
});
