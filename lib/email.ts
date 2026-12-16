import { getEmailCredentials } from "./settings";

interface SendPasswordResetEmailParams {
  to: string;
  name: string;
  code: string;
  cafeName: string;
  role: "CUSTOMER" | "ADMIN";
}

interface SendEmailPayload {
  to: string;
  subject: string;
  text: string;
  html: string;
}

export type SendEmailResult =
  | { ok: true; provider: "resend" | "brevo" }
  | { ok: false; notConfigured?: boolean; error: string };

function escapeHtml(input: string): string {
  return input
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function parseFromHeader(fromRaw: string): { name: string; email: string } {
  const match = /^(.*)<([^>]+)>$/.exec(fromRaw.trim());
  if (match) {
    return {
      name: match[1].trim().replace(/^["']|["']$/g, "") || "Institute Cafe",
      email: match[2].trim(),
    };
  }
  return { name: "Institute Cafe", email: fromRaw.trim() };
}

async function sendViaEmailProvider(payload: SendEmailPayload): Promise<SendEmailResult> {
  const creds = await getEmailCredentials();
  if (!creds) {
    return {
      ok: false,
      notConfigured: true,
      error:
        "Password reset emails are not configured yet. Admin must add a Resend or Brevo API key in Admin → Settings (or Cloudflare Secrets).",
    };
  }

  if (creds.provider === "brevo") {
    const sender = parseFromHeader(creds.from);
    if (!sender.email || !sender.email.includes("@")) {
      return {
        ok: false,
        notConfigured: true,
        error:
          "Sender Email (EMAIL_FROM) is required for Brevo. Set a verified sender email in Admin → Settings.",
      };
    }

    try {
      const response = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "api-key": creds.apiKey,
          "Content-Type": "application/json",
          Accept: "application/json",
        },
        body: JSON.stringify({
          sender: { name: sender.name, email: sender.email },
          to: [{ email: payload.to }],
          subject: payload.subject,
          textContent: payload.text,
          htmlContent: payload.html,
        }),
      });

      if (!response.ok) {
        const rawText = await response.text().catch(() => "");
        let parsed: { message?: string; code?: string } | null = null;
        try {
          parsed = JSON.parse(rawText);
        } catch {
          parsed = null;
        }
        const reason = parsed?.message || rawText || `HTTP ${response.status}`;
        console.error("[Email] Brevo send failure:", response.status, reason);
        return {
          ok: false,
          error: `Email service error (${response.status}): ${reason}`,
        };
      }

      return { ok: true, provider: "brevo" };
    } catch (error) {
      console.error("[Email] Brevo network error:", error);
      return {
        ok: false,
        error: "Unable to reach Brevo email service. Please try again shortly.",
      };
    }
  }

  // Resend
  const from = creds.from || "Institute Cafe <onboarding@resend.dev>";
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${creds.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from,
        to: [payload.to],
        subject: payload.subject,
        text: payload.text,
        html: payload.html,
      }),
    });

    if (!response.ok) {
      const rawText = await response.text().catch(() => "");
      let parsed: { message?: string; error?: { message?: string } } | null = null;
      try {
        parsed = JSON.parse(rawText);
      } catch {
        parsed = null;
      }
      const reason =
        parsed?.message ||
        parsed?.error?.message ||
        rawText ||
        `Email service returned HTTP ${response.status}.`;
      console.error("[Email] Resend send failure:", response.status, reason);

      if (
        response.status === 403 &&
        reason.toLowerCase().includes("testing emails to your own email")
      ) {
        return {
          ok: false,
          error:
            "Resend sandbox (onboarding@resend.dev) only allows sending to the Resend account owner's email. Verify a domain in Resend or switch to Brevo in Admin → Settings.",
        };
      }

      return {
        ok: false,
        error: `Failed to send email (${response.status}): ${reason}`,
      };
    }

    return { ok: true, provider: "resend" };
  } catch (error) {
    console.error("[Email] Resend network error:", error);
    return {
      ok: false,
      error: "Unable to reach Resend email service. Please try again shortly.",
    };
  }
}

/**
 * Sends a 6-digit password reset code via configured HTTP email API (Resend or Brevo).
 */
export async function sendPasswordResetCodeEmail(
  params: SendPasswordResetEmailParams
): Promise<SendEmailResult> {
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

  return sendViaEmailProvider({
    to: params.to,
    subject: `${params.cafeName} — Password Reset Code`,
    text,
    html,
  });
}

export async function sendTestResetEmail(
  to: string,
  cafeName: string
): Promise<SendEmailResult> {
  const safeCafeName = escapeHtml(cafeName);
  return sendViaEmailProvider({
    to,
    subject: `${cafeName} — Email Configuration Test`,
    text: `Your email configuration for ${cafeName} is working properly.`,
    html: `<div style="font-family: Arial, sans-serif; padding: 20px; border: 1px solid #e7e5e4; border-radius: 10px;"><h3 style="color:#b45309;margin:0 0 8px;">${safeCafeName} — Email Test</h3><p style="margin:0;">Your password reset email settings are working properly.</p></div>`,
  });
}
