// TeamPackArchitect (spec 6, Stage 3): derives the team roster from approved findings only.
// A role is proposed when its detection rules match accepted/edited findings; rejected findings never contribute.

import type { Finding, RepoSummary } from "./types";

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
  toolCount: number;
  readOnly: boolean;
  optional: boolean;
  enabled: boolean;
  provenance: string[]; // finding ids that justify this role
}

export interface DerivedTeam {
  orchestrator: { id: string; name: string; mission: string; enabled: boolean } | null;
  specialists: DerivedSpecialist[];
  detectedStacks: string[];
  skippedRoles: { roleId: string; reason: string }[];
}

export const ROLE_CATALOG: RoleDefinition[] = [
  {
    roleId: "react-frontend-engineer",
    name: "Frontend Engineer",
    detection: {
      keywords: ["react", "vue", "svelte", "vite", "component", "frontend", "router", "ui"],
      categories: ["tech", "pattern"],
      minMatches: 1,
    },
    missionTemplate: (repos) =>
      `Own the frontend surface in ${repos[0]}: components, routing, typed API clients and UI tests. Follow the accepted conventions exactly; invent nothing the findings do not show.`,
    tools: ["read", "edit", "run-tests", "linter"],
    readOnly: false,
    optional: false,
    repoScope: "matched",
  },
  {
    roleId: "node-api-engineer",
    name: "API Engineer",
    detection: {
      keywords: ["express", "fastify", "nestjs", "rest", "api", "route", "node"],
      categories: ["tech", "architecture", "security"],
      minMatches: 1,
    },
    missionTemplate: (repos) =>
      `Own the API layer in ${repos[0]}: routes, services, auth middleware and request validation. Any contract change must be listed under contracts touched and handed to every consumer.`,
    tools: ["read", "edit", "run-tests", "linter", "shell-npm"],
    readOnly: false,
    optional: false,
    repoScope: "matched",
  },
  {
    roleId: "python-api-engineer",
    name: "Python Engineer",
    detection: {
      keywords: ["fastapi", "django", "flask", "pydantic", "sqlalchemy", "pytest", "python"],
      categories: ["tech", "pattern"],
      minMatches: 1,
    },
    missionTemplate: (repos) =>
      `Own the Python service in ${repos[0]}: API modules, data models and tests. Verify with the repo's real pytest command; never claim a pass that was not run.`,
    tools: ["read", "edit", "run-tests", "linter"],
    readOnly: false,
    optional: false,
    repoScope: "matched",
  },
  {
    roleId: "database-engineer",
    name: "Database Engineer",
    detection: {
      keywords: ["prisma", "migration", "schema", "postgres", "mysql", "orm", "sql"],
      categories: ["architecture", "tech"],
      minMatches: 1,
    },
    missionTemplate: (repos) =>
      `Own schema and migrations in ${repos[0]}. No destructive migration without a rollback script and recorded user approval.`,
    tools: ["read", "edit", "run-tests"],
    readOnly: false,
    optional: true,
    repoScope: "matched",
  },
  {
    roleId: "devops-engineer",
    name: "DevOps Engineer",
    detection: {
      keywords: ["ci", "github actions", "docker", "kubernetes", "helm", "terraform", "deploy", "pipeline", "iac"],
      categories: ["devops"],
      minMatches: 1,
    },
    missionTemplate: (repos) =>
      `Own CI pipelines and deployment config in ${repos.join(", ")}. No pipeline or infra change without dry-run output attached to the report.`,
    tools: ["read", "edit", "run-tests"],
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
    readOnly: true,
    optional: true,
    repoScope: "matched",
  },
  {
    roleId: "qa-automation-engineer",
    name: "QA Automation",
    detection: {
      keywords: ["test", "vitest", "jest", "pytest", "coverage", "contract test"],
      categories: ["testing"],
      minMatches: 1,
    },
    missionTemplate: () =>
      "Design and run test plans for behavior changes across the team's repos. Never edit production code to make tests pass.",
    tools: ["read", "run-tests"],
    readOnly: true,
    optional: true,
    repoScope: "all",
  },
  {
    roleId: "principal-reviewer",
    name: "Principal Reviewer",
    detection: { keywords: [], categories: [], minMatches: 0 }, // always proposed, read-only
    missionTemplate: () =>
      "Read-only review of every change against the acceptance criteria in the brief. Cannot fix findings directly; reports pass or fail with evidence.",
    tools: ["read"],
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
    readOnly: false,
    optional: false,
    repoScope: "all",
  },
];

const ORCHESTRATOR_THRESHOLD = 2; // specialists needed before an orchestrator is added

function repoName(repos: RepoSummary[], id: string): string {
  return repos.find((r) => r.id === id)?.name ?? id;
}

export function architectTeam(
  findings: Finding[],
  repos: RepoSummary[],
  projectRules: string,
): DerivedTeam {
  // Rejected and unaccepted-low-confidence findings never reach the architect.
  const usable = findings.filter(
    (f) => (f.status === "accepted" || f.status === "edited") && !(f.confidence === "low" && f.status !== "edited"),
  );

  const matched = new Map<string, DerivedSpecialist>();
  const skipped: { roleId: string; reason: string }[] = [];

  for (const role of ROLE_CATALOG) {
    if (role.roleId === "generic-engineer") continue; // handled as fallback below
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
    const repoLabels = repoIds.map((id) => repoName(repos, id));
    const id = role.roleId;
    matched.set(id, {
      id,
      name: role.name,
      roleId: role.roleId,
      mission: role.missionTemplate(repoLabels),
      repoIds,
      tools: role.tools,
      toolCount: role.tools.length,
      readOnly: role.readOnly,
      optional: role.optional,
      enabled: true,
      provenance: hits.map((f) => f.id),
    });
  }

  if (matched.size === 0) {
    // Fallback: generic engineer over all repos.
    const fallback = ROLE_CATALOG.find((r) => r.roleId === "generic-engineer")!;
    const repoIds = repos.map((r) => r.id);
    matched.set(fallback.roleId, {
      id: fallback.roleId,
      name: fallback.name,
      roleId: fallback.roleId,
      mission: fallback.missionTemplate(repoIds.map((id) => repoName(repos, id))),
      repoIds,
      tools: fallback.tools,
      toolCount: fallback.tools.length,
      readOnly: fallback.readOnly,
      optional: false,
      enabled: true,
      provenance: usable.slice(0, 5).map((f) => f.id),
    });
  }

  const specialists = [...matched.values()];
  const useOrchestrator = specialists.length >= ORCHESTRATOR_THRESHOLD;

  const detectedStacks = [
    ...new Set(
      usable
        .filter((f) => f.category === "tech")
        .map((f) => f.statement.split(/[,.;(:]/)[0].trim())
        .slice(0, 4),
    ),
  ];

  void projectRules; // rules flow into generated files via the composer, not the roster

  return {
    orchestrator: useOrchestrator
      ? {
          id: "team-orchestrator",
          name: "Team Orchestrator",
          mission:
            "Intake every request, select the minimum set of specialists using the roster and dependency graph, write briefs, and assemble the final explanation from handover reports only.",
          enabled: true,
        }
      : null,
    specialists,
    detectedStacks,
    skippedRoles: skipped,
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
