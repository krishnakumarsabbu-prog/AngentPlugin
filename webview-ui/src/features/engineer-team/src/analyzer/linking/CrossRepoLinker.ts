// CrossRepoLinker (A1, A2): matches client calls to server routes across ALL repos
// (including same-repo fullstack apps), resolves base URLs & proxies, classifies external
// services, and groups unmatched calls into ONE single info item.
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

function candidatePathsForCall(
  rawPath: string,
  basePath: string,
  proxies: { prefix: string }[],
  baseUrls: string[],
): string[] {
  const out = new Set<string>([basePath]);
  for (const p of proxies) {
    const normPrefix = normalizeApiPath(p.prefix);
    if (normPrefix !== "/" && basePath.startsWith(normPrefix + "/")) {
      out.add(basePath.slice(normPrefix.length) || "/");
    }
    if (normPrefix !== "/" && !basePath.startsWith(normPrefix)) {
      out.add(normalizeApiPath(`${p.prefix}/${rawPath.replace(/^\//, "")}`));
    }
  }
  for (const b of baseUrls) {
    const normBase = normalizeApiPath(b);
    if (normBase !== "/" && basePath.startsWith(normBase + "/")) {
      out.add(basePath.slice(normBase.length) || "/");
    }
  }
  return [...out];
}

export class CrossRepoLinker {
  link(input: LinkInput): { links: CrossRepoLink[]; graph: AnalysisResult["dependencyGraph"]; warnings: Warning[] } {
    const links: CrossRepoLink[] = [];
    const warnings: Warning[] = [];
    const repoIds = input.repos.map((r) => r.repoId);

    // 1. Build server route & OpenAPI spec index across ALL repos (including same-repo).
    const routeIndex: { repoId: string; method?: string; path: string; evidence: AnalyzerEvidence }[] = [];
    for (const repoId of repoIds) {
      for (const r of input.serverRoutes[repoId] ?? []) {
        routeIndex.push({
          repoId,
          method: r.method,
          path: normalizeApiPath(r.pathTemplate),
          evidence: { repoId, path: r.sourcePath, lines: r.lines, extractorId: "api" },
        });
      }
      for (const s of input.apiSpecs[repoId] ?? []) {
        if (s.method) {
          routeIndex.push({
            repoId,
            method: s.method,
            path: normalizeApiPath(s.pathTemplate),
            evidence: { repoId, path: s.sourcePath, extractorId: "api" },
          });
        }
      }
    }

    const unmatchedCalls: { repoId: string; method: string; path: string; sourcePath: string }[] = [];

    for (const repoId of repoIds) {
      const repo = input.repos.find((r) => r.repoId === repoId);
      const proxies = repo?.proxies ?? [];
      const baseUrls = repo?.baseUrls ?? [];

      // External SDKs declared in repo
      for (const ext of repo?.externalServices ?? []) {
        links.push(
          crossRepoLink(
            repoId,
            `external:${ext.name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
            "external",
            `${repoId} integrates external ${ext.kind} service ${ext.name}`,
            [{ repoId, path: ext.evidencePath, extractorId: "api" }],
            "high",
          ),
        );
      }

      for (const call of input.clientCalls[repoId] ?? []) {
        if (call.isExternal) {
          const targetId = `external:${(call.externalHost ?? "external").toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
          links.push(
            crossRepoLink(
              repoId,
              targetId,
              "external",
              `${repoId} calls external service ${call.externalHost ?? call.rawPath} (${call.method ?? "GET"})`,
              [{ repoId, path: call.sourcePath, lines: call.lines, extractorId: "api" }],
              "high",
            ),
          );
          continue;
        }

        const baseCallPath = normalizeApiPath(call.pathTemplate);
        const candidates = candidatePathsForCall(call.rawPath, baseCallPath, proxies, baseUrls);
        // Prefer other repos first for cross-repo links, or allow same-repo matches cleanly
        const exactMatches = routeIndex.filter(
          (r) => candidates.includes(r.path) && (!call.method || !r.method || r.method === call.method),
        );

        if (exactMatches.length > 0) {
          const target = exactMatches.find((m) => m.repoId !== repoId) ?? exactMatches[0];
          const confidence: AnalyzerConfidence =
            call.method && target.method && call.method === target.method ? "high" : "medium";
          const sameRepoNote = target.repoId === repoId ? " (same-repo fullstack)" : "";
          links.push(
            crossRepoLink(
              repoId,
              target.repoId,
              "http",
              `${repoId} calls ${target.repoId}${sameRepoNote} ${call.method ?? "ANY"} ${call.pathTemplate} (client lib: ${call.library})`,
              [{ repoId, path: call.sourcePath, lines: call.lines, extractorId: "api" }, target.evidence],
              confidence,
            ),
          );
          continue;
        }

        const prefixMatches = routeIndex.filter(
          (r) =>
            baseCallPath !== "/" &&
            candidates.some((cp) => (cp !== "/" && (cp.startsWith(r.path + "/") || r.path.startsWith(cp + "/")))),
        );
        if (prefixMatches.length > 0) {
          const target = prefixMatches.find((m) => m.repoId !== repoId) ?? prefixMatches[0];
          links.push(
            crossRepoLink(
              repoId,
              target.repoId,
              "http",
              `${repoId} calls ${target.repoId} ${call.method ?? "ANY"} ${call.pathTemplate} (prefix match to ${target.path})`,
              [{ repoId, path: call.sourcePath, lines: call.lines, extractorId: "api" }, target.evidence],
              "low",
            ),
          );
        } else {
          unmatchedCalls.push({
            repoId,
            method: call.method ?? "GET",
            path: call.pathTemplate,
            sourcePath: call.sourcePath,
          });
        }
      }
    }

    // A1: Group ALL unmatched client calls into ONE single info item (never one line per call).
    if (unmatchedCalls.length > 0) {
      const grouped = new Map<string, { methods: Set<string>; count: number }>();
      for (const c of unmatchedCalls) {
        const baseSegment = "/" + (c.path.split("/").filter(Boolean)[0] ?? "");
        const key = `${c.sourcePath} :: ${baseSegment}`;
        const entry = grouped.get(key) ?? { methods: new Set<string>(), count: 0 };
        entry.methods.add(`${c.method} ${c.path}`);
        entry.count++;
        grouped.set(key, entry);
      }
      const details = [...grouped.entries()].map(
        ([k, v]) => `${k} (${v.count} call${v.count === 1 ? "" : "s"}: ${[...v.methods].slice(0, 4).join(", ")}${v.methods.size > 4 ? ", …" : ""})`,
      );
      warnings.push({
        severity: "info",
        code: "unmatched-client-calls",
        message: `API coverage: ${unmatchedCalls.length} client call${unmatchedCalls.length === 1 ? "" : "s"} have no matching server route in the selected repos`,
        details,
        hint: "Add the backend repo, or check proxy and base URL settings.",
      });
    }

    // A1: Group uncalled server routes into ONE single info item.
    const uncalledRoutes = routeIndex.filter(
      (route) => route.method && !links.some((l) => l.toRepoId === route.repoId && l.detail.includes(route.path)),
    );
    if (uncalledRoutes.length > 0) {
      const details = uncalledRoutes
        .slice(0, 25)
        .map((r) => `${r.evidence.path}: ${r.method} ${r.path}`);
      if (uncalledRoutes.length > 25) details.push(`... and ${uncalledRoutes.length - 25} more route(s)`);
      warnings.push({
        severity: "info",
        code: "uncalled-server-routes",
        message: `API coverage: ${uncalledRoutes.length} server route${uncalledRoutes.length === 1 ? "" : "s"} have no detected client consumer in the selected repos`,
        details,
        hint: "Expected for public/webhook/admin APIs or when frontend lives in another repo.",
      });
    }

    // 2. Shared contracts: internal package path deps.
    for (const a of repoIds) {
      for (const b of repoIds) {
        if (a >= b) continue;
        const aDeps = (input.manifests[a] ?? []).flatMap((m) => m.dependencies);
        const bDeps = (input.manifests[b] ?? []).flatMap((m) => m.dependencies);
        for (const dep of aDeps) {
          const version = dep.version ?? "";
          if (/^(\.\.?\/|file:)/.test(version)) {
            const other = repoIds.find((r) => r !== a && version.includes(r));
            if (other) {
              links.push(crossRepoLink(a, other, "package", `${a} references ${other} via a path dependency (${dep.name}: ${version})`, [], "high"));
            }
          }
        }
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

    const edges = finalLinks.map((l) => ({ from: l.fromRepoId, to: l.toRepoId, kind: l.kind, evidence: l.evidence, confidence: l.confidence }));
    const nodes = repoIds.map((repoId) => ({ repoId, role: input.repos.find((r) => r.repoId === repoId)?.rootPath ?? repoId }));

    return { links: finalLinks, graph: { nodes, edges }, warnings };
  }

  static topologicalOrder(repoIds: string[], edges: AnalysisResult["dependencyGraph"]["edges"]): string[] {
    const inDegree = new Map(repoIds.map((r) => [r, 0]));
    const adjacency = new Map<string, string[]>();
    for (const e of edges) {
      if (e.from === e.to || e.to.startsWith("external:")) continue;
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
