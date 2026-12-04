// Deterministic ArchitectureDiagramGenerator (A4): produces ARCHITECTURE.md
// and up to 6 structured Mermaid diagrams from RepoFacts and CrossRepoLinks.
// Caps each diagram at 40 nodes, escapes labels, and omits empty diagrams with a note.

import type { AnalysisResult } from "../analyzer/core/types";

export const MAX_MERMAID_NODES = 40;

export interface GeneratedDiagram {
  id: string;
  title: string;
  description: string;
  mermaid: string;
  evidencePaths: string[];
}

export interface ArchitectureBundle {
  markdown: string;
  diagrams: GeneratedDiagram[];
  omittedNotes: string[];
}

export function escapeMermaidLabel(raw: string): string {
  return raw
    .replace(/["`<>[\]{};#]/g, " ")
    .replace(/\r?\n+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 64);
}

function safeId(prefix: string, raw: string, idx: number): string {
  const clean = raw.replace(/[^a-zA-Z0-9_]/g, "_").replace(/^_+/, "");
  return `${prefix}_${clean || "n"}_${idx}`.slice(0, 40);
}

export function generateArchitecture(result: AnalysisResult): ArchitectureBundle {
  const diagrams: GeneratedDiagram[] = [];
  const omittedNotes: string[] = [];

  // 1. System context / containers
  {
    const lines: string[] = ["flowchart LR"];
    const evidence = new Set<string>();
    let nodeCount = 0;

    for (let i = 0; i < result.repos.length && nodeCount < MAX_MERMAID_NODES; i++) {
      const r = result.repos[i];
      const rid = safeId("repo", r.repoId, i);
      const stack = r.frameworks.slice(0, 2).map((f) => f.name).join(" + ") || r.languages[0]?.name || "Service";
      lines.push(`  ${rid}["${escapeMermaidLabel(`${r.label} (${stack})`)}"]`);
      nodeCount++;
      r.manifests.forEach((m) => evidence.add(m.path));

      for (let j = 0; j < r.dataStores.length && nodeCount < MAX_MERMAID_NODES; j++) {
        const ds = r.dataStores[j];
        const did = safeId("ds", `${r.repoId}_${ds.name}`, j);
        lines.push(`  ${did}[("${escapeMermaidLabel(`${ds.name} (${ds.kind})`)}")]`);
        lines.push(`  ${rid} --> ${did}`);
        nodeCount++;
        evidence.add(ds.evidencePath);
      }

      for (let k = 0; k < (r.externalServices?.length ?? 0) && nodeCount < MAX_MERMAID_NODES; k++) {
        const ext = r.externalServices![k];
        const eid = safeId("ext", ext.name, k);
        lines.push(`  ${eid}{{"${escapeMermaidLabel(`External: ${ext.name}`)}"}}`);
        lines.push(`  ${rid} -.-> ${eid}`);
        nodeCount++;
        evidence.add(ext.evidencePath);
      }
    }

    if (result.repos.length > 0 && nodeCount > 0) {
      diagrams.push({
        id: "system-context",
        title: "System Context & Containers",
        description: "Analyzed repositories, primary stacks, data stores, and external service integrations.",
        mermaid: lines.join("\n"),
        evidencePaths: [...evidence].slice(0, 20),
      });
    } else {
      omittedNotes.push("System Context diagram omitted: no repositories scanned.");
    }
  }

  // 2. Per-repo module / layer breakdown
  {
    const reposWithLayers = result.repos.filter((r) => r.layering.length > 0 || (r.moduleTree[0]?.children?.length ?? 0) > 0);
    if (reposWithLayers.length === 0) {
      omittedNotes.push("Module & Layer diagram omitted: no layered modules detected.");
    } else {
      const lines: string[] = ["flowchart TB"];
      const evidence = new Set<string>();
      let nodeCount = 0;
      for (let i = 0; i < reposWithLayers.length && nodeCount < MAX_MERMAID_NODES; i++) {
        const r = reposWithLayers[i];
        const rid = safeId("modroot", r.repoId, i);
        lines.push(`  subgraph ${rid}["${escapeMermaidLabel(r.label)}"]`);
        const items = r.layering.length > 0 ? r.layering : r.moduleTree[0]?.children.map((c) => c.name) ?? [];
        const shown = items.slice(0, Math.max(1, MAX_MERMAID_NODES - nodeCount - 1));
        shown.forEach((layer, li) => {
          lines.push(`    ${safeId("lyr", `${r.repoId}_${layer}`, li)}["${escapeMermaidLabel(layer)}"]`);
          nodeCount++;
        });
        if (items.length > shown.length) {
          lines.push(`    ${safeId("more", r.repoId, i)}["+${items.length - shown.length} more"]`);
          nodeCount++;
        }
        lines.push("  end");
        r.manifests.forEach((m) => evidence.add(m.path));
      }
      diagrams.push({
        id: "module-layers",
        title: "Module & Layer Breakdown",
        description: "Detected directory layers and top-level modules per repository.",
        mermaid: lines.join("\n"),
        evidencePaths: [...evidence].slice(0, 20),
      });
    }
  }

  // 3. Request flow: client/frontend -> endpoints -> data stores
  {
    const totalEndpoints = result.repos.reduce((n, r) => n + r.serverRoutes.length, 0);
    const totalClients = result.repos.reduce((n, r) => n + r.clientCalls.length, 0);
    if (totalEndpoints === 0 && totalClients === 0) {
      omittedNotes.push("Request Flow diagram omitted: no client API calls or server endpoints detected.");
    } else {
      const lines: string[] = ["flowchart LR"];
      const evidence = new Set<string>();
      let nodeCount = 0;

      for (const r of result.repos) {
        const clients = r.clientCalls.filter((c) => !c.isExternal).slice(0, 8);
        const routes = r.serverRoutes.slice(0, 12);
        const stores = r.dataStores.slice(0, 5);

        clients.forEach((c, idx) => {
          if (nodeCount >= MAX_MERMAID_NODES) return;
          const cid = safeId("cl", `${r.repoId}_${idx}`, idx);
          lines.push(`  ${cid}["${escapeMermaidLabel(`${c.method ?? "GET"} ${c.pathTemplate}`)}"]`);
          nodeCount++;
          evidence.add(c.sourcePath);
        });
        routes.forEach((rt, idx) => {
          if (nodeCount >= MAX_MERMAID_NODES) return;
          const eid = safeId("ep", `${r.repoId}_${idx}`, idx);
          lines.push(`  ${eid}["${escapeMermaidLabel(`${rt.method ?? "ANY"} ${rt.pathTemplate}`)}"]`);
          nodeCount++;
          evidence.add(rt.sourcePath);
        });
        stores.forEach((st, idx) => {
          if (nodeCount >= MAX_MERMAID_NODES) return;
          const sid = safeId("st", `${r.repoId}_${idx}`, idx);
          lines.push(`  ${sid}[("${escapeMermaidLabel(st.name)}")]`);
          nodeCount++;
          routes.slice(0, 4).forEach((_, rIdx) => {
            lines.push(`  ${safeId("ep", `${r.repoId}_${rIdx}`, rIdx)} --> ${sid}`);
          });
        });

        // Connect HTTP links if available
        const httpLinks = result.crossRepoLinks.filter((l) => l.kind === "http");
        if (httpLinks.length > 0 && clients.length > 0 && routes.length > 0) {
          lines.push(`  ${safeId("cl", `${r.repoId}_0`, 0)} --> ${safeId("ep", `${r.repoId}_0`, 0)}`);
        }
      }

      diagrams.push({
        id: "request-flow",
        title: "Request Flow",
        description: "Client API calls, server route handlers, and backing data stores.",
        mermaid: lines.join("\n"),
        evidencePaths: [...evidence].slice(0, 20),
      });
    }
  }

  // 4. Data model ER diagram
  {
    const entities = result.repos.flatMap((r) => r.entities);
    if (entities.length === 0) {
      omittedNotes.push("Data Model ER diagram omitted: no ORM entities or schema models detected.");
    } else {
      const lines: string[] = ["erDiagram"];
      const evidence = new Set<string>();
      const capped = entities.slice(0, Math.min(20, MAX_MERMAID_NODES));
      for (const ent of capped) {
        const ename = ent.name.replace(/[^a-zA-Z0-9_]/g, "_") || "Entity";
        lines.push(`  ${ename} {`);
        for (const f of ent.fields.slice(0, 8)) {
          const fname = f.replace(/[^a-zA-Z0-9_]/g, "_") || "field";
          lines.push(`    string ${fname}`);
        }
        lines.push("  }");
        evidence.add(ent.sourcePath);
      }
      diagrams.push({
        id: "data-model",
        title: "Data Model (ER Diagram)",
        description: "Detected entities, ORM models, and fields.",
        mermaid: lines.join("\n"),
        evidencePaths: [...evidence].slice(0, 20),
      });
    }
  }

  // 5. Cross-repo / service dependency graph
  {
    if (result.dependencyGraph.edges.length === 0) {
      omittedNotes.push("Dependency Graph diagram omitted: no cross-repo or external service edges detected.");
    } else {
      const lines: string[] = ["flowchart LR"];
      const evidence = new Set<string>();
      const edges = result.dependencyGraph.edges.slice(0, MAX_MERMAID_NODES);
      edges.forEach((e, idx) => {
        const fromId = safeId("dep", e.from, 0);
        const toId = safeId("dep", e.to, 1);
        lines.push(`  ${fromId}["${escapeMermaidLabel(e.from)}"] -->|${escapeMermaidLabel(e.kind)}| ${toId}["${escapeMermaidLabel(e.to)}"]`);
        e.evidence.forEach((ev) => evidence.add(ev.path));
        void idx;
      });
      diagrams.push({
        id: "dependency-graph",
        title: "Service & Cross-Repo Dependency Graph",
        description: "HTTP, contract, database, event, and external service dependencies.",
        mermaid: lines.join("\n"),
        evidencePaths: [...evidence].slice(0, 20),
      });
    }
  }

  // 6. CI/CD pipeline flow
  {
    const ciList = result.repos.flatMap((r) => r.ci.map((c) => ({ repo: r.label, ...c })));
    if (ciList.length === 0) {
      omittedNotes.push("CI/CD Pipeline diagram omitted: no CI workflow configurations detected.");
    } else {
      const lines: string[] = ["flowchart LR"];
      const evidence = new Set<string>();
      let nodeCount = 0;
      ciList.forEach((c, ciIdx) => {
        if (nodeCount >= MAX_MERMAID_NODES) return;
        const trig = safeId("trig", `${ciIdx}`, 0);
        lines.push(`  ${trig}["${escapeMermaidLabel(`${c.repo}: ${c.triggers.join(", ") || c.platform}`)}"]`);
        nodeCount++;
        c.jobs.slice(0, 8).forEach((job, jIdx) => {
          if (nodeCount >= MAX_MERMAID_NODES) return;
          const jid = safeId("job", `${ciIdx}_${jIdx}`, jIdx);
          lines.push(`  ${jid}["${escapeMermaidLabel(job)}"]`);
          lines.push(`  ${trig} --> ${jid}`);
          nodeCount++;
        });
        evidence.add(c.path);
      });
      diagrams.push({
        id: "cicd-flow",
        title: "CI/CD Pipeline Flow",
        description: "Detected workflow triggers and jobs.",
        mermaid: lines.join("\n"),
        evidencePaths: [...evidence].slice(0, 20),
      });
    }
  }

  const mdLines: string[] = [
    "# Architecture Diagrams",
    "",
    `_Generated deterministically from repository facts for ${result.repos.map((r) => r.label).join(", ")}._`,
    "",
  ];
  for (const d of diagrams) {
    mdLines.push(`## ${d.title}`);
    mdLines.push("");
    mdLines.push(d.description);
    mdLines.push("");
    mdLines.push("```mermaid");
    mdLines.push(d.mermaid);
    mdLines.push("```");
    mdLines.push("");
  }
  if (omittedNotes.length > 0) {
    mdLines.push("## Omitted Diagrams");
    mdLines.push("");
    for (const note of omittedNotes) mdLines.push(`- ${note}`);
    mdLines.push("");
  }

  return {
    markdown: mdLines.join("\n"),
    diagrams,
    omittedNotes,
  };
}
