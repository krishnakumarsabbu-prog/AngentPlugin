# Engineer Team Analyzer

Read-only repository analysis layer. Scans one or more repos, extracts facts
with evidence-backed findings, links repos together, and feeds the results into
the existing Engineer Team wizard (review → architect → pack).

## Architecture

```
src/analyzer/
├── fs/                      FsAdapter interface + 3 adapters
│   ├── FsAdapter.ts         Read-only interface: listDir/readText/stat
│   ├── MemoryFsAdapter      In-memory (tests, fixtures, demo)
│   ├── NodeFsAdapter        node:fs/promises, dynamic import (host + CLI)
│   └── BrowserFsAdapter     File System Access API / webkitdirectory (preview)
├── core/
│   ├── PathGuard.ts         Repo-relative path normalization; rejects .. and absolute paths
│   ├── Scanner.ts           Sandboxed traversal, ignore rules, caps, binary detection
│   ├── Redactor.ts          Secret masking on every stored excerpt
│   ├── WorkerPool.ts        Bounded concurrency + AbortSignal
│   ├── Progress.ts          Weighted monotonic progress, throttled events
│   ├── Evidence.ts          Finding builders with stable content-hashed ids
│   ├── Hash.ts              Tiny deterministic hash for ids
│   └── types.ts             AnalysisResult / RepoFacts / Finding / link models
├── extractors/              One module per concern, uniform Extractor interface
├── linking/CrossRepoLinker  HTTP matching, shared contracts/infra, dep graph
├── inference/               InferenceProvider interface + None/stub Copilot adapter
├── snapshot/                createSnapshot + diffSnapshots (added/removed/changed)
├── mappers/                 Maps into existing engineer-team Finding/RepoSummary types
├── ParallelRepoAnalyzer.ts  Entry point: analyzeRepos(input, fs, options)
└── index.ts                 Public exports
```

## Extractors

| # | Extractor | Confidence | What it emits |
|---|-----------|-----------|---------------|
| 1 | Language | high | Language share by line count |
| 2 | Manifest | high | npm, pom.xml, gradle, requirements/pyproject/Pipfile, go.mod, Cargo, csproj, composer |
| 3 | Framework | high/medium | React, Next, Vue, Angular, Svelte, Express, NestJS, Fastify, Koa, Spring Boot, Quarkus, Micronaut, FastAPI, Flask, Django, ASP.NET, Gin; MUI, AntD, Tailwind, shadcn; Redux Toolkit, Zustand, MobX, Pinia, NgRx, React Query; Prisma, TypeORM, Sequelize, Mongoose, SQLAlchemy, Pydantic |
| 4 | Command | high | Canonical build/test/lint/run/dev from package.json scripts, Maven, Gradle, Make targets, pyproject scripts, CI steps |
| 5 | EntryPoint | medium | main/bin, @SpringBootApplication, FastAPI(), app.listen, Next.js app/pages dirs, Dockerfile CMD |
| 6 | Topology | medium/low | Depth-limited module tree, folder-name layering, workspaces/Nx/Turbo/Lerna/Maven modules |
| 7 | ApiSurface | medium | Express/Fastify/Koa/NestJS routes (Babel AST), Spring and FastAPI/Flask/Django (annotation regex), OpenAPI/GraphQL/proto specs, fetch/axios/ky/superagent client calls, React Router / Next file routes |
| 8 | Data | high/medium | Prisma, TypeORM/Sequelize/Mongoose, JPA @Entity, SQLAlchemy/Django, migrations (Flyway/Liquibase/Alembic/Knex), DB engines from deps and docker-compose, messaging |
| 9 | Pattern | medium/low | Naming conventions, import aliases, error handling, validation/logging libs, test placement |
| 10 | Testing | high/medium | Jest, Vitest, Mocha, Playwright, Cypress, JUnit, TestNG, Mockito, Pytest, unittest; test-to-source ratio; coverage configs; e2e dirs |
| 11 | DevOps | high | GitHub Actions, GitLab CI, Jenkins, Azure Pipelines, Dockerfile, docker-compose, Kubernetes, Terraform, Bicep |
| 12 | Security | medium/low | Auth libs, RBAC/CORS/CSRF, env var NAMES only, risky patterns (eval, string SQL, TLS off), dependabot/renovate |
| 13 | ConventionDocs | high | README/CONTRIBUTING/ARCHITECTURE/ADRs, lint configs, existing copilot-instructions/CLAUDE.md/cursor rules (existence + headings) |

Every finding must carry evidence or it is not emitted. Confidence: **high** =
read from manifests/config; **medium** = parsed from code (AST or annotations);
**low** = heuristic (directory names, regex guesses). Low-confidence findings
are excluded by default in the UI.

## Honest limitations

- Java and Python route detection is annotation-aware regex, not a real parser;
  complex path compositions (multi-level @RequestMapping variables, Django
  include() trees) may be missed or approximated.
- lockfiles are recorded but never parsed for the full dependency tree.
- Secret files (`.env`, `*.pem`, `id_rsa`, `*.pfx`, `credentials.json`) are never
  read — only their existence is reported.
- The `ignore` package drives .gitignore matching; negation rules (`!pattern`)
  are respected only in simple cases.

## CLI on a real repo

From `engineer-team/`:

```
npx tsx scripts/analyze.mjs /path/to/repo --out analysis.json --md report.md
```

Outputs a full `AnalysisResult` JSON and a markdown report.

## Host integration (not yet wired)

- `NodeFsAdapter` is ready; the VS Code extension host can pass a
  `NodeFsAdapter(workspaceFolder)` per repo into `analyzeRepos`.
- `ExistingCopilotLlmAdapter` intentionally throws `not wired: implement in host`.
- File writing (installing the generated team pack) is not part of the analyzer;
  the analyzer is read-only by design.
