// Install utilities: path guard, reachability check (spec 8), delimited CLAUDE.md merge,
// and line-level diff formatting.

import { normalizePath, PathGuardError } from "../analyzer/core/PathGuard";
import type { InstallMode, RepoSummary } from "../../types";

export const CLAUDE_BEGIN_PREFIX = "<!-- agentforge-team:begin";
export const CLAUDE_END_MARKER = "<!-- agentforge-team:end -->";

export function assertSafeInstallPath(relPath: string): string {
  const norm = normalizePath(relPath);
  if (!norm) {
    throw new PathGuardError(`Invalid empty install path: "${relPath}"`);
  }
  return norm;
}

export interface ReachabilityReport {
  mode: InstallMode;
  editableRepos: string[];
  readOnlyRepos: string[];
  warnings: string[];
  summary: string;
}

export function checkReachability(
  mode: InstallMode,
  repos: RepoSummary[],
  homeRepoId?: string,
): ReachabilityReport {
  const names = repos.map((r) => r.name);
  if (mode === "workspace-root") {
    const paths = repos.map((r) => r.path);
    const sharesParent = paths.length <= 1 || paths.every((p) => p.includes("/") || p.includes("\\"));
    return {
      mode,
      editableRepos: names,
      readOnlyRepos: [],
      warnings: sharesParent
        ? []
        : ["Selected repos may not share a common parent folder; open a multi-root workspace in your target tool."],
      summary: `Workspace-root install: orchestrator can reach and coordinate edits across all ${repos.length} repo(s) (${names.join(", ")}).`,
    };
  }

  if (mode === "per-repo") {
    const home = repos.find((r) => r.id === homeRepoId) ?? repos[0];
    const others = repos.filter((r) => r.id !== home?.id).map((r) => r.name);
    return {
      mode,
      editableRepos: home ? [home.name] : [],
      readOnlyRepos: others,
      warnings: others.length
        ? [
            `Per-repo mode installs the orchestrator in "${home?.name}". Cross-repo targets (${others.join(", ")}) are out-of-reach for direct editing from this root and receive handoff notes instead.`,
          ]
        : [],
      summary: home
        ? `Per-repo install: "${home.name}" is directly editable; ${others.length} sibling repo(s) receive handoff briefs.`
        : "Per-repo install: no repos selected.",
    };
  }

  return {
    mode,
    editableRepos: names,
    readOnlyRepos: [],
    warnings: [
      "User-level install makes these agents visible across all projects in your user profile. Path guards limit scope, but workspace-root is recommended to avoid polluting unrelated repos.",
    ],
    summary: `User-level install: available globally across projects; path guards restrict writes to ${names.join(", ") || "configured repos"}.`,
  };
}

export function mergeDelimitedBlock(existing: string | null, block: string): string {
  if (!existing || existing.trim() === "") {
    return block + "\n";
  }
  const beginIdx = existing.indexOf(CLAUDE_BEGIN_PREFIX);
  const endIdx = existing.indexOf(CLAUDE_END_MARKER);
  if (beginIdx !== -1 && endIdx !== -1 && endIdx > beginIdx) {
    const afterEnd = endIdx + CLAUDE_END_MARKER.length;
    const before = existing.slice(0, beginIdx);
    const after = existing.slice(afterEnd);
    return `${before}${block}${after}`;
  }
  const sep = existing.endsWith("\n") ? "\n" : "\n\n";
  return `${existing}${sep}${block}\n`;
}

export function stripDelimitedBlock(existing: string): string {
  const beginIdx = existing.indexOf(CLAUDE_BEGIN_PREFIX);
  const endIdx = existing.indexOf(CLAUDE_END_MARKER);
  if (beginIdx === -1 || endIdx === -1 || endIdx <= beginIdx) {
    return existing;
  }
  const before = existing.slice(0, beginIdx).replace(/\n+$/, "");
  const after = existing.slice(endIdx + CLAUDE_END_MARKER.length).replace(/^\n+/, "");
  if (!before && !after) return "";
  if (!before) return after + "\n";
  if (!after) return before + "\n";
  return `${before}\n\n${after}\n`;
}

export function computeLineDiff(before: string | null, after: string, maxLines = 80): string {
  if (before === null) {
    const added = after.split("\n").slice(0, maxLines).map((l) => `+ ${l}`);
    return added.join("\n") + (after.split("\n").length > maxLines ? "\n... (truncated)" : "");
  }
  if (before === after) return "(identical)";
  const aLines = before.split("\n");
  const bLines = after.split("\n");
  const out: string[] = [];
  const max = Math.max(aLines.length, bLines.length);
  for (let i = 0; i < max && out.length < maxLines; i++) {
    const a = aLines[i];
    const b = bLines[i];
    if (a === b) {
      if (out.length > 0 && out.length < maxLines) out.push(`  ${a ?? ""}`);
      continue;
    }
    if (a !== undefined) out.push(`- ${a}`);
    if (b !== undefined) out.push(`+ ${b}`);
  }
  if (out.length >= maxLines) out.push("... (diff truncated)");
  return out.join("\n");
}
