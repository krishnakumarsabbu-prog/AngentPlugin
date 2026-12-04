// TopologyExtractor (medium/low): depth-limited module tree, layering by folder
// names, monorepo packages.
import type { Extractor, RepoContext, FactSinkLike } from "./Extractor";
import type { ModuleTreeNode, MonorepoPackageFacts } from "../core/types";

const LAYER_NAMES: { pattern: RegExp; layer: string }[] = [
  { pattern: /(^|\/)(controllers?|handlers?)(\/|$)/i, layer: "controller" },
  { pattern: /(^|\/)(services?|usecases?|use-cases)(\/|$)/i, layer: "service" },
  { pattern: /(^|\/)(repositories?|repos|daos?)(\/|$)/i, layer: "repository" },
  { pattern: /(^|\/)(domain|entities?|models?)(\/|$)/i, layer: "domain" },
  { pattern: /(^|\/)(dtos?|dto)(\/|$)/i, layer: "dto" },
  { pattern: /(^|\/)(components?)(\/|$)/i, layer: "components" },
  { pattern: /(^|\/)(hooks?)(\/|$)/i, layer: "hooks" },
  { pattern: /(^|\/)(pages?|views?|screens?)(\/|$)/i, layer: "pages" },
  { pattern: /(^|\/)(store|stores|state)(\/|$)/i, layer: "store" },
  { pattern: /(^|\/)(api|routes?)(\/|$)/i, layer: "api" },
];

export class TopologyExtractor implements Extractor {
  readonly id = "topology";
  readonly weight = 1.5;
  private maxDepth = 4;

  appliesTo(): boolean {
    return true;
  }

  async run(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    // Module tree (depth-limited)
    const root: ModuleTreeNode = { name: ".", path: "", children: [] };
    const dirSet = new Set<string>();
    for (const file of ctx.files) {
      const parts = file.path.split("/");
      let node = root;
      for (let d = 0; d < Math.min(parts.length - 1, this.maxDepth); d++) {
        const dirPath = parts.slice(0, d + 1).join("/");
        if (!dirSet.has(dirPath)) {
          dirSet.add(dirPath);
          const child: ModuleTreeNode = { name: parts[d], path: dirPath, children: [] };
          node.children.push(child);
          node = child;
        } else {
          node = node.children.find((c) => c.path === dirPath)!;
        }
      }
    }
    const sortTree = (n: ModuleTreeNode) => {
      n.children.sort((a, b) => a.name.localeCompare(b.name));
      for (const c of n.children) sortTree(c);
    };
    sortTree(root);
    ctx.shared.moduleTree = root;

    // Layering: also count source-suffix segments like "App.tsx" as a components
    // file so single-file frontends still surface the layer.
    const layers = new Set<string>();
    for (const { pattern, layer } of LAYER_NAMES) {
      if (ctx.files.some((f) => pattern.test(f.path))) layers.add(layer);
    }
    if (ctx.files.some((f) => /(^|\/)App\.(tsx|jsx|vue|svelte)$/.test(f.path))) layers.add("components");
    ctx.shared.layering = [...layers].sort();
    if (layers.size > 0) {
      out.add({
        category: "architecture",
        key: `topology:layers:${[...layers].join(",")}`,
        statement: `Layered structure inferred from folder names: ${[...layers].join(", ")}.`,
        evidence: [out.evidence(ctx.files[0]?.path ?? ".", undefined, `layers=${[...layers].join(",")}`)].filter((e) => e.path !== "."),
        confidence: "low",
      });
    }

    // Monorepo packages
    for (const manifest of ctx.shared.manifests) {
      if (manifest.kind === "npm" && manifest.workspaces?.length) {
        ctx.shared.monorepoPackages.push(...manifest.workspaces.map((glob) => ({
          name: glob,
          path: manifest.path,
          kind: "npm-workspaces" as const,
        })));
        out.add({
          category: "architecture",
          key: `topology:workspaces:${manifest.path}`,
          statement: `npm workspaces monorepo with globs: ${manifest.workspaces.join(", ")}.`,
          evidence: [out.evidence(manifest.path)],
          confidence: "high",
        });
      }
      if (manifest.kind === "maven" && manifest.modules?.length) {
        ctx.shared.monorepoPackages.push(...manifest.modules.map((mod) => ({
          name: mod,
          path: manifest.path,
          kind: "maven-module" as const,
        })));
      }
      if (manifest.kind === "gradle" && manifest.modules?.length) {
        ctx.shared.monorepoPackages.push(...manifest.modules.map((mod) => ({
          name: mod,
          path: manifest.path,
          kind: "gradle-include" as const,
        })));
      }
    }

    for (const marker of ["turbo.json", "nx.json", "lerna.json", "pnpm-workspace.yaml"]) {
      const hit = ctx.files.find((f) => f.path === marker);
      if (hit) {
        const kind = marker === "turbo.json" ? "turborepo" : marker === "nx.json" ? "nx" : marker === "lerna.json" ? "lerna" : "pnpm";
        ctx.shared.monorepoPackages.push({ name: kind, path: hit.path, kind });
        out.add({
          category: "architecture",
          key: `topology:monorepo:${kind}`,
          statement: `Monorepo managed with ${kind} (${marker}).`,
          evidence: [out.evidence(hit.path)],
          confidence: "high",
        });
      }
    }
  }
}
