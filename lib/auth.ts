import { cookies, headers } from "next/headers";
import bcrypt from "bcryptjs";
import { getCfEnv, getEnvVar } from "./cf-env";
import { prisma } from "./prisma";
import {
  SESSION_COOKIE_MAX_AGE,
  SESSION_COOKIE_NAME,
  SessionTokenPayload,
  signSessionToken,
  verifySessionToken,
} from "./session-token";

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: "CUSTOMER" | "ADMIN";
  alamId: string | null;
  refundQrPath: string | null;
  isFavorite: boolean;
  isBlacklisted: boolean;
  blacklistReason: string | null;
}

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export async function setSessionCookie(payload: SessionTokenPayload): Promise<void> {
  const token = await signSessionToken(payload);
  const cookieStore = await cookies();
  const headerStore = await headers();

  const forwardedProto = headerStore
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim()
    .toLowerCase();
  const origin = headerStore.get("origin") || headerStore.get("referer") || "";
  const isHttpsRequest =
    forwardedProto === "https" || origin.startsWith("https://");

  const cookieSecure = getEnvVar("COOKIE_SECURE");
  const useSecureCookie =
    cookieSecure === "true"
      ? true
      : cookieSecure === "false"
        ? false
        : isHttpsRequest;

  cookieStore.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: useSecureCookie,
    path: "/",
    maxAge: SESSION_COOKIE_MAX_AGE,
  });
}

export async function clearSessionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.delete(SESSION_COOKIE_NAME);
}

export async function getSession(options?: {
  allowTokenFallback?: boolean;
}): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const parsed = await verifySessionToken(token);
  if (!parsed) return null;

  try {
    const db = getCfEnv().DB;
    if (db) {
      const row = await db
        .prepare(
          'SELECT "id", "name", "email", "phone", "role", "alamId", "refundQrPath", "isFavorite", "isBlacklisted", "blacklistReason" FROM "User" WHERE "id" = ? LIMIT 1'
        )
        .bind(parsed.userId)
        .first<{
          id: string;
          name: string;
          email: string;
          phone: string | null;
          role: string;
          alamId: string | null;
          refundQrPath: string | null;
          isFavorite: number | boolean;
          isBlacklisted: number | boolean;
          blacklistReason: string | null;
        }>();

      if (!row) return null;
      return {
        id: row.id,
        name: row.name,
        email: row.email,
        phone: row.phone ?? null,
        role: row.role === "ADMIN" ? "ADMIN" : "CUSTOMER",
        alamId: row.alamId ?? null,
        refundQrPath: row.refundQrPath ?? null,
        isFavorite: Boolean(row.isFavorite),
        isBlacklisted: Boolean(row.isBlacklisted),
        blacklistReason: row.blacklistReason ?? null,
      };
    }

    const user = await prisma.user.findUnique({
      where: { id: parsed.userId },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        role: true,
        alamId: true,
        refundQrPath: true,
        isFavorite: true,
        isBlacklisted: true,
        blacklistReason: true,
      },
    });

    if (!user) return null;
    return {
      ...user,
      role: user.role === "ADMIN" ? "ADMIN" : "CUSTOMER",
    };
  } catch (err) {
    console.error("[Auth] getSession lookup failed:", err);
    if (options?.allowTokenFallback) {
      return {
        id: parsed.userId,
        name: parsed.name,
        email: parsed.email,
        phone: null,
        role: parsed.role,
        alamId: null,
        refundQrPath: null,
        isFavorite: false,
        isBlacklisted: false,
        blacklistReason: null,
      };
    }
    throw err;
  }
}

export async function requireSession(): Promise<SessionUser | null> {
  return getSession();
}

export async function requireAdmin(): Promise<SessionUser | null> {
  const session = await getSession();
  if (!session || session.role !== "ADMIN") {
    return null;
  }
  return session;
}
