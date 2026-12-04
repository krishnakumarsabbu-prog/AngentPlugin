import { describe, it, expect } from "vitest";
import { analyzeRepos } from "../src/analyzer/ParallelRepoAnalyzer";
import { createSnapshot, diffSnapshots } from "../src/analyzer/snapshot/AnalysisSnapshot";
import { mapFindings, mapRepos, buildAnalysisReportMarkdown } from "../src/analyzer/mappers/toEngineerTeam";
import { loadFixtures, reactVite } from "./fixtures";
import { MemoryFsAdapter } from "../src/analyzer/fs/MemoryFsAdapter";

const fixtures = loadFixtures();

function makeInput(name: string) {
  return { repoId: name, label: name, rootPath: `/fixtures/${name}`, fs: fixtures[name] };
}

describe("Determinism", () => {
  it("two runs produce identical findings and ids (ignoring timestamps)", async () => {
    const a = await analyzeRepos([makeInput("react-vite-frontend"), makeInput("node-express-api")], undefined);
    const b = await analyzeRepos([makeInput("react-vite-frontend"), makeInput("node-express-api")], undefined);
    const strip = (r: Awaited<ReturnType<typeof analyzeRepos>>) => ({
      findings: r.findings,
      links: r.crossRepoLinks,
      stats: { filesScanned: r.stats.filesScanned },
      repos: r.repos.map((x) => ({ repoId: x.repoId, languages: x.languages, frameworks: x.frameworks })),
    });
    expect(JSON.stringify(strip(a))).toBe(JSON.stringify(strip(b)));
  });
});

describe("Snapshot diff", () => {
  it("changing a fixture file produces expected added/removed/changed findings", async () => {
    const before = await analyzeRepos([makeInput("node-express-api")], undefined);
    // Change the fixture: add a new file with a new route, remove a route file.
    const modified = new MemoryFsAdapter({
      ...nodeExpressWithoutRoutes(),
      "src/extra.ts": 'import express from "express";\nconst app = express();\napp.get("/api/v1/extra", (_q, r) => r.json({}));\n',
    });
    const after = await analyzeRepos(
      [{ repoId: "node-express-api", label: "node-express-api", rootPath: "/fixtures/changed", fs: modified }],
      undefined,
    );
    const diff = diffSnapshots(before, after);
    expect(diff.added.length).toBeGreaterThan(0);
    expect(diff.removed.length).toBeGreaterThan(0);
    expect(createSnapshot(after)).toContain("api/v1/extra");
  });
});

function nodeExpressWithoutRoutes(): Record<string, string> {
  const base = reactVite; // placeholder to keep import used
  void base;
  return {
    "package.json": JSON.stringify({ name: "node-express-api", dependencies: { express: "^4.0.0" } }),
    "src/other.ts": "export const x = 1;\n",
  };
}

describe("Mappers", () => {
  it("AnalysisResult maps into existing engineer-team types without losing evidence or confidence", async () => {
    const result = await analyzeRepos(
      [makeInput("react-vite-frontend"), makeInput("node-express-api")],
      undefined,
    );
    const findings = mapFindings(result);
    const repos = mapRepos(result);

    expect(findings.length).toBe(result.findings.length);
    for (const f of findings) {
      expect(f.evidence.length).toBeGreaterThan(0);
      expect(["high", "medium", "low"]).toContain(f.confidence);
      expect(["tech", "architecture", "pattern", "convention", "security", "testing", "devops", "risk"]).toContain(f.category);
      expect(f.source).toBe("extractor");
      expect(f.status).toBe(f.confidence === "low" ? "proposed" : "accepted");
    }
    expect(repos.length).toBe(result.repos.length);
    for (const r of repos) {
      expect(r.id).toBeTruthy();
      expect(r.languages.length).toBeGreaterThan(0);
    }
  });

  it("report markdown contains findings and cross-repo links", async () => {
    const result = await analyzeRepos([makeInput("react-vite-frontend"), makeInput("shared-contracts")], undefined);
    const md = buildAnalysisReportMarkdown(result);
    expect(md).toContain("# Project Intelligence Report");
    expect(md).toContain("## Findings");
    expect(md).toContain(`v${result.analyzerVersion}`);
  });
});
