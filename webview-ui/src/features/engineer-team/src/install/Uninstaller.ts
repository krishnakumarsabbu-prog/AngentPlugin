// Safe Pack Uninstaller (spec 9): removes only files whose current hash equals
// the recorded manifest hash; user-modified files are preserved unless force=true.

import { createHash } from "../analyzer/core/Hash";
import { MANIFEST_PATH, readManifest } from "./DiffPlanner";
import { assertSafeInstallPath, CLAUDE_BEGIN_PREFIX, stripDelimitedBlock } from "./InstallUtils";
import type { WritableFsAdapter } from "./WritableFsAdapter";

export interface UninstallOptions {
  force?: boolean;
}

export interface UninstallResult {
  manifestFound: boolean;
  removed: string[];
  strippedBlocks: string[];
  preservedModified: string[];
  alreadyMissing: string[];
}

export async function uninstallPack(
  fs: WritableFsAdapter,
  options: UninstallOptions = {},
): Promise<UninstallResult> {
  const manifest = await readManifest(fs);
  if (!manifest) {
    return {
      manifestFound: false,
      removed: [],
      strippedBlocks: [],
      preservedModified: [],
      alreadyMissing: [],
    };
  }

  const removed: string[] = [];
  const strippedBlocks: string[] = [];
  const preservedModified: string[] = [];
  const alreadyMissing: string[] = [];

  for (const entry of manifest.files) {
    const safePath = assertSafeInstallPath(entry.path);
    if (safePath === MANIFEST_PATH) continue;

    const current = await fs.readText(safePath);
    if (current === null) {
      alreadyMissing.push(safePath);
      continue;
    }

    if (safePath === "CLAUDE.md" && current.includes(CLAUDE_BEGIN_PREFIX)) {
      const stripped = stripDelimitedBlock(current);
      if (stripped.trim() === "") {
        await fs.removeFile(safePath);
        removed.push(safePath);
      } else {
        await fs.writeText(safePath, stripped);
        strippedBlocks.push(safePath);
      }
      continue;
    }

    const currentHash = createHash(current);
    if (currentHash === entry.hash || options.force) {
      await fs.removeFile(safePath);
      removed.push(safePath);
    } else {
      preservedModified.push(safePath);
    }
  }

  if (preservedModified.length === 0 || options.force) {
    await fs.removeFile(MANIFEST_PATH);
    removed.push(MANIFEST_PATH);
  }

  return {
    manifestFound: true,
    removed,
    strippedBlocks,
    preservedModified,
    alreadyMissing,
  };
}
