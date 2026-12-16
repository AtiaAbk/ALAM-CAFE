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
  RESEND_API_KEY?: string;
  BREVO_API_KEY?: string;
  EMAIL_FROM?: string;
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
    | "RESEND_API_KEY"
    | "BREVO_API_KEY"
    | "EMAIL_FROM"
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
