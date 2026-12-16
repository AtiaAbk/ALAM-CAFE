import { getEnvVar } from "./cf-env";

interface SendPasswordResetEmailParams {
  to: string;
  name: string;
  code: string;
  cafeName: string;
  role: "CUSTOMER" | "ADMIN";
}

type SendEmailResult =
  | { ok: true }
  | { ok: false; notConfigured?: boolean; error: string };

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Sends a 6-digit password reset code via Resend's HTTP API.
 * Compatible with Cloudflare Workers without Node SMTP sockets.
 */
export async function sendPasswordResetCodeEmail(
  params: SendPasswordResetEmailParams
): Promise<SendEmailResult> {
  const apiKey = getEnvVar("RESEND_API_KEY")?.trim();
  if (!apiKey) {
    return {
      ok: false,
      notConfigured: true,
      error:
        "Password reset emails are not configured yet. Please ask the administrator to set RESEND_API_KEY (and EMAIL_FROM) in Cloudflare Secrets.",
    };
  }

  const from = getEnvVar("EMAIL_FROM")?.trim() || "Institute Cafe <onboarding@resend.dev>";
  const safeCafeName = escapeHtml(params.cafeName);
  const safeName = escapeHtml(params.name);
  const safeCode = escapeHtml(params.code);
  const accountType = params.role === "ADMIN" ? "Admin" : "Customer";

  const text = [
    `Hello ${params.name},`,
    "",
    `We received a request to reset your ${accountType} password for ${params.cafeName}.`,
    `Your verification code is: ${params.code}`,
    "",
    "This code expires in 15 minutes. If you did not request a password reset, you can safely ignore this email.",
  ].join("\n");

  const html = `
    <div style="font-family: Arial, sans-serif; line-height: 1.5; color: #1c1917; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #e7e5e4; border-radius: 12px;">
      <h2 style="margin: 0 0 12px; color: #b45309;">${safeCafeName} — Password Reset</h2>
      <p style="margin: 0 0 12px;">Hello ${safeName},</p>
      <p style="margin: 0 0 16px;">We received a request to reset your ${accountType} account password. Enter the 6-digit verification code below:</p>
      <div style="font-size: 28px; font-weight: bold; letter-spacing: 6px; text-align: center; padding: 14px 20px; background: #fafaf9; border: 1px solid #d6d3d1; border-radius: 10px; color: #1c1917; margin-bottom: 16px;">
        ${safeCode}
      </div>
      <p style="margin: 0; font-size: 13px; color: #57534e;">This code expires in 15 minutes. If you did not request a reset, you can safely ignore this message.</p>
    </div>
  `;

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [params.to],
        subject: `${params.cafeName} — Password Reset Code`,
        text,
        html,
      }),
    });

    if (!response.ok) {
      const payload = (await response.json().catch(() => null)) as {
        message?: string;
        error?: { message?: string };
      } | null;
      const reason =
        payload?.message ||
        payload?.error?.message ||
        `Email service returned HTTP ${response.status}.`;
      console.error("[Email] Resend send failure:", response.status, reason);
      return {
        ok: false,
        error: `Failed to send reset code email: ${reason}`,
      };
    }

    return { ok: true };
  } catch (error) {
    console.error("[Email] Resend network error:", error);
    return {
      ok: false,
      error: "Unable to reach email service right now. Please try again shortly.",
    };
  }
}
