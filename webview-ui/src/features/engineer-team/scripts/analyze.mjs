#!/usr/bin/env node
// CLI: node scripts/analyze.mjs <repoPath...> [--out analysis.json] [--md report.md]
// Uses NodeFsAdapter to run the real analyzer against one or more repos on disk.
// Run with: npx tsx scripts/analyze.mjs  (from engineer-team/)

import { pathToFileURL } from "node:url";
void pathToFileURL;
import path from "node:path";
import fs from "node:fs/promises";
import process from "node:process";

const args = process.argv.slice(2);
const repoPaths = [];
let outPath = null;
let mdPath = null;

for (let i = 0; i < args.length; i++) {
  if (args[i] === "--out") outPath = args[++i];
  else if (args[i] === "--md") mdPath = args[++i];
  else repoPaths.push(args[i]);
}

if (repoPaths.length === 0) {
  console.error("Usage: node scripts/analyze.mjs <repoPath...> [--out analysis.json] [--md report.md]");
  process.exit(1);
}

// The analyzer is pure TS source here, so run through a tiny inline transform:
// we import the compiled module if present, else rely on tsx.
let analyzer;
try {
  analyzer = await import("../src/analyzer/index.ts");
} catch (err) {
  console.error("Could not import the analyzer source. Run with: npx tsx scripts/analyze.mjs");
  console.error(String(err));
  process.exit(1);
}

const { analyzeRepos, NodeFsAdapter } = analyzer;

const inputs = repoPaths.map((p, idx) => {
  const abs = path.resolve(p);
  return {
    repoId: `repo-${idx + 1}`,
    label: path.basename(abs),
    rootPath: abs,
    fs: new NodeFsAdapter(abs),
  };
});

console.error(`Analyzing ${inputs.length} repo(s)…`);
const result = await analyzeRepos(inputs, undefined, {
  onProgress: (event) => {
    const repos = event.repos.map((r) => `${r.id}:${r.pct}% ${r.phaseLabel}`).join(" | ");
    console.error(`[${String(event.overallPct).padStart(3)}%] ${repos}`);
  },
});

const json = JSON.stringify(result, null, 2);
if (outPath) {
  await fs.writeFile(outPath, json, "utf-8");
  console.error(`Wrote ${outPath}`);
} else {
  console.log(json);
}

if (mdPath) {
  const { buildAnalysisReportMarkdown } = await import("../src/analyzer/mappers/toEngineerTeam.ts");
  await fs.writeFile(mdPath, buildAnalysisReportMarkdown(result), "utf-8");
  console.error(`Wrote ${mdPath}`);
}

console.error(`Done: ${result.findings.length} findings, ${result.crossRepoLinks.length} cross-repo links, ${result.warnings.length} warnings.`);
