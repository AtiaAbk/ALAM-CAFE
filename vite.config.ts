import fs from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin, type ResolvedConfig } from "vite";
import vinext from "vinext";
import { cloudflare } from "@cloudflare/vite-plugin";

const INLINE_CSS_GLOBAL_MARKER = "globalThis.__VINEXT_INLINE_CSS__ = ";

function collectCssManifest(clientDir: string): Record<string, string> {
  const manifest: Record<string, string> = {};
  const walk = (dir: string) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(fullPath);
      } else if (entry.isFile() && entry.name.endsWith(".css")) {
        const rel = path.relative(clientDir, fullPath).replace(/\\/g, "/");
        manifest[`/${rel}`] = fs.readFileSync(fullPath, "utf8");
      }
    }
  };
  if (fs.existsSync(clientDir)) {
    walk(clientDir);
  }
  return manifest;
}

function cloudflareInlineCssPlugin(): Plugin {
  let topLevelConfig: ResolvedConfig | undefined;

  return {
    name: "alam-cafe:cloudflare-inline-css",
    apply: "build",
    enforce: "post",
    configResolved(config) {
      topLevelConfig = config;
    },
    closeBundle: {
      sequential: true,
      order: "post",
      handler() {
        if (this.environment?.name !== "client") return;
        const root = topLevelConfig?.root ?? process.cwd();
        const clientOutDir = path.resolve(root, this.environment.config.build.outDir);
        const manifest = collectCssManifest(clientOutDir);
        if (Object.keys(manifest).length === 0) return;

        const rscOutDir = path.resolve(
          root,
          topLevelConfig?.environments?.rsc?.build?.outDir ??
            ".cloudflare/output/v1/workers/default/bundle"
        );
        const injection = `${INLINE_CSS_GLOBAL_MARKER}${JSON.stringify(manifest)};\n`;

        for (const entryFile of ["index.js", "index.mjs"]) {
          const entryPath = path.join(rscOutDir, entryFile);
          if (!fs.existsSync(entryPath)) continue;
          const code = fs.readFileSync(entryPath, "utf8");
          if (!code.includes(INLINE_CSS_GLOBAL_MARKER)) {
            fs.writeFileSync(entryPath, injection + code);
          }
          break;
        }
      },
    },
  };
}

export default defineConfig({
  plugins: [
    vinext(),
    cloudflare({
      viteEnvironment: {
        name: "rsc",
        childEnvironments: ["ssr"],
      },
    }),
    cloudflareInlineCssPlugin(),
  ],
});
