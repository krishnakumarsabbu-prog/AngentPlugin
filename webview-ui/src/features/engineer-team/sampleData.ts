import type {
  Finding,
  RepoSummary,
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

export const PHASE_LABELS = [
  "Counting candidate files",
  "Manifests & lockfiles",
  "Frameworks & entry points",
  "API surface & data layer",
  "Tests, CI & security surface",
  "Cross-repo linking",
];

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
