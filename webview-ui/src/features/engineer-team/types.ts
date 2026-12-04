export type Confidence = "high" | "medium" | "low";

export type FindingCategory =
  | "tech"
  | "architecture"
  | "pattern"
  | "convention"
  | "security"
  | "testing"
  | "devops"
  | "risk";

export type FindingStatus = "proposed" | "accepted" | "edited" | "rejected";

export interface EvidenceRef {
  path: string;
  lines?: string;
}

export function formatEvidenceRef(ev: EvidenceRef): string {
  return ev.lines && ev.lines !== "n/a" ? `${ev.path}:${ev.lines}` : ev.path;
}

export interface Finding {
  id: string;
  repoId: string;
  category: FindingCategory;
  statement: string;
  evidence: EvidenceRef[];
  confidence: Confidence;
  source: "extractor" | "inference";
  status: FindingStatus;
  userNote?: string;
}

export interface LanguageShare {
  name: string;
  share: number;
}

export interface RepoSummary {
  id: string;
  name: string;
  path: string;
  roleHint: string;
  languages: LanguageShare[];
  sizeLabel: string;
  isGit: boolean;
}

export interface Specialist {
  id: string;
  name: string;
  roleId: string;
  mission: string;
  repoIds: string[];
  toolCount: number;
  skillCount: number;
  readOnly: boolean;
  optional: boolean;
  enabled: boolean;
  provenanceCount: number;
}

export interface PackFile {
  path: string;
  kind: "agent" | "skill" | "context" | "manifest" | "rules";
  content: string;
  sizeLabel: string;
  status: "create" | "modify" | "identical" | "conflict";
}

export interface ValidationIssue {
  severity: "error" | "warning" | "info";
  message: string;
  file?: string;
}

export type PlatformId = "claude" | "copilot" | "cursor";

export type InstallMode = "workspace-root" | "per-repo" | "user-level";

export type DelegationMode = "agents" | "handoffs" | "rules";

export interface AnalysisPhaseSnapshot {
  repoId: string;
  pct: number;
  phaseLabel: string;
}

export type TeamPackStep = "repos" | "analyze" | "report" | "pack";

export interface AgentOverride {
  name?: string;
  mission?: string;
  repoIds?: string[];
  tools?: string[];
  elevatedToolsConfirmed?: boolean;
  enabled?: boolean;
}

export interface TeamPackOverrides {
  agentOverrides: Record<string, AgentOverride>;
  forceOrchestrator: "auto" | "force" | "omit";
  orchestratorThreshold?: number;
  enableSpecAnalyst: boolean;
  useCursorRulesFallback: boolean;
  delegationMode: DelegationMode;
  handoverBaseDir?: string;
}

export interface PlatformCapabilities {
  id: PlatformId;
  label: string;
  supportsSubagents: boolean;
  supportsHandoffs: boolean;
  supportsSkills: boolean;
  supportsPathScoping: boolean;
  lastVerified: string | null;
  verifiedBy?: string | null;
  docsUrl: string;
  notes: string;
}

export interface ToolMappingResult {
  mapped: string[];
  unmapped: string[];
}

export interface ApprovedReport {
  reportHash: string;
  approvedAt: string;
  repos: RepoSummary[];
  findings: Finding[];
  projectRules: string;
  unresolvedHighSeverityWarnings: string[];
}

export interface RoutingEvalCase {
  id: string;
  request: string;
  category: string;
  expectedAgents: string[];
  mustIncludeGates: string[];
}

export interface RoutingEvalResult {
  caseId: string;
  request: string;
  expectedAgents: string[];
  selectedAgents: string[];
  skippedReasons: Record<string, string>;
  passed: boolean;
  mode: "deterministic-sim" | "llm-sim";
  note: string;
}
