// TeamPackArchitect (spec 6 Stage 3, 15.4, 18.4): derives the team roster from approved findings only.
// A role is proposed when its detection rules match accepted/edited findings; rejected findings never contribute.

import type { Finding, RepoSummary, TeamPackOverrides } from "./types";
import type { ExistingAssetTemplate } from "./src/analyzer/assets/ExistingAssetsReader";

export const ALL_NEUTRAL_TOOLS = ["read", "edit", "run-tests", "linter", "shell-npm"] as const;

export interface RoleDefinition {
  roleId: string;
  name: string;
  detection: {
    keywords: string[]; // matched against category or statement text of accepted findings
    categories?: Finding["category"][];
    minMatches: number;
  };
  missionTemplate: (repos: string[]) => string;
  tools: string[];
  allowedTools: string[];
  readOnly: boolean;
  optional: boolean;
  repoScope: "matched" | "all";
}

export interface DerivedSpecialist {
  id: string;
  name: string;
  roleId: string;
  mission: string;
  repoIds: string[];
  tools: string[];
  allowedTools: string[];
  elevatedTools: string[];
  elevatedToolsConfirmed: boolean;
  toolCount: number;
  readOnly: boolean;
  optional: boolean;
  enabled: boolean;
  provenance: string[]; // finding ids that justify this role
  matchedExistingAsset?: string;
}

export interface DerivedTeam {
  orchestrator: { id: string; name: string; mission: string; enabled: boolean } | null;
  specialists: DerivedSpecialist[];
  detectedStacks: string[];
  skippedRoles: { roleId: string; reason: string }[];
}

export const DEFAULT_OVERRIDES: TeamPackOverrides = {
  agentOverrides: {},
  forceOrchestrator: "auto",
  orchestratorThreshold: 2,
  enableSpecAnalyst: false,
  useCursorRulesFallback: true,
  delegationMode: "agents",
  handoverBaseDir: ".engineer-team/handovers",
};

export const ROLE_CATALOG: RoleDefinition[] = [
  {
    roleId: "react-frontend-engineer",
    name: "Frontend Engineer",
    detection: {
      keywords: ["react", "vue", "svelte", "angular", "next.js", "nuxt", "vite", "component", "frontend", "router", "ui"],
      categories: ["tech", "pattern", "architecture"],
      minMatches: 1,
    },
    missionTemplate: (repos) =>
      `Own the frontend surface in ${repos[0]}: components, routing, typed API clients and UI tests. Follow the accepted conventions exactly; invent nothing the findings do not show.`,
    tools: ["read", "edit", "run-tests", "linter"],
    allowedTools: ["read", "edit", "run-tests", "linter", "shell-npm"],
    readOnly: false,
    optional: false,
    repoScope: "matched",
  },
  {
    roleId: "spring-backend-engineer",
    name: "Spring Backend Engineer",
    detection: {
      keywords: ["spring boot", "spring", "maven", "gradle", "jpa", "hibernate", "java", "quarkus", "micronaut"],
      categories: ["tech", "architecture", "security"],
      minMatches: 1,
    },
    missionTemplate: (repos) =>
      `Own the JVM / Spring backend service in ${repos[0]}: controllers, services, domain entities and integration tests. Any API contract change must be listed under contracts touched and handed to consumers.`,
    tools: ["read", "edit", "run-tests", "linter"],
    allowedTools: ["read", "edit", "run-tests", "linter"],
    readOnly: false,
    optional: false,
    repoScope: "matched",
  },
  {
    roleId: "node-api-engineer",
    name: "API Engineer",
    detection: {
      keywords: ["express", "fastify", "nestjs", "koa", "rest", "api", "route", "node"],
      categories: ["tech", "architecture", "security"],
      minMatches: 1,
    },
    missionTemplate: (repos) =>
      `Own the API layer in ${repos[0]}: routes, services, auth middleware and request validation. Any contract change must be listed under contracts touched and handed to every consumer.`,
    tools: ["read", "edit", "run-tests", "linter", "shell-npm"],
    allowedTools: ["read", "edit", "run-tests", "linter", "shell-npm"],
    readOnly: false,
    optional: false,
    repoScope: "matched",
  },
  {
    roleId: "python-api-engineer",
    name: "Python Engineer",
    detection: {
      keywords: ["fastapi", "django", "flask", "pydantic", "sqlalchemy", "pytest", "python"],
      categories: ["tech", "pattern", "architecture"],
      minMatches: 1,
    },
    missionTemplate: (repos) =>
      `Own the Python service in ${repos[0]}: API modules, data models and tests. Verify with the repo's real pytest command; never claim a pass that was not run.`,
    tools: ["read", "edit", "run-tests", "linter"],
    allowedTools: ["read", "edit", "run-tests", "linter"],
    readOnly: false,
    optional: false,
    repoScope: "matched",
  },
  {
    roleId: "database-engineer",
    name: "Database Engineer",
    detection: {
      keywords: ["prisma", "migration", "schema", "postgres", "postgresql", "mysql", "mongodb", "orm", "sql", "flyway", "alembic"],
      categories: ["architecture", "tech"],
      minMatches: 1,
    },
    missionTemplate: (repos) =>
      `Own schema and migrations in ${repos[0]}. No destructive migration without a rollback script and recorded user approval.`,
    tools: ["read", "edit", "run-tests"],
    allowedTools: ["read", "edit", "run-tests"],
    readOnly: false,
    optional: true,
    repoScope: "matched",
  },
  {
    roleId: "devops-engineer",
    name: "DevOps Engineer",
    detection: {
      keywords: ["ci", "github actions", "docker", "kubernetes", "helm", "terraform", "deploy", "pipeline", "iac", "bicep"],
      categories: ["devops"],
      minMatches: 1,
    },
    missionTemplate: (repos) =>
      `Own CI pipelines and deployment config in ${repos.join(", ")}. No pipeline or infra change without dry-run output attached to the report.`,
    tools: ["read", "edit", "run-tests"],
    allowedTools: ["read", "edit", "run-tests", "linter"],
    readOnly: false,
    optional: true,
    repoScope: "matched",
  },
  {
    roleId: "security-engineer",
    name: "Security Engineer",
    detection: {
      keywords: ["auth", "jwt", "rbac", "token", "session", "secret", "cors", "validation"],
      categories: ["security"],
      minMatches: 1,
    },
    missionTemplate: (repos) =>
      `Review and harden the security surface in ${repos.join(", ")}: authentication, authorization and input handling. Findings only; no auto-fix of auth logic.`,
    tools: ["read", "linter"],
    allowedTools: ["read", "linter"],
    readOnly: true,
    optional: true,
    repoScope: "matched",
  },
  {
    roleId: "qa-automation-engineer",
    name: "QA Automation",
    detection: {
      keywords: ["test", "vitest", "jest", "pytest", "junit", "playwright", "cypress", "coverage", "contract test"],
      categories: ["testing"],
      minMatches: 1,
    },
    missionTemplate: () =>
      "Design and run test plans derived from acceptance criteria (AC-xxx) for behavior changes across the team's repos. Never edit production code to make tests pass.",
    tools: ["read", "run-tests"],
    allowedTools: ["read", "run-tests", "linter"],
    readOnly: true,
    optional: true,
    repoScope: "all",
  },
  {
    roleId: "spec-analyst",
    name: "Spec Analyst (Optional)",
    detection: { keywords: [], categories: [], minMatches: 99 }, // opt-in only via user toggle (spec 18.4)
    missionTemplate: () =>
      "Author and refine 01-spec.md with requirement IDs (R-xxx), measurable Given/When/Then acceptance criteria (AC-xxx), and recorded answers to open questions before Gate G1.",
    tools: ["read"],
    allowedTools: ["read"],
    readOnly: true,
    optional: true,
    repoScope: "all",
  },
  {
    roleId: "principal-reviewer",
    name: "Principal Reviewer",
    detection: { keywords: [], categories: [], minMatches: 0 }, // always proposed, read-only
    missionTemplate: () =>
      "Read-only review of every change against 01-spec.md acceptance criteria and 95-traceability.md coverage. Cannot fix findings directly; fails review on uncovered criteria or scope creep.",
    tools: ["read"],
    allowedTools: ["read"],
    readOnly: true,
    optional: false,
    repoScope: "all",
  },
  {
    roleId: "generic-engineer",
    name: "Engineer",
    detection: { keywords: [], categories: [], minMatches: 99 }, // fallback when nothing else matched
    missionTemplate: (repos) =>
      `Own engineering work in ${repos.join(", ")} following accepted findings and the guardrail library. This fallback role is used because the stack is not deeply supported.`,
    tools: ["read", "edit", "run-tests"],
    allowedTools: ["read", "edit", "run-tests", "linter", "shell-npm"],
    readOnly: false,
    optional: false,
    repoScope: "all",
  },
];

function repoName(repos: RepoSummary[], id: string): string {
  return repos.find((r) => r.id === id)?.name ?? id;
}

function matchExistingAsset(role: RoleDefinition, assets: ExistingAssetTemplate[]): string | undefined {
  if (assets.length === 0) return undefined;
  const roleWords = role.roleId.split("-").filter((w) => w.length > 2 && w !== "engineer");
  const hit = assets.find((a) =>
    roleWords.some((w) => a.id.toLowerCase().includes(w) || a.keywords.includes(w)),
  );
  return hit ? `${hit.kind}:${hit.sourcePath}` : undefined;
}

export function architectTeam(
  findings: Finding[],
  repos: RepoSummary[],
  projectRules: string,
  overrides: Partial<TeamPackOverrides> = {},
  existingAssets: ExistingAssetTemplate[] = [],
): DerivedTeam {
  const opts: TeamPackOverrides = { ...DEFAULT_OVERRIDES, ...overrides };
  const threshold = opts.orchestratorThreshold ?? 2;

  // Rejected and unaccepted-low-confidence findings never reach the architect.
  const usable = findings.filter(
    (f) => (f.status === "accepted" || f.status === "edited") && !(f.confidence === "low" && f.status !== "edited"),
  );

  const matched = new Map<string, DerivedSpecialist>();
  const skipped: { roleId: string; reason: string }[] = [];

  for (const role of ROLE_CATALOG) {
    if (role.roleId === "generic-engineer") continue;
    if (role.roleId === "spec-analyst") {
      if (!opts.enableSpecAnalyst) {
        skipped.push({ roleId: role.roleId, reason: "optional role disabled by default (user opt-in)" });
        continue;
      }
      const allRepoIds = repos.map((r) => r.id);
      matched.set(role.roleId, buildSpecialist(role, allRepoIds, [], repos, opts, existingAssets));
      continue;
    }

    const hits = usable.filter((f) => {
      const catOk = !role.detection.categories?.length || role.detection.categories?.includes(f.category);
      const text = `${f.statement} ${f.category}`.toLowerCase();
      return catOk && role.detection.keywords.some((k) => text.includes(k));
    });
    if (hits.length < role.detection.minMatches) {
      skipped.push({
        roleId: role.roleId,
        reason:
          role.detection.minMatches === 0
            ? "not proposed"
            : `no accepted finding matched (needs ${role.detection.minMatches})`,
      });
      continue;
    }
    const repoIds = role.repoScope === "matched" ? [...new Set(hits.map((f) => f.repoId))] : repos.map((r) => r.id);
    matched.set(role.roleId, buildSpecialist(role, repoIds, hits.map((f) => f.id), repos, opts, existingAssets));
  }

  if (matched.size === 0 || (matched.size === 1 && matched.has("principal-reviewer"))) {
    // Fallback: generic engineer over all repos when no stack-specific specialist matched.
    const fallback = ROLE_CATALOG.find((r) => r.roleId === "generic-engineer")!;
    const repoIds = repos.map((r) => r.id);
    matched.set(
      fallback.roleId,
      buildSpecialist(fallback, repoIds, usable.slice(0, 5).map((f) => f.id), repos, opts, existingAssets),
    );
  }

  const specialists = [...matched.values()];
  const enabledCount = specialists.filter((s) => s.enabled).length;
  const useOrchestrator =
    opts.forceOrchestrator === "force"
      ? true
      : opts.forceOrchestrator === "omit"
        ? false
        : enabledCount >= threshold;

  const detectedStacks = [
    ...new Set(
      usable
        .filter((f) => f.category === "tech")
        .map((f) => f.statement.split(/[,.;(:]/)[0].trim())
        .slice(0, 6),
    ),
  ];

  void projectRules;

  return {
    orchestrator: useOrchestrator
      ? {
          id: "team-orchestrator",
          name: "Team Orchestrator",
          mission:
            "Run SDD intake, author 01-spec.md and enforce Gate G1 before edits, select the minimum specialists via roster and dependency graph, author 03-design.md (Gate G2) and 04-tasks.md, issue briefs, and build 95-traceability.md + 99-final-explanation.md from handover docs only.",
          enabled: true,
        }
      : null,
    specialists,
    detectedStacks,
    skippedRoles: skipped,
  };
}

function buildSpecialist(
  role: RoleDefinition,
  defaultRepoIds: string[],
  provenance: string[],
  repos: RepoSummary[],
  opts: TeamPackOverrides,
  existingAssets: ExistingAssetTemplate[],
): DerivedSpecialist {
  const ov = opts.agentOverrides[role.roleId];
  const repoIds = ov?.repoIds && ov.repoIds.length > 0 ? ov.repoIds : defaultRepoIds;
  const repoLabels = repoIds.map((id) => repoName(repos, id));
  const tools = ov?.tools ?? role.tools;
  const elevatedTools = tools.filter((t) => !role.allowedTools.includes(t));
  const enabled = role.roleId === "principal-reviewer" ? true : ov?.enabled ?? true;

  return {
    id: role.roleId,
    name: ov?.name?.trim() || role.name,
    roleId: role.roleId,
    mission: ov?.mission?.trim() || role.missionTemplate(repoLabels),
    repoIds,
    tools,
    allowedTools: role.allowedTools,
    elevatedTools,
    elevatedToolsConfirmed: ov?.elevatedToolsConfirmed ?? false,
    toolCount: tools.length,
    readOnly: role.readOnly && !tools.includes("edit"),
    optional: role.optional,
    enabled,
    provenance,
    matchedExistingAsset: matchExistingAsset(role, existingAssets),
  };
}

// Dependency graph (spec 17.6): cross-repo findings become producer -> consumer links.
export interface DependencyEdge {
  from: string; // producer repo id
  to: string; // consumer repo id
  what: string;
  findingId: string;
}

export function buildDependencyGraph(findings: Finding[]): DependencyEdge[] {
  const approved = findings.filter(
    (f) => (f.status === "accepted" || f.status === "edited") && f.statement.toLowerCase().includes("cross-repo"),
  );
  return approved.map((f) => {
    const mentioned = f.evidence
      .map((e) => e.path.split(":")[0])
      .filter((p) => !p.startsWith("src/") && !p.startsWith("app/"));
    return {
      from: mentioned[1] ?? f.repoId,
      to: mentioned[0] ?? f.repoId,
      what: f.statement.replace(/^Cross-repo:\s*/i, "").slice(0, 90),
      findingId: f.id,
    };
  });
}
