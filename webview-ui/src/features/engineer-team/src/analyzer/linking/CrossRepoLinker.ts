// CrossRepoLinker: matches client calls to server routes, shared contracts,
// shared infra, and produces the dependency graph.
import type { AnalysisResult, CrossRepoLink, AnalyzerEvidence, AnalyzerConfidence, Warning } from "../core/types";
import { createHash } from "../core/Hash";
import { normalizeApiPath } from "../core/types";

interface LinkInput {
  repos: AnalysisResult["repos"];
  clientCalls: Record<string, AnalysisResult["repos"][number]["clientCalls"]>;
  serverRoutes: Record<string, AnalysisResult["repos"][number]["serverRoutes"]>;
  apiSpecs: Record<string, AnalysisResult["repos"][number]["apiSpecs"]>;
  envVarNames: Record<string, string[]>;
  composeServices: Record<string, string[]>;
  dataStores: Record<string, AnalysisResult["repos"][number]["dataStores"]>;
  manifests: Record<string, AnalysisResult["repos"][number]["manifests"]>;
}

export function crossRepoLink(
  fromRepoId: string,
  toRepoId: string,
  kind: CrossRepoLink["kind"],
  detail: string,
  evidence: AnalyzerEvidence[],
  confidence: AnalyzerConfidence,
): CrossRepoLink {
  return {
    id: `l-${createHash(`${fromRepoId}->${toRepoId}:${kind}:${detail}`).slice(0, 12)}`,
    fromRepoId,
    toRepoId,
    kind,
    detail,
    evidence,
    confidence,
  };
}

export class CrossRepoLinker {
  link(input: LinkInput): { links: CrossRepoLink[]; graph: AnalysisResult["dependencyGraph"]; warnings: Warning[] } {
    const links: CrossRepoLink[] = [];
    const warnings: Warning[] = [];
    const repoIds = input.repos.map((r) => r.repoId);

    // 1. HTTP: match client calls to server routes and specs. Both sides are
    // prefix-stripped so /orders (client) matches /api/v1/orders (server).
    const routeIndex: { repoId: string; method?: string; path: string; evidence: AnalyzerEvidence }[] = [];
    for (const repoId of repoIds) {
      for (const r of input.serverRoutes[repoId] ?? []) {
        routeIndex.push({ repoId, method: r.method, path: normalizeApiPath(r.pathTemplate), evidence: { repoId, path: r.sourcePath, lines: r.lines, extractorId: "api" } });
      }
      for (const s of input.apiSpecs[repoId] ?? []) {
        if (s.method) routeIndex.push({ repoId, method: s.method, path: normalizeApiPath(s.pathTemplate), evidence: { repoId, path: s.sourcePath, extractorId: "api" } });
      }
    }

    for (const repoId of repoIds) {
      for (const call of input.clientCalls[repoId] ?? []) {
        const callPath = normalizeApiPath(call.pathTemplate);
        const matches = routeIndex.filter((r) => r.repoId !== repoId && r.path === callPath && (!call.method || !r.method || r.method === call.method));
        if (matches.length > 0) {
          const target = matches[0];
          const confidence: AnalyzerConfidence =
            call.method && target.method && call.method === target.method ? "high"
              : call.method && target.method ? "medium"
                : "medium";
          links.push(crossRepoLink(
            repoId, target.repoId, "http",
            `${repoId} calls ${target.repoId} ${call.method ?? "ANY"} ${call.pathTemplate} (client lib: ${call.library})`,
            [{ repoId, path: call.sourcePath, lines: call.lines, extractorId: "api" }, target.evidence],
            confidence,
          ));
        } else if (routeIndex.length > 0) {
          const prefixMatches = routeIndex.filter((r) => r.repoId !== repoId && (callPath.startsWith(r.path) || r.path.startsWith(callPath)));
          if (prefixMatches.length > 0 && callPath !== "/" ) {
            const target = prefixMatches[0];
            links.push(crossRepoLink(
              repoId, target.repoId, "http",
              `${repoId} calls ${target.repoId} ${call.method ?? "ANY"} ${call.pathTemplate} (prefix match to ${target.path})`,
              [{ repoId, path: call.sourcePath, lines: call.lines, extractorId: "api" }, target.evidence],
              "low",
            ));
          } else {
            warnings.push({ repoId, message: `Unmatched client call: ${call.method} ${call.pathTemplate} in ${call.sourcePath} — no server route found in other repos.`, severity: "info" });
          }
        }
      }
    }

    // Routes that no one calls: warnings
    for (const route of routeIndex) {
      const called = links.some((l) => l.toRepoId === route.repoId && l.detail.includes(route.path));
      if (!called && route.method) {
        warnings.push({ repoId: route.repoId, message: `Server route ${route.method} ${route.path} in ${route.repoId} has no detected consumer in the analyzed repos.`, severity: "info" });
      }
    }

    // 2. Shared contracts: same internal package name, path/file deps between repos.
    for (const a of repoIds) {
      for (const b of repoIds) {
        if (a >= b) continue;
        const aDeps = (input.manifests[a] ?? []).flatMap((m) => m.dependencies);
        const bDeps = (input.manifests[b] ?? []).flatMap((m) => m.dependencies);
        // path/file/workspace deps referencing the other repo
        for (const dep of aDeps) {
          const version = dep.version ?? "";
          if (/^(\.\.?\/|file:)/.test(version)) {
            const other = repoIds.find((r) => r !== a && version.includes(r));
            if (other) {
              links.push(crossRepoLink(a, other, "package", `${a} references ${other} via a path dependency (${dep.name}: ${version})`, [], "high"));
            }
          }
        }
        // same internal package name
        const sharedNames = bDeps.filter((d) => aDeps.some((x) => x.name === d.name));
        if (sharedNames.length > 0 && !links.some((l) => (l.fromRepoId === a && l.toRepoId === b) || (l.fromRepoId === b && l.toRepoId === a))) {
          links.push(crossRepoLink(a, b, "contract", `${a} and ${b} share ${sharedNames.length} common internal package dependencies`, [], "low"));
        }
      }
    }

    // 3. Shared infrastructure: env var names, compose services, data stores.
    for (const a of repoIds) {
      for (const b of repoIds) {
        if (a >= b) continue;
        const aEnv = new Set(input.envVarNames[a] ?? []);
        const bEnv = new Set(input.envVarNames[b] ?? []);
        const sharedEnv = [...aEnv].filter((v) => bEnv.has(v));
        if (sharedEnv.length > 0) {
          links.push(crossRepoLink(a, b, "event", `${a} and ${b} share environment variable names: ${sharedEnv.slice(0, 5).join(", ")}`, [], "medium"));
        }
        const aStores = (input.dataStores[a] ?? []).map((s) => s.name);
        const bStores = (input.dataStores[b] ?? []).map((s) => s.name);
        const sharedStores = aStores.filter((s) => bStores.includes(s));
        if (sharedStores.length > 0) {
          links.push(crossRepoLink(a, b, "database", `${a} and ${b} both use ${sharedStores.join(", ")}`, [], "high"));
        }
        const aSvcs = new Set(input.composeServices[a] ?? []);
        const bSvcs = new Set(input.composeServices[b] ?? []);
        const sharedSvc = [...aSvcs].filter((v) => bSvcs.has(v));
        if (sharedSvc.length > 0) {
          links.push(crossRepoLink(a, b, "event", `${a} and ${b} share docker-compose services: ${sharedSvc.join(", ")}`, [], "medium"));
        }
      }
    }

    // Deduplicate by from+to+kind keeping highest confidence.
    const ranked: Record<AnalyzerConfidence, number> = { high: 3, medium: 2, low: 1 };
    const deduped = new Map<string, CrossRepoLink>();
    for (const link of links) {
      const key = `${link.fromRepoId}->${link.toRepoId}:${link.kind}`;
      const existing = deduped.get(key);
      if (!existing || ranked[link.confidence] > ranked[existing.confidence]) deduped.set(key, link);
    }
    const finalLinks = [...deduped.values()].sort((a, b) => a.id.localeCompare(b.id));

    // Graph
    const edges = finalLinks.map((l) => ({ from: l.fromRepoId, to: l.toRepoId, kind: l.kind, evidence: l.evidence, confidence: l.confidence }));
    const nodes = repoIds.map((repoId) => ({ repoId, role: input.repos.find((r) => r.repoId === repoId)?.rootPath ?? repoId }));

    return { links: finalLinks, graph: { nodes, edges }, warnings };
  }

  // Topological sort hint: providers (backends) before consumers (frontends).
  static topologicalOrder(repoIds: string[], edges: AnalysisResult["dependencyGraph"]["edges"]): string[] {
    const inDegree = new Map(repoIds.map((r) => [r, 0]));
    const adjacency = new Map<string, string[]>();
    for (const e of edges) {
      // edge from consumer to provider; topological order puts provider first,
      // so for sorting we invert: provider depends on nothing.
      adjacency.set(e.to, [...(adjacency.get(e.to) ?? []), e.from]);
      inDegree.set(e.from, (inDegree.get(e.from) ?? 0) + 1);
    }
    const queue = repoIds.filter((r) => (inDegree.get(r) ?? 0) === 0).sort();
    const order: string[] = [];
    while (queue.length > 0) {
      const node = queue.shift()!;
      order.push(node);
      for (const dep of adjacency.get(node) ?? []) {
        const d = (inDegree.get(dep) ?? 1) - 1;
        inDegree.set(dep, d);
        if (d === 0) queue.push(dep);
      }
    }
    for (const r of repoIds) if (!order.includes(r)) order.push(r);
    return order;
  }
}
