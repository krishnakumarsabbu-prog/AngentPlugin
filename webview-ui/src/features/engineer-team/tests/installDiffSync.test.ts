import { describe, it, expect } from "vitest";
import { analyzeRepos } from "../src/analyzer/ParallelRepoAnalyzer";
import { MemoryFsAdapter } from "../src/analyzer/fs/MemoryFsAdapter";
import { mapFindings, mapRepos } from "../src/analyzer/mappers/toEngineerTeam";
import { architectTeam } from "../architect";
import { composePack } from "../packComposer";
import { runQualityGate } from "../qualityGate";
import { MemoryWritableFsAdapter } from "../src/install/WritableFsAdapter";
import { installPack } from "../src/install/Installer";
import { uninstallPack } from "../src/install/Uninstaller";
import { planSync } from "../src/install/SyncPlanner";
import { assertSafeInstallPath, checkReachability } from "../src/install/InstallUtils";
import { buildPackZip } from "../src/install/ZipExporter";
import { PathGuardError } from "../src/analyzer/core/PathGuard";
import { loadFixtures } from "./fixtures";

const fixtures = loadFixtures();

describe("End-to-End Integration: Analyze -> Approve -> Generate -> Install -> Sync -> Uninstall -> ZIP", () => {
  it("completes the full multi-repo pipeline and safe install/uninstall/sync lifecycle", async () => {
    // 1. Multi-repo analysis (React + Express + Spring + Shared Contracts)
    const result1 = await analyzeRepos(
      [
        { repoId: "web", label: "react-vite-frontend", rootPath: "/ws/web", fs: fixtures["react-vite-frontend"] },
        { repoId: "api", label: "node-express-api", rootPath: "/ws/api", fs: fixtures["node-express-api"] },
        { repoId: "orders", label: "spring-boot-orders", rootPath: "/ws/orders", fs: fixtures["spring-boot-orders"] },
        { repoId: "contracts", label: "shared-contracts", rootPath: "/ws/contracts", fs: fixtures["shared-contracts"] },
      ],
      undefined,
    );
    expect(result1.commands["web"]?.test?.command).toBe("vitest run");
    expect(result1.repos.find((r) => r.repoId === "orders")?.entryPoints.length).toBeGreaterThan(0);

    // 2. Map to report & accept non-low findings
    const repos = mapRepos(result1);
    const findings = mapFindings(result1).map((f) =>
      f.confidence === "low" ? f : { ...f, status: "accepted" as const },
    );

    // 3. Architect + Compose + Quality Gate (Claude Code so we also test CLAUDE.md delimited merge)
    const team = architectTeam(findings, repos, "Never edit legacy/");
    const packFiles = composePack("claude", team, repos, findings, "Never edit legacy/", "workspace-root", {
      repoCommands: result1.commands,
    });
    const gate = runQualityGate(team, packFiles, findings, "claude");
    expect(gate.blocking).toBe(false);

    // 4. Dry-run + Install into target dir that already has user CLAUDE.md and a conflicting file
    const targetFs = new MemoryWritableFsAdapter({
      "CLAUDE.md": "# Existing Project Rules\nKeep manual notes here.\n",
      "PROJECT_CONTEXT.md": "# Hand-written context\n",
    });

    const dryRun = await installPack(targetFs, packFiles, { dryRun: true });
    expect(dryRun.dryRun).toBe(true);
    expect(dryRun.plan.counts.conflict).toBe(1); // PROJECT_CONTEXT.md
    expect(dryRun.plan.counts.modify).toBe(1); // CLAUDE.md delimited merge
    expect(await targetFs.exists(".agentforge-team-pack.json")).toBe(false);

    const installed = await installPack(targetFs, packFiles, {
      conflictDecisions: { "PROJECT_CONTEXT.md": "backup-and-replace" },
      backupTimestamp: "2026-12-04T15-00-00",
    });
    expect(installed.dryRun).toBe(false);
    expect(installed.backedUp).toEqual([
      { from: "PROJECT_CONTEXT.md", backupPath: ".agentforge-backup/2026-12-04T15-00-00/PROJECT_CONTEXT.md" },
    ]);

    const mergedClaude = await targetFs.readText("CLAUDE.md");
    expect(mergedClaude).toContain("# Existing Project Rules");
    expect(mergedClaude).toContain("<!-- agentforge-team:begin");
    expect(await targetFs.exists(".agentforge-team-pack.json")).toBe(true);

    // 5. User edits one generated agent file -> Sync detects conflict instead of overwriting
    await targetFs.writeText(".claude/agents/principal-reviewer.md", "# User customized reviewer\n");
    const modifiedWeb = new MemoryFsAdapter({
      "package.json": JSON.stringify({ name: "web", dependencies: { react: "^18.0.0", zustand: "^4.5.0" } }),
      "src/App.tsx": "export function App() { return null; }\n",
    });
    const result2 = await analyzeRepos(
      [{ repoId: "web", label: "react-vite-frontend", rootPath: "/ws/web", fs: modifiedWeb }],
      undefined,
    );
    const syncPlan = await planSync(targetFs, result1, result2, packFiles);
    expect(syncPlan.hasChanges).toBe(true);
    expect(syncPlan.conflictFiles).toContain(".claude/agents/principal-reviewer.md");

    // 6. Uninstall preserves user-edited file and strips only delimited block from CLAUDE.md
    const uninst = await uninstallPack(targetFs);
    expect(uninst.manifestFound).toBe(true);
    expect(uninst.preservedModified).toContain(".claude/agents/principal-reviewer.md");
    expect(uninst.strippedBlocks).toContain("CLAUDE.md");
    const claudeAfter = await targetFs.readText("CLAUDE.md");
    expect(claudeAfter).toContain("# Existing Project Rules");
    expect(claudeAfter).not.toContain("agentforge-team:begin");

    // 7. Export ZIP builds a valid PK\x03\x04 archive
    const zip = buildPackZip(packFiles);
    expect(zip[0]).toBe(0x50); // 'P'
    expect(zip[1]).toBe(0x4b); // 'K'
    expect(zip[2]).toBe(0x03);
    expect(zip[3]).toBe(0x04);
  });

  it("rejects hostile install paths and computes reachability per install mode", () => {
    expect(() => assertSafeInstallPath("../outside.md")).toThrow(PathGuardError);
    expect(() => assertSafeInstallPath("/etc/passwd")).toThrow(PathGuardError);
    expect(() => assertSafeInstallPath("C:\\Windows\\system32")).toThrow(PathGuardError);

    const repos = [
      { id: "r1", name: "web", path: "/ws/web", roleHint: "frontend", languages: [], sizeLabel: "10", isGit: true },
      { id: "r2", name: "api", path: "/ws/api", roleHint: "backend", languages: [], sizeLabel: "10", isGit: true },
    ];
    expect(checkReachability("workspace-root", repos).editableRepos).toEqual(["web", "api"]);
    const perRepo = checkReachability("per-repo", repos, "r1");
    expect(perRepo.editableRepos).toEqual(["web"]);
    expect(perRepo.readOnlyRepos).toEqual(["api"]);
    expect(checkReachability("user-level", repos).warnings.length).toBeGreaterThan(0);
  });
});
