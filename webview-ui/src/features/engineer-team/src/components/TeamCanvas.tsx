// Interactive @xyflow/react TeamCanvas (C2).
// >= 70vh height, repo swimlanes, orchestrator at top, non-overlapping deterministic layout,
// colored role cards, labeled edges, legend, styled minimap (no white box artifact).

import { useMemo } from "react";
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  Handle,
  Position,
  MarkerType,
  type Node,
  type Edge,
  type NodeProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Code2,
  Database,
  FileSearch,
  FlaskConical,
  Server,
  Shield,
  Sparkles,
  Wrench,
  XCircle,
} from "lucide-react";
import type { DerivedSpecialist, DerivedTeam } from "../../architect";
import type { RepoSummary, ValidationIssue } from "../../types";

export const CANVAS_NODE_WIDTH = 250;
export const CANVAS_NODE_HEIGHT = 136;
export const ORCH_NODE_WIDTH = 310;
export const ORCH_NODE_HEIGHT = 96;

interface RoleStyle {
  accent: string;
  label: string;
}

const ROLE_STYLES: Record<string, RoleStyle> = {
  "react-frontend-engineer": { accent: "#2563eb", label: "Frontend" },
  "node-api-engineer": { accent: "#059669", label: "Node API" },
  "spring-backend-engineer": { accent: "#16a34a", label: "Spring" },
  "python-api-engineer": { accent: "#4f46e5", label: "Python" },
  "database-engineer": { accent: "#d97706", label: "Database" },
  "devops-engineer": { accent: "#475569", label: "DevOps" },
  "security-engineer": { accent: "#e11d48", label: "Security" },
  "qa-automation-engineer": { accent: "#0891b2", label: "QA" },
  "spec-analyst": { accent: "#9333ea", label: "Spec" },
  "principal-reviewer": { accent: "#7c3aed", label: "Reviewer" },
  "generic-engineer": { accent: "#334155", label: "Engineer" },
};

function RoleIcon({ roleId }: { roleId: string }) {
  switch (roleId) {
    case "react-frontend-engineer":
      return <Code2 size={14} />;
    case "node-api-engineer":
    case "spring-backend-engineer":
    case "python-api-engineer":
      return <Server size={14} />;
    case "database-engineer":
      return <Database size={14} />;
    case "devops-engineer":
      return <Wrench size={14} />;
    case "security-engineer":
      return <Shield size={14} />;
    case "qa-automation-engineer":
      return <FlaskConical size={14} />;
    case "spec-analyst":
    case "principal-reviewer":
      return <FileSearch size={14} />;
    default:
      return <Bot size={14} />;
  }
}

export interface LayoutBox {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  kind: "orchestrator" | "specialist" | "swimlane";
}

/**
 * Pure deterministic layout exported for canvas rendering & non-overlap unit tests.
 */
export function computeCanvasLayout(
  team: DerivedTeam,
  repos: RepoSummary[],
): { boxes: LayoutBox[]; swimlanes: { id: string; label: string; x: number; y: number; width: number; height: number }[] } {
  const boxes: LayoutBox[] = [];
  const swimlanes: { id: string; label: string; x: number; y: number; width: number; height: number }[] = [];

  const cols = Math.min(3, Math.max(1, team.specialists.length));
  const colGap = 285;
  const rowGap = 178;
  const padX = 24;
  const orchY = 20;
  const laneTop = team.orchestrator ? orchY + ORCH_NODE_HEIGHT + 64 : 24;

  const gridWidth = cols * CANVAS_NODE_WIDTH + Math.max(0, cols - 1) * (colGap - CANVAS_NODE_WIDTH);
  const laneWidth = gridWidth + padX * 2;
  const rows = Math.max(1, Math.ceil(team.specialists.length / cols));
  const laneHeight = rows * CANVAS_NODE_HEIGHT + Math.max(0, rows - 1) * (rowGap - CANVAS_NODE_HEIGHT) + 56;

  // Group swimlane banner representing the workspace / repo scope
  const repoLabel = repos.length > 0 ? `Workspace Scope (${repos.map((r) => r.name).join(" · ")})` : "Engineering Team";
  swimlanes.push({
    id: "swimlane-main",
    label: repoLabel,
    x: 0,
    y: laneTop,
    width: laneWidth,
    height: laneHeight,
  });

  if (team.orchestrator) {
    boxes.push({
      id: team.orchestrator.id,
      x: Math.max(0, Math.round((laneWidth - ORCH_NODE_WIDTH) / 2)),
      y: orchY,
      width: ORCH_NODE_WIDTH,
      height: ORCH_NODE_HEIGHT,
      kind: "orchestrator",
    });
  }

  team.specialists.forEach((s, idx) => {
    const col = idx % cols;
    const row = Math.floor(idx / cols);
    boxes.push({
      id: s.id,
      x: padX + col * colGap,
      y: laneTop + 36 + row * rowGap,
      width: CANVAS_NODE_WIDTH,
      height: CANVAS_NODE_HEIGHT,
      kind: "specialist",
    });
  });

  return { boxes, swimlanes };
}

interface OrchestratorNodeData extends Record<string, unknown> {
  name: string;
  mission: string;
  activeCount: number;
  selected: boolean;
}

interface SpecialistNodeData extends Record<string, unknown> {
  specialist: DerivedSpecialist;
  repoNames: string[];
  issueSeverity: "ok" | "warning" | "error";
  selected: boolean;
}

interface SwimlaneNodeData extends Record<string, unknown> {
  label: string;
  width: number;
  height: number;
}

function SwimlaneNode({ data }: NodeProps<Node<SwimlaneNodeData>>) {
  return (
    <div
      style={{
        width: data.width,
        height: data.height,
        borderRadius: 14,
        border: "1px dashed var(--et-border-strong)",
        background: "rgba(99, 102, 241, 0.03)",
        padding: "10px 14px",
        pointerEvents: "none",
      }}
    >
      <div style={{ fontSize: 11, fontWeight: 700, color: "var(--et-text-muted)", textTransform: "uppercase", letterSpacing: 0.4 }}>
        {data.label}
      </div>
    </div>
  );
}

function OrchestratorNode({ data }: NodeProps<Node<OrchestratorNodeData>>) {
  return (
    <div
      style={{
        width: ORCH_NODE_WIDTH,
        minHeight: ORCH_NODE_HEIGHT,
        padding: "11px 14px",
        borderRadius: 12,
        background: "linear-gradient(135deg, var(--et-accent), #6366f1)",
        color: "#fff",
        border: data.selected ? "2px solid #fff" : "1px solid rgba(255,255,255,0.28)",
        boxShadow: data.selected ? "0 0 0 3px var(--et-accent-glow)" : "0 8px 20px var(--et-accent-glow)",
        cursor: "pointer",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: 13 }}>
        <Sparkles size={14} />
        <span>{data.name}</span>
        <span style={{ marginLeft: "auto", fontSize: 10.5, opacity: 0.9 }}>{data.activeCount} active</span>
      </div>
      <div style={{ fontSize: 11, opacity: 0.92, marginTop: 5, lineHeight: 1.35 }}>
        {data.mission.slice(0, 105)}…
      </div>
      <Handle type="source" position={Position.Bottom} style={{ background: "#fff" }} />
    </div>
  );
}

function SpecialistNode({ data }: NodeProps<Node<SpecialistNodeData>>) {
  const { specialist: s, repoNames, issueSeverity, selected } = data;
  const style = ROLE_STYLES[s.roleId] ?? { accent: "#475569", label: "Specialist" };
  return (
    <div
      style={{
        width: CANVAS_NODE_WIDTH,
        minHeight: CANVAS_NODE_HEIGHT,
        padding: "10px 12px",
        borderRadius: 10,
        background: "var(--et-surface)",
        color: "var(--et-text)",
        border: `1.5px solid ${selected ? "var(--et-accent)" : issueSeverity === "error" ? "var(--et-error)" : "var(--et-border)"}`,
        borderTop: `3px solid ${style.accent}`,
        boxShadow: selected ? "0 0 0 3px var(--et-accent-glow)" : "var(--et-shadow-sm)",
        opacity: s.enabled ? 1 : 0.5,
        cursor: "pointer",
      }}
    >
      <Handle type="target" position={Position.Top} style={{ background: style.accent }} />
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
        <span style={{ color: style.accent, display: "inline-flex" }}>
          <RoleIcon roleId={s.roleId} />
        </span>
        <span style={{ fontWeight: 700, fontSize: 12.5, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
          {s.name}
        </span>
        {s.readOnly && (
          <span
            style={{
              fontSize: 10,
              padding: "1px 6px",
              borderRadius: 999,
              background: "var(--et-surface-subtle)",
              color: "var(--et-text-muted)",
              fontWeight: 600,
            }}
          >
            read-only
          </span>
        )}
        <span style={{ marginLeft: "auto", flexShrink: 0 }} title={`Validation: ${issueSeverity}`}>
          {issueSeverity === "error" ? (
            <XCircle size={13} color="var(--et-error)" />
          ) : issueSeverity === "warning" ? (
            <AlertTriangle size={13} color="var(--et-warning)" />
          ) : (
            <CheckCircle2 size={13} color="var(--et-success)" />
          )}
        </span>
      </div>
      <div
        style={{
          fontSize: 11,
          color: "var(--et-text-muted)",
          lineHeight: 1.35,
          display: "-webkit-box",
          WebkitLineClamp: 2,
          WebkitBoxOrient: "vertical",
          overflow: "hidden",
        }}
      >
        {s.mission}
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 6 }}>
        {repoNames.slice(0, 3).map((rn) => (
          <span
            key={rn}
            style={{
              fontSize: 10,
              padding: "1px 6px",
              borderRadius: 6,
              background: "var(--et-accent-subtle)",
              color: "var(--et-accent)",
              fontWeight: 600,
            }}
          >
            {rn}
          </span>
        ))}
      </div>
      <div style={{ display: "flex", gap: 8, marginTop: 6, fontSize: 10.5, color: "var(--et-text-muted)" }}>
        <span>{s.tools.length} tools</span>
        <span>2 skills</span>
        <span>{s.provenance.length} findings</span>
      </div>
      <Handle type="source" position={Position.Bottom} style={{ background: "var(--et-border-strong)" }} />
    </div>
  );
}

const NODE_TYPES = {
  swimlane: SwimlaneNode,
  orchestrator: OrchestratorNode,
  specialist: SpecialistNode,
};

export interface TeamCanvasProps {
  team: DerivedTeam;
  repos: RepoSummary[];
  issues: ValidationIssue[];
  selectedAgentId: string | null;
  onSelectAgent: (id: string | null) => void;
}

export function TeamCanvas({ team, repos, issues, selectedAgentId, onSelectAgent }: TeamCanvasProps) {
  const { nodes, edges } = useMemo(() => {
    const { boxes, swimlanes } = computeCanvasLayout(team, repos);
    const outNodes: Node[] = [];
    const outEdges: Edge[] = [];

    for (const lane of swimlanes) {
      outNodes.push({
        id: lane.id,
        type: "swimlane",
        position: { x: lane.x, y: lane.y },
        draggable: false,
        selectable: false,
        zIndex: -1,
        data: { label: lane.label, width: lane.width, height: lane.height },
      });
    }

    for (const box of boxes) {
      if (box.kind === "orchestrator" && team.orchestrator) {
        outNodes.push({
          id: box.id,
          type: "orchestrator",
          position: { x: box.x, y: box.y },
          data: {
            name: team.orchestrator.name,
            mission: team.orchestrator.mission,
            activeCount: team.specialists.filter((s) => s.enabled).length,
            selected: selectedAgentId === box.id,
          },
        });
      }
      if (box.kind === "specialist") {
        const s = team.specialists.find((x) => x.id === box.id);
        if (!s) continue;
        const repoNames = s.repoIds.map((rid) => repos.find((r) => r.id === rid)?.name ?? rid);
        const agentIssues = issues.filter((i) => i.file && i.file.includes(s.id));
        const issueSeverity: "ok" | "warning" | "error" = agentIssues.some((i) => i.severity === "error")
          ? "error"
          : agentIssues.some((i) => i.severity === "warning")
            ? "warning"
            : "ok";

        outNodes.push({
          id: s.id,
          type: "specialist",
          position: { x: box.x, y: box.y },
          data: {
            specialist: s,
            repoNames,
            issueSeverity,
            selected: selectedAgentId === s.id,
          },
        });

        if (team.orchestrator && s.enabled) {
          outEdges.push({
            id: `e-orch-${s.id}`,
            source: team.orchestrator.id,
            target: s.id,
            label: s.roleId === "principal-reviewer" ? "gate" : "brief",
            style: { stroke: "var(--et-accent)", strokeWidth: 1.5 },
            labelStyle: { fontSize: 10, fill: "var(--et-text-muted)" },
            markerEnd: { type: MarkerType.ArrowClosed },
          });
        }

        if (s.enabled && s.roleId !== "principal-reviewer" && team.specialists.some((r) => r.roleId === "principal-reviewer")) {
          outEdges.push({
            id: `e-rev-${s.id}`,
            source: s.id,
            target: "principal-reviewer",
            label: "report",
            style: { stroke: "var(--et-border-strong)", strokeDasharray: "4 4" },
            labelStyle: { fontSize: 9.5, fill: "var(--et-text-muted)" },
            markerEnd: { type: MarkerType.ArrowClosed },
          });
        }
      }
    }

    return { nodes: outNodes, edges: outEdges };
  }, [team, repos, issues, selectedAgentId]);

  return (
    <div
      className="et-canvas-wrap"
      style={{
        position: "relative",
        height: "70vh",
        minHeight: 520,
        width: "100%",
        border: "1px solid var(--et-border)",
        borderRadius: "var(--et-radius-lg)",
        overflow: "hidden",
        background: "var(--et-surface-subtle)",
      }}
    >
      {/* Legend */}
      <div
        style={{
          position: "absolute",
          top: 12,
          left: 12,
          zIndex: 10,
          display: "flex",
          gap: 10,
          padding: "5px 10px",
          borderRadius: 999,
          background: "var(--et-surface)",
          border: "1px solid var(--et-border)",
          fontSize: 11,
          color: "var(--et-text-muted)",
          boxShadow: "var(--et-shadow-sm)",
        }}
      >
        <span>── brief (orchestrator → specialist)</span>
        <span>┈ report (specialist → reviewer)</span>
        <span>Click any card to inspect</span>
      </div>

      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        onNodeClick={(_e, node) => {
          if (node.type === "swimlane") return;
          onSelectAgent(selectedAgentId === node.id ? null : node.id);
        }}
        onPaneClick={() => onSelectAgent(null)}
        fitView
        fitViewOptions={{ padding: 0.16 }}
        proOptions={{ hideAttribution: true }}
      >
        <Background gap={18} size={1} />
        <Controls showInteractive={false} />
        <MiniMap
          pannable
          zoomable
          nodeColor={(n) => (n.type === "orchestrator" ? "#4f46e5" : n.type === "swimlane" ? "transparent" : "#64748b")}
          maskColor="rgba(15, 23, 42, 0.08)"
          style={{ width: 150, height: 96 }}
        />
      </ReactFlow>
    </div>
  );
}
