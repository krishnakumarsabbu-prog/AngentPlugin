// 6-tab AgentRightTray (C2): rendered inside a 440px right slide-over Drawer overlaying the canvas.
// Edits write back to TeamPackOverrides, triggering live re-render & validation.

import { useState } from "react";
import { AlertTriangle, ClipboardList, Code2, ExternalLink, Layers, ShieldCheck, Wrench } from "lucide-react";
import { ALL_NEUTRAL_TOOLS, type DerivedSpecialist, type DerivedTeam } from "../../architect";
import { buildHandoverDocs } from "../../packComposer";
import { getPlatformAdapter } from "../adapters/PlatformAdapter";
import { Badge, Button, CodeBlock, Tabs } from "../ui/primitives";
import type { AgentOverride, Finding, PackFile, PlatformId, RepoSummary } from "../../types";

type TrayTab = "identity" | "capabilities" | "skills" | "tools" | "handover" | "file";

export interface AgentRightTrayProps {
  agentId: string;
  team: DerivedTeam;
  repos: RepoSummary[];
  findings: Finding[];
  packFiles: PackFile[];
  platform: PlatformId;
  onUpdateAgentOverride: (agentId: string, patch: Partial<AgentOverride>) => void;
  onOpenDoc?: (doc: { title: string; filePath: string; content: string }) => void;
}

export function AgentRightTray({
  agentId,
  team,
  repos,
  findings,
  packFiles,
  platform,
  onUpdateAgentOverride,
  onOpenDoc,
}: AgentRightTrayProps) {
  const [tab, setTab] = useState<TrayTab>("identity");
  const [selectedSkillIdx, setSelectedSkillIdx] = useState(0);

  const isOrchestrator = team.orchestrator?.id === agentId;
  const specialist: DerivedSpecialist | undefined = team.specialists.find((s) => s.id === agentId);
  if (!isOrchestrator && !specialist) return null;

  const displayName = isOrchestrator ? team.orchestrator!.name : specialist!.name;
  const mission = isOrchestrator ? team.orchestrator!.mission : specialist!.mission;

  const adapter = getPlatformAdapter(platform);
  const skillFiles = packFiles.filter((f) => f.kind === "skill");
  const agentFile = packFiles.find((f) => {
    if (isOrchestrator) return f.path === adapter.layout().orchestratorFile || f.path.endsWith("orchestrator.mdc");
    const stem = (f.path.split("/").pop() ?? "").replace(/\.agent\.md$|\.md$|\.mdc$/, "").replace(/^agent-/, "");
    return f.kind === "agent" && stem === specialist!.id;
  });

  const tabs = [
    { id: "identity", label: "Identity & Scope" },
    { id: "capabilities", label: "Capabilities" },
    { id: "skills", label: "Skills", count: skillFiles.length },
    { id: "tools", label: "Tools & Perms" },
    { id: "handover", label: "Handover Docs" },
    { id: "file", label: "File Preview" },
  ];

  const mappedTools = specialist ? adapter.mapTools(specialist.tools) : adapter.mapTools(["read"]);
  const provenanceFindings = specialist ? findings.filter((f) => specialist.provenance.includes(f.id)) : [];

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <Tabs tabs={tabs} activeId={tab} onChange={(id) => setTab(id as TrayTab)} ariaLabel="Agent inspector tabs" />

      {tab === "identity" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {specialist ? (
            <>
              <label style={{ fontSize: 12, fontWeight: 600 }}>
                Display name
                <input
                  value={specialist.name}
                  onChange={(e) => onUpdateAgentOverride(specialist.id, { name: e.target.value })}
                  style={{
                    marginTop: 4,
                    width: "100%",
                    border: "1px solid var(--et-border-strong)",
                    borderRadius: "var(--et-radius-sm)",
                    padding: "7px 10px",
                    fontSize: 12.5,
                    background: "var(--et-surface)",
                    color: "var(--et-text)",
                  }}
                />
              </label>

              <label style={{ fontSize: 12, fontWeight: 600 }}>
                Mission (edits re-render the pack live)
                <textarea
                  rows={4}
                  value={specialist.mission}
                  onChange={(e) => onUpdateAgentOverride(specialist.id, { mission: e.target.value })}
                  style={{
                    marginTop: 4,
                    width: "100%",
                    border: "1px solid var(--et-border-strong)",
                    borderRadius: "var(--et-radius-sm)",
                    padding: "7px 10px",
                    fontSize: 12,
                    fontFamily: "inherit",
                    background: "var(--et-surface)",
                    color: "var(--et-text)",
                  }}
                />
              </label>

              <div>
                <div style={{ fontSize: 12, fontWeight: 600, marginBottom: 6 }}>Repository scope</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                  {repos.map((r) => {
                    const checked = specialist.repoIds.includes(r.id);
                    return (
                      <label key={r.id} style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12 }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => {
                            const next = checked
                              ? specialist.repoIds.filter((id) => id !== r.id)
                              : [...specialist.repoIds, r.id];
                            if (next.length > 0) onUpdateAgentOverride(specialist.id, { repoIds: next });
                          }}
                        />
                        {r.name}
                      </label>
                    );
                  })}
                </div>
              </div>
            </>
          ) : (
            <div style={{ fontSize: 12.5, color: "var(--et-text-muted)", lineHeight: 1.55 }}>
              <strong style={{ color: "var(--et-text)" }}>Mission:</strong> {mission}
            </div>
          )}
        </div>
      )}

      {tab === "capabilities" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {specialist && specialist.roleId !== "principal-reviewer" && (
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 12.5, fontWeight: 600 }}>
              <input
                type="checkbox"
                checked={specialist.enabled}
                onChange={() => onUpdateAgentOverride(specialist.id, { enabled: !specialist.enabled })}
              />
              Include this specialist in generated pack
            </label>
          )}
          {specialist?.matchedExistingAsset && (
            <Badge tone="accent">
              <ShieldCheck size={12} /> Reused asset: {specialist.matchedExistingAsset}
            </Badge>
          )}
          <div style={{ fontSize: 12, fontWeight: 700 }}>Justifying findings ({provenanceFindings.length})</div>
          {provenanceFindings.length === 0 ? (
            <div style={{ fontSize: 12, color: "var(--et-text-muted)" }}>
              {isOrchestrator ? "Coordinates all active specialists." : "Mandatory or opt-in role."}
            </div>
          ) : (
            provenanceFindings.map((pf) => (
              <div
                key={pf.id}
                style={{
                  fontSize: 11.5,
                  padding: "8px 10px",
                  borderRadius: "var(--et-radius-sm)",
                  background: "var(--et-surface-subtle)",
                  border: "1px solid var(--et-border)",
                }}
              >
                <Badge tone="accent" mono>{pf.id} · {pf.category}</Badge>
                <div style={{ marginTop: 4 }}>{pf.userNote || pf.statement}</div>
              </div>
            ))
          )}
        </div>
      )}

      {tab === "skills" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            {skillFiles.map((sf, i) => (
              <Button
                key={sf.path}
                variant={selectedSkillIdx === i ? "primary" : "secondary"}
                size="sm"
                onClick={() => {
                  setSelectedSkillIdx(i);
                  onOpenDoc?.({
                    title: sf.path.split("/").slice(-2).join("/"),
                    filePath: sf.path,
                    content: sf.content,
                  });
                }}
              >
                <Layers size={12} /> {sf.path}
              </Button>
            ))}
          </div>
          {skillFiles[selectedSkillIdx] && (
            <>
              {onOpenDoc && (
                <div style={{ display: "flex", justifyContent: "flex-end" }}>
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() =>
                      onOpenDoc({
                        title: skillFiles[selectedSkillIdx].path.split("/").slice(-2).join("/"),
                        filePath: skillFiles[selectedSkillIdx].path,
                        content: skillFiles[selectedSkillIdx].content,
                      })
                    }
                  >
                    <ExternalLink size={12} /> Open Popup
                  </Button>
                </div>
              )}
              <CodeBlock code={skillFiles[selectedSkillIdx].content} filename={skillFiles[selectedSkillIdx].path} maxHeight={340} />
            </>
          )}
        </div>
      )}

      {tab === "tools" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {specialist && (
            <>
              <div style={{ fontSize: 12, fontWeight: 700 }}>Neutral tool permissions (least privilege)</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                {ALL_NEUTRAL_TOOLS.map((tool) => {
                  const checked = specialist.tools.includes(tool);
                  const isElevated = !specialist.allowedTools.includes(tool);
                  const lockedReadOnly =
                    (specialist.roleId === "principal-reviewer" ||
                      specialist.roleId === "qa-automation-engineer" ||
                      specialist.roleId === "security-engineer" ||
                      specialist.roleId === "spec-analyst") &&
                    tool === "edit";
                  return (
                    <label key={tool} style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: 12, opacity: lockedReadOnly ? 0.5 : 1 }}>
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={lockedReadOnly}
                        onChange={() => {
                          const next = checked ? specialist.tools.filter((t) => t !== tool) : [...specialist.tools, tool];
                          if (next.length > 0) onUpdateAgentOverride(specialist.id, { tools: next });
                        }}
                      />
                      <Wrench size={11} /> {tool}
                      {isElevated && <Badge tone="warning">elevated</Badge>}
                    </label>
                  );
                })}
              </div>

              {specialist.elevatedTools.length > 0 && (
                <div style={{ padding: 10, borderRadius: "var(--et-radius-sm)", background: "var(--et-warning-bg)", border: "1px solid var(--et-warning-border)", fontSize: 12, color: "var(--et-warning)" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700 }}>
                    <AlertTriangle size={13} /> Elevated tools selected: {specialist.elevatedTools.join(", ")}
                  </div>
                  <label style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 6, color: "var(--et-text)" }}>
                    <input
                      type="checkbox"
                      checked={specialist.elevatedToolsConfirmed}
                      onChange={() => onUpdateAgentOverride(specialist.id, { elevatedToolsConfirmed: !specialist.elevatedToolsConfirmed })}
                    />
                    Confirm explicit elevation (required to pass quality gate)
                  </label>
                </div>
              )}
            </>
          )}

          <div style={{ fontSize: 12, fontWeight: 700 }}>Mapped {adapter.capabilities().label} tool identifiers</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {mappedTools.mapped.map((m) => <Badge key={m} mono>{m}</Badge>)}
            {mappedTools.unmapped.length > 0 && <Badge tone="warning">Unmapped: {mappedTools.unmapped.join(", ")}</Badge>}
          </div>
        </div>
      )}

      {tab === "handover" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {buildHandoverDocs(agentId, displayName).map((doc) => {
            const normalizedTplName = doc.name.replace(/^NN-.+-(brief\.md|report\.md|handoff\.json)$/, "NN-agent-$1");
            const matchedTpl = packFiles.find(
              (f) => f.path.endsWith(`/${doc.name}`) || f.path.endsWith(`/${normalizedTplName}`),
            );
            return (
              <button
                key={doc.name}
                type="button"
                onClick={() =>
                  matchedTpl &&
                  onOpenDoc?.({
                    title: doc.name,
                    filePath: matchedTpl.path,
                    content: matchedTpl.content,
                  })
                }
                style={{
                  display: "flex",
                  alignItems: "flex-start",
                  gap: 8,
                  fontSize: 12,
                  padding: 8,
                  borderRadius: "var(--et-radius-sm)",
                  background: "var(--et-surface-subtle)",
                  border: "1px solid var(--et-border)",
                  cursor: matchedTpl && onOpenDoc ? "pointer" : "default",
                  textAlign: "left",
                  color: "var(--et-text)",
                }}
              >
                <ClipboardList size={13} style={{ flexShrink: 0, marginTop: 2, color: "var(--et-accent)" }} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontFamily: "var(--et-mono)", fontWeight: 700 }}>{doc.name}</div>
                  <div style={{ color: "var(--et-text-muted)", marginTop: 2 }}>{doc.purpose} · written by {doc.writer}</div>
                </div>
                {matchedTpl && onOpenDoc && (
                  <Badge tone="accent"><ExternalLink size={10} /> Open</Badge>
                )}
              </button>
            );
          })}
        </div>
      )}

      {tab === "file" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, fontFamily: "var(--et-mono)", color: "var(--et-accent)" }}>
              <Code2 size={13} /> {agentFile ? agentFile.path : "(agent disabled or not rendered)"}
            </div>
            {agentFile && onOpenDoc && (
              <Button
                variant="secondary"
                size="sm"
                onClick={() =>
                  onOpenDoc({
                    title: agentFile.path.split("/").pop() ?? agentFile.path,
                    filePath: agentFile.path,
                    content: agentFile.content,
                  })
                }
              >
                <ExternalLink size={12} /> Open Popup
              </Button>
            )}
          </div>
          {agentFile && <CodeBlock code={agentFile.content} filename={agentFile.path} maxHeight={380} />}
        </div>
      )}
    </div>
  );
}
