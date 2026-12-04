// Verifies the analyzer bundles for the browser (no node builtins pulled in statically).
import { build } from "esbuild";

await build({
  entryPoints: [new URL("../src/analyzer/index.ts", import.meta.url).pathname],
  bundle: true,
  platform: "browser",
  format: "esm",
  write: false,
  outdir: "/tmp/engineer-team-analyzer-build-check",
  logLevel: "info",
  external: ["node:fs/promises", "node:path"],
});
console.log("engineer-team analyzer bundle check passed.");
