import { PrismaClient } from "./generated/prisma/client";
import { PrismaD1 } from "@prisma/adapter-d1";
import { getCfEnv } from "./cf-env";

const clientCache = new WeakMap<object, PrismaClient>();

export function getPrisma(): PrismaClient {
  const db = getCfEnv().DB;
  if (!db) {
    throw new Error(
      "Cloudflare D1 binding `DB` is not configured. Check cloudflare.config.ts."
    );
  }
  const existing = clientCache.get(db);
  if (existing) {
    return existing;
  }
  const adapter = new PrismaD1(db);
  const client = new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });
  clientCache.set(db, client);
  return client;
}

export const prisma: PrismaClient = new Proxy({} as PrismaClient, {
  get(_target, prop) {
    const client = getPrisma();
    const value = Reflect.get(client, prop, client);
    return typeof value === "function" ? value.bind(client) : value;
  },
});
