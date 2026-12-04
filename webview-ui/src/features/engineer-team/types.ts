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
  lines: string;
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
  status: "create" | "modify" | "identical";
}

export interface ValidationIssue {
  severity: "error" | "warning" | "info";
  message: string;
  file?: string;
}

export type PlatformId = "claude" | "copilot" | "cursor";

export interface AnalysisPhaseSnapshot {
  repoId: string;
  pct: number;
  phaseLabel: string;
}

export type TeamPackStep = "repos" | "analyze" | "report" | "pack";
