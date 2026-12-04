// Deterministic ReportGenerator (A4): builds PROJECT_INTELLIGENCE_REPORT.md
// solely from AnalysisResult / RepoFacts / Findings. No invented facts, no secret values.

import { Redactor } from "../analyzer/core/Redactor";
import type { AnalysisResult, AnalyzerEvidence, AnalyzerFinding } from "../analyzer/core/types";
import type { InferenceProvider } from "../analyzer/inference/InferenceProvider";
import { formatEvidenceRef, type Finding } from "../../types";

export interface ReportGeneratorOptions {
  projectRules?: string;
  findingsOverride?: Finding[];
}

function fmtEv(ev: { path: string; lines?: string }): string {
  return formatEvidenceRef({ path: ev.path, lines: ev.lines });
}

function fmtAnalyzerEv(ev: AnalyzerEvidence): string {
  return fmtEv({ path: ev.path, lines: ev.lines });
}

export function detectContradictions(findings: Finding[]): string[] {
  const usable = findings.filter((f) => f.status !== "rejected");
  const issues: string[] = [];
  for (const repoId of [...new Set(usable.map((f) => f.repoId))]) {
    const repoFindings = usable.filter((f) => f.repoId === repoId);
    const statements = repoFindings.map((f) => f.statement.toLowerCase());
    if (statements.some((s) => s.includes("strict: true")) && statements.some((s) => s.includes("strict: false"))) {
      issues.push(`Conflicting TypeScript strictness findings in ${repoId}.`);
    }
    if (statements.some((s) => /\bcommonjs\b/.test(s)) && statements.some((s) => /\besm\b|"type":\s*"module"/.test(s))) {
      issues.push(`Conflicting module system findings (CommonJS vs ESM) in ${repoId}.`);
    }
  }
  return issues;
}

export function generateIntelligenceReportMarkdown(
  result: AnalysisResult,
  options: ReportGeneratorOptions = {},
): string {
  const redactor = new Redactor();
  const lines: string[] = [];

  // Normalize findings source (either overridden Finding[] from review or raw AnalyzerFinding[])
  const activeFindings: {
    id: string;
    repoId: string;
    category: string;
    statement: string;
    confidence: string;
    evidence: { path: string; lines?: string }[];
  }[] = options.findingsOverride
    ? options.findingsOverride
        .filter((f) => f.status !== "rejected" && !(f.confidence === "low" && f.status !== "edited" && f.status !== "accepted"))
        .map((f) => ({
          id: f.id,
          repoId: f.repoId,
          category: f.category,
          statement: f.userNote?.trim() || f.statement,
          confidence: f.confidence,
          evidence: f.evidence,
        }))
    : result.findings
        .filter((f) => f.confidence !== "low")
        .map((f) => ({
          id: f.id,
          repoId: f.repoId,
          category: f.category,
          statement: f.statement,
          confidence: f.confidence,
          evidence: f.evidence.map((e) => ({ path: e.path, lines: e.lines })),
        }));

  const repoName = (id: string) => result.repos.find((r) => r.repoId === id)?.label ?? id;
  const totalRoutes = result.repos.reduce((n, r) => n + r.serverRoutes.length, 0);
  const totalEntities = result.repos.reduce((n, r) => n + r.entities.length, 0);
  const totalWorkflows = result.repos.reduce((n, r) => n + r.ci.length, 0);
  const allFrameworks = [...new Set(result.repos.flatMap((r) => r.frameworks.map((f) => f.name)))];

  lines.push("# Project Intelligence Report");
  lines.push("");
  lines.push(`_Deterministic analysis of ${result.repos.map((r) => r.label).join(", ")} (analyzer v${result.analyzerVersion})._`);
  lines.push("");

  // 1. Executive summary
  lines.push("## 1. Executive summary");
  lines.push("");
  lines.push(
    `Scanned **${result.stats.filesScanned}** files (${result.stats.filesSkipped} ignored/skipped) across **${result.repos.length}** repository/repositories in **${(result.stats.durationMs / 1000).toFixed(2)}s**. ` +
      `Detected stacks: ${allFrameworks.length ? allFrameworks.join(", ") : "generic/unspecified"}. ` +
      `Surface: **${totalRoutes}** server route(s), **${totalEntities}** data entity/entities, **${totalWorkflows}** CI workflow(s), and **${result.crossRepoLinks.length}** dependency link(s).`,
  );
  lines.push("");

  // 2. Repositories at a glance
  lines.push("## 2. Repositories at a glance");
  lines.push("");
  lines.push("| Repository | Languages | Frameworks | Routes | Entities | Tests | Size |");
  lines.push("| ---------- | --------- | ---------- | ------ | -------- | ----- | ---- |");
  for (const r of result.repos) {
    const langs = r.languages.slice(0, 3).map((l) => `${l.name} ${Math.round(l.share)}%`).join(", ") || "-";
    const fws = r.frameworks.slice(0, 4).map((f) => f.name).join(", ") || "-";
    lines.push(
      `| ${r.label} | ${langs} | ${fws} | ${r.serverRoutes.length} | ${r.entities.length} | ${r.tests.testFiles} (${r.tests.frameworks.join("/") || "none"}) | ${r.sizeLabel} |`,
    );
  }
  lines.push("");

  // 3. Technology stack
  lines.push("## 3. Technology stack");
  lines.push("");
  for (const r of result.repos) {
    lines.push(`### ${r.label}`);
    lines.push("");
    if (r.manifests.length === 0 && r.frameworks.length === 0) {
      lines.push("- No package manifests or frameworks detected (`unknown`).");
    } else {
      for (const m of r.manifests) {
        lines.push(`- Manifest \`${m.kind}\`${m.name ? ` (${m.name})` : ""}: ${m.dependencies.length} dependencies — source: \`${m.path}\` [high confidence]`);
      }
      for (const fw of r.frameworks) {
        lines.push(`- ${fw.name}${fw.version ? ` ${fw.version}` : ""} (${fw.kind}) — source: \`${fw.evidencePath}\` [${fw.confidence} confidence]`);
      }
    }
    lines.push("");
  }

  // 4. Architecture overview
  lines.push("## 4. Architecture overview");
  lines.push("");
  for (const r of result.repos) {
    const ep = r.entryPoints.map((e) => `${e.detail} (\`${e.path ?? "."}\`)`).join("; ");
    lines.push(`- **${r.label}** entry points: ${ep || "none detected"} [medium confidence]`);
  }
  lines.push("");

  // 5. Module and layer breakdown
  lines.push("## 5. Module and layer breakdown");
  lines.push("");
  for (const r of result.repos) {
    const layers = r.layering.length ? r.layering.join(", ") : "flat / unlayered";
    const pkgs = r.monorepoPackages.length ? `; monorepo packages: ${r.monorepoPackages.map((p) => p.name).join(", ")}` : "";
    lines.push(`- **${r.label}**: layers [${layers}]${pkgs} — source: \`${r.manifests[0]?.path ?? r.label}\` [medium confidence]`);
  }
  lines.push("");

  // 6. API surface
  lines.push("## 6. API surface");
  lines.push("");
  const allServerRoutes = result.repos.flatMap((r) =>
    r.serverRoutes.map((sr) => ({ repo: r.label, ...sr })),
  );
  if (allServerRoutes.length === 0) {
    lines.push("_No server routes detected._");
  } else {
    lines.push("| Repository | Method | Path | Framework | Source |");
    lines.push("| ---------- | ------ | ---- | --------- | ------ |");
    for (const sr of allServerRoutes.slice(0, 60)) {
      lines.push(`| ${sr.repo} | ${sr.method ?? "ANY"} | \`${sr.pathTemplate}\` | ${sr.framework} | \`${fmtEv({ path: sr.sourcePath, lines: sr.lines })}\` |`);
    }
    if (allServerRoutes.length > 60) {
      lines.push(`| ... | ... | +${allServerRoutes.length - 60} more route(s) | ... | ... |`);
    }
  }
  lines.push("");

  // 7. Data model
  lines.push("## 7. Data model");
  lines.push("");
  const allStores = result.repos.flatMap((r) => r.dataStores.map((d) => ({ repo: r.label, ...d })));
  const allEntities = result.repos.flatMap((r) => r.entities.map((e) => ({ repo: r.label, ...e })));
  if (allStores.length === 0 && allEntities.length === 0) {
    lines.push("_No data stores or entity schemas detected._");
  } else {
    for (const ds of allStores) {
      lines.push(`- **${ds.repo}** ${ds.kind}: ${ds.name} — source: \`${ds.evidencePath}\` [${ds.confidence} confidence]`);
    }
    for (const ent of allEntities) {
      lines.push(`- **${ent.repo}** entity \`${ent.name}\` (${ent.fields.slice(0, 8).join(", ") || "no fields parsed"}) — source: \`${fmtEv({ path: ent.sourcePath, lines: ent.lines })}\` [${ent.confidence} confidence]`);
    }
  }
  lines.push("");

  // 8. Cross-repo map and dependencies
  lines.push("## 8. Cross-repo map and dependencies");
  lines.push("");
  if (result.crossRepoLinks.length === 0) {
    lines.push("_No cross-repo or external service links detected._");
  } else {
    for (const l of result.crossRepoLinks) {
      const evStr = l.evidence.map(fmtAnalyzerEv).join(", ") || "manifest";
      lines.push(`- **${l.kind}**: ${l.detail} — source: \`${evStr}\` [${l.confidence} confidence]`);
    }
  }
  lines.push("");

  // 9. Patterns and conventions
  lines.push("## 9. Patterns and conventions");
  lines.push("");
  const patternFindings = activeFindings.filter((f) => f.category === "pattern" || f.category === "convention");
  if (patternFindings.length === 0) {
    lines.push("_No pattern or convention findings recorded._");
  } else {
    for (const f of patternFindings) {
      const ev = f.evidence.map(fmtEv).join(", ");
      lines.push(`- [${repoName(f.repoId)}] ${f.statement} — source: \`${ev}\` [${f.confidence} confidence]`);
    }
  }
  lines.push("");

  // 10. Testing
  lines.push("## 10. Testing");
  lines.push("");
  for (const r of result.repos) {
    lines.push(
      `- **${r.label}**: frameworks [${r.tests.frameworks.join(", ") || "none"}], ${r.tests.testFiles} test file(s) vs ${r.tests.sourceFiles} source file(s) (ratio ${r.tests.ratio}) [${r.tests.frameworks.length ? "high" : "medium"} confidence]`,
    );
  }
  lines.push("");

  // 11. DevOps and CI/CD
  lines.push("## 11. DevOps and CI/CD");
  lines.push("");
  const ciItems = result.repos.flatMap((r) => r.ci.map((c) => ({ repo: r.label, ...c })));
  const containerItems = result.repos.flatMap((r) => r.containers.map((c) => ({ repo: r.label, ...c })));
  if (ciItems.length === 0 && containerItems.length === 0) {
    lines.push("_No CI/CD workflows or container/IaC files detected._");
  } else {
    for (const c of ciItems) {
      lines.push(`- **${c.repo}** ${c.platform} (${c.jobs.join(", ") || "jobs"}) — source: \`${c.path}\` [high confidence]`);
    }
    for (const ct of containerItems) {
      lines.push(`- **${ct.repo}** ${ct.kind}: ${ct.detail} — source: \`${ct.path}\` [${ct.confidence} confidence]`);
    }
  }
  lines.push("");

  // 12. Security surface (names and paths only, never secret values)
  lines.push("## 12. Security surface");
  lines.push("");
  const secFindings = activeFindings.filter((f) => f.category === "security");
  for (const f of secFindings) {
    lines.push(`- [${repoName(f.repoId)}] ${f.statement} — source: \`${f.evidence.map(fmtEv).join(", ")}\` [${f.confidence} confidence]`);
  }
  for (const r of result.repos) {
    if (r.envVarNames.length > 0) {
      lines.push(`- **${r.label}** env var names referenced (values never read): ${r.envVarNames.slice(0, 20).join(", ")} [high confidence]`);
    }
    if (r.secretFileNames.length > 0) {
      lines.push(`- **${r.label}** secret files detected (contents never read): ${r.secretFileNames.join(", ")} [high confidence]`);
    }
  }
  if (secFindings.length === 0 && result.repos.every((r) => r.envVarNames.length === 0 && r.secretFileNames.length === 0)) {
    lines.push("_No security surface items recorded._");
  }
  lines.push("");

  // 13. Commands
  lines.push("## 13. Commands");
  lines.push("");
  let cmdCount = 0;
  for (const r of result.repos) {
    const cmds = result.commands[r.repoId];
    if (!cmds) continue;
    for (const k of ["build", "test", "lint", "run", "dev"] as const) {
      const entry = cmds[k];
      if (entry) {
        cmdCount++;
        lines.push(`- **${r.label}** (${k}): \`${entry.command}\` — source: \`${entry.evidence[0]?.path ?? "manifest"}\` [high confidence]`);
      }
    }
  }
  if (cmdCount === 0) {
    lines.push("_No canonical build/test/lint commands discovered in manifests._");
  }
  lines.push("");

  // 14. Risks and open notes
  lines.push("## 14. Risks and open notes");
  lines.push("");
  const riskFindings = activeFindings.filter((f) => f.category === "risk");
  for (const f of riskFindings) {
    lines.push(`- [${repoName(f.repoId)}] ${f.statement} — source: \`${f.evidence.map(fmtEv).join(", ")}\` [${f.confidence} confidence]`);
  }
  for (const w of result.warnings) {
    lines.push(`- [${w.severity}] ${w.message}${w.hint ? ` (${w.hint})` : ""}`);
  }
  if (options.projectRules?.trim()) {
    lines.push("- **Project rules:** " + options.projectRules.trim().replace(/\n+/g, "; "));
  }
  if (riskFindings.length === 0 && result.warnings.length === 0) {
    lines.push("_No risks or open notes recorded._");
  }
  lines.push("");

  // 15. Appendix: evidence index
  lines.push("## 15. Appendix: evidence index");
  lines.push("");
  for (const f of activeFindings.slice(0, 120)) {
    lines.push(`- \`${f.id}\` (${f.category}, ${f.confidence}): ${f.evidence.map(fmtEv).join(", ")}`);
  }
  lines.push("");

  return redactor.redact(lines.join("\n"));
}

/**
 * Optional narrative enhancement hook (A4). In deterministic mode (`NoneProvider`),
 * returns the deterministic report unchanged without making any LLM or network call.
 */
export async function enhanceNarrative(
  reportMarkdown: string,
  provider: InferenceProvider,
): Promise<string> {
  if (provider.isDeterministicOnly) {
    return reportMarkdown;
  }
  const summarySection = reportMarkdown.split("## 2. Repositories at a glance")[0] ?? "";
  const completion = await provider.complete(
    `Rewrite only the Executive Summary prose concisely using strictly the facts below. Do not invent paths, commands, or numbers.\n\n${summarySection}`,
  );
  if (!completion) return reportMarkdown;
  const rest = reportMarkdown.slice(summarySection.length);
  return `${completion.trim()}\n\n${rest}`;
}

export type { AnalyzerFinding };
