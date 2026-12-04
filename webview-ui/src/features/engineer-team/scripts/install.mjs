#!/usr/bin/env node
// CLI: npx tsx scripts/install.mjs <repoPath...> --target <installRoot> [--platform copilot|claude|cursor] [--mode workspace-root|per-repo|user-level] [--write] [--uninstall]

import path from "node:path";
import process from "node:process";

const args = process.argv.slice(2);
const repoPaths = [];
let targetRoot = null;
let platform = "copilot";
let installMode = "workspace-root";
let shouldWrite = false;
let shouldUninstall = false;

for (let i = 0; i < args.length; i++) {
  if (args[i] === "--target") targetRoot = args[++i];
  else if (args[i] === "--platform") platform = args[++i];
  else if (args[i] === "--mode") installMode = args[++i];
  else if (args[i] === "--write") shouldWrite = true;
  else if (args[i] === "--uninstall") shouldUninstall = true;
  else repoPaths.push(args[i]);
}

if (!targetRoot || (!shouldUninstall && repoPaths.length === 0)) {
  console.error("Usage: npx tsx scripts/install.mjs <repoPath...> --target <dir> [--platform copilot|claude|cursor] [--mode workspace-root|per-repo|user-level] [--write] [--uninstall]");
  process.exit(1);
}

const { NodeWritableFsAdapter } = await import("../src/install/WritableFsAdapter.ts");
const { uninstallPack } = await import("../src/install/Uninstaller.ts");

const targetFs = new NodeWritableFsAdapter(path.resolve(targetRoot));

if (shouldUninstall) {
  const res = await uninstallPack(targetFs);
  console.log(JSON.stringify(res, null, 2));
  process.exit(0);
}

const { analyzeRepos, NodeFsAdapter } = await import("../src/analyzer/index.ts");
const { mapFindings, mapRepos } = await import("../src/analyzer/mappers/toEngineerTeam.ts");
const { ExistingAssetsReader } = await import("../src/analyzer/assets/ExistingAssetsReader.ts");
const { architectTeam } = await import("../architect.ts");
const { composePack } = await import("../packComposer.ts");
const { runQualityGate } = await import("../qualityGate.ts");
const { installPack } = await import("../src/install/Installer.ts");

const inputs = repoPaths.map((p, idx) => {
  const abs = path.resolve(p);
  return { repoId: `repo-${idx + 1}`, label: path.basename(abs), rootPath: abs, fs: new NodeFsAdapter(abs) };
});

const result = await analyzeRepos(inputs, undefined);
const assets = [];
const reader = new ExistingAssetsReader();
for (const inp of inputs) assets.push(...(await reader.readFromFs(inp.fs)));

const repos = mapRepos(result);
const findings = mapFindings(result).map((f) =>
  f.confidence === "low" ? f : { ...f, status: "accepted" },
);

const team = architectTeam(findings, repos, "", {}, assets);
const files = composePack(platform, team, repos, findings, "", installMode, { repoCommands: result.commands });
const gate = runQualityGate(team, files, findings, platform);

if (gate.blocking) {
  console.error("Quality gate blocked install:", gate.issues.filter((i) => i.severity === "error"));
  process.exit(2);
}

const installRes = await installPack(targetFs, files, {
  dryRun: !shouldWrite,
  defaultConflictAction: "backup-and-replace",
});
console.log(JSON.stringify({
  dryRun: installRes.dryRun,
  counts: installRes.plan.counts,
  written: installRes.written,
  backedUp: installRes.backedUp,
}, null, 2));
