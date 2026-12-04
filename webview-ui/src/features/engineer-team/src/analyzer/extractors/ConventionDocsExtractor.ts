// ConventionDocsExtractor (high): README, CONTRIBUTING, ADRs, lint/format
// configs, existing agent instruction files (existence + headings only).
import type { Extractor, RepoContext, FactSinkLike } from "./Extractor";

const DOC_FILES = ["README.md", "CONTRIBUTING.md", "ARCHITECTURE.md", "CODE_OF_CONDUCT.md", "AGENTS.md", "CLAUDE.md"];
const AGENT_FILES = [".github/copilot-instructions.md", "CLAUDE.md", ".cursor/rules", "AGENTS.md"];
const LINT_CONFIGS = [
  ".eslintrc", ".eslintrc.js", ".eslintrc.json", ".eslintrc.yml", ".eslintrc.yaml", "eslint.config.js", "eslint.config.mjs",
  ".prettierrc", ".prettierrc.json", ".prettierrc.yml", "prettier.config.js",
  "checkstyle.xml", ".ruff.toml", "ruff.toml", "pyproject.toml", ".black",
];

export class ConventionDocsExtractor implements Extractor {
  readonly id = "convention-docs";
  readonly weight = 1;

  appliesTo(): boolean {
    return true;
  }

  async run(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    const docs: { path: string; headings: string[] }[] = [];

    for (const file of ctx.files) {
      ctx.signal.throwIfAborted();
      const base = file.path.split("/").pop() ?? "";
      const isDoc = DOC_FILES.includes(base) || /^ADR(-|\/)/i.test(base) || /^adr\//i.test(file.path);
      const isLint = LINT_CONFIGS.includes(base) || LINT_CONFIGS.includes(file.path);
      const isAgentFile = AGENT_FILES.includes(file.path);
      if (!isDoc && !isLint && !isAgentFile) continue;
      if (file.size > 512 * 1024) continue;

      try {
        const raw = await ctx.readText(file.path);
        const headings = raw
          .split("\n")
          .filter((l) => l.startsWith("#"))
          .map((l) => l.replace(/^#+\s*/, "").trim())
          .slice(0, 20);
        docs.push({ path: file.path, headings });
      } catch {
        continue;
      }
    }

    ctx.shared.conventionDocs = docs;

    for (const doc of docs.slice(0, 20)) {
      const isAgent = AGENT_FILES.includes(doc.path);
      out.add({
        category: "convention",
        key: `docs:${doc.path}`,
        statement: isAgent
          ? `Existing agent instruction file ${doc.path}${doc.headings.length ? ` covers: ${doc.headings.slice(0, 5).join(", ")}` : ""}; generated agents must not conflict with it.`
          : `Project documentation ${doc.path}${doc.headings.length ? ` with sections: ${doc.headings.slice(0, 5).join(", ")}` : ""}.`,
        evidence: [out.evidence(doc.path, undefined, doc.headings.slice(0, 5).join(" | ") || "exists")],
        confidence: "high",
      });
    }

    const adrDir = ctx.files.find((f) => /^adr\//i.test(f.path) || /(^|\/)adr\//i.test(f.path));
    if (adrDir) {
      out.add({
        category: "convention",
        key: "docs:adr-dir",
        statement: "Architecture Decision Records folder exists; new decisions should follow the ADR format.",
        evidence: [out.evidence(adrDir.path)],
        confidence: "high",
      });
    }
  }
}
