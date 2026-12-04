# Project Intelligence Report & Architecture Diagrams

## 1. Report Generation (`src/report/ReportGenerator.ts`)

`PROJECT_INTELLIGENCE_REPORT.md` is generated deterministically from `AnalysisResult` and `Finding[]` with zero invented facts and all excerpts passed through `Redactor`:

1. Executive summary
2. Repositories at a glance (table)
3. Technology stack
4. Architecture overview
5. Module and layer breakdown
6. API surface (endpoints table with method, path, framework, source)
7. Data model (stores & parsed entities)
8. Cross-repo map and dependencies
9. Patterns and conventions
10. Testing
11. DevOps and CI/CD
12. Security surface (env var names and paths only; never secret values)
13. Commands (`build`, `test`, `lint`, `run`, `dev` with evidence)
14. Risks and open notes
15. Appendix: evidence index

Every statement cites its file path (and line range when known, never `:n/a`) and confidence level. An optional `enhanceNarrative(reportMarkdown, provider)` hook is exposed for host-wired Copilot narrative polishing; in deterministic mode (`NoneProvider`) it returns the template report unchanged.

## 2. Architecture Diagrams (`src/report/ArchitectureDiagramGenerator.ts`)

Generates `ARCHITECTURE.md` and structured diagrams for up to six Mermaid views:
- System Context & Containers
- Module & Layer Breakdown
- Request Flow (clients -> endpoints -> data stores)
- Data Model ER Diagram (`erDiagram`)
- Service & Cross-Repo Dependency Graph
- CI/CD Pipeline Flow

Each diagram escapes labels (`escapeMermaidLabel`), caps nodes at `40` (`MAX_MERMAID_NODES`) with `+N more` summaries, and omits empty diagrams with an explicit note.

## 3. Auto Mode vs. Advanced Review

- **Auto mode (default)**: High- and medium-confidence findings are automatically included (`accepted`); low-confidence findings are excluded (`proposed`) and hidden. Users proceed directly from Analysis Results to Team Generation without per-finding clicks.
- **Needs a quick look banner**: Shown only when a scan `error` occurred, contradictory findings exist, or zero findings remain for detected stacks.
- **Refine findings (advanced)**: A right slide-over drawer lets power users search, filter, bulk-toggle, edit notes, or adjust Project rules.

## 4. Honest Limits of Heuristic Detection

- Java and Python route parsing uses annotation/decorator regex rather than full AST evaluation; dynamically constructed prefixes may be approximated.
- Client calls using computed runtime paths without a static base-URL hint may remain grouped under the `Notes` tab as `info`.
- Platform capability banners default to `unverified` (`src/adapters/capabilities.meta.ts`) until a maintainer explicitly records verification metadata.
