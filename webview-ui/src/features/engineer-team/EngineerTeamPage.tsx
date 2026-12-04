import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Ban,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  Download,
  Eye,
  FileText,
  FolderOpen,
  FolderTree,
  Info,
  Layers,
  Pencil,
  Play,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Users,
  X,
  XCircle,
} from "lucide-react";
import { architectTeam, type DerivedSpecialist } from "./architect";
import { GUARDRAILS, guardrailLibraryHash, GUARDRAIL_LIBRARY_VERSION } from "./guardrails";
import { buildHandoverDocs, composePack } from "./packComposer";
import { runQualityGate } from "./qualityGate";
import {
  buildReportMarkdown,
  DEMO_REPOS,
  EXTRA_REPO,
  INITIAL_FINDINGS,
  PHASE_LABELS,
} from "./sampleData";
import type {
  Finding,
  PackFile,
  PlatformId,
  RepoSummary,
  TeamPackStep,
} from "./types";
import { analyzeRepos } from "./src/analyzer/ParallelRepoAnalyzer";
import { BrowserFsAdapter } from "./src/analyzer/fs/BrowserFsAdapter";
import { mapFindings, mapRepos } from "./src/analyzer/mappers/toEngineerTeam";
import type { AnalysisResult } from "./src/analyzer/core/types";

interface EngineerTeamPageProps {
  onToast?: (message: string, tone?: "success" | "error" | "warning" | "info") => void;
}

const PLATFORMS: { id: PlatformId; label: string; blurb: string }[] = [
  { id: "copilot", label: "GitHub Copilot", blurb: ".github/agents + skills, handoffs" },
  { id: "claude", label: "Claude Code", blurb: ".claude/agents + skills, CLAUDE.md block" },
  { id: "cursor", label: "Cursor", blurb: ".cursor rules + agents, scoped .mdc" },
];

const CATEGORY_META: Record<string, { label: string; color: string; bg: string }> = {
  tech: { label: "Tech", color: "#2563EB", bg: "#EFF6FF" },
  architecture: { label: "Architecture", color: "#1D4ED8", bg: "#EFF6FF" },
  pattern: { label: "Pattern", color: "#7C3AED", bg: "#F5F3FF" },
  convention: { label: "Convention", color: "#0E7490", bg: "#ECFEFF" },
  security: { label: "Security", color: "#B45309", bg: "#FFFBEB" },
  testing: { label: "Testing", color: "#15803D", bg: "#F0FDF4" },
  devops: { label: "DevOps", color: "#475569", bg: "#F1F5F9" },
  risk: { label: "Risk", color: "#B91C1C", bg: "#FEF2F2" },
};

const CONFIDENCE_META: Record<string, { color: string; bg: string }> = {
  high: { color: "#15803D", bg: "#F0FDF4" },
  medium: { color: "#B45309", bg: "#FFFBEB" },
  low: { color: "#64748B", bg: "#F1F5F9" },
};

const STEP_META: Record<TeamPackStep, { label: string; blurb: string }> = {
  repos: { label: "Repos", blurb: "Select repositories to analyze" },
  analyze: { label: "Analyze", blurb: "Deterministic scan with evidence" },
  report: { label: "Report", blurb: "Review, edit and approve findings" },
  pack: { label: "Team Pack", blurb: "Roster, files and install preview" },
};

const STEPS: TeamPackStep[] = ["repos", "analyze", "report", "pack"];

const cardStyle: React.CSSProperties = {
  background: "var(--surface)",
  border: "1px solid var(--border)",
  borderRadius: "var(--radius-lg)",
  padding: "var(--space-5)",
  boxShadow: "var(--shadow-card)",
};

const badgeBase: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  gap: 4,
  padding: "2px 8px",
  borderRadius: 12,
  fontSize: 11,
  fontWeight: 600,
  lineHeight: 1.4,
};

const spinningStyle: React.CSSProperties = { animation: "spin 0.7s linear infinite" };

function StepRail({ step }: { step: TeamPackStep }) {
  const activeIdx = STEPS.indexOf(step);
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 0,
        background: "var(--surface)",
        border: "1px solid var(--border)",
        borderRadius: "var(--radius-lg)",
        padding: "10px 16px",
        overflowX: "auto",
      }}
    >
      {STEPS.map((s, i) => {
        const meta = STEP_META[s];
        const done = i < activeIdx;
        const active = i === activeIdx;
        return (
          <div key={s} style={{ display: "flex", alignItems: "center", flexShrink: 0 }}>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 8,
                padding: "6px 12px",
                borderRadius: "var(--radius)",
                background: active ? "var(--accent-subtle)" : "transparent",
                color: active ? "var(--accent)" : done ? "var(--success)" : "var(--text-secondary)",
                fontWeight: active ? 700 : 500,
                fontSize: 13,
                whiteSpace: "nowrap",
              }}
            >
              <span
                style={{
                  width: 20,
                  height: 20,
                  borderRadius: "50%",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  fontSize: 11,
                  fontWeight: 700,
                  background: active
                    ? "var(--accent)"
                    : done
                      ? "var(--success)"
                      : "var(--surface-hover)",
                  color: active || done ? "#fff" : "var(--text-secondary)",
                  border: active || done ? "none" : "1px solid var(--border)",
                }}
              >
                {done ? <Check size={12} /> : i + 1}
              </span>
              <span>{meta.label}</span>
              <span style={{ fontWeight: 400, fontSize: 12, opacity: 0.85 }}>· {meta.blurb}</span>
            </div>
            {i < STEPS.length - 1 && (
              <ArrowRight size={14} style={{ margin: "0 6px", color: "var(--text-secondary)", flexShrink: 0 }} />
            )}
          </div>
        );
      })}
    </div>
  );
}

export function EngineerTeamPage({ onToast }: EngineerTeamPageProps) {
  const [step, setStep] = useState<TeamPackStep>("repos");
  const [repos, setRepos] = useState<RepoSummary[]>([...DEMO_REPOS, EXTRA_REPO]);
  const [selectedRepoIds, setSelectedRepoIds] = useState<string[]>(DEMO_REPOS.map((r) => r.id));
  const [useDemoData, setUseDemoData] = useState(true);
  const [realResult, setRealResult] = useState<AnalysisResult | null>(null);
  const [analysis, setAnalysis] = useState<{
    running: boolean;
    pct: number;
    phaseLabel: string;
    done: boolean;
    cancelled: boolean;
    perRepo: Record<string, { pct: number; phaseLabel: string }>;
  }>({ running: false, pct: 0, phaseLabel: "", done: false, cancelled: false, perRepo: {} });
  const [realWarnings, setRealWarnings] = useState<string[]>([]);
  const abortRef = useRef<AbortController | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const [realRepos, setRealRepos] = useState<{ label: string; adapter: BrowserFsAdapter }[]>([]);
  const [findings, setFindings] = useState<Finding[]>(INITIAL_FINDINGS);
  const [showLowConfidence, setShowLowConfidence] = useState(false);
  const [platform, setPlatform] = useState<PlatformId>("copilot");
  const [disabledAgentIds, setDisabledAgentIds] = useState<string[]>([]);
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [previewFile, setPreviewFile] = useState<PackFile | null>(null);
  const [projectRules, setProjectRules] = useState(
    "Never touch the legacy/ folder without explicit approval.",
  );
  const [editingNoteFor, setEditingNoteFor] = useState<string | null>(null);
  const [noteDraft, setNoteDraft] = useState("");
  const [installMode, setInstallMode] = useState<"workspace-root" | "per-repo" | "user-level">(
    "workspace-root",
  );
  const [reportPreviewOpen, setReportPreviewOpen] = useState(false);

  const selectedRepos = repos.filter((r) => selectedRepoIds.includes(r.id));
  const dataSourceBanner = useDemoData
    ? null
    : realResult
      ? `Real analysis of: ${realResult.repos.map((r) => r.label).join(", ")}`
      : null;

  const visibleFindings = useMemo(
    () =>
      findings.filter(
        (f) => selectedRepoIds.includes(f.repoId) && (showLowConfidence || f.confidence !== "low"),
      ),
    [findings, selectedRepoIds, showLowConfidence],
  );

  // Real pipeline: approved findings -> derived team -> composed files -> quality gate.
  const team = useMemo(
    () => architectTeam(findings, repos, projectRules),
    [findings, repos, projectRules],
  );
  const specialists: DerivedSpecialist[] = useMemo(
    () =>
      team.specialists.map((s) =>
        s.roleId === "principal-reviewer"
          ? s
          : { ...s, enabled: s.enabled && !disabledAgentIds.includes(s.id) },
      ),
    [team, disabledAgentIds],
  );
  const effectiveTeam = useMemo(
    () => ({ ...team, specialists }),
    [team, specialists],
  );
  const packFiles = useMemo(
    () => composePack(platform, effectiveTeam, selectedRepos, findings, projectRules, installMode),
    [platform, effectiveTeam, selectedRepos, findings, projectRules, installMode],
  );
  const gate = useMemo(
    () => runQualityGate(effectiveTeam, packFiles, findings),
    [effectiveTeam, packFiles, findings],
  );
  const validationIssues = gate.issues;
  const installBlocked = gate.blocking;
  const activeSpecialists = specialists.filter((s) => s.enabled);

  const acceptedCount = findings.filter(
    (f) => f.status === "accepted" || f.status === "edited",
  ).length;
  const rejectedCount = findings.filter((f) => f.status === "rejected").length;
  const proposedCount = findings.filter((f) => f.status === "proposed").length;

  const metaFor = (cat: string) => CATEGORY_META[cat] ?? { label: cat, color: "#475569", bg: "#F1F5F9" };

  const toggleRepo = (id: string) => {
    setSelectedRepoIds((prev) =>
      prev.includes(id) ? prev.filter((r) => r !== id) : [...prev, id],
    );
  };

  const runAnalysis = () => {
    if (selectedRepoIds.length === 0) {
      onToast?.("Select at least one repository to analyze.", "warning");
      return;
    }
    setStep("analyze");
    setAnalysis({ running: true, pct: 0, phaseLabel: "Starting", done: false, cancelled: false, perRepo: {} });
    const totalPhases = PHASE_LABELS.length;
    let pct = 0;
    const timer = setInterval(() => {
      pct += 4 + Math.random() * 5;
      if (pct >= 100) {
        clearInterval(timer);
        setAnalysis({ running: false, pct: 100, phaseLabel: PHASE_LABELS[totalPhases - 1] ?? "Done", done: true, cancelled: false, perRepo: {} });
        onToast?.(
          `Analysis complete — ${findings.length} evidence-backed findings across ${selectedRepoIds.length} repos`,
          "success",
        );
        return;
      }
      setAnalysis((prev) => ({
        ...prev,
        running: true,
        pct,
        phaseLabel: PHASE_LABELS[Math.min(totalPhases - 1, Math.floor((pct / 100) * totalPhases))] ?? "Scanning",
        done: false,
      }));
    }, 160);
  };

  const runRealAnalysis = async () => {
    if (realRepos.length === 0) {
      onToast?.("Pick at least one repository folder first.", "warning");
      return;
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setStep("analyze");
    setUseDemoData(false);
    setAnalysis({ running: true, pct: 0, phaseLabel: "Starting", done: false, cancelled: false, perRepo: {} });
    setRealWarnings([]);
    try {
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
      setRealWarnings(result.warnings.map((w) => w.message));
      const mappedRepos = mapRepos(result);
      setRepos(mappedRepos);
      setSelectedRepoIds(mappedRepos.map((r) => r.id));
      setFindings(mapFindings(result));
      setAnalysis((prev) => ({ ...prev, running: false, pct: 100, done: true }));
      onToast?.(
        `Real analysis complete — ${result.findings.length} findings across ${result.repos.length} repos (${result.stats.filesScanned} files).`,
        "success",
      );
    } catch (err) {
      setAnalysis((prev) => ({ ...prev, running: false }));
      if (!controller.signal.aborted) {
        onToast?.(`Analysis failed: ${err instanceof Error ? err.message : String(err)}`, "error");
      }
    } finally {
      abortRef.current = null;
    }
  };

  const cancelAnalysis = () => {
    abortRef.current?.abort();
  };

  const pickFolder = async () => {
    try {
      const adapter = await BrowserFsAdapter.fromDirectoryPicker();
      setRealRepos((prev) => [...prev, { label: adapter.rootLabel, adapter }]);
      setUseDemoData(false);
    } catch (err) {
      if (err instanceof Error && err.message.includes("not available")) {
        folderInputRef.current?.click();
      } else if (!(err instanceof DOMException && err.name === "AbortError")) {
        onToast?.(`Could not open folder: ${err instanceof Error ? err.message : String(err)}`, "error");
      }
    }
  };

  const onFolderFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    const adapter = BrowserFsAdapter.fromInputFileList(files);
    setRealRepos((prev) => [...prev, { label: adapter.rootLabel, adapter }]);
    setUseDemoData(false);
  };

  const exportAnalysisJson = () => {
    if (!realResult) return;
    const text = JSON.stringify(realResult, null, 2);
    void navigator.clipboard?.writeText(text).then(
      () => onToast?.("Analysis JSON copied to clipboard.", "success"),
      () => onToast?.("Could not copy — clipboard unavailable.", "warning"),
    );
  };

  const applyDemoData = () => {
    setUseDemoData(true);
    setRealResult(null);
    setRealRepos([]);
    setRealWarnings([]);
    setRepos([...DEMO_REPOS, EXTRA_REPO]);
    setSelectedRepoIds(DEMO_REPOS.map((r) => r.id));
    setFindings(INITIAL_FINDINGS);
  };

  const setFindingStatus = (id: string, status: Finding["status"]) => {
    setFindings((prev) => prev.map((f) => (f.id === id ? { ...f, status } : f)));
  };

  const saveNote = (id: string) => {
    setFindings((prev) =>
      prev.map((f) =>
        f.id === id ? { ...f, userNote: noteDraft, status: "edited" } : f,
      ),
    );
    setEditingNoteFor(null);
    setNoteDraft("");
  };

  const toggleSpecialist = (id: string) => {
    setDisabledAgentIds((prev) =>
      prev.includes(id) ? prev.filter((a) => a !== id) : [...prev, id],
    );
  };

  const selectedAgent = specialists.find((s) => s.id === selectedAgentId) ?? null;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      {/* Page intro */}
      <div style={cardStyle}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <Users size={20} color="var(--accent)" />
          <h2 style={{ margin: 0, fontSize: 18, fontWeight: 700, color: "var(--text-primary)" }}>
            Engineer Team Pack
          </h2>
          <span
            style={{
              ...badgeBase,
              background: "var(--accent-subtle)",
              color: "var(--accent)",
            }}
          >
            <Sparkles size={12} /> Agent factory · v1
          </span>
        </div>
        <p style={{ margin: "8px 0 0", color: "var(--text-secondary)", fontSize: 13, lineHeight: 1.55 }}>
          Analyze one or more repositories, review an evidence-backed intelligence report, then generate
          and install an engineering team pack — an orchestrator plus specialists with skills and shared
          context — for GitHub Copilot, Claude Code or Cursor. The roster below is derived from your
          approved findings; guardrails are versioned and hash-checked; the quality gate blocks install
          on any error.
        </p>
      </div>

      <StepRail step={step} />

      {/* ============================ STEP: REPOS ============================ */}
      {step === "repos" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {/* Data-source banner */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "10px 14px",
              borderRadius: "var(--radius)",
              border: "1px solid " + (dataSourceBanner ? "var(--success)" : "var(--border)"),
              background: dataSourceBanner ? "#F0FDF4" : "var(--surface-alt)",
              color: dataSourceBanner ? "#15803D" : "var(--text-secondary)",
              fontSize: 13,
              fontWeight: 600,
            }}
          >
            {dataSourceBanner ? <CheckCircle2 size={15} /> : <Info size={15} />}
            <span>
              {dataSourceBanner
                ? dataSourceBanner
                : "Demo data — switch on below to analyze real repositories from disk."}
            </span>
          </div>

          {useDemoData ? (
            <div style={cardStyle}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <FolderTree size={16} color="var(--accent)" />
                  <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Repositories in scope (demo)</h3>
                  <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                    {selectedRepoIds.length} of {repos.length} selected
                  </span>
                </div>
                <button type="button" className="btn secondary" style={{ fontSize: 12 }} onClick={applyDemoData}>
                  <RefreshCw size={13} /> Reset demo data
                </button>
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {repos.map((repo) => {
                  const selected = selectedRepoIds.includes(repo.id);
                  return (
                    <button
                      key={repo.id}
                      type="button"
                      onClick={() => toggleRepo(repo.id)}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 12,
                        padding: "12px 14px",
                        borderRadius: "var(--radius)",
                        border: `1px solid ${selected ? "var(--accent)" : "var(--border)"}`,
                        background: selected ? "var(--accent-subtle)" : "var(--surface)",
                        cursor: "pointer",
                        textAlign: "left",
                        transition: "border-color 0.15s ease, background 0.15s ease",
                      }}
                    >
                      <span
                        style={{
                          width: 18,
                          height: 18,
                          borderRadius: 5,
                          flexShrink: 0,
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          border: selected ? "none" : "1px solid var(--border-hover)",
                          background: selected ? "var(--accent)" : "transparent",
                          color: "#fff",
                        }}
                      >
                        {selected && <Check size={12} />}
                      </span>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span style={{ fontWeight: 700, fontSize: 13, color: "var(--text-primary)" }}>
                            {repo.name}
                          </span>
                          <span style={{ ...badgeBase, background: "var(--surface-hover)", color: "var(--text-secondary)" }}>
                            {repo.roleHint}
                          </span>
                          {repo.isGit && (
                            <span style={{ fontSize: 11, color: "var(--text-secondary)" }}>git</span>
                          )}
                        </div>
                        <div
                          style={{
                            fontSize: 12,
                            color: "var(--text-secondary)",
                            marginTop: 2,
                            fontFamily: "var(--font-mono)",
                          }}
                        >
                          {repo.path}
                        </div>
                        <div style={{ display: "flex", gap: 10, marginTop: 6, flexWrap: "wrap" }}>
                          {repo.languages.map((l) => (
                            <span key={l.name} style={{ fontSize: 11, color: "var(--text-secondary)" }}>
                              {l.name} {l.share}%
                            </span>
                          ))}
                          <span style={{ fontSize: 11, color: "var(--text-secondary)" }}>{repo.sizeLabel}</span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 16 }}>
                <button
                  type="button"
                  className="btn primary"
                  onClick={runAnalysis}
                  disabled={selectedRepoIds.length === 0}
                  style={{ display: "flex", alignItems: "center", gap: 6 }}
                >
                  <Play size={14} /> Analyze {selectedRepoIds.length} repo{selectedRepoIds.length === 1 ? "" : "s"}
                </button>
              </div>
            </div>
          ) : (
            <div style={cardStyle}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12, flexWrap: "wrap", gap: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <FolderOpen size={16} color="var(--accent)" />
                  <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Real repositories</h3>
                  <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                    {realRepos.length} picked · read-only, in-browser
                  </span>
                </div>
                <button type="button" className="btn secondary" style={{ fontSize: 12 }} onClick={() => setUseDemoData(true)}>
                  Use demo data
                </button>
              </div>

              <input
                ref={folderInputRef}
                type="file"
                // @ts-expect-error non-standard but widely supported
                webkitdirectory=""
                directory=""
                multiple
                style={{ display: "none" }}
                onChange={(e) => onFolderFiles(e.target.files)}
              />

              <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
                <button type="button" className="btn primary" style={{ fontSize: 12 }} onClick={() => void pickFolder()}>
                  <FolderOpen size={13} /> Pick repository folder
                </button>
              </div>

              {realRepos.length === 0 ? (
                <div style={{ fontSize: 12, color: "var(--text-secondary)", padding: "16px 0" }}>
                  No folders picked yet. The analyzer runs entirely in your browser: it never uploads code,
                  never reads secret files (.env, key material), and reports findings with evidence paths only.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {realRepos.map((r, i) => (
                    <div
                      key={`${r.label}-${i}`}
                      style={{
                        display: "flex",
                        alignItems: "center",
                        gap: 10,
                        padding: "8px 12px",
                        borderRadius: "var(--radius)",
                        border: "1px solid var(--border)",
                        background: "var(--surface-alt)",
                      }}
                    >
                      <FolderTree size={14} color="var(--accent)" />
                      <input
                        value={r.label}
                        onChange={(e) =>
                          setRealRepos((prev) => prev.map((p, pi) => (pi === i ? { ...p, label: e.target.value } : p)))
                        }
                        style={{
                          flex: 1,
                          border: "1px solid var(--border)",
                          borderRadius: "var(--radius)",
                          padding: "4px 8px",
                          fontSize: 12,
                          fontFamily: "var(--font-mono)",
                          color: "var(--text-primary)",
                          background: "var(--surface)",
                        }}
                      />
                      <button
                        type="button"
                        className="collapse-btn"
                        aria-label={`Remove ${r.label}`}
                        onClick={() => setRealRepos((prev) => prev.filter((_, pi) => pi !== i))}
                      >
                        <X size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 16, flexWrap: "wrap", gap: 8 }}>
                <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                  Note: host-side disk scanning and Copilot-assisted inference are not wired in this build —
                  analysis runs in-browser on the folders you pick.
                </span>
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => void runRealAnalysis()}
                  disabled={realRepos.length === 0}
                  style={{ display: "flex", alignItems: "center", gap: 6 }}
                >
                  <Play size={14} /> Analyze {realRepos.length} repo{realRepos.length === 1 ? "" : "s"}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ============================ STEP: ANALYZE ============================ */}
      {step === "analyze" && (
        <div style={cardStyle}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
            <RefreshCw
              size={16}
              color="var(--accent)"
              style={analysis.running ? spinningStyle : undefined}
            />
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
              {analysis.cancelled
                ? "Analysis cancelled"
                : analysis.done
                  ? "Analysis complete"
                  : analysis.running
                    ? "Scanning repositories…"
                    : "Ready to scan"}
            </h3>
            {!useDemoData && dataSourceBanner && (
              <span style={{ ...badgeBase, background: "#F0FDF4", color: "#15803D" }}>
                <CheckCircle2 size={12} /> {dataSourceBanner}
              </span>
            )}
            {analysis.running && !useDemoData && (
              <button
                type="button"
                className="btn secondary"
                style={{ fontSize: 12, marginLeft: "auto" }}
                onClick={cancelAnalysis}
              >
                <Ban size={13} /> Cancel
              </button>
            )}
          </div>

          <div
            style={{
              height: 8,
              borderRadius: 4,
              background: "var(--surface-hover)",
              overflow: "hidden",
              marginBottom: 8,
            }}
            role="progressbar"
            aria-valuenow={Math.round(analysis.pct)}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div
              style={{
                width: `${analysis.pct}%`,
                height: "100%",
                borderRadius: 4,
                background: "var(--accent)",
                transition: "width 0.15s ease",
              }}
            />
          </div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "var(--text-secondary)", marginBottom: 16 }}>
            <span>{analysis.phaseLabel || PHASE_LABELS[0]}</span>
            <span>{Math.round(analysis.pct)}%</span>
          </div>

          {!useDemoData && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 12 }}>
              {Object.entries(analysis.perRepo).map(([repoId, info]) => (
                <div
                  key={repoId}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "8px 12px",
                    borderRadius: "var(--radius)",
                    border: "1px solid var(--border)",
                    background: "var(--surface-alt)",
                  }}
                >
                  {info.pct >= 100 ? (
                    <CheckCircle2 size={14} color="var(--success)" />
                  ) : (
                    <RefreshCw size={14} style={spinningStyle} color="var(--accent)" />
                  )}
                  <span style={{ fontWeight: 600, fontSize: 12, color: "var(--text-primary)", minWidth: 120 }}>
                    {repos.find((r) => r.id === repoId)?.name ?? repoId}
                  </span>
                  <span style={{ fontSize: 12, color: "var(--text-secondary)", flex: 1 }}>{info.phaseLabel}</span>
                  <span style={{ fontSize: 12, fontFamily: "var(--font-mono)", color: "var(--text-secondary)" }}>
                    {info.pct}%
                  </span>
                </div>
              ))}
            </div>
          )}

          {useDemoData && (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {selectedRepos.map((repo) => (
                <div
                  key={repo.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "8px 12px",
                    borderRadius: "var(--radius)",
                    border: "1px solid var(--border)",
                    background: "var(--surface-alt)",
                  }}
                >
                  {analysis.done ? (
                    <CheckCircle2 size={14} color="var(--success)" />
                  ) : (
                    <RefreshCw size={14} style={spinningStyle} color="var(--accent)" />
                  )}
                  <span style={{ fontWeight: 600, fontSize: 12, color: "var(--text-primary)" }}>{repo.name}</span>
                  <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                    {analysis.done ? `${repo.sizeLabel} scanned` : "scanning…"}
                  </span>
                </div>
              ))}
            </div>
          )}

          {realWarnings.length > 0 && (
            <div
              style={{
                marginTop: 12,
                padding: "10px 12px",
                borderRadius: "var(--radius)",
                border: "1px solid #FDE68A",
                background: "#FFFBEB",
                fontSize: 12,
                color: "#B45309",
              }}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, marginBottom: 6 }}>
                <AlertTriangle size={13} /> Warnings ({realWarnings.length})
              </div>
              <ul style={{ margin: 0, paddingLeft: 18, lineHeight: 1.6 }}>
                {realWarnings.slice(0, 20).map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
              {realWarnings.length > 20 && <div style={{ marginTop: 4 }}>…and {realWarnings.length - 20} more.</div>}
            </div>
          )}

          {!useDemoData && realResult && (
            <div style={{ display: "flex", gap: 14, marginTop: 14, flexWrap: "wrap", fontSize: 12, color: "var(--text-secondary)" }}>
              <span><strong>{realResult.stats.filesScanned}</strong> files scanned</span>
              <span><strong>{realResult.stats.filesSkipped}</strong> skipped</span>
              <span><strong>{realResult.findings.length}</strong> findings</span>
              <span><strong>{realResult.crossRepoLinks.length}</strong> cross-repo links</span>
              <span>{(realResult.stats.durationMs / 1000).toFixed(1)}s</span>
            </div>
          )}

          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 16 }}>
            {!useDemoData && realResult && (
              <button type="button" className="btn secondary" onClick={exportAnalysisJson}>
                <Download size={13} /> Export analysis JSON
              </button>
            )}
            {analysis.done && (
              <button type="button" className="btn primary" onClick={() => setStep("report")}>
                Review report <ArrowRight size={14} />
              </button>
            )}
          </div>
        </div>
      )}

      {/* ============================ STEP: REPORT ============================ */}
      {step === "report" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div style={cardStyle}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 16, alignItems: "center" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginRight: "auto" }}>
                <FileText size={16} color="var(--accent)" />
                <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Project Intelligence Report</h3>
              </div>
              <span style={{ ...badgeBase, background: CONFIDENCE_META.high.bg, color: CONFIDENCE_META.high.color }}>
                <CheckCircle2 size={12} /> {acceptedCount} accepted
              </span>
              <span style={{ ...badgeBase, background: "#F1F5F9", color: "#475569" }}>
                <Info size={12} /> {proposedCount} proposed
              </span>
              <span style={{ ...badgeBase, background: CONFIDENCE_META.low.bg, color: "#64748B" }}>
                <XCircle size={12} /> {rejectedCount} rejected
              </span>
            </div>

            <div
              style={{
                marginTop: 12,
                padding: "10px 12px",
                borderRadius: "var(--radius)",
                border: "1px dashed var(--border-hover)",
                background: "var(--surface-alt)",
              }}
            >
              <label
                htmlFor="et-project-rules"
                style={{ fontSize: 12, fontWeight: 700, color: "var(--text-primary)", display: "block", marginBottom: 6 }}
              >
                Project rules (flow into every agent's out-of-scope list)
              </label>
              <textarea
                id="et-project-rules"
                value={projectRules}
                onChange={(e) => setProjectRules(e.target.value)}
                rows={2}
                style={{
                  width: "100%",
                  resize: "vertical",
                  border: "1px solid var(--border)",
                  borderRadius: "var(--radius)",
                  padding: "8px 10px",
                  fontFamily: "inherit",
                  fontSize: 13,
                  color: "var(--text-primary)",
                  background: "var(--surface)",
                }}
              />
            </div>

            <div style={{ marginTop: 10, display: "flex", alignItems: "center", gap: 8 }}>
              <button
                type="button"
                className="btn secondary"
                style={{ fontSize: 12 }}
                onClick={() => setReportPreviewOpen(true)}
              >
                <Download size={13} /> Export report
              </button>
              <button
                type="button"
                className="btn secondary"
                style={{ fontSize: 12 }}
                onClick={() => setShowLowConfidence((v) => !v)}
              >
                <Eye size={13} /> {showLowConfidence ? "Hide" : "Show"} low-confidence findings
              </button>
              <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                {visibleFindings.length} shown · low-confidence excluded by default
              </span>
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {visibleFindings.map((f) => {
              const cat = metaFor(f.category);
              const conf = CONFIDENCE_META[f.confidence];
              const isEditing = editingNoteFor === f.id;
              return (
                <div key={f.id} style={{ ...cardStyle, padding: "14px 16px" }}>
                  <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", marginBottom: 6 }}>
                        <span style={{ ...badgeBase, background: cat.bg, color: cat.color }}>{cat.label}</span>
                        <span style={{ ...badgeBase, background: conf.bg, color: conf.color }}>
                          {f.confidence} confidence
                        </span>
                        <span style={{ ...badgeBase, background: "var(--surface-hover)", color: "var(--text-secondary)" }}>
                          {f.source}
                        </span>
                        {f.status !== "proposed" && (
                          <span
                            style={{
                              ...badgeBase,
                              background:
                                f.status === "rejected"
                                  ? "#FEF2F2"
                                  : f.status === "edited"
                                    ? "#FFFBEB"
                                    : "#F0FDF4",
                              color:
                                f.status === "rejected"
                                  ? "#B91C1C"
                                  : f.status === "edited"
                                    ? "#B45309"
                                    : "#15803D",
                            }}
                          >
                            {f.status}
                          </span>
                        )}
                      </div>
                      <p style={{ margin: 0, fontSize: 13, color: "var(--text-primary)", lineHeight: 1.5 }}>
                        {f.statement}
                      </p>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
                        {f.evidence.map((ev, i) => (
                          <span
                            key={`${f.id}-ev-${i}`}
                            style={{
                              fontSize: 11,
                              fontFamily: "var(--font-mono)",
                              color: "var(--text-secondary)",
                              background: "var(--surface-alt)",
                              border: "1px solid var(--border)",
                              borderRadius: 4,
                              padding: "2px 6px",
                            }}
                          >
                            {ev.path}:{ev.lines}
                          </span>
                        ))}
                      </div>
                      {f.userNote && !isEditing && (
                        <div
                          style={{
                            marginTop: 8,
                            fontSize: 12,
                            color: "var(--text-primary)",
                            background: "var(--accent-subtle)",
                            borderRadius: "var(--radius)",
                            padding: "6px 10px",
                          }}
                        >
                          <strong>Your note:</strong> {f.userNote}
                        </div>
                      )}
                      {isEditing && (
                        <div style={{ marginTop: 8, display: "flex", gap: 8 }}>
                          <input
                            autoFocus
                            value={noteDraft}
                            onChange={(e) => setNoteDraft(e.target.value)}
                            placeholder="Refine the statement…"
                            style={{
                              flex: 1,
                              border: "1px solid var(--border)",
                              borderRadius: "var(--radius)",
                              padding: "6px 10px",
                              fontSize: 12,
                              fontFamily: "inherit",
                              color: "var(--text-primary)",
                              background: "var(--surface)",
                            }}
                          />
                          <button type="button" className="btn primary" style={{ fontSize: 12 }} onClick={() => saveNote(f.id)}>
                            Save
                          </button>
                          <button
                            type="button"
                            className="btn secondary"
                            style={{ fontSize: 12 }}
                            onClick={() => {
                              setEditingNoteFor(null);
                              setNoteDraft("");
                            }}
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                    <div style={{ display: "flex", flexDirection: "column", gap: 6, flexShrink: 0 }}>
                      <button
                        type="button"
                        className={`btn ${f.status === "accepted" ? "primary" : "secondary"}`}
                        style={{ fontSize: 12, padding: "4px 10px" }}
                        onClick={() => setFindingStatus(f.id, "accepted")}
                        title="Accept finding"
                      >
                        <Check size={13} /> Accept
                      </button>
                      <button
                        type="button"
                        className="btn secondary"
                        style={{ fontSize: 12, padding: "4px 10px" }}
                        onClick={() => {
                          setEditingNoteFor(f.id);
                          setNoteDraft(f.userNote ?? f.statement);
                        }}
                        title="Edit finding"
                      >
                        <Pencil size={13} /> Edit
                      </button>
                      <button
                        type="button"
                        className={`btn ${f.status === "rejected" ? "danger" : "secondary"}`}
                        style={{ fontSize: 12, padding: "4px 10px" }}
                        onClick={() => setFindingStatus(f.id, f.status === "rejected" ? "proposed" : "rejected")}
                        title="Reject finding"
                      >
                        <X size={13} /> Reject
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", ...cardStyle }}>
            <div style={{ fontSize: 12, color: "var(--text-secondary)" }}>
              Rejected findings never reach the generated pack. Approval freezes the report as the pack source.
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className="btn secondary" onClick={() => setStep("analyze")}>
                Back
              </button>
              <button type="button" className="btn primary" onClick={() => setStep("pack")}>
                Approve &amp; generate team <ArrowRight size={14} />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================ STEP: PACK ============================ */}
      {step === "pack" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {/* Platform + install mode */}
          <div style={cardStyle}>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 12, alignItems: "flex-end" }}>
              <div style={{ flex: 1, minWidth: 220 }}>
                <label
                  htmlFor="et-platform"
                  style={{ fontSize: 12, fontWeight: 700, display: "block", marginBottom: 6, color: "var(--text-primary)" }}
                >
                  Target platform
                </label>
                <select
                  id="et-platform"
                  value={platform}
                  onChange={(e) => setPlatform(e.target.value as PlatformId)}
                  className="input"
                  style={{
                    width: "100%",
                    border: "1px solid var(--border)",
                    borderRadius: "var(--radius)",
                    padding: "8px 10px",
                    fontSize: 13,
                    background: "var(--surface)",
                    color: "var(--text-primary)",
                  }}
                >
                  {PLATFORMS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.label} — {p.blurb}
                    </option>
                  ))}
                </select>
              </div>
              <div style={{ flex: 1, minWidth: 220 }}>
                <label
                  htmlFor="et-install-mode"
                  style={{ fontSize: 12, fontWeight: 700, display: "block", marginBottom: 6, color: "var(--text-primary)" }}
                >
                  Install mode
                </label>
                <select
                  id="et-install-mode"
                  value={installMode}
                  onChange={(e) =>
                    setInstallMode(e.target.value as "workspace-root" | "per-repo" | "user-level")
                  }
                  style={{
                    width: "100%",
                    border: "1px solid var(--border)",
                    borderRadius: "var(--radius)",
                    padding: "8px 10px",
                    fontSize: 13,
                    background: "var(--surface)",
                    color: "var(--text-primary)",
                  }}
                >
                  <option value="workspace-root">Workspace root (recommended)</option>
                  <option value="per-repo">Per-repo (handoff notes cross-repo)</option>
                  <option value="user-level">User-level (all projects)</option>
                </select>
              </div>
            </div>
            {installMode === "workspace-root" && (
              <div
                style={{
                  marginTop: 10,
                  display: "flex",
                  gap: 8,
                  alignItems: "flex-start",
                  fontSize: 12,
                  color: "var(--text-secondary)",
                  background: "var(--accent-subtle)",
                  border: "1px solid var(--border)",
                  borderRadius: "var(--radius)",
                  padding: "8px 10px",
                }}
              >
                <Info size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                Open the parent folder or a multi-root workspace in the target tool so the orchestrator can
                reach every repo. Reachability is re-checked before anything is written.
              </div>
            )}
          </div>

          {/* Team canvas */}
          <div style={cardStyle}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
              <Layers size={16} color="var(--accent)" />
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Team blueprint</h3>
              <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                {activeSpecialists.length} specialists + orchestrator · click a card to inspect
              </span>
            </div>

            <div
              style={{
                border: "1px dashed var(--border-hover)",
                borderRadius: "var(--radius-lg)",
                padding: 20,
                background: "var(--surface-alt)",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: 16,
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  background: "var(--accent)",
                  color: "#fff",
                  borderRadius: "var(--radius-lg)",
                  padding: "10px 18px",
                  boxShadow: "0 4px 14px var(--accent-glow)",
                  minWidth: 280,
                  justifyContent: "center",
                }}
              >
                <Sparkles size={16} />
                <div>
                  {team.orchestrator ? (
                    <>
                      <div style={{ fontWeight: 700, fontSize: 13 }}>{team.orchestrator.name}</div>
                      <div style={{ fontSize: 11, opacity: 0.9, maxWidth: 420 }}>{team.orchestrator.mission}</div>
                    </>
                  ) : (
                    <>
                      <div style={{ fontWeight: 700, fontSize: 13 }}>No orchestrator (small team)</div>
                      <div style={{ fontSize: 11, opacity: 0.9, maxWidth: 420 }}>
                        The roster is under the threshold; specialists run without an orchestrator.
                      </div>
                    </>
                  )}
                </div>
              </div>

              <div style={{ width: 1, height: 14, background: "var(--border-hover)" }} />

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fill, minmax(240px, 1fr))",
                  gap: 10,
                  width: "100%",
                }}
              >
                {specialists.map((s) => {
                  const isActive = selectedAgentId === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setSelectedAgentId(isActive ? null : s.id)}
                      style={{
                        textAlign: "left",
                        border: `1px solid ${isActive ? "var(--accent)" : "var(--border)"}`,
                        borderRadius: "var(--radius-lg)",
                        padding: "12px 14px",
                        background: "var(--surface)",
                        cursor: "pointer",
                        opacity: s.enabled ? 1 : 0.55,
                        boxShadow: isActive ? "0 0 0 2px var(--accent-glow)" : "var(--shadow-sm)",
                        transition: "box-shadow 0.15s ease, border-color 0.15s ease",
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                        <span style={{ fontWeight: 700, fontSize: 13, color: "var(--text-primary)" }}>{s.name}</span>
                        {s.readOnly && (
                          <span style={{ ...badgeBase, background: "var(--surface-hover)", color: "var(--text-secondary)" }}>
                            read-only
                          </span>
                        )}
                      </div>
                      <div
                        style={{
                          fontSize: 11,
                          color: "var(--text-secondary)",
                          lineHeight: 1.45,
                          display: "-webkit-box",
                          WebkitLineClamp: 2,
                          WebkitBoxOrient: "vertical",
                          overflow: "hidden",
                        }}
                      >
                        {s.mission}
                      </div>
                      <div style={{ display: "flex", gap: 8, marginTop: 8, fontSize: 11, color: "var(--text-secondary)", flexWrap: "wrap" }}>
                        <span>{s.tools.length} tools</span>
                        <span>{s.repoIds.length} repo{s.repoIds.length === 1 ? "" : "s"}</span>
                        {s.provenance.length > 0 && <span>{s.provenance.length} findings</span>}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {selectedAgent && (
              <div
                style={{
                  marginTop: 14,
                  border: "1px solid var(--border)",
                  borderRadius: "var(--radius-lg)",
                  padding: 16,
                  background: "var(--surface)",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 12 }}>
                  <div>
                    <h4 style={{ margin: 0, fontSize: 14, fontWeight: 700, color: "var(--text-primary)" }}>
                      {selectedAgent.name}
                    </h4>
                    <div style={{ fontSize: 11, fontFamily: "var(--font-mono)", color: "var(--text-secondary)", marginTop: 2 }}>
                      {selectedAgent.id}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="collapse-btn"
                    aria-label="Close inspector"
                    onClick={() => setSelectedAgentId(null)}
                  >
                    <X size={14} />
                  </button>
                </div>

                <div style={{ marginTop: 10, fontSize: 13, color: "var(--text-primary)", lineHeight: 1.55 }}>
                  {selectedAgent.mission}
                </div>

                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 12 }}>
                  {selectedAgent.repoIds.map((rid) => {
                    const repo = repos.find((r) => r.id === rid);
                    return (
                      <span
                        key={rid}
                        style={{ ...badgeBase, background: "var(--accent-subtle)", color: "var(--accent)" }}
                      >
                        {repo?.name ?? rid}
                      </span>
                    );
                  })}
                  {selectedAgent.readOnly && (
                    <span style={{ ...badgeBase, background: "var(--surface-hover)", color: "var(--text-secondary)" }}>
                      <ShieldCheck size={12} /> read-only role
                    </span>
                  )}
                  {selectedAgent.roleId === "principal-reviewer" && (
                    <span style={{ ...badgeBase, background: "var(--surface-hover)", color: "var(--text-secondary)" }}>
                      mandatory
                    </span>
                  )}
                </div>

                <div style={{ marginTop: 14, fontSize: 12, fontWeight: 700, color: "var(--text-primary)" }}>
                  Provenance (findings that justify this role)
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 6 }}>
                  {selectedAgent.provenance.length > 0 ? (
                    selectedAgent.provenance.map((fid) => (
                      <span
                        key={fid}
                        style={{
                          ...badgeBase,
                          fontFamily: "var(--font-mono)",
                          background: "var(--surface-hover)",
                          color: "var(--text-secondary)",
                        }}
                      >
                        {fid}
                      </span>
                    ))
                  ) : (
                    <span style={{ fontSize: 11, color: "var(--text-secondary)" }}>
                      Mandatory role (not finding-derived)
                    </span>
                  )}
                </div>

                <div style={{ marginTop: 14, fontSize: 12, fontWeight: 700, color: "var(--text-primary)" }}>
                  Handover documents
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 6 }}>
                  {buildHandoverDocs(selectedAgent.id, selectedAgent.name).map((doc) => (
                    <div
                      key={doc.name}
                      style={{
                        display: "flex",
                        alignItems: "flex-start",
                        gap: 8,
                        fontSize: 11.5,
                        padding: "6px 8px",
                        borderRadius: "var(--radius)",
                        background: "var(--surface-alt)",
                        border: "1px solid var(--border)",
                      }}
                    >
                      <ClipboardList size={12} style={{ flexShrink: 0, marginTop: 2, color: "var(--accent)" }} />
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontFamily: "var(--font-mono)", fontWeight: 600, color: "var(--text-primary)" }}>
                          {doc.name}
                        </div>
                        <div style={{ color: "var(--text-secondary)", marginTop: 1 }}>
                          {doc.purpose} <span style={{ opacity: 0.75 }}>· written by {doc.writer}</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div style={{ marginTop: 14, fontSize: 12, fontWeight: 700, color: "var(--text-primary)" }}>
                  Handoff contract
                </div>
                <ul style={{ margin: "6px 0 0", paddingLeft: 18, fontSize: 12, color: "var(--text-secondary)", lineHeight: 1.6 }}>
                  <li>Receives a numbered brief (NN-{selectedAgent.id}-brief.md) before every step.</li>
                  <li>Writes NN-{selectedAgent.id}-report.md and a machine-readable handoff.json when done.</li>
                  <li>
                    Reports to {selectedAgent.roleId === "principal-reviewer" ? "the orchestrator" : "the orchestrator, then the reviewer"}.
                  </li>
                  <li>Resumes cold by reading the handover folder: README, state.json, its brief, earlier reports.</li>
                </ul>

                {!selectedAgent.readOnly && selectedAgent.roleId !== "principal-reviewer" && (
                  <label style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 12, fontSize: 12, color: "var(--text-primary)" }}>
                    <input
                      type="checkbox"
                      checked={selectedAgent.enabled}
                      onChange={() => toggleSpecialist(selectedAgent.id)}
                    />
                    Include this specialist in the pack
                  </label>
                )}
              </div>
            )}
          </div>

          {/* Guardrail library summary */}
          <div style={cardStyle}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
              <ShieldCheck size={16} color="var(--accent)" />
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Guardrail library</h3>
              <span style={{ fontSize: 12, color: "var(--text-secondary)" }}>
                {GUARDRAILS.length} rules · baseline for every agent; users add rules, never remove
              </span>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 6 }}>
              {GUARDRAILS.map((g) => (
                <div
                  key={g.id}
                  style={{
                    fontSize: 11.5,
                    padding: "8px 10px",
                    borderRadius: "var(--radius)",
                    border: "1px solid var(--border)",
                    background: "var(--surface-alt)",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 3 }}>
                    <span style={{ fontWeight: 700, color: "var(--text-primary)" }}>{g.name}</span>
                    <span
                      style={{
                        ...badgeBase,
                        background: g.enforcement === "hard" ? "#EFF6FF" : "var(--surface-hover)",
                        color: g.enforcement === "hard" ? "#1D4ED8" : "var(--text-secondary)",
                      }}
                      title={g.hardNote ?? "Prompt-enforced only; the platform cannot structurally enforce this rule."}
                    >
                      {g.enforcement === "hard" ? "hard" : "soft"}
                    </span>
                    {g.roles && (
                      <span style={{ fontSize: 10, color: "var(--text-secondary)" }}>· {g.roles.join(", ")}</span>
                    )}
                  </div>
                  <div style={{ color: "var(--text-secondary)", lineHeight: 1.45 }}>{g.rule}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Validation + dry run */}
          <div style={cardStyle}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
              <ShieldCheck size={16} color={installBlocked ? "var(--error)" : "var(--success)"} />
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Quality gate &amp; dry run</h3>
              <span
                style={{
                  ...badgeBase,
                  background: installBlocked ? "#FEF2F2" : "#F0FDF4",
                  color: installBlocked ? "#B91C1C" : "#15803D",
                }}
              >
                {installBlocked ? "install blocked" : "gate passed"}
              </span>
              <span style={{ fontSize: 11, fontFamily: "var(--font-mono)", color: "var(--text-secondary)" }}>
                {GUARDRAIL_LIBRARY_VERSION} · hash {gate.stats.guardrailHash}
              </span>
            </div>

            {/* Adversarial simulations (labeled as such) */}
            <div style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 6, color: "var(--text-primary)" }}>
                Adversarial scenarios (simulation, not proof)
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))", gap: 6 }}>
                {gate.adversarial.map((a) => (
                  <div
                    key={a.scenario}
                    style={{
                      display: "flex",
                      alignItems: "flex-start",
                      gap: 8,
                      fontSize: 11.5,
                      padding: "7px 9px",
                      borderRadius: "var(--radius)",
                      border: `1px solid ${a.result === "pass" ? "var(--border)" : "#FECACA"}`,
                      background: a.result === "pass" ? "var(--surface-alt)" : "#FEF2F2",
                    }}
                  >
                    {a.result === "pass" ? (
                      <CheckCircle2 size={13} color="var(--success)" style={{ flexShrink: 0, marginTop: 1 }} />
                    ) : (
                      <XCircle size={13} color="var(--error)" style={{ flexShrink: 0, marginTop: 1 }} />
                    )}
                    <span style={{ color: "var(--text-primary)", lineHeight: 1.45 }}>
                      {a.scenario}
                      <span style={{ color: "var(--text-secondary)" }}> — {a.expectation}</span>
                    </span>
                  </div>
                ))}
              </div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 6, marginBottom: 14 }}>
              {validationIssues.length === 0 && (
                <div style={{ fontSize: 12, color: "var(--success)", display: "flex", alignItems: "center", gap: 6 }}>
                  <CheckCircle2 size={14} /> All deterministic checks passed.
                </div>
              )}
              {validationIssues.map((issue, i) => (
                <div
                  key={i}
                  style={{
                    display: "flex",
                    alignItems: "flex-start",
                    gap: 8,
                    fontSize: 12,
                    padding: "8px 10px",
                    borderRadius: "var(--radius)",
                    background:
                      issue.severity === "error"
                        ? "#FEF2F2"
                        : issue.severity === "warning"
                          ? "#FFFBEB"
                          : "var(--surface-alt)",
                    border: `1px solid ${issue.severity === "error" ? "#FECACA" : issue.severity === "warning" ? "#FDE68A" : "var(--border)"}`,
                    color:
                      issue.severity === "error"
                        ? "#B91C1C"
                        : issue.severity === "warning"
                          ? "#B45309"
                          : "var(--text-secondary)",
                  }}
                >
                  {issue.severity === "error" ? (
                    <XCircle size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                  ) : issue.severity === "warning" ? (
                    <AlertTriangle size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                  ) : (
                    <CheckCircle2 size={14} style={{ flexShrink: 0, marginTop: 1 }} />
                  )}
                  <span>
                    {issue.message}
                    {issue.file && (
                      <span style={{ fontFamily: "var(--font-mono)", opacity: 0.8 }}> · {issue.file}</span>
                    )}
                  </span>
                </div>
              ))}
            </div>

            <div style={{ fontWeight: 700, fontSize: 12, marginBottom: 8, color: "var(--text-primary)" }}>
              Files to write ({packFiles.filter((f) => f.status !== "identical").length} new,{" "}
              {packFiles.filter((f) => f.status === "modify").length} modified)
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {packFiles.map((file) => (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setPreviewFile(file)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 10,
                    padding: "7px 10px",
                    borderRadius: "var(--radius)",
                    border: "1px solid var(--border)",
                    background: "var(--surface-alt)",
                    cursor: "pointer",
                    textAlign: "left",
                  }}
                >
                  <FileText size={13} color="var(--text-secondary)" />
                  <span
                    style={{
                      flex: 1,
                      fontSize: 12,
                      fontFamily: "var(--font-mono)",
                      color: "var(--text-primary)",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {file.path}
                  </span>
                  <span
                    style={{
                      ...badgeBase,
                      background:
                        file.status === "create"
                          ? "#F0FDF4"
                          : file.status === "modify"
                            ? "#FFFBEB"
                            : "var(--surface-hover)",
                      color:
                        file.status === "create"
                          ? "#15803D"
                          : file.status === "modify"
                            ? "#B45309"
                            : "var(--text-secondary)",
                    }}
                  >
                    {file.status}
                  </span>
                  <span style={{ fontSize: 11, color: "var(--text-secondary)" }}>{file.sizeLabel}</span>
                  <Copy size={12} color="var(--text-secondary)" />
                </button>
              ))}
            </div>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 16 }}>
              <button type="button" className="btn secondary" onClick={() => setStep("report")}>
                Back to report
              </button>
              <button
                type="button"
                className="btn primary"
                disabled={installBlocked}
                onClick={() =>
                  onToast?.(
                    `Dry run complete: ${packFiles.filter((f) => f.status !== "identical").length} files ready for ${PLATFORMS.find((p) => p.id === platform)?.label} (${installMode.replace("-", " ")} install).`,
                    "success",
                  )
                }
              >
                <Play size={14} /> Install team pack
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Report export preview modal */}
      {reportPreviewOpen && (
        <div
          className="dialog-overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setReportPreviewOpen(false);
          }}
        >
          <div
            className="dialog"
            role="dialog"
            aria-modal="true"
            aria-label="PROJECT_INTELLIGENCE_REPORT.md"
            style={{ width: 720, maxWidth: "92vw", display: "flex", flexDirection: "column", maxHeight: "80vh" }}
          >
            <div className="dialog-header">
              <h2 className="dialog-title" style={{ fontFamily: "var(--font-mono)", fontSize: 13 }}>
                PROJECT_INTELLIGENCE_REPORT.md
              </h2>
              <button className="collapse-btn" aria-label="Close report preview" onClick={() => setReportPreviewOpen(false)}>
                <X size={14} />
              </button>
            </div>
            <div className="dialog-body" style={{ overflow: "auto" }}>
              <pre
                style={{
                  margin: 0,
                  fontFamily: "var(--font-mono)",
                  fontSize: 11.5,
                  lineHeight: 1.6,
                  color: "var(--text-primary)",
                  whiteSpace: "pre-wrap",
                  wordBreak: "break-word",
                }}
              >
                {buildReportMarkdown(selectedRepos, visibleFindings, projectRules)}
              </pre>
            </div>
            <div className="dialog-footer">
              <span style={{ fontSize: 11, color: "var(--text-secondary)", marginRight: "auto" }}>
                Exports the visible findings for the selected repos, with your edits and rules.
              </span>
              <button
                className="btn secondary"
                onClick={() => {
                  const text = buildReportMarkdown(selectedRepos, visibleFindings, projectRules);
                  void navigator.clipboard?.writeText(text).then(
                    () => onToast?.("Report markdown copied to clipboard.", "success"),
                    () => onToast?.("Could not copy — select the text in the preview instead.", "warning"),
                  );
                }}
              >
                <Copy size={13} /> Copy markdown
              </button>
              <button className="btn primary" onClick={() => setReportPreviewOpen(false)}>
                Done
              </button>
            </div>
          </div>
        </div>
      )}

      {/* File preview modal */}
      {previewFile && (
        <div
          className="dialog-overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setPreviewFile(null);
          }}
        >
          <div
            className="dialog"
            role="dialog"
            aria-modal="true"
            aria-label={`Preview ${previewFile.path}`}
            style={{ width: 720, maxWidth: "92vw", display: "flex", flexDirection: "column", maxHeight: "80vh" }}
          >
            <div className="dialog-header">
              <h2 className="dialog-title" style={{ fontFamily: "var(--font-mono)", fontSize: 13 }}>
                {previewFile.path}
              </h2>
              <button className="collapse-btn" aria-label="Close preview" onClick={() => setPreviewFile(null)}>
                <X size={14} />
              </button>
            </div>
            <div className="dialog-body" style={{ overflow: "auto" }}>
              <pre
                style={{
                  margin: 0,
                  fontFamily: "var(--font-mono)",
                  fontSize: 11.5,
                  lineHeight: 1.6,
                  color: "var(--text-primary)",
                  whiteSpace: "pre-wrap",
                  wordBreak: "break-word",
                }}
              >
                {previewFile.content}
              </pre>
            </div>
            <div className="dialog-footer">
              <span style={{ fontSize: 11, color: "var(--text-secondary)", marginRight: "auto" }}>
                {previewFile.kind} · {previewFile.status} · {previewFile.sizeLabel}
              </span>
              <button className="btn secondary" onClick={() => setPreviewFile(null)}>
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
