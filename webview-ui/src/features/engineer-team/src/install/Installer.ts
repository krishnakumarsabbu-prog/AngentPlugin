// Safe Pack Installer (spec 9): dry-run first, no silent overwrites,
// backups to .agentforge-backup/<timestamp>/, delimited CLAUDE.md merge, rollback on failure.

import { createHash } from "../analyzer/core/Hash";
import type { PackFile } from "../../types";
import type { WritableFsAdapter } from "./WritableFsAdapter";
import { planDiff, type DiffPlan, MANIFEST_PATH } from "./DiffPlanner";
import { assertSafeInstallPath } from "./InstallUtils";

export type ConflictAction = "skip" | "backup-and-replace" | "merge";

export interface InstallOptions {
  dryRun?: boolean;
  conflictDecisions?: Record<string, ConflictAction>;
  defaultConflictAction?: ConflictAction;
  backupTimestamp?: string;
}

export interface InstallResult {
  dryRun: boolean;
  plan: DiffPlan;
  written: string[];
  skipped: string[];
  backedUp: { from: string; backupPath: string }[];
  unresolvedConflicts: string[];
  rolledBack: boolean;
}

export async function installPack(
  fs: WritableFsAdapter,
  files: PackFile[],
  options: InstallOptions = {},
): Promise<InstallResult> {
  const plan = await planDiff(fs, files);
  const decisions = options.conflictDecisions ?? {};
  const unresolvedConflicts: string[] = [];

  for (const entry of plan.entries) {
    if (entry.status === "conflict") {
      const action = decisions[entry.path] ?? options.defaultConflictAction;
      if (!action) unresolvedConflicts.push(entry.path);
    }
  }

  if (options.dryRun || unresolvedConflicts.length > 0) {
    return {
      dryRun: true,
      plan,
      written: [],
      skipped: [],
      backedUp: [],
      unresolvedConflicts,
      rolledBack: false,
    };
  }

  const ts = options.backupTimestamp ?? new Date().toISOString().replace(/[:.]/g, "-");
  const written: string[] = [];
  const skipped: string[] = [];
  const backedUp: { from: string; backupPath: string }[] = [];
  const rollbackSnapshots: { path: string; previous: string | null }[] = [];

  try {
    for (const entry of plan.entries) {
      const safePath = assertSafeInstallPath(entry.path);

      if (entry.status === "identical") {
        skipped.push(safePath);
        continue;
      }

      if (entry.status === "conflict") {
        const action = decisions[safePath] ?? options.defaultConflictAction ?? "skip";
        if (action === "skip") {
          skipped.push(safePath);
          continue;
        }
        if (action === "backup-and-replace" && entry.existingContent !== null) {
          const backupPath = `.agentforge-backup/${ts}/${safePath}`;
          await fs.writeText(backupPath, entry.existingContent);
          backedUp.push({ from: safePath, backupPath });
        }
        // For "merge", append AgentForge section if text differs and backup first for safety
        if (action === "merge" && entry.existingContent !== null) {
          const backupPath = `.agentforge-backup/${ts}/${safePath}`;
          await fs.writeText(backupPath, entry.existingContent);
          backedUp.push({ from: safePath, backupPath });
        }
      }

      const contentToWrite =
        entry.status === "conflict" && (decisions[safePath] ?? options.defaultConflictAction) === "merge" && entry.existingContent !== null
          ? `${entry.existingContent.trimEnd()}\n\n<!-- agentforge-merged -->\n${entry.targetContent}`
          : entry.targetContent;

      rollbackSnapshots.push({ path: safePath, previous: entry.existingContent });
      await fs.writeText(safePath, contentToWrite);

      // Verify hash immediately after write (atomic verification)
      const verified = await fs.readText(safePath);
      if (verified === null || createHash(verified) !== createHash(contentToWrite)) {
        throw new Error(`Post-write hash verification failed for ${safePath}`);
      }
      written.push(safePath);
    }

    // Re-sync manifest hashes if any files were skipped/merged so uninstall hashes stay accurate
    const manifestEntry = plan.entries.find((e) => e.path === MANIFEST_PATH);
    if (manifestEntry) {
      const parsed = JSON.parse(manifestEntry.targetContent) as {
        files: { path: string; kind: string; hash: string }[];
        [k: string]: unknown;
      };
      for (const item of parsed.files) {
        const onDisk = await fs.readText(item.path);
        if (onDisk !== null && item.path !== MANIFEST_PATH) {
          if (skipped.includes(item.path)) {
            // Keep recorded hash of skipped conflict separate (mark skipped)
            continue;
          }
          item.hash = createHash(onDisk);
        }
      }
      await fs.writeText(MANIFEST_PATH, JSON.stringify(parsed, null, 2));
    }

    return {
      dryRun: false,
      plan,
      written,
      skipped,
      backedUp,
      unresolvedConflicts: [],
      rolledBack: false,
    };
  } catch (err) {
    // Roll back written files to prior state
    for (const snap of rollbackSnapshots.reverse()) {
      try {
        if (snap.previous === null) {
          await fs.removeFile(snap.path);
        } else {
          await fs.writeText(snap.path, snap.previous);
        }
      } catch {
        // best-effort rollback
      }
    }
    throw new Error(`Install rolled back due to write error: ${err instanceof Error ? err.message : String(err)}`);
  }
}
