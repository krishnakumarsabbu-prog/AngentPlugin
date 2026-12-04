// ManifestExtractor (high): npm, maven, gradle, pip, poetry, go, cargo, nuget, composer.
import type { Extractor, RepoContext, FactSinkLike } from "./Extractor";
import { readJson, readXml, readToml } from "./Extractor";
import type { ManifestFacts } from "../core/types";

interface DepLike {
  name: string;
  version?: string;
  dev: boolean;
}

function depsFromPackageJson(pkg: Record<string, unknown>): { deps: DepLike[]; scripts: Record<string, string>; workspaces: string[]; engines: Record<string, string>; moduleType?: string } {
  const deps: DepLike[] = [];
  const pull = (obj: unknown, dev: boolean) => {
    if (obj && typeof obj === "object") {
      for (const [n, v] of Object.entries(obj as Record<string, unknown>)) {
        deps.push({ name: n, version: typeof v === "string" ? v : undefined, dev });
      }
    }
  };
  pull(pkg.dependencies, false);
  pull(pkg.devDependencies, true);
  pull(pkg.optionalDependencies, false);
  pull(pkg.peerDependencies, false);

  const scripts: Record<string, string> = {};
  if (pkg.scripts && typeof pkg.scripts === "object") {
    for (const [k, v] of Object.entries(pkg.scripts as Record<string, unknown>)) {
      if (typeof v === "string") scripts[k] = v;
    }
  }

  let workspaces: string[] = [];
  if (Array.isArray(pkg.workspaces)) workspaces = pkg.workspaces.filter((w): w is string => typeof w === "string");
  else if (pkg.workspaces && typeof pkg.workspaces === "object") {
    const ws = pkg.workspaces as { packages?: unknown };
    if (Array.isArray(ws.packages)) workspaces = ws.packages.filter((w): w is string => typeof w === "string");
  }

  const engines: Record<string, string> = {};
  if (pkg.engines && typeof pkg.engines === "object") {
    for (const [k, v] of Object.entries(pkg.engines as Record<string, unknown>)) {
      if (typeof v === "string") engines[k] = v;
    }
  }

  return {
    deps, scripts, workspaces, engines,
    moduleType: typeof pkg.type === "string" ? pkg.type : undefined,
  };
}

export class ManifestExtractor implements Extractor {
  readonly id = "manifest";
  readonly weight = 2;

  appliesTo(): boolean {
    return true;
  }

  async run(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    for (const file of ctx.files) {
      ctx.signal.throwIfAborted();
      const base = file.path.split("/").pop() ?? "";
      if (base === "package.json") await this.parsePackageJson(ctx, out, file.path);
      else if (base === "pom.xml") await this.parsePom(ctx, out, file.path);
      else if (base === "build.gradle" || base === "build.gradle.kts" || base === "settings.gradle" || base === "settings.gradle.kts") await this.parseGradle(ctx, out, file.path, base);
      else if (base.startsWith("requirements") && base.endsWith(".txt")) await this.parseRequirements(ctx, out, file.path);
      else if (base === "pyproject.toml") await this.parsePyproject(ctx, out, file.path);
      else if (base === "Pipfile") await this.parsePipfile(ctx, out, file.path);
      else if (base === "go.mod") await this.parseGoMod(ctx, out, file.path);
      else if (base === "Cargo.toml") await this.parseCargo(ctx, out, file.path);
      else if (base.endsWith(".csproj")) await this.parseCsproj(ctx, out, file.path);
      else if (base === "composer.json") await this.parseComposer(ctx, out, file.path);
    }
  }

  private pushManifest(ctx: RepoContext, out: FactSinkLike, manifest: ManifestFacts, summary: string): void {
    ctx.shared.manifests.push(manifest);
    out.add({
      category: "tech",
      key: `manifest:${manifest.kind}:${manifest.path}`,
      statement: summary,
      evidence: [out.evidence(manifest.path, undefined, `manifest kind=${manifest.kind}${manifest.name ? ` name=${manifest.name}` : ""}`)],
      confidence: "high",
    });
  }

  private async parsePackageJson(ctx: RepoContext, out: FactSinkLike, path: string): Promise<void> {
    const pkg = await readJson(ctx, path);
    if (!pkg) return;
    const { deps, scripts, workspaces, engines, moduleType } = depsFromPackageJson(pkg);
    const manifest: ManifestFacts = {
      kind: "npm",
      path,
      name: typeof pkg.name === "string" ? pkg.name : undefined,
      version: typeof pkg.version === "string" ? pkg.version : undefined,
      dependencies: deps,
      scripts,
      workspaces,
      engines,
      moduleType,
      rawEvidencePath: path,
    };
    ctx.shared.packageJson = pkg;
    ctx.shared.packageJsonPath = path;
    const depCount = deps.filter((d) => !d.dev).length;
    const devCount = deps.length - depCount;
    this.pushManifest(ctx, out, manifest, `npm package${manifest.name ? ` "${manifest.name}"` : ""}: ${depCount} runtime deps, ${devCount} dev deps${workspaces.length ? `, ${workspaces.length} workspace globs` : ""}.`);
  }

  private async parsePom(ctx: RepoContext, out: FactSinkLike, path: string): Promise<void> {
    const xml = (await readXml(ctx, path)) as {
      project?: Record<string, unknown>;
    } | null;
    if (!xml?.project) return;
    const project = xml.project;
    const deps: DepLike[] = [];
    const collectDeps = (node: unknown) => {
      if (!node) return;
      const arr = Array.isArray(node) ? node : [node];
      for (const d of arr) {
        const rec = d as Record<string, unknown>;
        const name = [rec.groupId, rec.artifactId].map(String).join(":");
        deps.push({ name, version: rec.version ? String(rec.version) : undefined, dev: false });
      }
    };
    const dependencies = project.dependencies as Record<string, unknown> | undefined;
    collectDeps(dependencies?.dependency);
    let modules: string[] = [];
    const modulesNode = project.modules;
    if (modulesNode) {
      const arr = Array.isArray(modulesNode) ? modulesNode : [modulesNode];
      modules = arr.map(String);
    }
    let javaVersion: string | undefined;
    const props = project.properties as Record<string, unknown> | undefined;
    if (props) {
      for (const key of ["java.version", "maven.compiler.source", "maven.compiler.target"]) {
        if (props[key] !== undefined) javaVersion = String(props[key]);
      }
    }
    const manifest: ManifestFacts = {
      kind: "maven",
      path,
      name: project.artifactId ? String(project.artifactId) : undefined,
      dependencies: deps,
      modules,
      javaVersion,
      rawEvidencePath: path,
    };
    this.pushManifest(ctx, out, manifest, `Maven project${manifest.name ? ` "${manifest.name}"` : ""}: ${deps.length} declared dependencies${modules.length ? `, ${modules.length} modules` : ""}${javaVersion ? `, Java ${javaVersion}` : ""}.`);
  }

  private async parseGradle(ctx: RepoContext, out: FactSinkLike, path: string, base: string): Promise<void> {
    const raw = await ctx.readText(path);
    const deps: DepLike[] = [];
    const depRe = /(?:implementation|api|compile|testImplementation|runtimeOnly)\s+["']([^"']+)["']/g;
    let m: RegExpExecArray | null;
    while ((m = depRe.exec(raw)) !== null) deps.push({ name: m[1], dev: m[0].includes("test"), });
    let modules: string[] = [];
    if (base.startsWith("settings")) {
      const includeRe = /include\s+["']([^"']+)["']/g;
      while ((m = includeRe.exec(raw)) !== null) modules.push(m[1]);
    }
    const javaVersionMatch = raw.match(/sourceCompatibility\s*=\s*["']?(\d+[^\s"']*)/);
    const manifest: ManifestFacts = {
      kind: "gradle",
      path,
      dependencies: deps,
      modules,
      javaVersion: javaVersionMatch?.[1],
      rawEvidencePath: path,
    };
    this.pushManifest(ctx, out, manifest, `Gradle build (${base}): ${deps.length} declared dependencies${modules.length ? `, ${modules.length} included projects` : ""}.`);
  }

  private async parseRequirements(ctx: RepoContext, out: FactSinkLike, path: string): Promise<void> {
    const raw = await ctx.readText(path);
    const deps: DepLike[] = [];
    for (const line of raw.split("\n")) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#") || trimmed.startsWith("-")) continue;
      const match = trimmed.match(/^([A-Za-z0-9_.\-\[\]]+)\s*(.*)$/);
      if (match) deps.push({ name: match[1], version: match[2]?.trim() || undefined, dev: false });
    }
    const manifest: ManifestFacts = { kind: "pip", path, dependencies: deps, rawEvidencePath: path };
    this.pushManifest(ctx, out, manifest, `pip requirements file with ${deps.length} packages.`);
  }

  private async parsePyproject(ctx: RepoContext, out: FactSinkLike, path: string): Promise<void> {
    const toml = await readToml(ctx, path);
    if (!toml) return;
    const deps: DepLike[] = [];
    let name: string | undefined;
    let pythonScripts: Record<string, string> | undefined;

    const poetry = toml.tool as { poetry?: Record<string, unknown> } | undefined;
    if (poetry?.poetry) {
      name = typeof poetry.poetry.name === "string" ? poetry.poetry.name : undefined;
      const pull = (obj: unknown, dev: boolean) => {
        if (obj && typeof obj === "object") {
          for (const [n, v] of Object.entries(obj as Record<string, unknown>)) {
            deps.push({ name: n, version: typeof v === "string" ? v : undefined, dev });
          }
        }
      };
      pull(poetry.poetry.dependencies, false);
      pull(poetry.poetry["dev-dependencies"], true);
      const group = poetry.poetry.group as Record<string, { dependencies?: Record<string, unknown> }> | undefined;
      if (group) {
        for (const g of Object.values(group)) pull(g?.dependencies, true);
      }
    }

    const project = toml.project as Record<string, unknown> | undefined; // PEP 621
    if (project) {
      name = typeof project.name === "string" ? project.name : name;
      const pull = (obj: unknown, dev: boolean) => {
        if (Array.isArray(obj)) {
          for (const item of obj) {
            if (typeof item === "string") {
              // PEP 508: "fastapi>=0.100" -> name "fastapi"
              const name = item.split(/[<>=!~^;\s]/)[0].trim();
              if (name) deps.push({ name, dev });
            } else if (item && typeof item === "object") {
              const rec = item as Record<string, unknown>;
              if (typeof rec.name === "string") deps.push({ name: rec.name, dev });
            }
          }
        }
      };
      pull(project.dependencies, false);
      const opt = project["optional-dependencies"] as Record<string, unknown> | undefined;
      if (opt) for (const group of Object.values(opt)) pull(group, true);
    }

    const scriptsNode = (project?.scripts ?? poetry?.poetry?.scripts) as Record<string, unknown> | undefined;
    if (scriptsNode && typeof scriptsNode === "object") {
      pythonScripts = {};
      for (const [k, v] of Object.entries(scriptsNode)) {
        if (typeof v === "string") pythonScripts[k] = v;
      }
    }

    const manifest: ManifestFacts = { kind: "poetry", path, name, dependencies: deps, scripts: pythonScripts, rawEvidencePath: path };
    this.pushManifest(ctx, out, manifest, `pyproject.toml${name ? ` "${name}"` : ""}: ${deps.length} declared dependencies.`);
  }

  private async parsePipfile(ctx: RepoContext, out: FactSinkLike, path: string): Promise<void> {
    const raw = await ctx.readText(path);
    const deps: DepLike[] = [];
    let section = "";
    for (const line of raw.split("\n")) {
      const trimmed = line.trim();
      if (trimmed.startsWith("[packages]")) section = "packages";
      else if (trimmed.startsWith("[dev-packages]")) section = "dev";
      else if (trimmed.startsWith("[")) section = "";
      else if (section && trimmed && !trimmed.startsWith("#")) {
        const match = trimmed.match(/^([A-Za-z0-9_.-]+)\s*=/);
        if (match) deps.push({ name: match[1], dev: section === "dev" });
      }
    }
    const manifest: ManifestFacts = { kind: "pip", path, dependencies: deps, rawEvidencePath: path };
    this.pushManifest(ctx, out, manifest, `Pipfile with ${deps.length} packages.`);
  }

  private async parseGoMod(ctx: RepoContext, out: FactSinkLike, path: string): Promise<void> {
    const raw = await ctx.readText(path);
    const deps: DepLike[] = [];
    let inRequire = false;
    for (const line of raw.split("\n")) {
      const trimmed = line.trim();
      if (trimmed.startsWith("require (")) { inRequire = true; continue; }
      if (inRequire && trimmed === ")") { inRequire = false; continue; }
      if (inRequire) {
        const parts = trimmed.split(/\s+/);
        if (parts.length >= 2 && !trimmed.startsWith("//")) deps.push({ name: parts[0], version: parts[1], dev: false });
      } else if (trimmed.startsWith("require ")) {
        const parts = trimmed.split(/\s+/);
        if (parts.length >= 3) deps.push({ name: parts[1], version: parts[2], dev: false });
      }
    }
    const moduleMatch = raw.match(/^module\s+(\S+)/m);
    const manifest: ManifestFacts = { kind: "go", path, name: moduleMatch?.[1], dependencies: deps, rawEvidencePath: path };
    this.pushManifest(ctx, out, manifest, `Go module${manifest.name ? ` "${manifest.name}"` : ""} with ${deps.length} required modules.`);
  }

  private async parseCargo(ctx: RepoContext, out: FactSinkLike, path: string): Promise<void> {
    const toml = await readToml(ctx, path);
    if (!toml) return;
    const deps: DepLike[] = [];
    const sections = toml.dependencies as Record<string, unknown> | undefined;
    if (sections) {
      for (const [n, v] of Object.entries(sections)) {
        deps.push({ name: n, version: typeof v === "string" ? v : undefined, dev: false });
      }
    }
    const devSections = toml["dev-dependencies"] as Record<string, unknown> | undefined;
    if (devSections) {
      for (const [n, v] of Object.entries(devSections)) {
        deps.push({ name: n, version: typeof v === "string" ? v : undefined, dev: true });
      }
    }
    const pkg = toml.package as Record<string, unknown> | undefined;
    const manifest: ManifestFacts = {
      kind: "cargo",
      path,
      name: typeof pkg?.name === "string" ? pkg.name : undefined,
      dependencies: deps,
      rawEvidencePath: path,
    };
    this.pushManifest(ctx, out, manifest, `Rust crate${manifest.name ? ` "${manifest.name}"` : ""} with ${deps.length} crate dependencies.`);
  }

  private async parseCsproj(ctx: RepoContext, out: FactSinkLike, path: string): Promise<void> {
    const xml = (await readXml(ctx, path)) as { Project?: Record<string, unknown> } | null;
    if (!xml?.Project) return;
    const deps: DepLike[] = [];
    const collect = (node: unknown) => {
      const arr = Array.isArray(node) ? node : node ? [node] : [];
      for (const item of arr) {
        const rec = item as Record<string, unknown>;
        if (rec["@_Include"]) deps.push({ name: String(rec["@_Include"]), dev: false });
      }
    };
    const groups = xml.Project.ItemGroup;
    for (const group of Array.isArray(groups) ? groups : groups ? [groups] : []) {
      collect((group as Record<string, unknown>)?.PackageReference);
    }
    const manifest: ManifestFacts = { kind: "nuget", path, dependencies: deps, rawEvidencePath: path };
    this.pushManifest(ctx, out, manifest, `.NET project (${path.split("/").pop()}): ${deps.length} NuGet packages.`);
  }

  private async parseComposer(ctx: RepoContext, out: FactSinkLike, path: string): Promise<void> {
    const pkg = await readJson(ctx, path);
    if (!pkg) return;
    const deps: DepLike[] = [];
    const pull = (obj: unknown, dev: boolean) => {
      if (obj && typeof obj === "object") {
        for (const [n, v] of Object.entries(obj as Record<string, unknown>)) {
          deps.push({ name: n, version: typeof v === "string" ? v : undefined, dev });
        }
      }
    };
    pull(pkg.require, false);
    pull(pkg["require-dev"], true);
    const manifest: ManifestFacts = {
      kind: "composer",
      path,
      name: typeof pkg.name === "string" ? pkg.name : undefined,
      dependencies: deps,
      rawEvidencePath: path,
    };
    this.pushManifest(ctx, out, manifest, `PHP Composer package${manifest.name ? ` "${manifest.name}"` : ""}: ${deps.length} dependencies.`);
  }
}
