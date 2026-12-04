// Step-by-step Install Wizard (C2, C3):
// Platform -> Install Mode + Reachability -> Delegation Mode -> Dry-run Diff -> Confirm / Export ZIP / Uninstall / Sync.

import { useMemo, useState } from "react";
import { Archive, CheckCircle2, FileDiff, GitCompare, Info, Play, Trash2 } from "lucide-react";
import { getPlatformAdapter } from "../adapters/PlatformAdapter";
import { formatCapabilityBanner } from "../adapters/capabilities.meta";
import { checkReachability } from "../install/InstallUtils";
import { Badge, Button, Card, Table } from "../ui/primitives";
import type { DelegationMode, InstallMode, PackFile, PlatformId, RepoSummary } from "../../types";

const PLATFORMS: { id: PlatformId; label: string; blurb: string }[] = [
  { id: "copilot", label: "GitHub Copilot", blurb: ".github/agents + skills, handoffs" },
  { id: "claude", label: "Claude Code", blurb: ".claude/agents + skills, CLAUDE.md block" },
  { id: "cursor", label: "Cursor", blurb: ".cursor rules + agents, scoped .mdc" },
];

export function InstallWizard({
  platform,
  onChangePlatform,
  installMode,
  onChangeInstallMode,
  homeRepoId,
  onChangeHomeRepoId,
  delegationMode,
  onChangeDelegationMode,
  repos,
  packFiles,
  installBlocked,
  onDryRunInstall,
  onExportZip,
  onUninstall,
  onSyncCheck,
}: {
  platform: PlatformId;
  onChangePlatform: (p: PlatformId) => void;
  installMode: InstallMode;
  onChangeInstallMode: (m: InstallMode) => void;
  homeRepoId: string;
  onChangeHomeRepoId: (id: string) => void;
  delegationMode: DelegationMode;
  onChangeDelegationMode: (d: DelegationMode) => void;
  repos: RepoSummary[];
  packFiles: PackFile[];
  installBlocked: boolean;
  onDryRunInstall: () => void;
  onExportZip: () => void;
  onUninstall: () => void;
  onSyncCheck: () => void;
}) {
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3 | 4>(1);
  const adapter = getPlatformAdapter(platform);
  const capabilities = adapter.capabilities();
  const capBanner = formatCapabilityBanner(capabilities);
  const reachability = useMemo(
    () => checkReachability(installMode, repos, homeRepoId || repos[0]?.id),
    [installMode, repos, homeRepoId],
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <Card>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10, marginBottom: 14 }}>
          <div>
            <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Install Wizard</h3>
            <div style={{ fontSize: 12, color: "var(--et-text-muted)", marginTop: 2 }}>
              Choose target platform, multi-repo install mode, delegation mode, and preview the dry-run diff before writing.
            </div>
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            {[1, 2, 3, 4].map((n) => (
              <Button
                key={n}
                variant={wizardStep === n ? "primary" : "secondary"}
                size="sm"
                onClick={() => setWizardStep(n as 1 | 2 | 3 | 4)}
              >
                {n === 1 ? "1. Platform" : n === 2 ? "2. Install mode" : n === 3 ? "3. Delegation" : "4. Review & Write"}
              </Button>
            ))}
          </div>
        </div>

        {/* Step 1: Platform */}
        {wizardStep === 1 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
              {PLATFORMS.map((p) => {
                const active = p.id === platform;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => onChangePlatform(p.id)}
                    style={{
                      textAlign: "left",
                      padding: 14,
                      borderRadius: "var(--et-radius-md)",
                      border: `1.5px solid ${active ? "var(--et-accent)" : "var(--et-border)"}`,
                      background: active ? "var(--et-accent-subtle)" : "var(--et-surface-subtle)",
                      cursor: "pointer",
                      color: "var(--et-text)",
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: 13.5 }}>{p.label}</div>
                    <div style={{ fontSize: 12, color: "var(--et-text-muted)", marginTop: 4 }}>{p.blurb}</div>
                  </button>
                );
              })}
            </div>

            <div
              data-testid="capability-banner"
              style={{
                padding: 10,
                borderRadius: "var(--et-radius-sm)",
                background: capBanner.verified ? "var(--et-success-bg)" : "var(--et-warning-bg)",
                border: `1px solid ${capBanner.verified ? "var(--et-success-border)" : "var(--et-warning-border)"}`,
                fontSize: 12,
                display: "flex",
                alignItems: "center",
                gap: 8,
                flexWrap: "wrap",
              }}
            >
              <Badge tone={capBanner.verified ? "success" : "warning"}>{capBanner.label}</Badge>
              <span>{capBanner.text}</span>
              <span style={{ color: "var(--et-text-muted)" }}>({capabilities.notes})</span>
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <Button variant="primary" onClick={() => setWizardStep(2)}>Next: Install mode</Button>
            </div>
          </div>
        )}

        {/* Step 2: Install mode & reachability */}
        {wizardStep === 2 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
              {(
                [
                  { id: "workspace-root", title: "Workspace root (recommended)", desc: "Full pack at parent/workspace root; best for cross-repo orchestration." },
                  { id: "per-repo", title: "Per-repo", desc: "Installs orchestrator in one home repo; sibling repos get handoff notes." },
                  { id: "user-level", title: "User-level", desc: "Profile-wide agents guarded by path rules in prompts." },
                ] as const
              ).map((m) => {
                const active = installMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onChangeInstallMode(m.id)}
                    style={{
                      textAlign: "left",
                      padding: 14,
                      borderRadius: "var(--et-radius-md)",
                      border: `1.5px solid ${active ? "var(--et-accent)" : "var(--et-border)"}`,
                      background: active ? "var(--et-accent-subtle)" : "var(--et-surface-subtle)",
                      cursor: "pointer",
                      color: "var(--et-text)",
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: 13 }}>{m.title}</div>
                    <div style={{ fontSize: 12, color: "var(--et-text-muted)", marginTop: 4 }}>{m.desc}</div>
                  </button>
                );
              })}
            </div>

            {installMode === "per-repo" && repos.length > 1 && (
              <label style={{ fontSize: 12, fontWeight: 700 }}>
                Orchestrator home repo:
                <select
                  value={homeRepoId || repos[0]?.id || ""}
                  onChange={(e) => onChangeHomeRepoId(e.target.value)}
                  style={{ marginLeft: 8, padding: "5px 8px", borderRadius: "var(--et-radius-sm)", border: "1px solid var(--et-border-strong)" }}
                >
                  {repos.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
                </select>
              </label>
            )}

            <div style={{ padding: 10, borderRadius: "var(--et-radius-sm)", background: reachability.warnings.length ? "var(--et-warning-bg)" : "var(--et-info-bg)", border: `1px solid ${reachability.warnings.length ? "var(--et-warning-border)" : "var(--et-info-border)"}`, fontSize: 12 }}>
              <Info size={13} style={{ marginRight: 6 }} />
              <strong>Reachability:</strong> {reachability.summary}
              {reachability.warnings.map((w, i) => <div key={i} style={{ marginTop: 4 }}>{w}</div>)}
            </div>

            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <Button variant="secondary" onClick={() => setWizardStep(1)}>Back</Button>
              <Button variant="primary" onClick={() => setWizardStep(3)}>Next: Delegation mode</Button>
            </div>
          </div>
        )}

        {/* Step 3: Delegation mode */}
        {wizardStep === 3 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 10 }}>
              {(
                [
                  { id: "agents", title: "Subagents (default)", desc: "Orchestrator delegates to named specialist agents with least-privilege tools." },
                  { id: "handoffs", title: "User-triggered handoffs", desc: "Each specialist ends with structured handover buttons and folder briefs." },
                  { id: "rules", title: "Scoped rules (.mdc / CLAUDE.md)", desc: "Embeds routing & specialist guidance into path-scoped rule files." },
                ] as const
              ).map((d) => {
                const active = delegationMode === d.id;
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => onChangeDelegationMode(d.id)}
                    style={{
                      textAlign: "left",
                      padding: 14,
                      borderRadius: "var(--et-radius-md)",
                      border: `1.5px solid ${active ? "var(--et-accent)" : "var(--et-border)"}`,
                      background: active ? "var(--et-accent-subtle)" : "var(--et-surface-subtle)",
                      cursor: "pointer",
                      color: "var(--et-text)",
                    }}
                  >
                    <div style={{ fontWeight: 700, fontSize: 13 }}>{d.title}</div>
                    <div style={{ fontSize: 12, color: "var(--et-text-muted)", marginTop: 4 }}>{d.desc}</div>
                  </button>
                );
              })}
            </div>
            <div style={{ display: "flex", justifyContent: "space-between" }}>
              <Button variant="secondary" onClick={() => setWizardStep(2)}>Back</Button>
              <Button variant="primary" onClick={() => setWizardStep(4)}>Next: Review &amp; write</Button>
            </div>
          </div>
        )}

        {/* Step 4: Dry-run & Write / Export / Uninstall / Sync */}
        {wizardStep === 4 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <Table
              headers={["File Path", "Kind", "Size"]}
              rows={packFiles.slice(0, 40).map((f) => [
                <code key="p">{f.path}</code>,
                <Badge key="k">{f.kind}</Badge>,
                f.sizeLabel,
              ])}
            />
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
              <Button variant="secondary" onClick={() => setWizardStep(3)}>Back</Button>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <Button variant="secondary" onClick={onSyncCheck}>
                  <GitCompare size={13} /> Re-analyze &amp; sync
                </Button>
                <Button variant="secondary" onClick={onUninstall}>
                  <Trash2 size={13} /> Uninstall from folder
                </Button>
                <Button variant="secondary" disabled={installBlocked} onClick={onExportZip}>
                  <Archive size={13} /> Export ZIP
                </Button>
                <Button variant="primary" disabled={installBlocked} onClick={onDryRunInstall}>
                  <FileDiff size={13} /> <Play size={12} /> Dry-run diff &amp; install to folder
                </Button>
              </div>
            </div>
            {installBlocked && (
              <div style={{ fontSize: 12, color: "var(--et-error)" }}>
                Install is blocked by Quality Gate errors. Open Team → Quality gate to resolve them.
              </div>
            )}
            {!installBlocked && (
              <div style={{ fontSize: 12, color: "var(--et-success)", display: "flex", alignItems: "center", gap: 6 }}>
                <CheckCircle2 size={14} /> Ready to install {packFiles.length} files for {capabilities.label}.
              </div>
            )}
          </div>
        )}
      </Card>
    </div>
  );
}
