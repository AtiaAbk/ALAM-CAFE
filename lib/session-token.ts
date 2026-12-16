import { SignJWT, jwtVerify } from "jose";
import { getEnvVar } from "./cf-env";

export const SESSION_COOKIE_NAME = "alam_cafe_session";
const SESSION_DURATION_SECONDS = 60 * 60 * 24 * 7; // 7 days

export interface SessionTokenPayload {
  userId: string;
  role: "CUSTOMER" | "ADMIN";
  email: string;
  name: string;
}

function getSecretKey(): Uint8Array {
  const secret =
    getEnvVar("AUTH_SECRET") || "alam-cafe-dev-session-secret-change-in-production";
  return new TextEncoder().encode(secret);
}

export async function signSessionToken(payload: SessionTokenPayload): Promise<string> {
  return new SignJWT({
    userId: payload.userId,
    role: payload.role,
    email: payload.email,
    name: payload.name,
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${SESSION_DURATION_SECONDS}s`)
    .sign(getSecretKey());
}

export async function verifySessionToken(
  token: string | undefined | null
): Promise<SessionTokenPayload | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getSecretKey());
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
