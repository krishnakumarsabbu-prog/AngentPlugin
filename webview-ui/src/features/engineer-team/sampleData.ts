import type {
  Finding,
  RepoSummary,
} from "./types";
import type { DerivedTeam } from "./architect";
import type { AnalysisResult } from "./src/analyzer/core/types";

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

// In Auto mode (B1), high- and medium-confidence findings are included automatically;
// low-confidence findings stay "proposed" (excluded by default).
export const INITIAL_FINDINGS: Finding[] = [
  {
    id: "f-001",
    repoId: "repo-web",
    category: "tech",
    statement: "React 18 with Vite, TypeScript strict mode, and React Router 6 for routing.",
    evidence: [{ path: "package.json", lines: "12-38" }],
    confidence: "high",
    source: "extractor",
    status: "accepted",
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
    status: "accepted",
  },
  {
    id: "f-003",
    repoId: "repo-web",
    category: "convention",
    statement: "API access is centralized in typed fetch wrappers under src/services; no component calls fetch directly.",
    evidence: [{ path: "src/services/http.ts", lines: "18-96" }],
    confidence: "high",
    source: "inference",
    status: "accepted",
  },
  {
    id: "f-004",
    repoId: "repo-web",
    category: "testing",
    statement: "Vitest with Testing Library; tests co-located as *.test.tsx next to the component.",
    evidence: [{ path: "vitest.config.ts", lines: "1-24" }],
    confidence: "medium",
    source: "extractor",
    status: "accepted",
  },
  {
    id: "f-005",
    repoId: "repo-api",
    category: "tech",
    statement: "Node 20 + Express 4 REST API with a layered structure: routes, services, repositories.",
    evidence: [{ path: "package.json", lines: "8-30" }],
    confidence: "high",
    source: "extractor",
    status: "accepted",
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
    status: "accepted",
  },
  {
    id: "f-007",
    repoId: "repo-api",
    category: "security",
    statement: "JWT auth middleware with role checks; refresh tokens rotated and stored httpOnly.",
    evidence: [{ path: "src/middleware/auth.ts", lines: "14-88" }],
    confidence: "medium",
    source: "inference",
    status: "accepted",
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
    status: "accepted",
  },
  {
    id: "f-010",
    repoId: "repo-billing",
    category: "convention",
    statement: "Stripe webhooks are the only entry point for billing state changes; all mutations go through billing.events.",
    evidence: [{ path: "app/api/webhooks.py", lines: "20-110" }],
    confidence: "medium",
    source: "inference",
    status: "accepted",
  },
  {
    id: "f-011",
    repoId: "repo-billing",
    category: "testing",
    statement: "pytest with 82% line coverage; contract tests pin the invoice API schema.",
    evidence: [{ path: "pytest.ini", lines: "1-18" }],
    confidence: "high",
    source: "extractor",
    status: "accepted",
  },
  {
    id: "f-012",
    repoId: "repo-api",
    category: "devops",
    statement: "GitHub Actions CI: lint, typecheck, test, docker build; deploys via merge queue to staging.",
    evidence: [{ path: ".github/workflows/ci.yml", lines: "1-66" }],
    confidence: "high",
    source: "extractor",
    status: "accepted",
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
    status: "accepted",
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
    status: "accepted",
  },
];

export const DEMO_ANALYSIS_RESULT: AnalysisResult = {
  analyzerVersion: "1.0.0",
  startedAt: "2026-12-04T10:00:00.000Z",
  finishedAt: "2026-12-04T10:00:02.400Z",
  repos: [
    {
      repoId: "repo-web",
      label: "storefront-web",
      rootPath: "~/work/storefront-web",
      isGit: true,
      languages: [
        { name: "TypeScript", files: 290, lines: 18400, share: 78 },
        { name: "CSS", files: 72, lines: 3300, share: 14 },
        { name: "JavaScript", files: 50, lines: 1900, share: 8 },
      ],
      manifests: [{ kind: "npm", path: "package.json", name: "storefront-web", dependencies: [{ name: "react", version: "^18.2.0", dev: false }, { name: "react-router-dom", version: "^6.20.0", dev: false }], scripts: { build: "vite build", test: "vitest run", lint: "eslint src" }, rawEvidencePath: "package.json" }],
      frameworks: [{ name: "React", version: "^18.2.0", kind: "framework", confidence: "high", evidencePath: "package.json" }, { name: "Vite", kind: "tooling", confidence: "high", evidencePath: "vite.config.ts" }],
      entryPoints: [{ kind: "main", path: "src/main.tsx", detail: "React root mount", confidence: "high" }],
      moduleTree: [{ name: ".", path: "", children: [{ name: "features", path: "src/features", children: [] }, { name: "services", path: "src/services", children: [] }] }],
      layering: ["features", "hooks", "services", "components"],
      monorepoPackages: [],
      serverRoutes: [],
      clientCalls: [
        { method: "GET", pathTemplate: "/orders", rawPath: "/v1/orders", sourcePath: "src/services/generated/orders.ts", lines: "10-18", library: "fetch" },
        { method: "POST", pathTemplate: "/checkout", rawPath: "/v1/checkout", sourcePath: "src/services/generated/orders.ts", lines: "20-29", library: "fetch" },
      ],
      apiSpecs: [],
      frontendRoutes: [{ pathTemplate: "/orders", rawPath: "/orders", framework: "router", sourcePath: "src/App.tsx", lines: "14-20", kind: "frontend" }],
      dataStores: [],
      entities: [],
      tests: { frameworks: ["Vitest"], testFiles: 42, sourceFiles: 180, ratio: 0.23, e2eDirs: [] },
      ci: [],
      containers: [],
      envVarNames: ["VITE_API_URL"],
      conventionDocs: [{ path: "README.md", headings: ["Storefront Web"] }],
      secretFileNames: [],
      namingConventions: { kebab: 4, camel: 30, pascal: 22, sampleSize: 56 },
      importAliases: [{ alias: "@/*", target: "./src/*" }],
      externalServices: [],
      sizeLabel: "412 files",
    },
    {
      repoId: "repo-api",
      label: "orders-api",
      rootPath: "~/work/orders-api",
      isGit: true,
      languages: [
        { name: "TypeScript", files: 250, lines: 16200, share: 88 },
        { name: "SQL", files: 37, lines: 2200, share: 12 },
      ],
      manifests: [{ kind: "npm", path: "package.json", name: "orders-api", dependencies: [{ name: "express", version: "^4.18.0", dev: false }, { name: "prisma", version: "^5.0.0", dev: true }], scripts: { build: "tsc", test: "jest", lint: "eslint src" }, rawEvidencePath: "package.json" }],
      frameworks: [{ name: "Express", version: "^4.18.0", kind: "server", confidence: "high", evidencePath: "package.json" }, { name: "Prisma", kind: "orm", confidence: "high", evidencePath: "prisma/schema.prisma" }],
      entryPoints: [{ kind: "http", path: "src/main.ts", detail: "HTTP .listen(3000)", confidence: "medium" }],
      moduleTree: [{ name: ".", path: "", children: [{ name: "routes", path: "src/routes", children: [] }, { name: "services", path: "src/services", children: [] }, { name: "repositories", path: "src/repositories", children: [] }] }],
      layering: ["routes", "services", "repositories", "middleware"],
      monorepoPackages: [],
      serverRoutes: [
        { method: "GET", pathTemplate: "/v1/orders", rawPath: "/v1/orders", framework: "express-style", sourcePath: "src/routes/orders.ts", lines: "12-26", kind: "server" },
        { method: "POST", pathTemplate: "/v1/checkout", rawPath: "/v1/checkout", framework: "express-style", sourcePath: "src/routes/orders.ts", lines: "28-44", kind: "server" },
      ],
      clientCalls: [],
      apiSpecs: [],
      frontendRoutes: [],
      dataStores: [{ kind: "database", name: "PostgreSQL", confidence: "high", evidencePath: "prisma/schema.prisma" }],
      entities: [
        { name: "Order", sourcePath: "prisma/schema.prisma", lines: "10-28", fields: ["id", "customerId", "totalCents", "status"], confidence: "high" },
        { name: "OrderItem", sourcePath: "prisma/schema.prisma", lines: "30-42", fields: ["id", "orderId", "sku", "qty"], confidence: "high" },
      ],
      tests: { frameworks: ["Jest"], testFiles: 35, sourceFiles: 140, ratio: 0.25, e2eDirs: [] },
      ci: [{ platform: "github-actions", path: ".github/workflows/ci.yml", triggers: ["push", "pull_request"], jobs: ["lint", "test", "build"], runSteps: ["npm test", "npm run build"] }],
      containers: [{ kind: "dockerfile", path: "Dockerfile", detail: "node:20-alpine", confidence: "high" }],
      envVarNames: ["DATABASE_URL", "JWT_SECRET"],
      conventionDocs: [],
      secretFileNames: [],
      namingConventions: { kebab: 12, camel: 28, pascal: 4, sampleSize: 44 },
      importAliases: [],
      externalServices: [],
      sizeLabel: "287 files",
    },
    {
      repoId: "repo-billing",
      label: "billing-svc",
      rootPath: "~/work/billing-svc",
      isGit: true,
      languages: [
        { name: "Python", files: 150, lines: 9400, share: 92 },
        { name: "YAML", files: 14, lines: 800, share: 8 },
      ],
      manifests: [{ kind: "poetry", path: "pyproject.toml", name: "billing-svc", dependencies: [{ name: "fastapi", dev: false }, { name: "sqlalchemy", dev: false }, { name: "stripe", dev: false }], rawEvidencePath: "pyproject.toml" }],
      frameworks: [{ name: "FastAPI", kind: "server", confidence: "high", evidencePath: "pyproject.toml" }, { name: "SQLAlchemy", kind: "orm", confidence: "high", evidencePath: "pyproject.toml" }],
      entryPoints: [{ kind: "http", path: "app/main.py", detail: "FastAPI()", confidence: "medium" }],
      moduleTree: [{ name: ".", path: "", children: [{ name: "api", path: "app/api", children: [] }, { name: "queue", path: "app/queue", children: [] }] }],
      layering: ["api", "models", "queue"],
      monorepoPackages: [],
      serverRoutes: [{ method: "POST", pathTemplate: "/webhooks/stripe", rawPath: "/webhooks/stripe", framework: "fastapi-flask", sourcePath: "app/api/webhooks.py", lines: "20-45", kind: "server" }],
      clientCalls: [],
      apiSpecs: [],
      frontendRoutes: [],
      dataStores: [{ kind: "database", name: "PostgreSQL", confidence: "high", evidencePath: "pyproject.toml" }],
      entities: [{ name: "Invoice", sourcePath: "app/models/invoice.py", lines: "8-26", fields: ["id", "orderId", "amountCents", "paid"], confidence: "high" }],
      tests: { frameworks: ["Pytest"], testFiles: 22, sourceFiles: 80, ratio: 0.28, e2eDirs: [] },
      ci: [],
      containers: [],
      envVarNames: ["STRIPE_WEBHOOK_SECRET", "DATABASE_URL"],
      conventionDocs: [],
      secretFileNames: [],
      namingConventions: { kebab: 0, camel: 2, pascal: 0, sampleSize: 22 },
      importAliases: [],
      externalServices: [{ name: "Stripe", kind: "payments", evidencePath: "pyproject.toml" }],
      sizeLabel: "164 files",
    },
  ],
  findings: INITIAL_FINDINGS.map((f) => ({
    id: f.id,
    repoId: f.repoId,
    category: f.category,
    statement: f.statement,
    evidence: f.evidence.map((e) => ({ repoId: f.repoId, path: e.path, lines: e.lines, extractorId: f.source })),
    confidence: f.confidence,
    source: f.source,
    status: "proposed" as const,
  })),
  crossRepoLinks: [
    {
      id: "l-web-api",
      fromRepoId: "repo-web",
      toRepoId: "repo-api",
      kind: "http",
      detail: "storefront-web calls orders-api GET /v1/orders and POST /v1/checkout",
      evidence: [{ repoId: "repo-web", path: "src/services/generated/orders.ts", lines: "10-29", extractorId: "api" }],
      confidence: "high",
    },
    {
      id: "l-api-billing",
      fromRepoId: "repo-api",
      toRepoId: "repo-billing",
      kind: "event",
      detail: "orders-api consumes billing.events from billing-svc",
      evidence: [{ repoId: "repo-billing", path: "app/queue/publisher.py", lines: "16-70", extractorId: "api" }],
      confidence: "medium",
    },
    {
      id: "l-billing-stripe",
      fromRepoId: "repo-billing",
      toRepoId: "external:stripe",
      kind: "external",
      detail: "billing-svc integrates external payments service Stripe",
      evidence: [{ repoId: "repo-billing", path: "pyproject.toml", extractorId: "api" }],
      confidence: "high",
    },
  ],
  dependencyGraph: {
    nodes: [
      { repoId: "repo-web", role: "~/work/storefront-web" },
      { repoId: "repo-api", role: "~/work/orders-api" },
      { repoId: "repo-billing", role: "~/work/billing-svc" },
    ],
    edges: [
      { from: "repo-web", to: "repo-api", kind: "http", evidence: [], confidence: "high" },
      { from: "repo-api", to: "repo-billing", kind: "event", evidence: [], confidence: "medium" },
      { from: "repo-billing", to: "external:stripe", kind: "external", evidence: [], confidence: "high" },
    ],
  },
  commands: {
    "repo-web": {
      build: { kind: "build", command: "vite build", evidence: [{ repoId: "repo-web", path: "package.json", extractorId: "command" }] },
      test: { kind: "test", command: "vitest run", evidence: [{ repoId: "repo-web", path: "package.json", extractorId: "command" }] },
      lint: { kind: "lint", command: "eslint src", evidence: [{ repoId: "repo-web", path: "package.json", extractorId: "command" }] },
      sources: [],
    },
    "repo-api": {
      build: { kind: "build", command: "tsc", evidence: [{ repoId: "repo-api", path: "package.json", extractorId: "command" }] },
      test: { kind: "test", command: "jest", evidence: [{ repoId: "repo-api", path: "package.json", extractorId: "command" }] },
      sources: [],
    },
  },
  warnings: [
    {
      severity: "info",
      code: "uncalled-server-routes",
      message: "API coverage: 1 server route has no detected client consumer in the selected repos",
      details: ["app/api/webhooks.py: POST /webhooks/stripe"],
      hint: "Expected for public/webhook/admin APIs.",
    },
  ],
  stats: { filesScanned: 863, filesSkipped: 14, bytesRead: 240000, durationMs: 1240 },
};

export const PHASE_LABELS = [
  "Counting candidate files",
  "Manifests & lockfiles",
  "Frameworks & entry points",
  "API surface & data layer",
  "Tests, CI & security surface",
  "Cross-repo linking",
];

export function buildReportMarkdown(
  repos: RepoSummary[],
  findings: Finding[],
  projectRules: string,
  team?: DerivedTeam,
): string {
  const lines: string[] = [];
  const active = findings.filter((f) => f.status !== "rejected");
  const crossRepo = active.filter((f) => f.statement.toLowerCase().includes("cross-repo"));
  const byCat = (cats: Finding["category"][]) => active.filter((f) => cats.includes(f.category));

  lines.push("# Project Intelligence Report");
  lines.push("");
  lines.push("_Generated by AgentForge Engineer Team. Review and approve before pack generation._");
  lines.push("");

  // 1. Executive Summary & Cross-Repo Map
  lines.push("## 1. Executive Summary & Cross-Repo Map");
  lines.push("");
  lines.push(`- Repositories in scope: ${repos.length} (${repos.map((r) => `${r.name} [${r.roleHint}]`).join(", ")})`);
  lines.push(`- Active findings: ${active.length} (${active.filter((f) => f.status === "accepted" || f.status === "edited").length} accepted/edited)`);
  if (crossRepo.length > 0) {
    lines.push("- Cross-repo links:");
    for (const f of crossRepo) lines.push(`  - ${f.userNote || f.statement}`);
  } else {
    lines.push("- Cross-repo links: (none recorded)");
  }
  lines.push("");

  // 2. Technology Matrix
  lines.push("## 2. Technology Matrix");
  lines.push("");
  lines.push("| Repository | Role Hint | Path | Languages | Size | Git |");
  lines.push("| ---------- | --------- | ---- | --------- | ---- | --- |");
  for (const r of repos) {
    const langs = r.languages.map((l) => `${l.name} ${l.share}%`).join(", ");
    lines.push(`| ${r.name} | ${r.roleHint} | \`${r.path}\` | ${langs || "-"} | ${r.sizeLabel} | ${r.isGit ? "yes" : "no"} |`);
  }
  lines.push("");

  const renderSection = (title: string, items: Finding[]) => {
    lines.push(`## ${title}`);
    lines.push("");
    if (items.length === 0) {
      lines.push("_No findings in this section._");
      lines.push("");
      return;
    }
    for (const f of items) {
      const repo = repos.find((r) => r.id === f.repoId);
      lines.push(`### ${f.id} · ${f.category} · ${f.confidence} confidence · ${f.status}${repo ? ` · ${repo.name}` : ""}`);
      lines.push("");
      lines.push(f.userNote || f.statement);
      lines.push("");
      lines.push("Evidence:");
      for (const ev of f.evidence) lines.push(`- \`${ev.path}:${ev.lines}\``);
      lines.push("");
    }
  };

  // 3. Architecture & Modules
  renderSection("3. Architecture & Modules", byCat(["tech", "architecture"]));
  // 4. Patterns & Conventions
  renderSection("4. Patterns & Conventions", byCat(["pattern", "convention"]));
  // 5. Security, Testing & DevOps
  renderSection("5. Security, Testing & DevOps", byCat(["security", "testing", "devops"]));
  // 6. Risks
  renderSection("6. Risks", byCat(["risk"]));

  // 7. Proposed Team Blueprint & Project Rules
  lines.push("## 7. Proposed Team Blueprint & Project Rules");
  lines.push("");
  if (team) {
    if (team.orchestrator) {
      lines.push(`- **Orchestrator:** ${team.orchestrator.name} (\`${team.orchestrator.id}\`)`);
    } else {
      lines.push("- **Orchestrator:** omitted (below roster threshold)");
    }
    for (const s of team.specialists.filter((x) => x.enabled)) {
      lines.push(`- **${s.name}** (\`${s.id}\`) — repos: ${s.repoIds.join(", ")}; tools: ${s.tools.join(", ")}${s.readOnly ? " [read-only]" : ""}`);
    }
    lines.push("");
  }
  lines.push("### Project rules");
  lines.push("");
  for (const rule of projectRules.split("\n").filter((l) => l.trim())) {
    lines.push(`- ${rule.trim()}`);
  }
  lines.push("");
  return lines.join("\n");
}
