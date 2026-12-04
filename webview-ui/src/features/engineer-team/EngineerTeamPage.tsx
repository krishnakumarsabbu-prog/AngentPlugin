// Engineer Team Pack App Shell: Dashboard | 3-stage creation flow (Repos -> Analysis -> Team & Save).
// Installation to GitHub Copilot, Claude Code, or Cursor happens from the Dashboard.

import { useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Ban,
  BookmarkPlus,
  FolderOpen,
  FolderTree,
  Moon,
  Play,
  RefreshCw,
  Sparkles,
  Sun,
  Users,
  X,
} from "lucide-react";
import "./src/ui/tokens.css";
import { architectTeam, DEFAULT_OVERRIDES } from "./architect";
import { composePack } from "./packComposer";
import { runQualityGate } from "./qualityGate";
import type {
  AgentOverride,
  Finding,
  InstallMode,
  PackFile,
  PlatformId,
  RepoSummary,
  TeamPackOverrides,
} from "./types";
import { analyzeRepos } from "./src/analyzer/ParallelRepoAnalyzer";
import { BrowserFsAdapter } from "./src/analyzer/fs/BrowserFsAdapter";
import { mapFindings, mapRepos } from "./src/analyzer/mappers/toEngineerTeam";
import { createHash } from "./src/analyzer/core/Hash";
import type { AnalysisResult } from "./src/analyzer/core/types";
import { ExistingAssetsReader, type ExistingAssetTemplate } from "./src/analyzer/assets/ExistingAssetsReader";
import { buildSendPreview } from "./src/analyzer/inference/prompts/v1/SlotPrompts";
import { NoneProvider, RecordedResponseProvider } from "./src/analyzer/inference/InferenceProvider";
import { SlotPipeline, type AgentSlotResult } from "./src/analyzer/inference/SlotPipeline";
import { BrowserWritableFsAdapter, MemoryWritableFsAdapter } from "./src/install/WritableFsAdapter";
import { planDiff, type DiffPlan } from "./src/install/DiffPlanner";
import { installPack, type ConflictAction } from "./src/install/Installer";
import { uninstallPack } from "./src/install/Uninstaller";
import { buildPackZip } from "./src/install/ZipExporter";
import {
  deleteSavedTeamPack,
  duplicateSavedTeamPack,
  loadSavedTeamPacks,
  markPackPlatformInstalled,
  markPackPlatformUninstalled,
  type SavedTeamPack,
  upsertSavedTeamPack,
} from "./src/store/TeamPackStore";
import { Badge, Button, Card, EmptyState, Skeleton, Stepper, ToastBanner } from "./src/ui/primitives";
import { EngineerTeamDashboard } from "./src/components/EngineerTeamDashboard";
import { AnalysisResultsView } from "./src/components/AnalysisResultsView";
import { FindingsDrawer } from "./src/components/FindingsDrawer";
import { TeamWorkspace } from "./src/components/TeamWorkspace";
import { DryRunInstallModal, SendPreviewModal } from "./src/components/PackModals";

export type AppStage = "dashboard" | "repos" | "analyze" | "team";

interface EngineerTeamPageProps {
  onToast?: (message: string, tone?: "success" | "error" | "warning" | "info") => void;
  initialStage?: AppStage;
}

const APP_STEPS = [
  { id: "repos", label: "Repos", blurb: "Pick local repositories" },
  { id: "analyze", label: "Analysis", blurb: "Scan, diagrams & report" },
  { id: "team", label: "Team", blurb: "Design & save pack" },
];

export function EngineerTeamPage({ onToast, initialStage = "dashboard" }: EngineerTeamPageProps) {
  const [stage, setStage] = useState<AppStage>(initialStage);
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [savedPacks, setSavedPacks] = useState<SavedTeamPack[]>(() => loadSavedTeamPacks());
  const [activePackId, setActivePackId] = useState<string | null>(null);
  const [saveModalOpen, setSaveModalOpen] = useState(false);
  const [packNameDraft, setPackNameDraft] = useState("");
  const [packDescDraft, setPackDescDraft] = useState("");

  const [repos, setRepos] = useState<RepoSummary[]>([]);
  const [selectedRepoIds, setSelectedRepoIds] = useState<string[]>([]);
  const [realResult, setRealResult] = useState<AnalysisResult | null>(null);
  const [existingAssets, setExistingAssets] = useState<ExistingAssetTemplate[]>([]);

  const [analysis, setAnalysis] = useState<{
    running: boolean;
    pct: number;
    phaseLabel: string;
    done: boolean;
    cancelled: boolean;
    perRepo: Record<string, { pct: number; phaseLabel: string }>;
  }>({ running: false, pct: 0, phaseLabel: "", done: false, cancelled: false, perRepo: {} });

  const abortRef = useRef<AbortController | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const [realRepos, setRealRepos] = useState<{ label: string; roleHint: string; adapter: BrowserFsAdapter }[]>([]);

  const [findings, setFindings] = useState<Finding[]>([]);
  const [refineDrawerOpen, setRefineDrawerOpen] = useState(false);

  const [platform, setPlatform] = useState<PlatformId>("copilot");
  const [overrides, setOverrides] = useState<TeamPackOverrides>(DEFAULT_OVERRIDES);
  const [projectRules, setProjectRules] = useState("");
  const [installMode, setInstallMode] = useState<InstallMode>("workspace-root");
  const [homeRepoId, setHomeRepoId] = useState<string>("");

  const [inferenceMode, setInferenceMode] = useState<"none" | "copilot-sim">("none");
  const [optedOutRepoIds, setOptedOutRepoIds] = useState<Set<string>>(new Set());
  const [sendPreviewOpen, setSendPreviewOpen] = useState(false);
  const [slotResults, setSlotResults] = useState<Record<string, AgentSlotResult>>({});

  const [dryRunModal, setDryRunModal] = useState<{
    fs: BrowserWritableFsAdapter | MemoryWritableFsAdapter;
    targetLabel: string;
    plan: DiffPlan;
    files: PackFile[];
    packId: string | null;
    platform: PlatformId;
  } | null>(null);
  const [conflictDecisions, setConflictDecisions] = useState<Record<string, ConflictAction>>({});

  const selectedRepos = useMemo(
    () => repos.filter((r) => selectedRepoIds.includes(r.id)),
    [repos, selectedRepoIds],
  );

  const reportHash = useMemo(
    () =>
      createHash(
        JSON.stringify({
          repos: selectedRepos.map((r) => r.id),
          findings: findings
            .filter((f) => f.status === "accepted" || f.status === "edited")
            .map((f) => ({ id: f.id, n: f.userNote })),
          projectRules,
        }),
      ),
    [selectedRepos, findings, projectRules],
  );

  const team = useMemo(
    () => architectTeam(findings, selectedRepos, projectRules, overrides, existingAssets),
    [findings, selectedRepos, projectRules, overrides, existingAssets],
  );

  const packFiles = useMemo(
    () =>
      composePack(platform, team, selectedRepos, findings, projectRules, installMode, {
        useCursorRulesFallback: overrides.useCursorRulesFallback,
        delegationMode: overrides.delegationMode,
        handoverBaseDir: overrides.handoverBaseDir,
        repoCommands: realResult?.commands,
        slotResults,
        reportHash,
      }),
    [platform, team, selectedRepos, findings, projectRules, installMode, overrides, realResult, slotResults, reportHash],
  );

  const gate = useMemo(
    () => runQualityGate(team, packFiles, findings, platform),
    [team, packFiles, findings, platform],
  );

  const updateAgentOverride = (agentId: string, patch: Partial<AgentOverride>) => {
    setOverrides((prev) => ({
      ...prev,
      agentOverrides: {
        ...prev.agentOverrides,
        [agentId]: { ...(prev.agentOverrides[agentId] ?? {}), ...patch },
      },
    }));
  };

  const runRealAnalysis = async () => {
    if (realRepos.length === 0) {
      onToast?.("Pick at least one repository folder first.", "warning");
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setStage("analyze");
    setAnalysis({ running: true, pct: 0, phaseLabel: "Starting", done: false, cancelled: false, perRepo: {} });

    try {
      const assetReader = new ExistingAssetsReader();
      const collectedAssets: ExistingAssetTemplate[] = [];
      for (const r of realRepos) {
        collectedAssets.push(...(await assetReader.readFromFs(r.adapter)));
      }
      setExistingAssets(collectedAssets);

      const result = await analyzeRepos(
        realRepos.map((r, i) => ({
          repoId: `repo-${i + 1}`,
          label: r.label,
          rootPath: `/${r.label}`,
          fs: r.adapter,
        })),
        undefined,
        {
          signal: controller.signal,
          onProgress: (e) => {
            setAnalysis((prev) => ({
              ...prev,
              pct: e.overallPct,
              phaseLabel: e.repos[0]?.phaseLabel ?? prev.phaseLabel,
              perRepo: Object.fromEntries(e.repos.map((r) => [r.id, { pct: r.pct, phaseLabel: r.phaseLabel }])),
            }));
          },
        },
      );

      if (controller.signal.aborted) {
        setAnalysis((prev) => ({ ...prev, running: false, cancelled: true }));
        onToast?.("Analysis cancelled.", "warning");
        return;
      }

      setRealResult(result);
      const mappedRepos = mapRepos(result).map((mr, i) => ({
        ...mr,
        roleHint: realRepos[i]?.roleHint.trim() || mr.roleHint,
      }));
      setRepos(mappedRepos);
      setSelectedRepoIds(mappedRepos.map((r) => r.id));
      setFindings(mapFindings(result));
      setAnalysis((prev) => ({ ...prev, running: false, pct: 100, done: true }));
      onToast?.(`Analyzed ${result.stats.filesScanned} files across ${result.repos.length} repo(s).`, "success");
    } catch (err) {
      setAnalysis((prev) => ({ ...prev, running: false }));
      if (!controller.signal.aborted) {
        onToast?.(`Analysis failed: ${err instanceof Error ? err.message : String(err)}`, "error");
      }
    } finally {
      abortRef.current = null;
    }
  };

  const pickFolder = async () => {
    try {
      const adapterPicked = await BrowserFsAdapter.fromDirectoryPicker();
      setRealRepos((prev) => [...prev, { label: adapterPicked.rootLabel, roleHint: "service", adapter: adapterPicked }]);
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      folderInputRef.current?.click();
    }
  };

  const onFolderFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const adapterPicked = BrowserFsAdapter.fromInputFileList(files);
    setRealRepos((prev) => [...prev, { label: adapterPicked.rootLabel, roleHint: "service", adapter: adapterPicked }]);
  };

  const resetDraftWorkspace = () => {
    setRealResult(null);
    setRealRepos([]);
    setExistingAssets([]);
    setSlotResults({});
    setOverrides(DEFAULT_OVERRIDES);
    setRepos([]);
    setSelectedRepoIds([]);
    setFindings([]);
    setProjectRules("");
    setPlatform("copilot");
    setInstallMode("workspace-root");
    setHomeRepoId("");
    setAnalysis({ running: false, pct: 0, phaseLabel: "", done: false, cancelled: false, perRepo: {} });
  };

  const runSlotInference = async () => {
    setSendPreviewOpen(false);
    if (inferenceMode === "none") {
      setSlotResults({});
      return;
    }
    const usable = findings.filter(
      (f) => !optedOutRepoIds.has(f.repoId) && (f.status === "accepted" || f.status === "edited"),
    );
    const results: Record<string, AgentSlotResult> = {};
    for (const s of team.specialists.filter((x) => x.enabled)) {
      const roleFindings = usable.filter((f) => s.repoIds.includes(f.repoId)).slice(0, 6);
      if (roleFindings.length === 0) continue;
      const recordedSlot = JSON.stringify({
        mission: s.mission,
        conventions: roleFindings.slice(0, 3).map((f) => ({ text: f.userNote?.trim() || f.statement, evidenceIds: [f.id] })),
        commonPitfalls: [],
        verificationNotes: [],
      });
      const recordedCritic = JSON.stringify({
        verdicts: roleFindings.slice(0, 3).map((_, idx) => ({ itemType: "convention", index: idx, verdict: "supported" })),
      });
      const provider = roleFindings.length > 0 ? new RecordedResponseProvider([recordedSlot, recordedCritic]) : new NoneProvider();
      results[s.roleId] = await new SlotPipeline(provider).fillAgentSlots(s.roleId, s.repoIds, roleFindings);
    }
    setSlotResults(results);
    onToast?.(`Slot-fill & critic pass complete for ${Object.keys(results).length} specialist(s).`, "success");
  };

  const composeFilesForPack = (pack: SavedTeamPack, targetPlatform: PlatformId): PackFile[] => {
    const packRepos = pack.repos.filter((r) => pack.selectedRepoIds.includes(r.id));
    const activeRepos = packRepos.length > 0 ? packRepos : pack.repos.slice(0, 1);
    const derived = architectTeam(pack.findings, activeRepos, pack.projectRules, pack.overrides, []);
    const hash = createHash(
      JSON.stringify({
        id: pack.id,
        repos: activeRepos.map((r) => r.id),
        findings: pack.findings.map((f) => ({ id: f.id, n: f.userNote })),
        projectRules: pack.projectRules,
      }),
    );
    return composePack(targetPlatform, derived, activeRepos, pack.findings, pack.projectRules, pack.installMode, {
      useCursorRulesFallback: pack.overrides.useCursorRulesFallback,
      delegationMode: pack.overrides.delegationMode,
      handoverBaseDir: pack.overrides.handoverBaseDir,
      reportHash: hash,
    });
  };

  const openDryRunForFiles = async (
    filesToInstall: PackFile[],
    targetPlatform: PlatformId,
    targetPackId: string | null,
  ) => {
    try {
      const writable = await BrowserWritableFsAdapter.fromWritableDirectoryPicker();
      const plan = await planDiff(writable, filesToInstall);
      setConflictDecisions({});
      setDryRunModal({
        fs: writable,
        targetLabel: writable.rootLabel,
        plan,
        files: filesToInstall,
        packId: targetPackId,
        platform: targetPlatform,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      const mem = new MemoryWritableFsAdapter();
      const plan = await planDiff(mem, filesToInstall);
      setConflictDecisions({});
      setDryRunModal({
        fs: mem,
        targetLabel: "in-memory dry-run (use Export ZIP to save archive)",
        plan,
        files: filesToInstall,
        packId: targetPackId,
        platform: targetPlatform,
      });
    }
  };

  const handleConfirmInstall = async () => {
    if (!dryRunModal) return;
    try {
      const res = await installPack(dryRunModal.fs, dryRunModal.files, { conflictDecisions });
      const targetPackId = dryRunModal.packId;
      const targetPlatform = dryRunModal.platform;
      const isMem = dryRunModal.fs instanceof MemoryWritableFsAdapter;
      const label = dryRunModal.targetLabel;
      setDryRunModal(null);

      if (targetPackId) {
        setSavedPacks((prev) => markPackPlatformInstalled(prev, targetPackId, targetPlatform));
      } else {
        const defaultName =
          packNameDraft.trim() ||
          `${selectedRepos[0]?.name ?? "Project"} Engineering Team`;
        const { packs: updated, saved } = upsertSavedTeamPack(savedPacks, {
          name: defaultName,
          description: packDescDraft.trim(),
          repos,
          selectedRepoIds,
          findings,
          projectRules,
          overrides,
          preferredPlatform: targetPlatform,
          installMode,
          homeRepoId,
          installedPlatforms: [targetPlatform],
        });
        setSavedPacks(updated);
        setActivePackId(saved.id);
        setPackNameDraft(saved.name);
        setPackDescDraft(saved.description);
      }

      if (isMem) {
        onToast?.(
          `Dry-run verified ${res.written.length} files for ${targetPlatform} & marked installed. Use Export ZIP to download.`,
          "info",
        );
      } else {
        onToast?.(`Installed ${res.written.length} files to ${label} (${targetPlatform}).`, "success");
      }
    } catch (err) {
      onToast?.(`Install failed: ${err instanceof Error ? err.message : String(err)}`, "error");
    }
  };

  const triggerZipDownload = (filesToZip: PackFile[], filePrefix: string) => {
    const zipBytes = buildPackZip(filesToZip);
    const blob = new Blob([zipBytes as BlobPart], { type: "application/zip" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${filePrefix}.zip`;
    a.click();
    URL.revokeObjectURL(url);
    onToast?.(`Exported ${filesToZip.length} pack files to ${filePrefix}.zip`, "success");
  };

  const handleUninstall = async (packIdToClear?: string) => {
    try {
      const writable = await BrowserWritableFsAdapter.fromWritableDirectoryPicker();
      const res = await uninstallPack(writable);
      if (!res.manifestFound) {
        onToast?.("No .agentforge-team-pack.json manifest found in that folder.", "warning");
        return;
      }
      if (packIdToClear) {
        setSavedPacks((prev) => markPackPlatformUninstalled(prev, packIdToClear));
      }
      onToast?.(`Removed ${res.removed.length} file(s), preserved ${res.preservedModified.length} modified file(s).`, "success");
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        onToast?.(`Uninstall failed: ${err instanceof Error ? err.message : String(err)}`, "error");
      }
    }
  };

  const handleCreateNewTeam = () => {
    resetDraftWorkspace();
    setActivePackId(null);
    setPackNameDraft("");
    setPackDescDraft("");
    setStage("repos");
  };

  const handleOpenSavedPack = (packId: string) => {
    const found = savedPacks.find((p) => p.id === packId);
    if (!found) return;
    setRepos(found.repos);
    setSelectedRepoIds(found.selectedRepoIds);
    setFindings(found.findings);
    setProjectRules(found.projectRules);
    setOverrides(found.overrides);
    setPlatform(found.preferredPlatform);
    setInstallMode(found.installMode);
    setHomeRepoId(found.homeRepoId);
    setActivePackId(found.id);
    setPackNameDraft(found.name);
    setPackDescDraft(found.description);
    setStage("team");
    onToast?.(`Loaded "${found.name}" into Team Workspace.`, "info");
  };

  const handleDashboardInstall = (packId: string, targetPlatform: PlatformId) => {
    const found = savedPacks.find((p) => p.id === packId);
    if (!found) return;
    const filesForTarget = composeFilesForPack(found, targetPlatform);
    void openDryRunForFiles(filesForTarget, targetPlatform, found.id);
  };

  const handleDashboardExportZip = (packId: string) => {
    const found = savedPacks.find((p) => p.id === packId);
    if (!found) return;
    const filesForTarget = composeFilesForPack(found, found.preferredPlatform);
    triggerZipDownload(filesForTarget, `${found.id}-${found.preferredPlatform}`);
  };

  const handleDuplicatePack = (packId: string) => {
    const res = duplicateSavedTeamPack(savedPacks, packId);
    setSavedPacks(res.packs);
    if (res.duplicated) {
      onToast?.(`Duplicated team pack "${res.duplicated.name}".`, "success");
    }
  };

  const handleDeletePack = (packId: string) => {
    const victim = savedPacks.find((p) => p.id === packId);
    setSavedPacks((prev) => deleteSavedTeamPack(prev, packId));
    if (activePackId === packId) setActivePackId(null);
    if (victim) onToast?.(`Deleted team pack "${victim.name}".`, "info");
  };

  const handleOpenSaveModal = () => {
    const current = activePackId ? savedPacks.find((p) => p.id === activePackId) : undefined;
    setPackNameDraft(current?.name || packNameDraft || `${selectedRepos[0]?.name ?? "Project"} Engineering Team`);
    setPackDescDraft(
      current?.description ||
        packDescDraft ||
        `Orchestrator (${team.orchestrator?.name ?? "Direct Specialists"}) & ${team.specialists.filter((s) => s.enabled).length} specialist(s) for ${selectedRepos.map((r) => r.name).join(", ")}.`,
    );
    setSaveModalOpen(true);
  };

  const handleSavePackConfirm = () => {
    const trimmed = packNameDraft.trim();
    if (!trimmed) {
      onToast?.("Enter a team pack name before saving.", "warning");
      return;
    }
    const { packs: updated, saved } = upsertSavedTeamPack(savedPacks, {
      id: activePackId ?? undefined,
      name: trimmed,
      description: packDescDraft.trim(),
      repos,
      selectedRepoIds,
      findings,
      projectRules,
      overrides,
      preferredPlatform: platform,
      installMode,
      homeRepoId,
    });
    setSavedPacks(updated);
    setActivePackId(saved.id);
    setSaveModalOpen(false);
    setStage("dashboard");
    onToast?.(`Saved "${saved.name}" to Dashboard. Install to Copilot, Claude Code, or Cursor whenever you're ready.`, "success");
  };

  const sendPreview = useMemo(() => buildSendPreview(findings, optedOutRepoIds), [findings, optedOutRepoIds]);

  return (
    <div className="et-root" data-et-theme={theme}>
      {/* Sticky App Shell Header (C1) — full stepper in builder flow, compact bar on Dashboard */}
      <header className="et-sticky-header">
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            {stage !== "dashboard" && (
              <Button variant="ghost" size="sm" onClick={() => setStage("dashboard")}>
                <ArrowLeft size={14} /> Dashboard
              </Button>
            )}
            <Users size={19} color="var(--et-accent)" />
            <strong style={{ fontSize: 15.5 }}>Engineer Team Pack</strong>
            <Badge tone="accent"><Sparkles size={11} /> SDD Agent Factory</Badge>
            {stage !== "dashboard" && (
              <>
                {selectedRepos.slice(0, 3).map((r) => (
                  <Badge key={r.id} mono>{r.name}</Badge>
                ))}
                {selectedRepos.length > 3 && <Badge>+{selectedRepos.length - 3} more</Badge>}
              </>
            )}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            {stage !== "dashboard" && (
              <>
                <Stepper steps={APP_STEPS} activeId={stage} onSelect={(id) => setStage(id as AppStage)} />
                <Button variant="secondary" size="sm" onClick={handleOpenSaveModal}>
                  <BookmarkPlus size={14} /> {activePackId ? "Update Saved Pack" : "Save Team Pack"}
                </Button>
              </>
            )}
            <Button
              variant="ghost"
              size="sm"
              ariaLabel="Toggle light/dark theme"
              onClick={() => setTheme((t) => (t === "light" ? "dark" : "light"))}
            >
              {theme === "light" ? <Moon size={14} /> : <Sun size={14} />}
            </Button>
          </div>
        </div>
      </header>

      {/* ==================== PAGE 0: DASHBOARD ==================== */}
      {stage === "dashboard" && (
        <EngineerTeamDashboard
          packs={savedPacks}
          existingAssetCount={existingAssets.length}
          onCreateNewTeam={handleCreateNewTeam}
          onOpenPack={handleOpenSavedPack}
          onInstallToPlatform={handleDashboardInstall}
          onExportZip={handleDashboardExportZip}
          onDuplicatePack={handleDuplicatePack}
          onUninstallPack={(id) => void handleUninstall(id)}
          onDeletePack={handleDeletePack}
          onRefresh={() => {
            setSavedPacks(loadSavedTeamPacks());
            onToast?.("Refreshed Engineer Team Dashboard.", "info");
          }}
        />
      )}

      {/* ==================== PAGE 1: REPOS ==================== */}
      {stage === "repos" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <ToastBanner
            tone={realRepos.length > 0 ? "success" : "info"}
            message={
              realRepos.length > 0
                ? `${realRepos.length} local repository folder(s) queued for read-only scanning.`
                : "Select one or more local repository folders below to scan codebases (TypeScript/JS, Java/Spring, Python)."
            }
          />

          <Card>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, flexWrap: "wrap", gap: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <FolderOpen size={16} color="var(--et-accent)" />
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Local Repositories</h3>
              </div>
              <Button variant="primary" size="sm" onClick={() => void pickFolder()}>
                <FolderOpen size={13} /> Add repository folder
              </Button>
            </div>

            <input
              ref={folderInputRef}
              type="file"
              {...({ webkitdirectory: "", directory: "" } as Record<string, string>)}
              multiple
              style={{ display: "none" }}
              onChange={(e) => onFolderFiles(e.target.files)}
            />

            {realRepos.length === 0 ? (
              <EmptyState
                icon={<FolderOpen size={22} />}
                title="No repository folders added yet"
                description="Pick one or more local project folders. Scanning is read-only, sandboxed, and never reads .env or private key files."
                action={<Button variant="primary" size="sm" onClick={() => void pickFolder()}>Pick folder</Button>}
              />
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {realRepos.map((r, i) => (
                  <div key={`${r.label}-${i}`} style={{ display: "flex", alignItems: "center", gap: 8, padding: 10, borderRadius: "var(--et-radius-sm)", border: "1px solid var(--et-border)", background: "var(--et-surface-subtle)" }}>
                    <FolderTree size={14} color="var(--et-accent)" />
                    <input
                      aria-label={`Repository name ${i + 1}`}
                      value={r.label}
                      onChange={(e) => setRealRepos((prev) => prev.map((p, pi) => (pi === i ? { ...p, label: e.target.value } : p)))}
                      style={{ flex: 1, padding: "5px 8px", borderRadius: "var(--et-radius-sm)", border: "1px solid var(--et-border-strong)", fontFamily: "var(--et-mono)", fontSize: 12 }}
                    />
                    <input
                      aria-label={`Role hint ${i + 1}`}
                      placeholder="role (e.g. frontend, backend)"
                      value={r.roleHint}
                      onChange={(e) => setRealRepos((prev) => prev.map((p, pi) => (pi === i ? { ...p, roleHint: e.target.value } : p)))}
                      style={{ width: 160, padding: "5px 8px", borderRadius: "var(--et-radius-sm)", border: "1px solid var(--et-border-strong)", fontSize: 12 }}
                    />
                    <Button variant="ghost" size="sm" ariaLabel={`Remove ${r.label}`} onClick={() => setRealRepos((prev) => prev.filter((_, pi) => pi !== i))}>
                      <X size={13} />
                    </Button>
                  </div>
                ))}
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 14 }}>
              <Button variant="primary" onClick={() => void runRealAnalysis()} disabled={realRepos.length === 0}>
                <Play size={14} /> Analyze {realRepos.length} repo(s)
              </Button>
            </div>
          </Card>
        </div>
      )}

      {/* ==================== PAGE 2: ANALYSIS (Progress -> Results View) ==================== */}
      {stage === "analyze" && (
        <>
          {analysis.running ? (
            <Card>
              <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 12 }}>
                <RefreshCw size={16} color="var(--et-accent)" style={{ animation: "spin 0.7s linear infinite" }} />
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Scanning repositories…</h3>
                <Button variant="secondary" size="sm" style={{ marginLeft: "auto" }} onClick={() => abortRef.current?.abort()}>
                  <Ban size={13} /> Cancel
                </Button>
              </div>
              <div style={{ height: 8, borderRadius: 999, background: "var(--et-surface-subtle)", overflow: "hidden", marginBottom: 8 }} role="progressbar" aria-valuenow={Math.round(analysis.pct)} aria-valuemin={0} aria-valuemax={100}>
                <div style={{ width: `${analysis.pct}%`, height: "100%", background: "var(--et-accent)", transition: "width 0.15s ease" }} />
              </div>
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--et-text-muted)", marginBottom: 14 }}>
                <span>{analysis.phaseLabel || "Scanning repository files"}</span>
                <span>{Math.round(analysis.pct)}%</span>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <Skeleton height={18} width="65%" />
                <Skeleton height={14} width="90%" />
              </div>
            </Card>
          ) : analysis.cancelled ? (
            <EmptyState
              icon={<Ban size={24} />}
              title="Analysis cancelled"
              description="No findings were committed. Return to Repos to start again."
              action={<Button variant="primary" onClick={() => setStage("repos")}>Back to Repos</Button>}
            />
          ) : !realResult ? (
            <EmptyState
              icon={<FolderOpen size={24} />}
              title="No repository analysis yet"
              description="Select one or more local repository folders in Stage 1 and click Analyze to generate architecture diagrams and findings."
              action={<Button variant="primary" onClick={() => setStage("repos")}>Select Repositories</Button>}
            />
          ) : (
            <AnalysisResultsView
              result={realResult}
              findings={findings}
              projectRules={projectRules}
              theme={theme}
              onOpenRefineDrawer={() => setRefineDrawerOpen(true)}
              onContinueToTeam={() => setStage("team")}
              onCopyToast={(msg) => onToast?.(msg, "success")}
            />
          )}
        </>
      )}

      {/* ==================== PAGE 3: TEAM WORKSPACE (Design & Save) ==================== */}
      {stage === "team" && (
        repos.length === 0 ? (
          <EmptyState
            icon={<Users size={24} />}
            title="No analyzed repositories yet"
            description="Analyze at least one repository folder first to derive an orchestrator and specialist agents."
            action={<Button variant="primary" onClick={() => setStage("repos")}>Go to Repos</Button>}
          />
        ) : (
          <TeamWorkspace
            team={team}
            repos={selectedRepos}
            findings={findings}
            packFiles={packFiles}
            gate={gate}
            platform={platform}
            onChangePlatform={setPlatform}
            overrides={overrides}
            onChangeOverrides={setOverrides}
            onUpdateAgentOverride={updateAgentOverride}
            projectRules={projectRules}
            onChangeProjectRules={setProjectRules}
            existingAssets={existingAssets}
            inferenceMode={inferenceMode}
            onChangeInferenceMode={setInferenceMode}
            onOpenSendPreview={() => setSendPreviewOpen(true)}
            onSavePack={handleOpenSaveModal}
            theme={theme}
            onCopyToast={(msg) => onToast?.(msg, "success")}
          />
        )
      )}

      {/* Optional Refine Findings Drawer (B3) */}
      <FindingsDrawer
        open={refineDrawerOpen}
        onClose={() => setRefineDrawerOpen(false)}
        findings={findings}
        projectRules={projectRules}
        onChangeProjectRules={setProjectRules}
        onSetStatus={(id, status) => setFindings((prev) => prev.map((f) => (f.id === id ? { ...f, status } : f)))}
        onSaveNote={(id, note) =>
          setFindings((prev) => prev.map((f) => (f.id === id ? { ...f, userNote: note, status: "edited" } : f)))
        }
        onBulkAcceptMediumHigh={() =>
          setFindings((prev) =>
            prev.map((f) => ({ ...f, status: f.confidence === "low" ? "proposed" : "accepted" })),
          )
        }
      />

      {sendPreviewOpen && (
        <SendPreviewModal
          preview={sendPreview}
          repos={selectedRepos}
          optedOutRepoIds={optedOutRepoIds}
          onToggleOptOut={(rid) =>
            setOptedOutRepoIds((prev) => {
              const next = new Set(prev);
              if (next.has(rid)) next.delete(rid);
              else next.add(rid);
              return next;
            })
          }
          onConfirm={() => void runSlotInference()}
          onClose={() => setSendPreviewOpen(false)}
        />
      )}

      {dryRunModal && (
        <DryRunInstallModal
          targetLabel={dryRunModal.targetLabel}
          plan={dryRunModal.plan}
          conflictDecisions={conflictDecisions}
          onSetDecision={(p, act) => setConflictDecisions((prev) => ({ ...prev, [p]: act }))}
          onConfirmInstall={() => void handleConfirmInstall()}
          onClose={() => setDryRunModal(null)}
        />
      )}

      {saveModalOpen && (
        <div
          className="dialog-overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setSaveModalOpen(false);
          }}
        >
          <div className="dialog" role="dialog" aria-modal="true" aria-label="Save Engineer Team Pack" style={{ width: 520, maxWidth: "92vw" }}>
            <div className="dialog-header">
              <h2 className="dialog-title" style={{ fontSize: 14, display: "flex", alignItems: "center", gap: 8 }}>
                <BookmarkPlus size={15} color="var(--et-accent)" />
                {activePackId ? "Update Saved Engineer Team Pack" : "Save Engineer Team Pack"}
              </h2>
              <button
                type="button"
                className="collapse-btn"
                onClick={() => setSaveModalOpen(false)}
                aria-label="Close save dialog"
              >
                <X size={14} />
              </button>
            </div>

            <div className="dialog-body" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
                <strong>Pack name</strong>
                <input
                  type="text"
                  value={packNameDraft}
                  onChange={(e) => setPackNameDraft(e.target.value)}
                  placeholder="e.g. Storefront Multi-Repo Team"
                  style={{
                    padding: "8px 10px",
                    borderRadius: "var(--et-radius-sm)",
                    border: "1px solid var(--et-border-strong)",
                    background: "var(--et-surface)",
                    color: "var(--et-text)",
                    fontSize: 13,
                  }}
                />
              </label>

              <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12.5 }}>
                <strong>Description</strong>
                <textarea
                  rows={3}
                  value={packDescDraft}
                  onChange={(e) => setPackDescDraft(e.target.value)}
                  placeholder="Summary of repositories, orchestrator role, and specialist coverage..."
                  style={{
                    padding: "8px 10px",
                    borderRadius: "var(--et-radius-sm)",
                    border: "1px solid var(--et-border-strong)",
                    background: "var(--et-surface)",
                    color: "var(--et-text)",
                    fontSize: 12.5,
                    resize: "vertical",
                  }}
                />
              </label>

              <div className="et-muted" style={{ fontSize: 11.5 }}>
                Includes {selectedRepos.length} repo(s), orchestrator <strong>{team.orchestrator?.name ?? "Direct Specialists"}</strong>,{" "}
                {team.specialists.filter((s) => s.enabled).length} specialist(s), and project rules. Once saved, you can install it directly from the Dashboard to Copilot, Claude Code, or Cursor.
              </div>
            </div>

            <div className="dialog-footer" style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <Button variant="secondary" size="sm" onClick={() => setSaveModalOpen(false)}>
                Cancel
              </Button>
              <Button variant="primary" size="sm" onClick={handleSavePackConfirm}>
                <BookmarkPlus size={14} /> {activePackId ? "Save Changes" : "Save to Dashboard"}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
