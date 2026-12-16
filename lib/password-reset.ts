export const RESET_CODE_EXPIRY_MINUTES = 15;
export const RESET_CODE_RESEND_COOLDOWN_MS = 60 * 1000;
export const MAX_RESET_ATTEMPTS = 5;

export function generateSixDigitResetCode(): string {
  const bytes = new Uint32Array(1);
  crypto.getRandomValues(bytes);
  const code = bytes[0] % 1_000_000;
  return String(code).padStart(6, "0");
}

export async function hashResetCode(userId: string, code: string): Promise<string> {
  const data = new TextEncoder().encode(`${userId}:${code.trim()}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}
