// CommandExtractor (high): derives canonical build/test/lint/run/dev commands.
// Agents must never invent commands; everything here is read from real files.
import type { Extractor, RepoContext, FactSinkLike } from "./Extractor";
import type { CommandFacts } from "../core/types";

const LINT_SCRIPTS = ["lint", "lint:fix", "eslint", "stylelint"];
const TEST_SCRIPTS = ["test", "test:unit", "test:integration", "test:watch"];
const BUILD_SCRIPTS = ["build", "compile", "package"];
const RUN_SCRIPTS = ["start", "serve"];
const DEV_SCRIPTS = ["dev", "start:dev", "serve", "develop"];

export class CommandExtractor implements Extractor {
  readonly id = "command";
  readonly weight = 2;

  appliesTo(): boolean {
    return true;
  }

  async run(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    for (const manifest of ctx.shared.manifests) {
      if (manifest.kind === "npm" && manifest.scripts) {
        this.fromNpmScripts(ctx, out, manifest.path, manifest.scripts);
      }
      if (manifest.kind === "poetry" && manifest.scripts) {
        this.fromPyprojectScripts(ctx, out, manifest.path, manifest.scripts);
      }
      if (manifest.kind === "maven") {
        this.recordStructured(ctx, out, "build", "mvn package", manifest.path, "Maven");
        this.recordStructured(ctx, out, "test", "mvn test", manifest.path, "Maven");
        out.add({
          category: "command",
          key: "cmd:maven-build",
          statement: "Build with `mvn package` (Maven).",
          evidence: [out.evidence(manifest.path)],
          confidence: "high",
        });
        out.add({
          category: "command",
          key: "cmd:maven-test",
          statement: "Test with `mvn test` (Maven).",
          evidence: [out.evidence(manifest.path)],
          confidence: "high",
        });
      }
      if (manifest.kind === "gradle") {
        this.recordStructured(ctx, out, "build", "./gradlew build", manifest.path, "Gradle wrapper");
        out.add({
          category: "command",
          key: "cmd:gradle-build",
          statement: "Build with `./gradlew build` (Gradle wrapper).",
          evidence: [out.evidence(manifest.path)],
          confidence: "high",
        });
      }
      if (manifest.kind === "go") {
        this.recordStructured(ctx, out, "test", "go test ./...", manifest.path, "Go");
        this.recordStructured(ctx, out, "build", "go build ./...", manifest.path, "Go");
        out.add({
          category: "command",
          key: "cmd:go-test",
          statement: "Test with `go test ./...`.",
          evidence: [out.evidence(manifest.path)],
          confidence: "high",
        });
        out.add({
          category: "command",
          key: "cmd:go-build",
          statement: "Build with `go build ./...`.",
          evidence: [out.evidence(manifest.path)],
          confidence: "high",
        });
      }
    }

    await this.fromMakefile(ctx, out);
    await this.fromCiSteps(ctx, out);
  }

  private recordStructured(
    ctx: RepoContext,
    out: FactSinkLike,
    kind: CommandFacts["kind"],
    command: string,
    evidencePath: string,
    detail?: string,
  ): void {
    const ev = out.evidence(evidencePath, undefined, command);
    if (!ctx.shared.commands[kind]) {
      ctx.shared.commands[kind] = { kind, command, detail, evidence: [ev] };
    }
    if (!ctx.shared.commands.sources.some((s) => s.path === evidencePath)) {
      ctx.shared.commands.sources.push(ev);
    }
  }

  private addCommand(
    ctx: RepoContext,
    out: FactSinkLike,
    kind: CommandFacts["kind"],
    key: string,
    command: string,
    evidencePath: string,
    detail?: string,
  ): void {
    this.recordStructured(ctx, out, kind, command, evidencePath, detail);
    out.add({
      category: "command",
      key,
      statement: `${kind.charAt(0).toUpperCase()}${kind.slice(1)} command: \`${command}\`${detail ? ` (${detail})` : ""}.`,
      evidence: [out.evidence(evidencePath, undefined, command)],
      confidence: "high",
    });
  }

  private fromNpmScripts(ctx: RepoContext, out: FactSinkLike, path: string, scripts: Record<string, string>): void {
    const prefix = path.includes("/") ? `workspace ${path.split("/").slice(0, -1).join("/")}` : "";
    void prefix;
    for (const name of BUILD_SCRIPTS) {
      if (scripts[name]) this.addCommand(ctx, out, "build", `cmd:build:${path}:${name}`, scripts[name], path, `npm script "${name}"`);
    }
    for (const name of TEST_SCRIPTS) {
      if (scripts[name]) this.addCommand(ctx, out, "test", `cmd:test:${path}:${name}`, scripts[name], path, `npm script "${name}"`);
    }
    for (const name of LINT_SCRIPTS) {
      if (scripts[name]) this.addCommand(ctx, out, "lint", `cmd:lint:${path}:${name}`, scripts[name], path, `npm script "${name}"`);
    }
    for (const name of RUN_SCRIPTS) {
      if (scripts[name]) this.addCommand(ctx, out, "run", `cmd:run:${path}:${name}`, scripts[name], path, `npm script "${name}"`);
    }
    for (const name of DEV_SCRIPTS) {
      if (scripts[name]) this.addCommand(ctx, out, "dev", `cmd:dev:${path}:${name}`, scripts[name], path, `npm script "${name}"`);
    }
  }

  private fromPyprojectScripts(ctx: RepoContext, out: FactSinkLike, path: string, scripts: Record<string, string>): void {
    for (const [name, cmd] of Object.entries(scripts).slice(0, 10)) {
      const kind: CommandFacts["kind"] = name.includes("test") ? "test" : name.includes("lint") ? "lint" : name.includes("build") ? "build" : "run";
      this.addCommand(ctx, out, kind, `cmd:py:${path}:${name}`, cmd, path);
    }
    // pytest convention
    if (ctx.files.some((f) => f.path.includes("pytest.ini") || f.path.endsWith("conftest.py"))) {
      this.addCommand(ctx, out, "test", `cmd:pytest:${path}`, "pytest", path);
    }
  }

  private async fromMakefile(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    const makefile = ctx.files.find((f) => f.path === "Makefile" || f.path === "makefile");
    if (!makefile) return;
    try {
      const raw = await ctx.readText(makefile.path);
      const targets: string[] = [];
      for (const line of raw.split("\n")) {
        const match = line.match(/^([a-zA-Z][a-zA-Z0-9_-]*):/);
        if (match && ![".PHONY", ".DEFAULT"].includes(match[1])) targets.push(match[1]);
      }
      const classify = (t: string): CommandFacts["kind"] | null => {
        if (/test/.test(t)) return "test";
        if (/lint|check/.test(t)) return "lint";
        if (/build|compile/.test(t)) return "build";
        if (/run|serve|start|dev/.test(t)) return "dev";
        return null;
      };
      for (const target of targets.slice(0, 10)) {
        const kind = classify(target);
        if (!kind) continue;
        this.addCommand(ctx, out, kind, `cmd:make:${target}`, `make ${target}`, makefile.path);
      }
    } catch {
      ctx.warnings(`Could not read ${makefile.path}`);
    }
  }

  private async fromCiSteps(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    const workflows = ctx.glob(".github/workflows/*.yml");
    for (const wf of [...workflows, ...ctx.glob(".github/workflows/*.yaml")].slice(0, 5)) {
      try {
        const raw = await ctx.readText(wf.path);
        const runRe = /run:\s*(.+)/g;
        let m: RegExpExecArray | null;
        while ((m = runRe.exec(raw)) !== null) {
          const cmd = m[1].trim();
          const kind: CommandFacts["kind"] | null =
            /test/.test(cmd) ? "test" : /lint|check/.test(cmd) ? "lint" : /build/.test(cmd) ? "build" : null;
          if (kind) {
            this.addCommand(ctx, out, kind, `cmd:ci:${wf.path}:${m.index}`, cmd, wf.path, "from CI");
          }
        }
      } catch {
        // unreadable workflow — skip
      }
    }
  }
}
