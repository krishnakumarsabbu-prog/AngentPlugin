// Verifies the analyzer bundles for the browser (no node builtins pulled in statically).
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

await build({
  entryPoints: [fileURLToPath(new URL("../src/analyzer/index.ts", import.meta.url))],
  bundle: true,
  platform: "browser",
  format: "esm",
  write: false,
  outdir: "dist-check",
  logLevel: "info",
  external: ["node:fs/promises", "node:path"],
});
console.log("engineer-team analyzer bundle check passed.");
