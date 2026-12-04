// Snapshot: serializable analysis result plus finding-level diff for re-sync.
import type { AnalysisResult, AnalyzerFinding } from "../core/types";

export function createSnapshot(result: AnalysisResult): string {
  return JSON.stringify({
    analyzerVersion: result.analyzerVersion,
    repos: result.repos.map((r) => ({ repoId: r.repoId, label: r.label })),
    findings: [...result.findings].sort((a, b) => a.id.localeCompare(b.id)),
    crossRepoLinks: [...result.crossRepoLinks].sort((a, b) => a.id.localeCompare(b.id)),
  }, null, 2);
}

export interface SnapshotDiff {
  added: AnalyzerFinding[];
  removed: AnalyzerFinding[];
  changed: { before: AnalyzerFinding; after: AnalyzerFinding }[];
}

export function diffSnapshots(before: AnalysisResult, after: AnalysisResult): SnapshotDiff {
  const beforeById = new Map(before.findings.map((f) => [f.id, f]));
  const afterById = new Map(after.findings.map((f) => [f.id, f]));

  const added: AnalyzerFinding[] = [];
  const removed: AnalyzerFinding[] = [];
  const changed: { before: AnalyzerFinding; after: AnalyzerFinding }[] = [];

  for (const [id, f] of afterById) {
    const prev = beforeById.get(id);
    if (!prev) {
      added.push(f);
      continue;
    }
    if (JSON.stringify(stripStatus(prev)) !== JSON.stringify(stripStatus(f))) {
      changed.push({ before: prev, after: f });
    }
  }
  for (const [id, f] of beforeById) {
    if (!afterById.has(id)) removed.push(f);
  }

  return { added, removed, changed };
}

function stripStatus(f: AnalyzerFinding): Omit<AnalyzerFinding, "status"> {
  const { status: _status, ...rest } = f;
  return rest;
}
