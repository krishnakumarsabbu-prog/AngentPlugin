import { describe, it, expect } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import { analyzeRepos } from "../src/analyzer/ParallelRepoAnalyzer";
import { MemoryFsAdapter } from "../src/analyzer/fs/MemoryFsAdapter";
import { mapFindings } from "../src/analyzer/mappers/toEngineerTeam";
import { generateIntelligenceReportMarkdown, detectContradictions } from "../src/report/ReportGenerator";
import { generateArchitecture, escapeMermaidLabel, MAX_MERMAID_NODES } from "../src/report/ArchitectureDiagramGenerator";
import { getPlatformAdapter } from "../src/adapters/PlatformAdapter";
import { formatCapabilityBanner } from "../src/adapters/capabilities.meta";
import { architectTeam, DEFAULT_OVERRIDES } from "../architect";
import { composePack } from "../packComposer";
import { runQualityGate } from "../qualityGate";
import { computeCanvasLayout } from "../src/components/TeamCanvas";
import { AnalysisResultsView } from "../src/components/AnalysisResultsView";
import { TeamWorkspace } from "../src/components/TeamWorkspace";
import { InstallWizard } from "../src/components/InstallWizard";
import { EngineerTeamDashboard } from "../src/components/EngineerTeamDashboard";
import { MarkdownPopupModal } from "../src/components/MarkdownPopupModal";
import { EngineerTeamPage } from "../EngineerTeamPage";
import {
  buildSavedTeamPack,
  deleteSavedTeamPack,
  duplicateSavedTeamPack,
  loadSavedTeamPacks,
  markPackPlatformInstalled,
  markPackPlatformUninstalled,
  upsertSavedTeamPack,
} from "../src/store/TeamPackStore";
import { formatEvidenceRef } from "../types";
import { DEMO_ANALYSIS_RESULT, DEMO_REPOS, INITIAL_FINDINGS } from "../sampleData";
import { loadFixtures } from "./fixtures";

const fixtures = loadFixtures();

describe("A1/A2/A3: Warning grouping, same-repo FastAPI matching, external services, and strict frontend routes", () => {
  it("matches React client calls to FastAPI APIRouter + include_router routes in the same repo and rejects Breadcrumbs false positives", async () => {
    const result = await analyzeRepos(
      [{ repoId: "coherence", label: "CoherenceIQ", rootPath: "/CoherenceIQ", fs: fixtures["react-fastapi-same-repo"] }],
      undefined,
    );

    // Same-repo HTTP links matched via proxy + include_router(/api/v1) + APIRouter(/executions)
    const httpLinks = result.crossRepoLinks.filter((l) => l.kind === "http");
    expect(httpLinks.length).toBeGreaterThan(0);
    expect(httpLinks[0].fromRepoId).toBe("coherence");
    expect(httpLinks[0].toRepoId).toBe("coherence");
    expect(["high", "medium"]).toContain(httpLinks[0].confidence);

    // External Stripe fetch + Supabase SDK classified as external, NOT unmatched
    const externalLinks = result.crossRepoLinks.filter((l) => l.kind === "external");
    expect(externalLinks.length).toBeGreaterThan(0);

    // Breadcrumbs.tsx must NOT produce frontend routes; App.tsx <Route> DOES
    const feSources = result.repos[0].frontendRoutes.map((r) => r.sourcePath);
    expect(feSources).toContain("src/App.tsx");
    expect(feSources).not.toContain("src/components/shell/Breadcrumbs.tsx");

    // Never emit :n/a in mapped findings
    const mapped = mapFindings(result);
    for (const f of mapped) {
      for (const ev of f.evidence) {
        expect(formatEvidenceRef(ev)).not.toContain(":n/a");
      }
    }
  });

  it("groups unmatched client calls into ONE single info item (never one line per call)", async () => {
    const feOnly = new MemoryFsAdapter({
      "package.json": JSON.stringify({ name: "fe", dependencies: { react: "^18.0.0", axios: "^1.0.0" } }),
      "src/api.ts": [
        'import axios from "axios";',
        'export const a = () => axios.get("/executions");',
        'export const b = () => axios.post("/executions", {});',
        'export const c = () => axios.get("/pipelines");',
        'export const d = () => axios.delete("/comparisons/1");',
      ].join("\n"),
    });
    const result = await analyzeRepos([{ repoId: "fe", label: "fe", rootPath: "/fe", fs: feOnly }], undefined);
    const unmatched = result.warnings.filter((w) => w.code === "unmatched-client-calls");
    expect(unmatched).toHaveLength(1);
    expect(unmatched[0].severity).toBe("info");
    expect(unmatched[0].message).toContain("4 client calls");
    expect(unmatched[0].details?.length).toBeGreaterThan(0);
    expect(unmatched[0].hint).toContain("backend repo");
  });
});

describe("A4: ReportGenerator & ArchitectureDiagramGenerator", () => {
  it("generates deterministic 15-section report with no secret leaks and valid escaped Mermaid diagrams", async () => {
    const result = await analyzeRepos(
      [
        { repoId: "coherence", label: "CoherenceIQ", rootPath: "/CoherenceIQ", fs: fixtures["react-fastapi-same-repo"] },
        { repoId: "secrets", label: "hostile", rootPath: "/hostile", fs: fixtures["hostile-secrets"] },
      ],
      undefined,
    );

    const md1 = generateIntelligenceReportMarkdown(result);
    const md2 = generateIntelligenceReportMarkdown(result);
    expect(md1).toBe(md2);
    expect(md1).not.toContain("hunter2secret");
    expect(md1).not.toContain("AKIAIOSFODNN7EXAMPLE");
    expect(md1).not.toContain("secretpw");
    expect(md1).not.toContain(":n/a");

    for (const heading of [
      "## 1. Executive summary",
      "## 2. Repositories at a glance",
      "## 3. Technology stack",
      "## 4. Architecture overview",
      "## 5. Module and layer breakdown",
      "## 6. API surface",
      "## 7. Data model",
      "## 8. Cross-repo map and dependencies",
      "## 9. Patterns and conventions",
      "## 10. Testing",
      "## 11. DevOps and CI/CD",
      "## 12. Security surface",
      "## 13. Commands",
      "## 14. Risks and open notes",
      "## 15. Appendix: evidence index",
    ]) {
      expect(md1).toContain(heading);
    }

    const arch = generateArchitecture(result);
    expect(arch.diagrams.length).toBeGreaterThan(0);
    // Empty ER / CI diagrams omitted with notes
    expect(arch.omittedNotes.some((n) => n.includes("omitted"))).toBe(true);
    // Label escaping removes quotes/brackets/semicolons
    expect(escapeMermaidLabel('Order ["API"]; <script>')).toBe("Order API script");

    // Node cap test (>40 modules)
    const bigRepo = {
      ...DEMO_ANALYSIS_RESULT,
      repos: [
        {
          ...DEMO_ANALYSIS_RESULT.repos[0],
          layering: Array.from({ length: 65 }, (_, i) => `layer_${i}`),
        },
      ],
    };
    const cappedArch = generateArchitecture(bigRepo);
    const modDiag = cappedArch.diagrams.find((d) => d.id === "module-layers")!;
    expect(modDiag.mermaid).toContain("more");
    expect(modDiag.mermaid.split("\n").length).toBeLessThanOrEqual(MAX_MERMAID_NODES + 8);
  });
});

describe("B1-B4 & C3: Auto mode defaults, contradictions, and unverified capability banner", () => {
  it("auto-accepts high/medium findings, excludes low-confidence, and shows unverified capabilities by default", () => {
    const team = architectTeam(INITIAL_FINDINGS, DEMO_REPOS, "");
    const files = composePack("copilot", team, DEMO_REPOS, INITIAL_FINDINGS, "", "workspace-root");
    const gate = runQualityGate(team, files, INITIAL_FINDINGS, "copilot");
    expect(gate.blocking).toBe(false);

    // Low-confidence f-008 is excluded by default
    expect(files.some((f) => f.content.includes("f-008"))).toBe(false);

    // Capabilities banner defaults to unverified
    const banner = formatCapabilityBanner(getPlatformAdapter("copilot").capabilities());
    expect(banner.verified).toBe(false);
    expect(banner.label).toBe("unverified");

    // Contradiction detector flags conflicting strictness
    const conflicts = detectContradictions([
      { ...INITIAL_FINDINGS[0], statement: "TypeScript strict: true enabled" },
      { ...INITIAL_FINDINGS[1], repoId: "repo-web", statement: "TypeScript strict: false configured" },
    ]);
    expect(conflicts.length).toBeGreaterThan(0);
  });
});

describe("C1/C2: Canvas non-overlapping layout and UI smoke rendering", () => {
  it("computes non-overlapping bounding boxes for orchestrator and all specialists", () => {
    const team = architectTeam(INITIAL_FINDINGS, DEMO_REPOS, "");
    const { boxes } = computeCanvasLayout(team, DEMO_REPOS);
    expect(boxes.length).toBeGreaterThanOrEqual(4);

    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i];
        const b = boxes[j];
        const overlapX = a.x < b.x + b.width && a.x + a.width > b.x;
        const overlapY = a.y < b.y + b.height && a.y + a.height > b.y;
        expect(overlapX && overlapY).toBe(false);
      }
    }
  });

  it("renders real-folder Repos stage, ResultsView, 7-tab TeamWorkspace with Save only, and InstallWizard with unverified banner", () => {
    const team = architectTeam(INITIAL_FINDINGS, DEMO_REPOS, "");
    const files = composePack("copilot", team, DEMO_REPOS, INITIAL_FINDINGS, "", "workspace-root");
    const gate = runQualityGate(team, files, INITIAL_FINDINGS, "copilot");

    const pageRepos = renderToStaticMarkup(<EngineerTeamPage initialStage="repos" />);
    expect(pageRepos).toContain("Local Repositories");
    expect(pageRepos).toContain("Add repository folder");
    expect(pageRepos).not.toContain("Demo Repositories");
    expect(pageRepos).not.toContain("Install to");

    const resultsHtml = renderToStaticMarkup(
      <AnalysisResultsView
        result={DEMO_ANALYSIS_RESULT}
        findings={INITIAL_FINDINGS}
        projectRules=""
        onOpenRefineDrawer={() => {}}
        onContinueToTeam={() => {}}
      />,
    );
    expect(resultsHtml).toContain("Generate engineering team");
    expect(resultsHtml).toContain("Review log:");

    const workspaceHtml = renderToStaticMarkup(
      <TeamWorkspace
        team={team}
        repos={DEMO_REPOS}
        findings={INITIAL_FINDINGS}
        packFiles={files}
        gate={gate}
        platform="copilot"
        onChangePlatform={() => {}}
        overrides={{
          agentOverrides: {},
          forceOrchestrator: "auto",
          enableSpecAnalyst: false,
          useCursorRulesFallback: true,
          delegationMode: "agents",
        }}
        onChangeOverrides={() => {}}
        onUpdateAgentOverride={() => {}}
        projectRules=""
        onChangeProjectRules={() => {}}
        existingAssets={[]}
        inferenceMode="none"
        onChangeInferenceMode={() => {}}
        onOpenSendPreview={() => {}}
        onSavePack={() => {}}
      />,
    );
    for (const tabLabel of ["Overview", "Canvas", "Agents", "Workflow", "Files", "Quality gate", "Settings"]) {
      expect(workspaceHtml).toContain(tabLabel);
    }
    expect(workspaceHtml).toContain("Save Team Pack");
    expect(workspaceHtml).not.toContain("Open Install Wizard");

    const wizardHtml = renderToStaticMarkup(
      <InstallWizard
        platform="copilot"
        onChangePlatform={() => {}}
        installMode="workspace-root"
        onChangeInstallMode={() => {}}
        homeRepoId=""
        onChangeHomeRepoId={() => {}}
        delegationMode="agents"
        onChangeDelegationMode={() => {}}
        repos={DEMO_REPOS}
        packFiles={files}
        installBlocked={false}
        onDryRunInstall={() => {}}
        onExportZip={() => {}}
        onUninstall={() => {}}
        onSyncCheck={() => {}}
      />,
    );
    expect(wizardHtml).toContain("unverified");
    expect(wizardHtml).toContain("Assumed platform capabilities, not verified in this build");
  });
});

describe("Dashboard & TeamPackStore", () => {
  it("starts empty with no dummy packs and supports save, duplicate, install/uninstall marking, and delete", () => {
    expect(loadSavedTeamPacks()).toEqual([]);

    const { packs: added, saved } = upsertSavedTeamPack([], {
      name: "Custom FastAPI Pack",
      description: "Custom workspace orchestrator",
      repos: DEMO_REPOS.slice(0, 1),
      selectedRepoIds: [DEMO_REPOS[0].id],
      findings: INITIAL_FINDINGS.filter((f) => f.repoId === DEMO_REPOS[0].id),
      projectRules: "Strict typing.",
      overrides: DEFAULT_OVERRIDES,
      preferredPlatform: "cursor",
      installMode: "workspace-root",
      homeRepoId: DEMO_REPOS[0].id,
    });
    expect(added.length).toBe(1);
    expect(saved.installedPlatforms).toEqual([]);

    const installed = markPackPlatformInstalled(added, saved.id, "claude");
    expect(installed.find((p) => p.id === saved.id)?.installedPlatforms).toEqual(["claude"]);

    const uninstalled = markPackPlatformUninstalled(installed, saved.id, "claude");
    expect(uninstalled.find((p) => p.id === saved.id)?.installedPlatforms).toEqual([]);

    const dup = duplicateSavedTeamPack(uninstalled, saved.id);
    expect(dup.packs.length).toBe(2);
    expect(dup.duplicated?.name).toContain("(Copy)");

    const remaining = deleteSavedTeamPack(dup.packs, dup.duplicated!.id);
    expect(remaining.length).toBe(1);
  });

  it("renders empty Dashboard by default with no demo data, and renders saved packs with Copilot/Claude/Cursor install buttons", () => {
    const emptyDashboard = renderToStaticMarkup(<EngineerTeamPage />);
    expect(emptyDashboard).toContain("Engineer Team Studio");
    expect(emptyDashboard).toContain("New Engineer Team");
    expect(emptyDashboard).toContain("No Engineer Team Packs yet");
    expect(emptyDashboard).not.toContain("Storefront Multi-Repo Team");

    const sampleSaved = buildSavedTeamPack({
      name: "Analyzed Repo Team",
      description: "Saved from local analysis",
      repos: DEMO_REPOS.slice(0, 1),
      selectedRepoIds: [DEMO_REPOS[0].id],
      findings: INITIAL_FINDINGS.filter((f) => f.repoId === DEMO_REPOS[0].id),
      projectRules: "",
      overrides: DEFAULT_OVERRIDES,
      preferredPlatform: "copilot",
      installMode: "workspace-root",
      homeRepoId: DEMO_REPOS[0].id,
      installedPlatforms: [],
    });

    const dashHtml = renderToStaticMarkup(
      <EngineerTeamDashboard
        packs={[sampleSaved]}
        existingAssetCount={2}
        onCreateNewTeam={() => {}}
        onOpenPack={() => {}}
        onInstallToPlatform={() => {}}
        onExportZip={() => {}}
        onDuplicatePack={() => {}}
        onUninstallPack={() => {}}
        onDeletePack={() => {}}
        onRefresh={() => {}}
      />,
    );
    expect(dashHtml).toContain("Analyzed Repo Team");
    expect(dashHtml).toContain("Copilot");
    expect(dashHtml).toContain("Claude");
    expect(dashHtml).toContain("Cursor");
    expect(dashHtml).toContain("2 workspace assets");
  });

  it("renders MarkdownPopupModal in Split/Preview/Source mode and emits autonomous SDD instructions", () => {
    const team = architectTeam(INITIAL_FINDINGS, DEMO_REPOS, "");
    const files = composePack("copilot", team, DEMO_REPOS, INITIAL_FINDINGS, "", "workspace-root");
    const orch = files.find((f) => f.path.endsWith("team-orchestrator.agent.md"));
    const selectionTpl = files.find((f) => f.path.endsWith("02-agent-selection.md"));

    expect(orch?.content).toContain("Automatic Agent Selection");
    expect(orch?.content).toContain("No Human Approval Required");
    expect(selectionTpl?.content).toContain("100% Automatic");

    const popupHtml = renderToStaticMarkup(
      <MarkdownPopupModal
        open={true}
        title="02-agent-selection.md"
        filePath={selectionTpl!.path}
        content={selectionTpl!.content}
        onClose={() => {}}
      />,
    );
    expect(popupHtml).toContain("02-agent-selection.md");
    expect(popupHtml).toContain("Split");
    expect(popupHtml).toContain("Preview");
    expect(popupHtml).toContain("Source");
    expect(popupHtml).toContain("Copy");
    expect(popupHtml).toContain("Download");
    expect(popupHtml).toContain("Markdown (GFM)");
  });
});
