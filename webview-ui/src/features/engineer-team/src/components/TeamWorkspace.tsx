// Team Workspace with 7 sub-navigation tabs (Design & Save flow — install happens from the Dashboard):
// Overview | Canvas | Agents | Workflow | Files | Quality gate | Settings.

import { useMemo, useState } from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  AlertTriangle,
  ArrowRight,
  BookmarkPlus,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Eye,
  FileCode2,
  GitBranch,
  Layers,
  Play,
  Search,
  Settings2,
  ShieldCheck,
  Sparkles,
  Users,
  XCircle,
} from "lucide-react";
import type { DerivedTeam } from "../../architect";
import { GUARDRAILS, GUARDRAIL_LIBRARY_VERSION } from "../../guardrails";
import type { GateResult } from "../../qualityGate";
import { getPlatformAdapter } from "../adapters/PlatformAdapter";
import { formatCapabilityBanner } from "../adapters/capabilities.meta";
import type { ExistingAssetTemplate } from "../analyzer/assets/ExistingAssetsReader";
import { evaluateRoutingDeterministic } from "../eval/RoutingEval";
import { TeamCanvas } from "./TeamCanvas";
import { AgentRightTray } from "./AgentRightTray";
import { MarkdownPopupModal } from "./MarkdownPopupModal";
import { Badge, Button, Card, CodeBlock, Drawer, EmptyState, Table, Tabs, VirtualList } from "../ui/primitives";
import type {
  AgentOverride,
  DelegationMode,
  Finding,
  PackFile,
  PlatformId,
  RepoSummary,
  RoutingEvalResult,
  TeamPackOverrides,
} from "../../types";

export type TeamTabId =
  | "overview"
  | "canvas"
  | "agents"
  | "workflow"
  | "files"
  | "quality"
  | "settings";

const SDD_STAGES = [
  { id: "00-request.md", title: "00 · Request Intake", gate: null, desc: "Capture verbatim request, affected repos, initial assumptions & unresolved questions (if any)." },
  { id: "01-spec.md", title: "01 · Specification", gate: "Gate G1 · Auto", desc: "Requirements (R-xxx) & Given/When/Then ACs (AC-xxx). Self-verified automatically; asks user only if ambiguous." },
  { id: "02-agent-selection.md", title: "02 · Agent Selection", gate: "Automatic", desc: "Autonomous specialist selection via roster + dependency graph & static dashboard setup." },
  { id: "pipeline-dashboard.html", title: "Live · Pipeline Dashboard", gate: "Read-Only HTML", desc: "Static HTML viewer generated once by AgentForge; polls ./state.json every 2s via VS Code Live Preview." },
  { id: "03-design.md", title: "03 · Technical Design", gate: "Gate G2 · Auto", desc: "API/schema before-and-after, ADRs, risks, rollback & AC test strategy." },
  { id: "04-tasks.md", title: "04 · Task Plan", gate: null, desc: "Ordered tasks mapped to requirement IDs and scoped file paths." },
  { id: "NN-agent-brief.md", title: "NN · Agent Brief & Report", gate: null, desc: "Per-step brief -> Received pickup block -> report + handoff.json." },
  { id: "90-review.md", title: "90 · Principal Review", gate: "Read-Only", desc: "Checks every AC against evidence and rejects uncovered criteria or scope creep." },
  { id: "95-traceability.md", title: "95 · Traceability Matrix", gate: null, desc: "Requirement -> AC -> Task -> Files -> Verification -> Review." },
  { id: "99-final-explanation.md", title: "99 · Final Explanation", gate: null, desc: "Assembled exclusively from handover docs ('missing evidence' if absent)." },
];

export function TeamWorkspace({
  team,
  repos,
  findings,
  packFiles,
  gate,
  platform,
  onChangePlatform,
  overrides,
  onChangeOverrides,
  onUpdateAgentOverride,
  projectRules,
  onChangeProjectRules,
  existingAssets,
  inferenceMode,
  onChangeInferenceMode,
  onOpenSendPreview,
  onSavePack,
  theme = "light",
  onCopyToast,
}: {
  team: DerivedTeam;
  repos: RepoSummary[];
  findings: Finding[];
  packFiles: PackFile[];
  gate: GateResult;
  platform: PlatformId;
  onChangePlatform: (p: PlatformId) => void;
  overrides: TeamPackOverrides;
  onChangeOverrides: (next: TeamPackOverrides) => void;
  onUpdateAgentOverride: (agentId: string, patch: Partial<AgentOverride>) => void;
  projectRules: string;
  onChangeProjectRules: (rules: string) => void;
  existingAssets: ExistingAssetTemplate[];
  inferenceMode: "none" | "copilot-sim";
  onChangeInferenceMode: (m: "none" | "copilot-sim") => void;
  onOpenSendPreview: () => void;
  onSavePack: () => void;
  theme?: "light" | "dark";
  onCopyToast?: (msg: string) => void;
}) {
  const [subTab, setSubTab] = useState<TeamTabId>("overview");
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [agentQuery, setAgentQuery] = useState("");
  const [expandedAgentRow, setExpandedAgentRow] = useState<string | null>(null);
  const [selectedStageId, setSelectedStageId] = useState(SDD_STAGES[1].id);
  const [selectedFilePath, setSelectedFilePath] = useState<string>(packFiles[0]?.path ?? "");
  const [routingResults, setRoutingResults] = useState<RoutingEvalResult[] | null>(null);
  const [popupDoc, setPopupDoc] = useState<{ title: string; filePath: string; content: string } | null>(null);

  const activeSpecialists = team.specialists.filter((s) => s.enabled);
  const skillCount = packFiles.filter((f) => f.kind === "skill").length;
  const errorCount = gate.issues.filter((i) => i.severity === "error").length;
  const warningCount = gate.issues.filter((i) => i.severity === "warning").length;
  const cap = getPlatformAdapter(platform).capabilities();
  const capBanner = formatCapabilityBanner(cap);

  const subTabs = [
    { id: "overview", label: "Overview" },
    { id: "canvas", label: "Canvas" },
    { id: "agents", label: "Agents", count: team.specialists.length },
    { id: "workflow", label: "Workflow", count: SDD_STAGES.length },
    { id: "files", label: "Files", count: packFiles.length },
    { id: "quality", label: "Quality gate", count: errorCount + warningCount },
    { id: "settings", label: "Settings" },
  ];

  const filteredAgents = useMemo(() => {
    const q = agentQuery.trim().toLowerCase();
    return team.specialists.filter(
      (s) => !q || s.name.toLowerCase().includes(q) || s.roleId.toLowerCase().includes(q) || s.mission.toLowerCase().includes(q),
    );
  }, [team.specialists, agentQuery]);

  const activeFile = packFiles.find((f) => f.path === selectedFilePath) ?? packFiles[0];
  const stageTemplate = packFiles.find((f) => f.path.endsWith(`/${selectedStageId}`));
  const existingAgents = existingAssets.filter((a) => a.kind === "agent");

  const inspectedAgentName =
    team.orchestrator?.id === selectedAgentId
      ? team.orchestrator.name
      : team.specialists.find((s) => s.id === selectedAgentId)?.name ?? selectedAgentId ?? "";

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <Card padding="12px 16px">
        <Tabs tabs={subTabs} activeId={subTab} onChange={(id) => setSubTab(id as TeamTabId)} ariaLabel="Team workspace navigation" />
      </Card>

      {/* ==================== OVERVIEW ==================== */}
      {subTab === "overview" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(175px, 1fr))", gap: 12 }}>
            <Card padding={14}>
              <div style={{ fontSize: 11.5, color: "var(--et-text-muted)" }}>Active Agents &amp; Skills</div>
              <div style={{ fontSize: 22, fontWeight: 700, marginTop: 4 }}>
                {activeSpecialists.length + (team.orchestrator ? 1 : 0)} <span style={{ fontSize: 13, fontWeight: 500 }}>agents · {skillCount} skills</span>
              </div>
            </Card>
            <Card padding={14}>
              <div style={{ fontSize: 11.5, color: "var(--et-text-muted)" }}>Target Platform</div>
              <div style={{ fontSize: 16, fontWeight: 700, marginTop: 6 }}>{cap.label}</div>
              <div style={{ marginTop: 4 }}><Badge tone={capBanner.verified ? "success" : "warning"}>{capBanner.label}</Badge></div>
            </Card>
            <Card padding={14}>
              <div style={{ fontSize: 11.5, color: "var(--et-text-muted)" }}>Delegation Mode</div>
              <div style={{ fontSize: 18, fontWeight: 700, marginTop: 4 }}>{overrides.delegationMode}</div>
              <div style={{ fontSize: 11, color: "var(--et-text-muted)", marginTop: 2 }}>Orchestrator: {overrides.forceOrchestrator}</div>
            </Card>
            <Card padding={14}>
              <div style={{ fontSize: 11.5, color: "var(--et-text-muted)" }}>Quality Gate</div>
              <div style={{ fontSize: 18, fontWeight: 700, marginTop: 4, color: gate.blocking ? "var(--et-error)" : "var(--et-success)" }}>
                {gate.blocking ? `${errorCount} blocking` : "Passed"}
              </div>
              <div style={{ fontSize: 11, color: "var(--et-text-muted)", marginTop: 2 }}>{warningCount} warning(s) · {packFiles.length} files</div>
            </Card>
          </div>

          {/* Orchestrator Summary & Save Pack Action */}
          <Card>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <Sparkles size={16} color="var(--et-accent)" />
                  <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>
                    Ready to Save Team Pack
                  </h3>
                </div>
                <p style={{ margin: "4px 0 0", fontSize: 12.5, color: "var(--et-text-muted)" }}>
                  {team.orchestrator
                    ? `Active orchestrator "${team.orchestrator.name}" coordinates ${activeSpecialists.length} specialist(s) across ${repos.length} repo(s).`
                    : "Small team mode — specialists operate directly without an orchestrator."}
                  {existingAgents.length > 0 ? ` Detected ${existingAgents.length} existing agent definition(s) in workspace.` : ""}
                  {" "}Save to the Dashboard now, then install to GitHub Copilot, Claude Code, or Cursor whenever you are ready.
                </p>
              </div>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12 }}>
                  Preview format:
                  <select
                    aria-label="Preview pack format"
                    value={platform}
                    onChange={(e) => onChangePlatform(e.target.value as PlatformId)}
                    style={{ padding: "5px 8px", borderRadius: "var(--et-radius-sm)", border: "1px solid var(--et-border-strong)", fontSize: 12 }}
                  >
                    <option value="copilot">GitHub Copilot</option>
                    <option value="claude">Claude Code</option>
                    <option value="cursor">Cursor</option>
                  </select>
                </label>
                <Button variant="primary" onClick={onSavePack}>
                  <BookmarkPlus size={14} /> Save Team Pack
                </Button>
              </div>
            </div>
          </Card>

          <Card>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
              <span style={{ fontSize: 14, fontWeight: 700 }}>Generated Roster Summary</span>
              <Button variant="ghost" size="sm" onClick={() => setSubTab("canvas")}>
                Open visual canvas <ArrowRight size={12} />
              </Button>
            </div>
            <Table
              headers={["Agent", "Role ID", "Repos", "Tools", "Access"]}
              rows={activeSpecialists.map((s) => [
                <strong key="n">{s.name}</strong>,
                <code key="r">{s.roleId}</code>,
                s.repoIds.map((rid) => repos.find((r) => r.id === rid)?.name ?? rid).join(", "),
                String(s.tools.length),
                <Badge key="a" tone={s.readOnly ? "default" : "accent"}>{s.readOnly ? "read-only" : "read/write"}</Badge>,
              ])}
            />
          </Card>
        </div>
      )}

      {/* ==================== CANVAS (70vh + slide-over Drawer) ==================== */}
      {subTab === "canvas" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <TeamCanvas
            team={team}
            repos={repos}
            issues={gate.issues}
            selectedAgentId={selectedAgentId}
            onSelectAgent={setSelectedAgentId}
          />
          <Drawer
            open={selectedAgentId !== null}
            title={inspectedAgentName}
            subtitle={selectedAgentId ?? undefined}
            onClose={() => setSelectedAgentId(null)}
            width={440}
          >
            {selectedAgentId && (
              <AgentRightTray
                agentId={selectedAgentId}
                team={team}
                repos={repos}
                findings={findings}
                packFiles={packFiles}
                platform={platform}
                onUpdateAgentOverride={onUpdateAgentOverride}
                onOpenDoc={setPopupDoc}
              />
            )}
          </Drawer>
        </div>
      )}

      {/* ==================== AGENTS ==================== */}
      {subTab === "agents" && (
        <Card>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 12, flexWrap: "wrap" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <Users size={16} color="var(--et-accent)" />
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Specialists ({team.specialists.length})</h3>
            </div>
            <div style={{ position: "relative", minWidth: 240 }}>
              <Search size={13} style={{ position: "absolute", left: 9, top: 9, color: "var(--et-text-muted)" }} />
              <input
                aria-label="Search agents"
                placeholder="Search agents or roles…"
                value={agentQuery}
                onChange={(e) => setAgentQuery(e.target.value)}
                style={{ width: "100%", padding: "6px 10px 6px 28px", fontSize: 12, borderRadius: "var(--et-radius-sm)", border: "1px solid var(--et-border-strong)", background: "var(--et-surface)" }}
              />
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {filteredAgents.map((s) => {
              const expanded = expandedAgentRow === s.id;
              return (
                <div key={s.id} style={{ border: "1px solid var(--et-border)", borderRadius: "var(--et-radius-md)", padding: 12, background: "var(--et-surface-subtle)" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      onClick={() => setExpandedAgentRow(expanded ? null : s.id)}
                      style={{ background: "none", border: "none", cursor: "pointer", display: "inline-flex", alignItems: "center", gap: 6, color: "var(--et-text)", fontWeight: 700, fontSize: 13 }}
                    >
                      {expanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                      {s.name}
                    </button>
                    <Badge mono>{s.roleId}</Badge>
                    {s.readOnly && <Badge>read-only</Badge>}
                    <span style={{ fontSize: 11.5, color: "var(--et-text-muted)" }}>{s.tools.length} tools · {s.provenance.length} findings</span>
                    <div style={{ marginLeft: "auto", display: "flex", alignItems: "center", gap: 8 }}>
                      <Button variant="ghost" size="sm" onClick={() => { setSelectedAgentId(s.id); setSubTab("canvas"); }}>
                        <Eye size={12} /> Inspect
                      </Button>
                      {s.roleId !== "principal-reviewer" && (
                        <label style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12 }}>
                          <input
                            type="checkbox"
                            checked={s.enabled}
                            onChange={() => onUpdateAgentOverride(s.id, { enabled: !s.enabled })}
                          />
                          Enabled
                        </label>
                      )}
                    </div>
                  </div>
                  {expanded && (
                    <div style={{ marginTop: 10, paddingTop: 10, borderTop: "1px solid var(--et-border)", fontSize: 12, color: "var(--et-text-muted)" }}>
                      <div><strong style={{ color: "var(--et-text)" }}>Mission:</strong> {s.mission}</div>
                      <div style={{ marginTop: 4 }}><strong style={{ color: "var(--et-text)" }}>Tools:</strong> {s.tools.join(", ")}</div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      )}

      {/* ==================== WORKFLOW ==================== */}
      {subTab === "workflow" && (
        <div style={{ display: "grid", gridTemplateColumns: "minmax(260px, 1fr) minmax(0, 1.5fr)", gap: 14 }} className="et-workspace-grid">
          <Card>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
              <GitBranch size={16} color="var(--et-accent)" />
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>SDD Handover Pipeline</h3>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {SDD_STAGES.map((st) => {
                const active = selectedStageId === st.id;
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => setSelectedStageId(st.id)}
                    style={{
                      textAlign: "left",
                      padding: 10,
                      borderRadius: "var(--et-radius-sm)",
                      border: `1px solid ${active ? "var(--et-accent)" : "var(--et-border)"}`,
                      background: active ? "var(--et-accent-subtle)" : "var(--et-surface-subtle)",
                      cursor: "pointer",
                      color: "var(--et-text)",
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: 12.5 }}>
                      <span>{st.title}</span>
                      {st.gate && <Badge tone="accent">{st.gate}</Badge>}
                    </div>
                    <div style={{ fontSize: 11.5, color: "var(--et-text-muted)", marginTop: 2 }}>{st.desc}</div>
                  </button>
                );
              })}
            </div>
          </Card>
          <Card>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 10 }}>
              <h4 style={{ margin: 0, fontSize: 14, fontWeight: 700 }}>Template Preview: {selectedStageId}</h4>
              {stageTemplate && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() =>
                    setPopupDoc({
                      title: selectedStageId,
                      filePath: stageTemplate.path,
                      content: stageTemplate.content,
                    })
                  }
                >
                  <ExternalLink size={12} /> Open Popup
                </Button>
              )}
            </div>
            {stageTemplate ? (
              stageTemplate.path.endsWith(".md") ? (
                <div
                  className="et-markdown"
                  style={{
                    maxHeight: 460,
                    overflow: "auto",
                    padding: "14px 16px",
                    borderRadius: "var(--et-radius-sm)",
                    border: "1px solid var(--et-border)",
                    background: "var(--et-surface-subtle)",
                  }}
                >
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{stageTemplate.content}</ReactMarkdown>
                </div>
              ) : (
                <CodeBlock code={stageTemplate.content} filename={stageTemplate.path} maxHeight={460} />
              )
            ) : (
              <EmptyState icon={<Layers size={18} />} title="Template not found" description="Regenerate the pack to inspect this SDD template." />
            )}
          </Card>
        </div>
      )}

      {/* ==================== FILES ==================== */}
      {subTab === "files" && (
        <div style={{ display: "grid", gridTemplateColumns: "minmax(260px, 1fr) minmax(0, 1.7fr)", gap: 14 }} className="et-workspace-grid">
          <Card>
            <div style={{ display: "flex", gap: 6, marginBottom: 10, flexWrap: "wrap" }}>
              {(["copilot", "claude", "cursor"] as const).map((pid) => (
                <Button key={pid} variant={platform === pid ? "primary" : "secondary"} size="sm" onClick={() => onChangePlatform(pid)}>
                  {pid}
                </Button>
              ))}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4, maxHeight: 460, overflow: "auto" }}>
              {packFiles.map((f) => {
                const active = activeFile?.path === f.path;
                const isRichDoc = /\.(md|mdc|markdown|html)$/i.test(f.path);
                return (
                  <button
                    key={f.path}
                    type="button"
                    onClick={() => {
                      setSelectedFilePath(f.path);
                      if (isRichDoc) {
                        setPopupDoc({
                          title: f.path.split("/").pop() ?? f.path,
                          filePath: f.path,
                          content: f.content,
                        });
                      }
                    }}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      padding: "6px 8px",
                      borderRadius: "var(--et-radius-sm)",
                      border: `1px solid ${active ? "var(--et-accent)" : "transparent"}`,
                      background: active ? "var(--et-accent-subtle)" : "transparent",
                      cursor: "pointer",
                      textAlign: "left",
                      color: "var(--et-text)",
                    }}
                  >
                    <FileCode2 size={13} color="var(--et-text-muted)" />
                    <span style={{ flex: 1, fontFamily: "var(--et-mono)", fontSize: 11.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {f.path}
                    </span>
                    <Badge tone={f.status === "modify" ? "warning" : "success"}>{f.status}</Badge>
                  </button>
                );
              })}
            </div>
          </Card>
          <Card>
            {activeFile ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                  <code style={{ fontSize: 12, color: "var(--et-accent)" }}>{activeFile.path}</code>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      setPopupDoc({
                        title: activeFile.path.split("/").pop() ?? activeFile.path,
                        filePath: activeFile.path,
                        content: activeFile.content,
                      })
                    }
                  >
                    <ExternalLink size={12} /> Open Popup
                  </Button>
                </div>
                {/\.(md|mdc|markdown)$/i.test(activeFile.path) ? (
                  <div
                    className="et-markdown"
                    style={{
                      maxHeight: 460,
                      overflow: "auto",
                      padding: "14px 16px",
                      borderRadius: "var(--et-radius-sm)",
                      border: "1px solid var(--et-border)",
                      background: "var(--et-surface-subtle)",
                    }}
                  >
                    <ReactMarkdown remarkPlugins={[remarkGfm]}>{activeFile.content}</ReactMarkdown>
                  </div>
                ) : (
                  <CodeBlock code={activeFile.content} filename={activeFile.path} maxHeight={460} />
                )}
              </div>
            ) : (
              <EmptyState icon={<FileCode2 size={20} />} title="Select a file" description="Choose any generated file from the tree on the left." />
            )}
          </Card>
        </div>
      )}

      {/* ==================== QUALITY GATE ==================== */}
      {subTab === "quality" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <Card>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 12 }}>
              <ShieldCheck size={17} color={gate.blocking ? "var(--et-error)" : "var(--et-success)"} />
              <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Quality Gate</h3>
              <Badge tone={gate.blocking ? "error" : "success"}>{gate.blocking ? "install blocked" : "gate passed"}</Badge>
              <Badge tone="error">{errorCount} errors</Badge>
              <Badge tone="warning">{warningCount} warnings</Badge>
              <Badge mono>{GUARDRAIL_LIBRARY_VERSION} · {gate.stats.guardrailHash}</Badge>
              <Button
                variant="secondary"
                size="sm"
                style={{ marginLeft: "auto" }}
                onClick={() => setRoutingResults(evaluateRoutingDeterministic(team, repos, findings))}
              >
                <Play size={12} /> Run routing eval
              </Button>
            </div>

            {gate.issues.length === 0 ? (
              <div style={{ fontSize: 12.5, color: "var(--et-success)", display: "flex", alignItems: "center", gap: 6 }}>
                <CheckCircle2 size={14} /> All deterministic checks, 10-section anatomy, frontmatter, and SDD templates passed.
              </div>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {gate.issues.map((issue, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      gap: 8,
                      fontSize: 12,
                      padding: 8,
                      borderRadius: "var(--et-radius-sm)",
                      background: issue.severity === "error" ? "var(--et-error-bg)" : "var(--et-warning-bg)",
                      border: `1px solid ${issue.severity === "error" ? "var(--et-error-border)" : "var(--et-warning-border)"}`,
                    }}
                  >
                    {issue.severity === "error" ? <XCircle size={14} color="var(--et-error)" /> : <AlertTriangle size={14} color="var(--et-warning)" />}
                    <span style={{ flex: 1 }}>{issue.message}</span>
                    {issue.file && <Badge mono>{issue.file}</Badge>}
                  </div>
                ))}
              </div>
            )}
          </Card>

          <Card>
            <h4 style={{ margin: "0 0 10px", fontSize: 14, fontWeight: 700 }}>Adversarial Scenarios (simulation, not proof)</h4>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 8 }}>
              {gate.adversarial.map((a) => (
                <div key={a.scenario} style={{ padding: 10, borderRadius: "var(--et-radius-sm)", border: "1px solid var(--et-border)", background: "var(--et-surface-subtle)", fontSize: 12 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 600 }}>
                    {a.result === "pass" ? <CheckCircle2 size={13} color="var(--et-success)" /> : <XCircle size={13} color="var(--et-error)" />}
                    <span>{a.scenario}</span>
                  </div>
                  <div style={{ color: "var(--et-text-muted)", marginTop: 4 }}>Expected: {a.expectation}</div>
                </div>
              ))}
            </div>
          </Card>

          {routingResults && (
            <Card>
              <h4 style={{ margin: "0 0 10px", fontSize: 14, fontWeight: 700 }}>
                Routing Evaluation ({routingResults.filter((r) => r.passed).length}/{routingResults.length} passed · simulation, not proof)
              </h4>
              <Table
                headers={["Request", "Selected Agents", "Status"]}
                rows={routingResults.map((r) => [
                  r.request,
                  <code key="s">{r.selectedAgents.join(", ")}</code>,
                  <Badge key="b" tone={r.passed ? "success" : "error"}>{r.passed ? "pass" : "fail"}</Badge>,
                ])}
              />
            </Card>
          )}

          <Card>
            <h4 style={{ margin: "0 0 10px", fontSize: 14, fontWeight: 700 }}>Guardrail Library ({GUARDRAILS.length} baseline + SDD rules)</h4>
            <VirtualList
              items={GUARDRAILS}
              pageSize={10}
              renderItem={(g) => (
                <div key={g.id} style={{ padding: 8, borderRadius: "var(--et-radius-sm)", border: "1px solid var(--et-border)", background: "var(--et-surface-subtle)", fontSize: 12 }}>
                  <Badge tone={g.enforcement === "hard" ? "info" : "default"}>{g.enforcement}</Badge>{" "}
                  <strong>{g.name}:</strong> {g.rule}
                </div>
              )}
            />
          </Card>
        </div>
      )}

      {/* ==================== SETTINGS (B5) ==================== */}
      {subTab === "settings" && (
        <Card>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 14 }}>
            <Settings2 size={16} color="var(--et-accent)" />
            <h3 style={{ margin: 0, fontSize: 15, fontWeight: 700 }}>Team Pack Settings</h3>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 14 }}>
            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Orchestrator mode
              <select
                value={overrides.forceOrchestrator}
                onChange={(e) => onChangeOverrides({ ...overrides, forceOrchestrator: e.target.value as TeamPackOverrides["forceOrchestrator"] })}
                style={{ display: "block", width: "100%", marginTop: 4, padding: "7px 10px", borderRadius: "var(--et-radius-sm)", border: "1px solid var(--et-border-strong)" }}
              >
                <option value="auto">Auto (recommended)</option>
                <option value="force">Force include</option>
                <option value="omit">Omit</option>
              </select>
            </label>

            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Delegation mode
              <select
                value={overrides.delegationMode}
                onChange={(e) => onChangeOverrides({ ...overrides, delegationMode: e.target.value as DelegationMode })}
                style={{ display: "block", width: "100%", marginTop: 4, padding: "7px 10px", borderRadius: "var(--et-radius-sm)", border: "1px solid var(--et-border-strong)" }}
              >
                <option value="agents">Agents (default)</option>
                <option value="handoffs">Handoffs</option>
                <option value="rules">Rules</option>
              </select>
            </label>

            <label style={{ fontSize: 12, fontWeight: 700 }}>
              Optional Inference Mode
              <select
                value={inferenceMode}
                onChange={(e) => onChangeInferenceMode(e.target.value as "none" | "copilot-sim")}
                style={{ display: "block", width: "100%", marginTop: 4, padding: "7px 10px", borderRadius: "var(--et-radius-sm)", border: "1px solid var(--et-border-strong)" }}
              >
                <option value="none">Deterministic-only (NoneProvider)</option>
                <option value="copilot-sim">Copilot Slot-Fill + Critic</option>
              </select>
            </label>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 18, marginTop: 14, fontSize: 12.5 }}>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <input
                type="checkbox"
                checked={overrides.enableSpecAnalyst}
                onChange={() => onChangeOverrides({ ...overrides, enableSpecAnalyst: !overrides.enableSpecAnalyst })}
              />
              Enable optional Spec Analyst role (default OFF)
            </label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <input
                type="checkbox"
                checked={overrides.useCursorRulesFallback}
                onChange={() => onChangeOverrides({ ...overrides, useCursorRulesFallback: !overrides.useCursorRulesFallback })}
              />
              Cursor scoped .mdc rule fallback (default ON)
            </label>
            {inferenceMode !== "none" && (
              <Button variant="secondary" size="sm" onClick={onOpenSendPreview}>
                <Eye size={12} /> Preview LLM payload
              </Button>
            )}
          </div>

          <label style={{ display: "block", marginTop: 14, fontSize: 12, fontWeight: 700 }}>
            Project rules (out-of-scope rules injected into every agent)
            <textarea
              rows={3}
              value={projectRules}
              placeholder="Optional constraints injected into every agent, e.g. Never modify legacy/ without explicit approval."
              onChange={(e) => onChangeProjectRules(e.target.value)}
              style={{ display: "block", width: "100%", marginTop: 6, padding: "8px 10px", borderRadius: "var(--et-radius-sm)", border: "1px solid var(--et-border-strong)", fontFamily: "inherit", fontSize: 12.5 }}
            />
          </label>
        </Card>
      )}

      <MarkdownPopupModal
        open={popupDoc !== null}
        title={popupDoc?.title ?? ""}
        filePath={popupDoc?.filePath ?? ""}
        content={popupDoc?.content ?? ""}
        theme={theme}
        onClose={() => setPopupDoc(null)}
        onCopyToast={onCopyToast}
      />
    </div>
  );
}
