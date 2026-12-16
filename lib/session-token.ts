import { SignJWT, jwtVerify } from "jose";
import { getCfEnv, getEnvVar } from "./cf-env";

export const SESSION_COOKIE_NAME = "alam_cafe_session";
const SESSION_DURATION_SECONDS = 60 * 60 * 24 * 7; // 7 days

export interface SessionTokenPayload {
  userId: string;
  role: "CUSTOMER" | "ADMIN";
  email: string;
  name: string;
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

const globalForSecret = globalThis as unknown as {
  __alamCachedSecretKey?: Uint8Array;
};

/**
 * Resolves the HMAC key for session cookies without falling back to a hardcoded
 * production secret. When AUTH_SECRET is omitted, a 256-bit random key is
 * persisted once in the private Cloudflare D1 database and cached per isolate.
 */
async function getSecretKey(): Promise<Uint8Array> {
  const envSecret = getEnvVar("AUTH_SECRET");
  if (envSecret) {
    return new TextEncoder().encode(envSecret);
  }

  if (globalForSecret.__alamCachedSecretKey) {
    return globalForSecret.__alamCachedSecretKey;
  }

  const db = getCfEnv().DB;
  if (db) {
    try {
      const existing = await db
        .prepare('SELECT "secret" FROM "_AppSecret" WHERE "id" = 1')
        .first<{ secret: string }>();
      if (existing?.secret && existing.secret.length >= 32) {
        const keyBytes = new TextEncoder().encode(existing.secret);
        globalForSecret.__alamCachedSecretKey = keyBytes;
        return keyBytes;
      }
    } catch {
      // "_AppSecret" may not exist yet on first cold request before ensureD1Schema().
    }

    const randomBytes = new Uint8Array(32);
    crypto.getRandomValues(randomBytes);
    const generated = bytesToHex(randomBytes);

    const results = await db.batch<{ secret: string }>([
      db.prepare(
        'CREATE TABLE IF NOT EXISTS "_AppSecret" ("id" INTEGER NOT NULL PRIMARY KEY, "secret" TEXT NOT NULL)'
      ),
      db
        .prepare('INSERT OR IGNORE INTO "_AppSecret" ("id", "secret") VALUES (1, ?)')
        .bind(generated),
      db.prepare('SELECT "secret" FROM "_AppSecret" WHERE "id" = 1'),
    ]);

    const stored = results[2]?.results?.[0]?.secret;
    const finalSecret =
      typeof stored === "string" && stored.length >= 32 ? stored : generated;
    const keyBytes = new TextEncoder().encode(finalSecret);
    globalForSecret.__alamCachedSecretKey = keyBytes;
    return keyBytes;
  }

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "AUTH_SECRET is not configured and no Cloudflare D1 database binding is available."
    );
  }

  return new TextEncoder().encode("alam-cafe-dev-session-secret-local-only");
}

export async function signSessionToken(payload: SessionTokenPayload): Promise<string> {
  const secretKey = await getSecretKey();
  return new SignJWT({
    userId: payload.userId,
    role: payload.role,
    email: payload.email,
    name: payload.name,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DURATION_SECONDS}s`)
    .sign(secretKey);
}

export async function verifySessionToken(
  token: string | undefined | null
): Promise<SessionTokenPayload | null> {
  if (!token) return null;
  try {
    const secretKey = await getSecretKey();
    const { payload } = await jwtVerify(token, secretKey);
    if (
      typeof payload.userId !== "string" ||
      (payload.role !== "CUSTOMER" && payload.role !== "ADMIN") ||
      typeof payload.email !== "string" ||
      typeof payload.name !== "string"
    ) {
      return null;
    }
    return {
      userId: payload.userId,
      role: payload.role,
      email: payload.email,
      name: payload.name,
    };
  } catch {
    return null;
  }
}

export const SESSION_COOKIE_MAX_AGE = SESSION_DURATION_SECONDS;
