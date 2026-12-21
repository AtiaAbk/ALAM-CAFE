import handler from "vinext/server/fetch-handler";
import { ensureBootstrap } from "../lib/bootstrap";
import { runStorageCleanup } from "../lib/cleanup";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function applySecurityHeaders(response: Response): Response {
  const headers = new Headers(response.headers);
  if (!headers.has("X-Content-Type-Options")) {
    headers.set("X-Content-Type-Options", "nosniff");
  }
  if (!headers.has("X-Frame-Options")) {
    headers.set("X-Frame-Options", "DENY");
  }
  if (!headers.has("Referrer-Policy")) {
    headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  }
  if (!headers.has("Permissions-Policy")) {
    headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async fetch(request: Request, env: { ASSETS?: Fetcher }, ctx: ExecutionContext) {
    const url = new URL(request.url);
    if (
      env?.ASSETS &&
      (request.method === "GET" || request.method === "HEAD") &&
      (url.pathname.startsWith("/_next/static/") ||
        url.pathname.startsWith("/images/") ||
        url.pathname === "/favicon.ico")
    ) {
      return applySecurityHeaders(await env.ASSETS.fetch(request));
    }
    try {
      return applySecurityHeaders(await handler.fetch(request, env, ctx));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const stack = error instanceof Error ? error.stack : undefined;
      console.error("[Worker] Unhandled fetch error:", {
        path: url.pathname,
        message,
        stack,
      });

      if (url.pathname.startsWith("/api/")) {
        return applySecurityHeaders(
          new Response(
            JSON.stringify({ error: "Internal server error." }),
            {
              status: 500,
              headers: { "Content-Type": "application/json; charset=utf-8" },
            }
          )
        );
      }

      const devDetail =
        process.env.NODE_ENV !== "production"
          ? `<pre style="background:#fef2f2;color:#991b1b;padding:0.75rem;border-radius:0.5rem;white-space:pre-wrap;font-size:12px">${escapeHtml(message)}</pre>`
          : "";

      return applySecurityHeaders(
        new Response(
          `<!doctype html><html><head><meta charset="utf-8"><title>Application Error</title></head><body style="font-family:system-ui,sans-serif;max-width:560px;margin:4rem auto;padding:1.5rem;color:#1c1917"><h2>Unable to render page</h2><p>An error occurred while handling this request.</p>${devDetail}<p><a href="/login">Return to Login</a></p></body></html>`,
          {
            status: 500,
            headers: { "Content-Type": "text/html; charset=utf-8" },
          }
        )
      );
    }
  },

  async scheduled(
    _controller: ScheduledController,
    _env: unknown,
    ctx: ExecutionContext
  ) {
    ctx.waitUntil(
      (async () => {
        await ensureBootstrap();
        await runStorageCleanup({ force: false });
      })()
    );
  },
};
