// DiffPlanner (spec 9): compares a FileSet against target disk + recorded manifest,
// classifying every file as create | identical | modify | conflict.

import { createHash } from "../analyzer/core/Hash";
import type { PackFile } from "../../types";
import type { WritableFsAdapter } from "./WritableFsAdapter";
import { assertSafeInstallPath, computeLineDiff, mergeDelimitedBlock, CLAUDE_BEGIN_PREFIX } from "./InstallUtils";

export const MANIFEST_PATH = ".agentforge-team-pack.json";

export interface RecordedManifest {
  packId: string;
  version: string;
  platform: string;
  installMode: string;
  generatorVersion?: string;
  guardrailLibrary?: string;
  guardrailHash?: string;
  sourceReportHash?: string;
  agents?: string[];
  files: { path: string; kind: string; hash: string }[];
}

export type DiffStatus = "create" | "identical" | "modify" | "conflict";

export interface PlannedFileDiff {
  path: string;
  kind: PackFile["kind"];
  status: DiffStatus;
  reason: string;
  existingContent: string | null;
  targetContent: string;
  diffPreview: string;
  inManifest: boolean;
}

export interface DiffPlan {
  entries: PlannedFileDiff[];
  manifestFound: boolean;
  previousManifest: RecordedManifest | null;
  counts: Record<DiffStatus, number>;
}

export async function readManifest(fs: WritableFsAdapter): Promise<RecordedManifest | null> {
  const raw = await fs.readText(MANIFEST_PATH);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as RecordedManifest;
    if (!Array.isArray(parsed.files)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function planDiff(fs: WritableFsAdapter, files: PackFile[]): Promise<DiffPlan> {
  const previousManifest = await readManifest(fs);
  const manifestByPath = new Map<string, string>();
  if (previousManifest) {
    for (const entry of previousManifest.files) {
      manifestByPath.set(entry.path, entry.hash);
    }
  }

  const entries: PlannedFileDiff[] = [];
  const counts: Record<DiffStatus, number> = { create: 0, identical: 0, modify: 0, conflict: 0 };

  for (const f of files) {
    const safePath = assertSafeInstallPath(f.path);
    const existing = await fs.readText(safePath);

    // Special case: CLAUDE.md uses delimited block merge so existing user content stays intact.
    const isDelimitedClaude = safePath === "CLAUDE.md" && f.content.includes(CLAUDE_BEGIN_PREFIX);
    const targetContent = isDelimitedClaude ? mergeDelimitedBlock(existing, f.content) : f.content;

    if (existing === null) {
      counts.create++;
      entries.push({
        path: safePath,
        kind: f.kind,
        status: "create",
        reason: "New file",
        existingContent: null,
        targetContent,
        diffPreview: computeLineDiff(null, targetContent),
        inManifest: false,
      });
      continue;
    }

    if (existing === targetContent) {
      counts.identical++;
      entries.push({
        path: safePath,
        kind: f.kind,
        status: "identical",
        reason: "Unchanged on disk",
        existingContent: existing,
        targetContent,
        diffPreview: "(identical)",
        inManifest: manifestByPath.has(safePath),
      });
      continue;
    }

    if (isDelimitedClaude) {
      counts.modify++;
      entries.push({
        path: safePath,
        kind: f.kind,
        status: "modify",
        reason: existing.includes(CLAUDE_BEGIN_PREFIX)
          ? "Updates only the delimited agentforge-team block in CLAUDE.md"
          : "Appends delimited agentforge-team block to existing CLAUDE.md",
        existingContent: existing,
        targetContent,
        diffPreview: computeLineDiff(existing, targetContent),
        inManifest: manifestByPath.has(safePath),
      });
      continue;
    }

    const recordedHash = manifestByPath.get(safePath);
    const currentHash = createHash(existing);

    if (safePath === MANIFEST_PATH && previousManifest) {
      counts.modify++;
      entries.push({
        path: safePath,
        kind: f.kind,
        status: "modify",
        reason: "Updates installed pack manifest",
        existingContent: existing,
        targetContent,
        diffPreview: computeLineDiff(existing, targetContent),
        inManifest: true,
      });
      continue;
    }

    if (recordedHash && recordedHash === currentHash) {
      counts.modify++;
      entries.push({
        path: safePath,
        kind: f.kind,
        status: "modify",
        reason: "Managed by AgentForge manifest (unmodified by user)",
        existingContent: existing,
        targetContent,
        diffPreview: computeLineDiff(existing, targetContent),
        inManifest: true,
      });
    } else {
      counts.conflict++;
      entries.push({
        path: safePath,
        kind: f.kind,
        status: "conflict",
        reason: recordedHash
          ? "User-edited file detected (disk hash differs from manifest)"
          : "Existing file is not managed by AgentForge manifest",
        existingContent: existing,
        targetContent,
        diffPreview: computeLineDiff(existing, targetContent),
        inManifest: Boolean(recordedHash),
      });
    }
  }

  return {
    entries,
    manifestFound: previousManifest !== null,
    previousManifest,
    counts,
  };
}
