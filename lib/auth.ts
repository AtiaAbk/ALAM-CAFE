import { cookies, headers } from "next/headers";
import bcrypt from "bcryptjs";
import { getEnvVar } from "./cf-env";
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

export async function getSession(): Promise<SessionUser | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const parsed = await verifySessionToken(token);
  if (!parsed) return null;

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
