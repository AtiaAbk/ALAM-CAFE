import { env } from "cloudflare:workers";

export interface AppBindings {
  DB?: D1Database;
  UPLOADS_KV?: KVNamespace;
  ASSETS?: Fetcher;
  AUTH_SECRET?: string;
  ADMIN_EMAIL?: string;
  ADMIN_PASSWORD?: string;
  SEED_DEMO_CUSTOMER?: string;
  COOKIE_SECURE?: string;
}

export function getCfEnv(): AppBindings {
  return (env ?? {}) as AppBindings;
}

export function getEnvVar(
  name:
    | "AUTH_SECRET"
    | "ADMIN_EMAIL"
    | "ADMIN_PASSWORD"
    | "SEED_DEMO_CUSTOMER"
    | "COOKIE_SECURE"
): string | undefined {
  const cfVal = getCfEnv()[name];
  if (typeof cfVal === "string" && cfVal.length > 0) {
    return cfVal;
  }
  const procVal = typeof process !== "undefined" ? process.env?.[name] : undefined;
  if (typeof procVal === "string" && procVal.length > 0) {
    return procVal;
  }
  return undefined;
}
