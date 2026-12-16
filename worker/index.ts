import handler from "vinext/server/fetch-handler";
import { ensureBootstrap } from "../lib/bootstrap";
import { runStorageCleanup } from "../lib/cleanup";

export default {
  fetch(request: Request, env: unknown, ctx: ExecutionContext) {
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
