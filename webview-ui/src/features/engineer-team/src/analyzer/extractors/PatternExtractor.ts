// PatternExtractor (medium/low): state, layering, DI, error handling, logging,
// validation, naming conventions, import aliases, test placement.
import type { Extractor, RepoContext, FactSinkLike } from "./Extractor";
import { readJsonc } from "./Extractor";

export class PatternExtractor implements Extractor {
  readonly id = "pattern";
  readonly weight = 2;

  appliesTo(): boolean {
    return true;
  }

  async run(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    await this.namingConventions(ctx, out);
    await this.importAliases(ctx, out);
    this.errorHandling = this.errorHandling.bind(this);
    await this.errorHandling(ctx, out);
    this.validationLibs(ctx, out);
    this.loggingLibs(ctx, out);
    this.testPlacement(ctx, out);
  }

  private async namingConventions(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    const codeFiles = ctx.files.filter((f) => [".ts", ".tsx", ".js", ".jsx", ".py", ".java"].includes(f.ext));
    let kebab = 0, camel = 0, pascal = 0;
    for (const f of codeFiles) {
      const base = f.path.split("/").pop() ?? "";
      const stem = base.replace(/\.[^.]+$/, "");
      if (stem.includes("-")) kebab++;
      else if (/[a-z]/.test(stem[0] ?? "")) camel++;
      else if (/[A-Z]/.test(stem[0] ?? "")) pascal++;
    }
    const sampleSize = codeFiles.length;
    ctx.shared.namingConventions = { kebab, camel, pascal, sampleSize };
    if (sampleSize >= 3) {
      const dominant = Math.max(kebab, camel, pascal);
      const label = dominant === kebab ? "kebab-case" : dominant === camel ? "camelCase" : "PascalCase";
      out.add({
        category: "convention",
        key: `pattern:naming:${label}`,
        statement: `File naming convention is ${label} (dominant in ${sampleSize} sampled files: ${kebab} kebab, ${camel} camel, ${pascal} Pascal).`,
        evidence: [out.evidence(ctx.files[0]?.path ?? ".", undefined, `sample=${sampleSize}`)].filter((e) => e.path !== "."),
        confidence: "medium",
      });
    }
  }

  private async importAliases(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    const tsconfig = ctx.files.find((f) => f.path === "tsconfig.json" || f.path.endsWith("/tsconfig.json"));
    if (!tsconfig) return;
    const cfg = await readJsonc(ctx, tsconfig.path);
    const paths = (cfg?.compilerOptions as { paths?: Record<string, string[]> } | undefined)?.paths;
    if (paths) {
      for (const [alias, targets] of Object.entries(paths).slice(0, 10)) {
        const target = targets[0];
        if (!target) continue;
        ctx.shared.importAliases.push({ alias, target });
        out.add({
          category: "convention",
          key: `pattern:alias:${alias}`,
          statement: `Import alias "${alias}" maps to "${target}" in tsconfig.`,
          evidence: [out.evidence(tsconfig.path, undefined, `"${alias}": "${target}"`)],
          confidence: "high",
        });
      }
    }
  }

  private async errorHandling(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    const patterns: { label: string; re: RegExp; files: string[] }[] = [
      { label: "exception filter (@Catch / @ControllerAdvice)", re: /@Catch\s*\(|@ControllerAdvice/, files: [] },
      { label: "error middleware (app.use with err handler)", re: /app\.use\s*\(\s*\(\s*err\b/, files: [] },
      { label: "global error handler middleware", re: /errorHandler|ErrorMiddleware/, files: [] },
    ];
    for (const file of ctx.files.filter((f) => [".ts", ".js", ".java", ".py"].includes(f.ext)).slice(0, 1500)) {
      ctx.signal.throwIfAborted();
      let raw: string;
      try {
        raw = await ctx.readText(file.path);
      } catch {
        continue;
      }
      for (const p of patterns) {
        if (p.re.test(raw)) p.files.push(file.path);
      }
    }
    for (const p of patterns) {
      if (p.files.length > 0) {
        out.add({
          category: "pattern",
          key: `pattern:error:${p.label}`,
          statement: `Error handling via ${p.label} (found in ${p.files.length} file${p.files.length === 1 ? "" : "s"}).`,
          evidence: [out.evidence(p.files[0], undefined, p.label)],
          confidence: "medium",
        });
      }
    }
  }

  private validationLibs(ctx: RepoContext, out: FactSinkLike): void {
    const libs = ["zod", "yup", "class-validator", "joi", "pydantic", "marshmallow", "bean-validation", "jakarta.validation"];
    for (const manifest of ctx.shared.manifests) {
      for (const dep of manifest.dependencies) {
        if (libs.includes(dep.name.toLowerCase())) {
          out.add({
            category: "pattern",
            key: `pattern:validation:${dep.name}`,
            statement: `Validation library in use: ${dep.name}.`,
            evidence: [out.evidence(manifest.path, undefined, dep.name)],
            confidence: "high",
          });
        }
      }
    }
  }

  private loggingLibs(ctx: RepoContext, out: FactSinkLike): void {
    const libs = ["winston", "pino", "bunyan", "log4j", "logback", "structlog", "loguru", "zap"];
    for (const manifest of ctx.shared.manifests) {
      for (const dep of manifest.dependencies) {
        if (libs.includes(dep.name.toLowerCase())) {
          out.add({
            category: "pattern",
            key: `pattern:logging:${dep.name}`,
            statement: `Logging library in use: ${dep.name}.`,
            evidence: [out.evidence(manifest.path, undefined, dep.name)],
            confidence: "high",
          });
        }
      }
    }
  }

  private testPlacement(ctx: RepoContext, out: FactSinkLike): void {
    const colocated = ctx.files.filter((f) => f.isTest && f.path.split("/").length > 1 && !/(^|\/)(tests?|__tests__|spec)(\/|$)/.test(f.path)).length;
    const separate = ctx.files.filter((f) => f.isTest && /(^|\/)(tests?|__tests__|spec)(\/|$)/.test(f.path)).length;
    if (colocated + separate >= 3) {
      const convention = colocated > separate ? "co-located next to source files" : "grouped under a dedicated tests directory";
      out.add({
        category: "convention",
        key: `pattern:test-placement:${convention}`,
        statement: `Tests are ${convention} (${colocated} co-located, ${separate} in test folders).`,
        evidence: [out.evidence(ctx.files.find((f) => f.isTest)?.path ?? ".", undefined, `co=${colocated} sep=${separate}`)].filter((e) => e.path !== "."),
        confidence: "medium",
      });
    }
  }
}
