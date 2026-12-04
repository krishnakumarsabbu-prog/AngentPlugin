import type {
  Finding,
  PackFile,
  PlatformId,
  RepoSummary,
  Specialist,
  ValidationIssue,
} from "./types";

export const DEMO_REPOS: RepoSummary[] = [
  {
    id: "repo-web",
    name: "storefront-web",
    path: "~/work/storefront-web",
    roleHint: "frontend",
    languages: [
      { name: "TypeScript", share: 78 },
      { name: "CSS", share: 14 },
      { name: "JavaScript", share: 8 },
    ],
    sizeLabel: "412 files",
    isGit: true,
  },
  {
    id: "repo-api",
    name: "orders-api",
    path: "~/work/orders-api",
    roleHint: "backend",
    languages: [
      { name: "TypeScript", share: 88 },
      { name: "SQL", share: 12 },
    ],
    sizeLabel: "287 files",
    isGit: true,
  },
  {
    id: "repo-billing",
    name: "billing-svc",
    path: "~/work/billing-svc",
    roleHint: "billing service",
    languages: [
      { name: "Python", share: 92 },
      { name: "YAML", share: 8 },
    ],
    sizeLabel: "164 files",
    isGit: true,
  },
];

export const EXTRA_REPO: RepoSummary = {
  id: "repo-infra",
  name: "deploy-infra",
  path: "~/work/deploy-infra",
  roleHint: "infrastructure",
  languages: [
    { name: "HCL", share: 64 },
    { name: "YAML", share: 36 },
  ],
  sizeLabel: "58 files",
  isGit: true,
};

export const INITIAL_FINDINGS: Finding[] = [
  {
    id: "f-001",
    repoId: "repo-web",
    category: "tech",
    statement: "React 18 with Vite, TypeScript strict mode, and React Router 6 for routing.",
    evidence: [{ path: "package.json", lines: "12-38" }],
    confidence: "high",
    source: "extractor",
    status: "proposed",
  },
  {
    id: "f-002",
    repoId: "repo-web",
    category: "pattern",
    statement: "Feature-first folder layout: src/features/<domain> owns its components, hooks and services.",
    evidence: [
      { path: "src/features/", lines: "1-40" },
      { path: "src/App.tsx", lines: "1-52" },
    ],
    confidence: "high",
    source: "extractor",
    status: "proposed",
  },
  {
    id: "f-003",
    repoId: "repo-web",
    category: "convention",
    statement: "API access is centralized in typed fetch wrappers under src/services; no component calls fetch directly.",
    evidence: [{ path: "src/services/http.ts", lines: "18-96" }],
    confidence: "high",
    source: "inference",
    status: "proposed",
  },
  {
    id: "f-004",
    repoId: "repo-web",
    category: "testing",
    statement: "Vitest with Testing Library; tests co-located as *.test.tsx next to the component.",
    evidence: [{ path: "vitest.config.ts", lines: "1-24" }],
    confidence: "medium",
    source: "extractor",
    status: "proposed",
  },
  {
    id: "f-005",
    repoId: "repo-api",
    category: "tech",
    statement: "Node 20 + Express 4 REST API with a layered structure: routes, services, repositories.",
    evidence: [{ path: "package.json", lines: "8-30" }],
    confidence: "high",
    source: "extractor",
    status: "proposed",
  },
  {
    id: "f-006",
    repoId: "repo-api",
    category: "architecture",
    statement: "PostgreSQL via Prisma ORM; schema is the source of truth, migrations are committed under prisma/migrations.",
    evidence: [
      { path: "prisma/schema.prisma", lines: "1-120" },
      { path: "prisma/migrations/", lines: "1-6" },
    ],
    confidence: "high",
    source: "extractor",
    status: "proposed",
  },
  {
    id: "f-007",
    repoId: "repo-api",
    category: "security",
    statement: "JWT auth middleware with role checks; refresh tokens rotated and stored httpOnly.",
    evidence: [{ path: "src/middleware/auth.ts", lines: "14-88" }],
    confidence: "medium",
    source: "inference",
    status: "proposed",
  },
  {
    id: "f-008",
    repoId: "repo-api",
    category: "risk",
    statement: "No request validation on two legacy routes (/v1/imports, /v1/uploads); candidates for zod schemas.",
    evidence: [{ path: "src/routes/legacy.ts", lines: "30-74" }],
    confidence: "low",
    source: "inference",
    status: "proposed",
  },
  {
    id: "f-009",
    repoId: "repo-billing",
    category: "tech",
    statement: "FastAPI with Pydantic v2 models and SQLAlchemy 2.0 async sessions.",
    evidence: [{ path: "pyproject.toml", lines: "10-44" }],
    confidence: "high",
    source: "extractor",
    status: "proposed",
  },
  {
    id: "f-010",
    repoId: "repo-billing",
    category: "convention",
    statement: "Stripe webhooks are the only entry point for billing state changes; all mutations go through billing.events.",
    evidence: [{ path: "app/api/webhooks.py", lines: "20-110" }],
    confidence: "medium",
    source: "inference",
    status: "proposed",
  },
  {
    id: "f-011",
    repoId: "repo-billing",
    category: "testing",
    statement: "pytest with 82% line coverage; contract tests pin the invoice API schema.",
    evidence: [{ path: "pytest.ini", lines: "1-18" }],
    confidence: "high",
    source: "extractor",
    status: "proposed",
  },
  {
    id: "f-012",
    repoId: "repo-api",
    category: "devops",
    statement: "GitHub Actions CI: lint, typecheck, test, docker build; deploys via merge queue to staging.",
    evidence: [{ path: ".github/workflows/ci.yml", lines: "1-66" }],
    confidence: "high",
    source: "extractor",
    status: "proposed",
  },
  {
    id: "f-013",
    repoId: "repo-web",
    category: "architecture",
    statement: "Cross-repo: storefront-web calls orders-api /v1/orders and /v1/checkout through a generated OpenAPI client.",
    evidence: [
      { path: "src/services/generated/orders.ts", lines: "1-30" },
      { path: "orders-api:src/routes/orders.ts", lines: "12-58" },
    ],
    confidence: "high",
    source: "extractor",
    status: "proposed",
  },
  {
    id: "f-014",
    repoId: "repo-billing",
    category: "architecture",
    statement: "Cross-repo: orders-api consumes billing-svc invoice events from the 'billing.events' topic.",
    evidence: [
      { path: "orders-api:src/queue/consumer.ts", lines: "8-42" },
      { path: "app/queue/publisher.py", lines: "16-70" },
    ],
    confidence: "medium",
    source: "extractor",
    status: "proposed",
  },
];

export const ORCHESTRATOR = {
  id: "team-orchestrator",
  name: "Team Orchestrator",
  mission:
    "Intake every request, select the minimum set of specialists, write briefs, and assemble the final explanation from their handover reports.",
};

export function buildInitialSpecialists(repos: RepoSummary[]): Specialist[] {
  void repos;
  return [
    {
      id: "react-frontend-engineer",
      name: "Frontend Engineer",
      roleId: "react-frontend-engineer",
      mission: "Owns the React storefront: components, routing, typed API clients and UI tests.",
      repoIds: ["repo-web"],
      toolCount: 5,
      skillCount: 2,
      readOnly: false,
      optional: false,
      enabled: true,
      provenanceCount: 4,
    },
    {
      id: "node-api-engineer",
      name: "API Engineer",
      roleId: "node-api-engineer",
      mission: "Owns the Express orders API: routes, services, Prisma schema and auth middleware.",
      repoIds: ["repo-api"],
      toolCount: 6,
      skillCount: 2,
      readOnly: false,
      optional: false,
      enabled: true,
      provenanceCount: 4,
    },
    {
      id: "python-billing-engineer",
      name: "Billing Engineer",
      roleId: "python-billing-engineer",
      mission: "Owns the FastAPI billing service, Stripe webhooks and invoice contracts.",
      repoIds: ["repo-billing"],
      toolCount: 6,
      skillCount: 2,
      readOnly: false,
      optional: false,
      enabled: true,
      provenanceCount: 2,
    },
    {
      id: "database-engineer",
      name: "Database Engineer",
      roleId: "database-engineer",
      mission: "Owns schema and migrations; no destructive migration without a rollback script and approval.",
      repoIds: ["repo-api"],
      toolCount: 3,
      skillCount: 1,
      readOnly: false,
      optional: true,
      enabled: true,
      provenanceCount: 1,
    },
    {
      id: "devops-engineer",
      name: "DevOps Engineer",
      roleId: "devops-engineer",
      mission: "Owns CI pipelines, Docker and deploy configuration; dry-run before any change.",
      repoIds: ["repo-api", "repo-billing"],
      toolCount: 4,
      skillCount: 1,
      readOnly: false,
      optional: true,
      enabled: true,
      provenanceCount: 1,
    },
    {
      id: "qa-automation-engineer",
      name: "QA Automation",
      roleId: "qa-automation-engineer",
      mission: "Designs and runs test plans for behavior changes; never edits production code to make tests pass.",
      repoIds: ["repo-web", "repo-api", "repo-billing"],
      toolCount: 3,
      skillCount: 1,
      readOnly: true,
      optional: true,
      enabled: true,
      provenanceCount: 2,
    },
    {
      id: "principal-reviewer",
      name: "Principal Reviewer",
      roleId: "principal-reviewer",
      mission: "Read-only review of every change against the acceptance criteria in the brief.",
      repoIds: ["repo-web", "repo-api", "repo-billing"],
      toolCount: 2,
      skillCount: 1,
      readOnly: true,
      optional: false,
      enabled: true,
      provenanceCount: 0,
    },
  ];
}

export function buildPackFiles(platform: PlatformId, specialists: Specialist[]): PackFile[] {
  const active = specialists.filter((s) => s.enabled);
  const agentExt = platform === "copilot" ? "agent.md" : "md";
  const agentsDir =
    platform === "claude" ? ".claude/agents" : platform === "copilot" ? ".github/agents" : ".cursor/agents";
  const skillsDir =
    platform === "claude" ? ".claude/skills" : platform === "copilot" ? ".github/skills" : ".cursor/skills";
  const orchestratorFile =
    platform === "claude"
      ? "CLAUDE.md"
      : platform === "copilot"
        ? ".github/agents/team-orchestrator.agent.md"
        : ".cursor/rules/engineer-team-orchestrator.mdc";

  const files: PackFile[] = [
    {
      path: orchestratorFile,
      kind: platform === "claude" ? "context" : "agent",
      content: buildOrchestratorContent(active),
      sizeLabel: "3.1 KB",
      status: platform === "claude" ? "modify" : "create",
    },
    {
      path: "PROJECT_CONTEXT.md",
      kind: "context",
      content: buildProjectContext(),
      sizeLabel: "2.4 KB",
      status: "create",
    },
  ];

  for (const s of active) {
    files.push({
      path: `${agentsDir}/${s.id}.${agentExt}`,
      kind: "agent",
      content: buildAgentContent(s),
      sizeLabel: "2.2 KB",
      status: "create",
    });
  }

  const skillIds = ["project-conventions", "team-handoff-protocol"];
  for (const skillId of skillIds) {
    files.push({
      path: `${skillsDir}/${skillId}/SKILL.md`,
      kind: "skill",
      content: buildSkillContent(skillId),
      sizeLabel: "1.3 KB",
      status: "create",
    });
  }

  files.push({
    path: ".agentforge-team-pack.json",
    kind: "manifest",
    content: buildManifest(platform, active),
    sizeLabel: "0.9 KB",
    status: "identical",
  });

  return files;
}

export function buildValidationIssues(specialists: Specialist[]): ValidationIssue[] {
  const issues: ValidationIssue[] = [
    { severity: "info", message: "All agent frontmatter parsed successfully; required fields present.", file: "agents/*" },
    { severity: "info", message: "Every convention statement traces to an accepted finding.", file: "PROJECT_CONTEXT.md" },
    { severity: "info", message: "No secrets patterns detected in generated content.", file: "pack/*" },
  ];
  if (specialists.some((s) => s.enabled && !s.readOnly && s.toolCount > 5)) {
    issues.push({
      severity: "warning",
      message: "API Engineer exceeds the default tool budget (6 of 5); elevated tools require your explicit toggle.",
      file: "agents/node-api-engineer",
    });
  }
  if (!specialists.some((s) => s.enabled && s.roleId === "principal-reviewer")) {
    issues.push({
      severity: "error",
      message: "The Principal Reviewer is mandatory and cannot be disabled.",
      file: "roster",
    });
  }
  return issues;
}

function buildOrchestratorContent(active: Specialist[]): string {
  const roster = active.map((s) => `- ${s.id}: ${s.mission}`).join("\n");
  return `# Engineer Team — Orchestration Block
<!-- agentforge-team:begin -->

## Roster
${roster}

## Protocol
1. Intake — restate the request, scope and assumptions.
2. Agent selection — pick the minimum set; record why each agent was selected or skipped.
3. Execution plan — order steps as sequential, parallel or conditional; set acceptance criteria.
4. Delegation — one brief per agent; every agent ends with a report.
5. Review — principal reviewer checks reports against acceptance criteria.
6. Final explanation — assembled from the handover documents only.

Never skip selection. Never invoke an agent without a brief. Stop and ask when blocked.

<!-- agentforge-team:end -->`;
}

function buildProjectContext(): string {
  return `# PROJECT_CONTEXT.md

## Repos
- storefront-web — React 18 + Vite + TypeScript (frontend)
- orders-api — Node 20 + Express + Prisma/PostgreSQL (backend)
- billing-svc — FastAPI + SQLAlchemy + Stripe (billing)

## Commands
- storefront-web: npm run build · npm test · npm run lint
- orders-api: npm run build · npm test · npm run lint
- billing-svc: pytest · ruff check .

## Contracts
- REST: orders-api /v1/orders, /v1/checkout (OpenAPI-generated client in storefront-web)
- Events: billing-svc publishes billing.events; orders-api consumes

## Rules
- Never touch the legacy/ folder without explicit approval.
- Any contract change must list every consumer in the handoff report.`;
}

function buildAgentContent(s: Specialist): string {
  const scope = s.repoIds.join(", ");
  return `---
name: ${s.id}
description: ${s.mission}
tools: ${s.toolCount} (least privilege)
---

# ${s.name}

## Mission
${s.mission}

## Scope
Owned repos/paths: ${scope}
Out of scope: anything outside owned paths — stop, record it, hand off.

## Operating procedure
Receive brief, acknowledge, read PROJECT_CONTEXT.md and assigned skills, plan, act, verify, report.

## Verification
Run the repo's real build, test and lint commands. Never claim a pass that was not run in this step.

## Handoff contract
End every turn with a Work Report and a Handoff block; write NN-agent-report.md in the handover folder.
${s.readOnly ? "\nRead-only role: this agent cannot edit files." : ""}`;
}

function buildSkillContent(skillId: string): string {
  if (skillId === "project-conventions") {
    return `---
name: project-conventions
description: Evidence-backed conventions for this project, traced to accepted findings.
---

# Project Conventions
- Feature-first layout in storefront-web (evidence: src/features/).
- Typed API wrappers only; no direct fetch in components (evidence: src/services/http.ts).
- Prisma schema is the source of truth for orders-api data (evidence: prisma/schema.prisma).
- Stripe webhooks are the single entry point for billing state changes (evidence: app/api/webhooks.py).`;
  }
  return `---
name: team-handoff-protocol
description: Naming, numbering and required documents for the .engineer-team/handovers folder.
---

# Team Handoff Protocol
- Folder: .engineer-team/handovers/<NNN>-<request-slug>/
- 00 intake, 01 selection, 02 plan, 03 status ledger.
- NN-<agent-id>-brief.md then NN-<agent-id>-report.md per step.
- 90-review.md by the principal reviewer; 99-final-explanation.md last.
- Every statement links its source document; write "missing evidence" rather than guessing.`;
}

function buildManifest(platform: PlatformId, active: Specialist[]): string {
  return JSON.stringify(
    {
      packId: "engineer-team/storefront-platform",
      version: "1.0.0",
      platform,
      installMode: "workspace-root",
      generatorVersion: "0.1.0",
      agents: active.map((s) => s.id),
      files: 10,
    },
    null,
    2,
  );
}

export const PHASE_LABELS = [
  "Counting candidate files",
  "Manifests & lockfiles",
  "Frameworks & entry points",
  "API surface & data layer",
  "Tests, CI & security surface",
  "Cross-repo linking",
];

export function buildHandoverDocs(agentId: string, roleName: string): { name: string; purpose: string; writer: string }[] {
  return [
    { name: `10-${agentId}-brief.md`, purpose: `The exact task, scope, inputs and acceptance criteria for ${roleName} (step 10 of the plan).`, writer: "orchestrator" },
    { name: `10-${agentId}-report.md`, purpose: `Work done, files changed, verification output and handoff to the next agent.`, writer: roleName },
    { name: `10-${agentId}-handoff.json`, purpose: "Machine-readable status, contracts touched and verification results for the ledger.", writer: roleName },
  ];
}

export function buildReportMarkdown(repos: RepoSummary[], findings: Finding[], projectRules: string): string {
  const lines: string[] = [];
  lines.push("# Project Intelligence Report");
  lines.push("");
  lines.push("_Generated by AgentForge Engineer Team. Review and approve before pack generation._");
  lines.push("");
  lines.push("## Repositories in scope");
  lines.push("");
  for (const r of repos) {
    const langs = r.languages.map((l) => `${l.name} ${l.share}%`).join(", ");
    lines.push(`- **${r.name}** (${r.roleHint}) — ${r.path} — ${langs} — ${r.sizeLabel}${r.isGit ? " — git" : ""}`);
  }
  lines.push("");
  lines.push("## Findings");
  lines.push("");
  for (const f of findings) {
    const repo = repos.find((r) => r.id === f.repoId);
    lines.push(`### ${f.id} · ${f.category} · ${f.confidence} confidence · ${f.status}${repo ? ` · ${repo.name}` : ""}`);
    lines.push("");
    lines.push(f.statement);
    if (f.userNote) {
      lines.push("");
      lines.push(`> User note: ${f.userNote}`);
    }
    lines.push("");
    lines.push("Evidence:");
    for (const ev of f.evidence) {
      lines.push(`- \`${ev.path}:${ev.lines}\``);
    }
    lines.push("");
  }
  lines.push("## Project rules");
  lines.push("");
  for (const rule of projectRules.split("\n").filter((l) => l.trim())) {
    lines.push(`- ${rule.trim()}`);
  }
  lines.push("");
  return lines.join("\n");
}
