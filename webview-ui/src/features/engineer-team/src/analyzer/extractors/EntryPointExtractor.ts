// EntryPointExtractor (medium): main/index files, Spring @SpringBootApplication,
// FastAPI() instance, Express app.listen, Next.js app/pages dirs, Dockerfile CMD.
import type { Extractor, RepoContext, FactSinkLike } from "./Extractor";
import { lineRangeOf } from "./Extractor";
import { parse } from "@babel/parser";

const JS_EXTS = new Set([".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs"]);

export class EntryPointExtractor implements Extractor {
  readonly id = "entrypoint";
  readonly weight = 1.5;

  appliesTo(): boolean {
    return true;
  }

  async run(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    // package.json main/bin
    const pkg = ctx.shared.packageJson;
    const pkgPath = ctx.shared.packageJsonPath;
    if (pkg && pkgPath) {
      const mains: string[] = [];
      if (typeof pkg.main === "string") mains.push(pkg.main);
      if (typeof pkg.bin === "string") mains.push(pkg.bin);
      else if (pkg.bin && typeof pkg.bin === "object") {
        for (const v of Object.values(pkg.bin as Record<string, unknown>)) {
          if (typeof v === "string") mains.push(v);
        }
      }
      for (const main of mains) {
        ctx.shared.entryPoints.push({ kind: "main", path: main, detail: `Package entry point: ${main}`, confidence: "high" });
        out.add({
          category: "architecture",
          key: `entry:pkg-main:${main}`,
          statement: `Package entry point: ${main}.`,
          evidence: [out.evidence(pkgPath)],
          confidence: "high",
        });
      }
    }

    // Next.js app/pages dirs
    for (const dir of ["app", "pages", "src/app", "src/pages"]) {
      if (ctx.files.some((f) => f.path.startsWith(dir + "/"))) {
        ctx.shared.entryPoints.push({ kind: "app-dir", path: `${dir}/`, detail: `Next.js directory ${dir}/`, confidence: "high" });
        out.add({
          category: "architecture",
          key: `entry:next:${dir}`,
          statement: `Next.js file-based routing directory: ${dir}/.`,
          evidence: [out.evidence(dir + "/", undefined, "directory exists")],
          confidence: "high",
        });
        break;
      }
    }

    // Code-level entry points in JS/TS, Java, Python.
    const codeFiles = ctx.files.filter((f) => JS_EXTS.has(f.ext) || f.ext === ".java" || f.ext === ".py").slice(0, 3000);
    for (const file of codeFiles) {
      ctx.signal.throwIfAborted();
      let raw: string;
      try {
        raw = await ctx.readText(file.path);
      } catch {
        continue;
      }

      if (file.ext === ".java") {
        const m = raw.indexOf("@SpringBootApplication");
        if (m !== -1) {
          const lr = lineRangeOf(raw, m, 22);
          ctx.shared.entryPoints.push({ kind: "main", path: file.path, detail: "Spring Boot @SpringBootApplication", confidence: "medium" });
          out.add({
            category: "architecture",
            key: `entry:spring:${file.path}`,
            statement: `Spring Boot application entry point at ${file.path}.`,
            evidence: [out.evidence(file.path, `${lr.start}-${lr.end}`, "@SpringBootApplication")],
            confidence: "medium",
          });
        }
        continue;
      }

      if (file.ext === ".py") {
        const m = raw.search(/\bFastAPI\s*\(/);
        if (m !== -1) {
          const lr = lineRangeOf(raw, m, 7);
          ctx.shared.entryPoints.push({ kind: "http", path: file.path, detail: "FastAPI() instance", confidence: "medium" });
          out.add({
            category: "architecture",
            key: `entry:fastapi:${file.path}`,
            statement: `FastAPI application instance at ${file.path}.`,
            evidence: [out.evidence(file.path, `${lr.start}-${lr.end}`, "FastAPI(...)")],
            confidence: "medium",
          });
        }
        continue;
      }

      // JS/TS via Babel AST
      try {
        parse(raw, {
          sourceType: "unambiguous",
          plugins: ["typescript", "jsx"],
          errorRecovery: true,
        });
      } catch {
        continue;
      }

      const listenIdx = raw.search(/\.listen\s*\(/);
      if (listenIdx !== -1 && /express|fastify|app|server/.test(raw.slice(Math.max(0, listenIdx - 200), listenIdx))) {
        const lr = lineRangeOf(raw, listenIdx, 7);
        ctx.shared.entryPoints.push({ kind: "http", path: file.path, detail: "HTTP .listen()", confidence: "medium" });
        out.add({
          category: "architecture",
          key: `entry:listen:${file.path}`,
          statement: `HTTP server listens for connections at ${file.path}.`,
          evidence: [out.evidence(file.path, `${lr.start}-${lr.end}`, ".listen(")],
          confidence: "medium",
        });
      }
    }

    // Dockerfile CMD
    const dockerfile = ctx.files.find((f) => /(^|\/)Dockerfile(\.\w+)?$/.test(f.path));
    if (dockerfile) {
      try {
        const raw = await ctx.readText(dockerfile.path);
        const cmdMatch = raw.match(/^CMD\s+(.+)$/m);
        if (cmdMatch) {
          ctx.shared.entryPoints.push({ kind: "docker-cmd", path: dockerfile.path, detail: cmdMatch[1].slice(0, 120), confidence: "high" });
          out.add({
            category: "devops",
            key: `entry:docker-cmd:${dockerfile.path}`,
            statement: `Container start command: ${cmdMatch[1].slice(0, 120)}.`,
            evidence: [out.evidence(dockerfile.path, undefined, cmdMatch[1])],
            confidence: "high",
          });
        }
      } catch {
        // skip
      }
    }
  }
}
