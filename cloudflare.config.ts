import { bindings, defineConfig, defineWorker, triggers } from "cf/config";

export default defineConfig(({ mode }) => ({
  worker: defineWorker({
    name: "alamcafe",
    entrypoint: "./worker/index.ts",
    compatibilityDate: "2026-12-16",
    compatibilityFlags: ["nodejs_compat"],
    observability: {
      enabled: true,
      traces: {
        enabled: true,
      },
    },
    triggers: [
      triggers.scheduled({
        schedule: "0 * * * *",
      }),
    ],
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      DB: bindings.d1({ name: "alam-cafe-db" }),
      UPLOADS_KV: bindings.kv({ id: "72897c41b13c431baf65e9a722d71cce" }),
      ...(mode === "development"
        ? {
            AUTH_SECRET: bindings.secret(),
            ADMIN_EMAIL: bindings.secret(),
            ADMIN_PASSWORD: bindings.secret(),
          }
        : {}),
    },
  }),
}));
