// SyncPlanner (spec 9): re-analyzes, diffs findings (via diffSnapshots),
// and computes file-level diff against the installed manifest (flagging user-edited conflicts).

import type { AnalysisResult } from "../analyzer/core/types";
import { diffSnapshots, type SnapshotDiff } from "../analyzer/snapshot/AnalysisSnapshot";
import type { PackFile } from "../../types";
import { planDiff, type DiffPlan } from "./DiffPlanner";
import type { WritableFsAdapter } from "./WritableFsAdapter";

export interface SyncPlan {
  findingDiff: SnapshotDiff;
  fileDiff: DiffPlan;
  hasChanges: boolean;
  conflictFiles: string[];
}

export async function planSync(
  fs: WritableFsAdapter,
  previousAnalysis: AnalysisResult,
  nextAnalysis: AnalysisResult,
  nextPackFiles: PackFile[],
): Promise<SyncPlan> {
  const findingDiff = diffSnapshots(previousAnalysis, nextAnalysis);
  const fileDiff = await planDiff(fs, nextPackFiles);
  const conflictFiles = fileDiff.entries.filter((e) => e.status === "conflict").map((e) => e.path);
  const hasChanges =
    findingDiff.added.length > 0 ||
    findingDiff.removed.length > 0 ||
    findingDiff.changed.length > 0 ||
    fileDiff.counts.create > 0 ||
    fileDiff.counts.modify > 0 ||
    fileDiff.counts.conflict > 0;

  return {
    findingDiff,
    fileDiff,
    hasChanges,
    conflictFiles,
  };
}
