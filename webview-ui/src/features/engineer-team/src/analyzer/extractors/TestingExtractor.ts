// TestingExtractor (high/medium): frameworks, test-to-source ratio, coverage, e2e.
import type { Extractor, RepoContext, FactSinkLike } from "./Extractor";
import type { TestFacts } from "../core/types";

const JS_FRAMEWORK_DEPS: Record<string, string[]> = {
  "Jest": ["jest"],
  "Vitest": ["vitest"],
  "Mocha": ["mocha"],
  "Playwright": ["@playwright/test", "playwright"],
  "Cypress": ["cypress"],
};

const PY_FRAMEWORK_DEPS: Record<string, string[]> = {
  "Pytest": ["pytest"],
  "unittest": [], // stdlib, detected by imports
};

const JAVA_FRAMEWORK_DEPS: Record<string, string[]> = {
  "JUnit": ["junit", "junit-jupiter", "org.junit.jupiter:junit-jupiter"],
  "TestNG": ["testng"],
  "Mockito": ["mockito", "org.mockito:mockito-core"],
};

export class TestingExtractor implements Extractor {
  readonly id = "testing";
  readonly weight = 2;

  appliesTo(): boolean {
    return true;
  }

  async run(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    const deps = new Set<string>();
    for (const manifest of ctx.shared.manifests) {
      for (const d of manifest.dependencies) deps.add(d.name.toLowerCase());
    }

    const frameworks: string[] = [];
    for (const [fw, names] of Object.entries(JS_FRAMEWORK_DEPS)) {
      if (names.some((n) => deps.has(n))) frameworks.push(fw);
    }
    for (const [fw, names] of Object.entries(PY_FRAMEWORK_DEPS)) {
      if (fw === "unittest") continue;
      if (names.some((n) => deps.has(n))) frameworks.push(fw);
    }
    for (const [fw, names] of Object.entries(JAVA_FRAMEWORK_DEPS)) {
      if (names.some((n) => deps.has(n))) frameworks.push(fw);
    }

    const testFiles = ctx.files.filter((f) => f.isTest);
    const sourceFiles = ctx.files.length - testFiles.length;

    // unittest via imports
    if (testFiles.some((f) => f.ext === ".py")) {
      for (const f of testFiles.slice(0, 100)) {
        try {
          const raw = await ctx.readText(f.path, 64 * 1024);
          if (/import\s+unittest|from\s+unittest/.test(raw) && !frameworks.includes("unittest")) frameworks.push("unittest");
          if (/import\s+pytest|from\s+pytest/.test(raw) && !frameworks.includes("Pytest")) frameworks.push("Pytest");
        } catch {
          continue;
        }
      }
    }

    // Coverage configs
    let coverageConfig: string | undefined;
    const covFiles = [".coveragerc", "jest.config.js", "jest.config.ts", "vitest.config.ts", "vitest.config.js", "codecov.yml"];
    for (const f of ctx.files) {
      if (covFiles.includes(f.path.split("/").pop() ?? "")) {
        coverageConfig = f.path;
        break;
      }
    }

    // e2e dirs
    const e2eDirs = [...new Set(
      ctx.files
        .filter((f) => /(^|\/)(e2e|cypress|playwright)(\/|$)/i.test(f.path))
        .map((f) => f.path.split("/")[0] + "/"),
    )];

    const facts: TestFacts = {
      frameworks: frameworks.sort(),
      testFiles: testFiles.length,
      sourceFiles,
      ratio: sourceFiles > 0 ? Math.round((testFiles.length / sourceFiles) * 100) / 100 : 0,
      coverageConfig,
      e2eDirs,
    };
    ctx.shared.tests = facts;

    if (facts.frameworks.length > 0) {
      out.add({
        category: "testing",
        key: `testing:frameworks:${facts.frameworks.join(",")}`,
        statement: `Test frameworks: ${facts.frameworks.join(", ")}.`,
        evidence: [out.evidence(ctx.shared.manifests[0]?.path ?? ".", undefined, facts.frameworks.join(", "))].filter((e) => e.path !== "."),
        confidence: "high",
      });
    }
    if (testFiles.length > 0) {
      out.add({
        category: "testing",
        key: "testing:ratio",
        statement: `Test-to-source ratio: ${facts.ratio} (${testFiles.length} test files / ${sourceFiles} source files).`,
        evidence: [out.evidence(testFiles[0].path, undefined, `${testFiles.length}/${sourceFiles}`)],
        confidence: "medium",
      });
    }
    if (e2eDirs.length > 0) {
      out.add({
        category: "testing",
        key: `testing:e2e:${e2eDirs.join(",")}`,
        statement: `End-to-end test directories: ${e2eDirs.join(", ")}.`,
        evidence: [out.evidence(e2eDirs[0], undefined, "directory exists")],
        confidence: "medium",
      });
    }
  }
}
