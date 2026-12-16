import handler from "vinext/server/fetch-handler";
import { ensureBootstrap } from "../lib/bootstrap";
import { runStorageCleanup } from "../lib/cleanup";

export default {
  fetch(request: Request, env: { ASSETS?: Fetcher }, ctx: ExecutionContext) {
    const url = new URL(request.url);
    if (
      env?.ASSETS &&
      (request.method === "GET" || request.method === "HEAD") &&
      (url.pathname.startsWith("/_next/static/") || url.pathname === "/favicon.ico")
    ) {
      return env.ASSETS.fetch(request);
    }
    return handler.fetch(request, env, ctx);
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
