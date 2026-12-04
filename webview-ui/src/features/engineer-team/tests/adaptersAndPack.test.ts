import { describe, it, expect } from "vitest";
import { architectTeam } from "../architect";
import { composePack, SDD_TEMPLATE_PATHS } from "../packComposer";
import { getPlatformAdapter } from "../src/adapters/PlatformAdapter";
import { ExistingAssetsReader } from "../src/analyzer/assets/ExistingAssetsReader";
import { MemoryFsAdapter } from "../src/analyzer/fs/MemoryFsAdapter";
import { DEMO_REPOS, INITIAL_FINDINGS, buildReportMarkdown } from "../sampleData";

const ACCEPTED_FINDINGS = INITIAL_FINDINGS.map((f) =>
  f.confidence === "low" ? f : { ...f, status: "accepted" as const },
);

describe("PlatformAdapters & SDD Pack Composer", () => {
  it("renders Copilot .agent.md files with YAML frontmatter, handoffs, and mapped tool IDs", () => {
    const team = architectTeam(ACCEPTED_FINDINGS, DEMO_REPOS, "Never edit legacy/");
    const files = composePack("copilot", team, DEMO_REPOS, ACCEPTED_FINDINGS, "Never edit legacy/", "workspace-root");
    const orch = files.find((f) => f.path === ".github/agents/team-orchestrator.agent.md");
    expect(orch).toBeDefined();
    expect(orch?.content).toContain("name: team-orchestrator");
    expect(orch?.content).toContain("handoffs:");
    expect(orch?.content).toContain("readFile");

    const fe = files.find((f) => f.path === ".github/agents/react-frontend-engineer.agent.md");
    expect(fe?.content).toContain("tools: [readFile, fileSearch, textSearch, editFiles, runInTerminal, problems]");
    expect(fe?.content).not.toContain("Read .claude");
  });

  it("renders Claude Code delimited CLAUDE.md block and .claude/agents/*.md", () => {
    const team = architectTeam(ACCEPTED_FINDINGS, DEMO_REPOS, "");
    const files = composePack("claude", team, DEMO_REPOS, ACCEPTED_FINDINGS, "", "workspace-root");
    const claudeMd = files.find((f) => f.path === "CLAUDE.md");
    expect(claudeMd?.content).toContain("<!-- agentforge-team:begin");
    expect(claudeMd?.content).toContain("<!-- agentforge-team:end -->");
    expect(files.some((f) => f.path === ".claude/agents/principal-reviewer.md")).toBe(true);
    expect(files.some((f) => f.path === ".claude/skills/team-handoff-protocol/SKILL.md")).toBe(true);
  });

  it("renders Cursor .mdc orchestrator and supports scoped .mdc agent fallback", () => {
    const team = architectTeam(ACCEPTED_FINDINGS, DEMO_REPOS, "", { useCursorRulesFallback: true });
    const files = composePack("cursor", team, DEMO_REPOS, ACCEPTED_FINDINGS, "", "workspace-root", {
      useCursorRulesFallback: true,
    });
    expect(files.some((f) => f.path === ".cursor/rules/engineer-team-orchestrator.mdc")).toBe(true);
    const feRule = files.find((f) => f.path === ".cursor/rules/agent-react-frontend-engineer.mdc");
    expect(feRule).toBeDefined();
    expect(feRule?.content).toContain("globs: storefront-web/**/*");
  });

  it("emits all Section 18 SDD handover templates and schemas", () => {
    const team = architectTeam(ACCEPTED_FINDINGS, DEMO_REPOS, "");
    const files = composePack("copilot", team, DEMO_REPOS, ACCEPTED_FINDINGS, "", "workspace-root");
    const paths = new Set(files.map((f) => f.path));
    for (const tpl of SDD_TEMPLATE_PATHS) {
      expect(paths.has(tpl)).toBe(true);
    }
    const specTpl = files.find((f) => f.path === ".engineer-team/templates/01-spec.md");
    expect(specTpl?.content).toContain("AC-001.1");
    expect(specTpl?.content).toContain("Gate G1");
    const traceTpl = files.find((f) => f.path === ".engineer-team/templates/95-traceability.md");
    expect(traceTpl?.content).toContain("uncovered");

    const dashHtml = files.find((f) => f.path === ".engineer-team/templates/pipeline-dashboard.html");
    expect(dashHtml).toBeDefined();
    expect(dashHtml?.content).toContain("Pipeline Stages &amp; Gates (G1 - G3)");
    expect(dashHtml?.content).toContain("Needs You");
    expect(dashHtml?.content).toContain("Traceability Coverage");
    expect(dashHtml?.content).toContain("Automatic Agent Selection");
    expect(dashHtml?.content).toContain("Task Board");
    expect(dashHtml?.content).toContain("Activity Log");
    expect(dashHtml?.content).toContain("./state.json");
    expect(dashHtml?.content).not.toMatch(/https?:\/\//i);

    const stateSchema = files.find((f) => f.path === ".engineer-team/templates/state.schema.json");
    const parsedSchema = JSON.parse(stateSchema!.content) as { required: string[]; properties: Record<string, unknown> };
    expect(parsedSchema.required).toContain("updatedAt");
    expect(parsedSchema.required).toContain("needsYou");
    expect(parsedSchema.required).toContain("activityLog");
    expect(parsedSchema.required).toContain("traceability");
    expect(parsedSchema.required).toContain("agentSelection");

    const orch = files.find((f) => f.path === ".github/agents/team-orchestrator.agent.md");
    expect(orch?.content).toContain("pipeline-dashboard.html");
    expect(orch?.content).toContain("VS Code Live Preview");
    expect(orch?.content).toContain("Do NOT rewrite or regenerate the HTML on later steps");
  });

  it("is byte-for-byte deterministic given identical inputs", () => {
    const team = architectTeam(ACCEPTED_FINDINGS, DEMO_REPOS, "Rule A");
    const a = composePack("copilot", team, DEMO_REPOS, ACCEPTED_FINDINGS, "Rule A", "workspace-root");
    const b = composePack("copilot", team, DEMO_REPOS, ACCEPTED_FINDINGS, "Rule A", "workspace-root");
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });

  it("supports spring-backend-engineer and opt-in spec-analyst", () => {
    const springFindings = [
      {
        id: "f-spring",
        repoId: "repo-orders",
        category: "tech" as const,
        statement: "Spring Boot 3.2 Maven service",
        evidence: [{ path: "pom.xml", lines: "1-20" }],
        confidence: "high" as const,
        source: "extractor" as const,
        status: "accepted" as const,
      },
    ];
    const springRepo = [{ id: "repo-orders", name: "orders-svc", path: "/orders", roleHint: "backend", languages: [{ name: "Java", share: 100 }], sizeLabel: "20 files", isGit: true }];
    const teamDefault = architectTeam(springFindings, springRepo, "");
    expect(teamDefault.specialists.some((s) => s.roleId === "spring-backend-engineer")).toBe(true);
    expect(teamDefault.specialists.some((s) => s.roleId === "spec-analyst")).toBe(false);

    const teamWithSpec = architectTeam(springFindings, springRepo, "", { enableSpecAnalyst: true });
    expect(teamWithSpec.specialists.some((s) => s.roleId === "spec-analyst")).toBe(true);
  });

  it("maps neutral tools per platform cleanly", () => {
    expect(getPlatformAdapter("copilot").mapTools(["read", "edit"]).mapped).toContain("editFiles");
    expect(getPlatformAdapter("claude").mapTools(["read", "edit"]).mapped).toContain("Edit");
    expect(getPlatformAdapter("cursor").mapTools(["read", "unknown-tool"]).unmapped).toEqual(["unknown-tool"]);
  });

  it("reads existing AgentForge assets read-only without failing when absent", async () => {
    const reader = new ExistingAssetsReader();
    const emptyAssets = await reader.readFromFs(new MemoryFsAdapter({ "README.md": "hi" }));
    expect(emptyAssets).toEqual([]);

    const populated = new MemoryFsAdapter({
      ".github/agents/react-helper.agent.md": "---\nname: react-helper\ndescription: React UI helper\n---\n# Body",
      "skills/my-skill/SKILL.md": "---\nname: my-skill\ndescription: Testing skill\n---\n# Skill",
    });
    const found = await reader.readFromFs(populated);
    expect(found).toHaveLength(2);
    expect(found[0].kind).toBe("agent");
    expect(found[1].kind).toBe("skill");
  });

  it("generates the 7-section Project Intelligence Report markdown", () => {
    const team = architectTeam(ACCEPTED_FINDINGS, DEMO_REPOS, "No direct DB drops.");
    const md = buildReportMarkdown(DEMO_REPOS, ACCEPTED_FINDINGS, "No direct DB drops.", team);
    expect(md).toContain("## 1. Executive Summary & Cross-Repo Map");
    expect(md).toContain("## 2. Technology Matrix");
    expect(md).toContain("## 7. Proposed Team Blueprint & Project Rules");
  });
});
