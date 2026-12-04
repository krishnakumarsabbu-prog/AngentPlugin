# Project memory

## Product intent & audience

- "Engineer Team" feature: generates/installs a team of AI coding agents (orchestrator + database, security, devops, QA, reviewer, etc.) with per-agent briefs, handoffs, and approval gates. Full spec lives in `.bolt/prompt` (orchestrator protocol, guardrails, slot-fill/critic pipeline, handoff/state schemas, quality gates, adversarial checks, release benchmark); memory does not restate it.
- Four-step wizard: repos → analyze → report → pack, with team canvas, per-agent inspector tray, dry-run preview, report markdown export.
- Current phase: a **real client-side analyzer** was built to replace canned demo data (roster derivation from real analysis, not just simulation). Real repo scanning/disk writes via extension host are still not wired.

## Brand personality & voice

- Engineering-tool tone: precise, honest about limits — guardrails labeled "hard" vs "soft"; adversarial checks labeled "simulation, not proof"; analysis UI carries a data-source banner ("Real analysis of: …" vs "Demo data").

## Visual design & UX direction

- Webview app in `webview-ui/` (React + TypeScript); sidebar nav via `webview-ui/src/navigation/registry.ts`; routes rendered in `AppLayout.tsx`.
- Theme system is CSS-variable based with 4 themes; new UI must be theme-aware (no hardcoded colors, no edits to shared stylesheet — inline feature CSS preferred).
- Conventions: features self-contained in `webview-ui/src/features/<name>/`; wiring is minimal (one nav registry entry + one route hook).
- Implemented wizard UX: weighted progress bar with phase labels; findings with accept/edit/reject, confidence badges, evidence refs, low-confidence filter, editable project rules; pack step with platform choice (Copilot, Claude Code, Cursor), blueprint canvas, inspector (brief/report/handoff.json), validation panel with gate pass/fail badges, dry-run file preview modal, report export. Planned analyzer UI: `BrowserFsAdapter` folder picker (`showDirectoryPicker` + `webkitdirectory` fallback), per-repo progress badges, Cancel (AbortController), warnings panel, stats row, export analysis JSON, demo-data toggle — feeding real `AnalysisResult` through existing mappers into the review → architect → composer → gate flow.

## Decisions, constraints & rationale

- All code in `webview-ui/src/features/engineer-team/`; only two wiring edits outside it ever made (sidebar entry, route hook); host-bridge untouched by user instruction.
- Analyzer stack (inside feature folder, pure-JS deps only): `@babel/parser`, `yaml`, `smol-toml`, `fast-xml-parser`, `jsonc-parser`, `ignore`.
- Analyzer core implemented: `src/analyzer/` with `core/` (types, PathGuard, Scanner with caps/binary/secret-file skips, Redactor, WorkerPool, monotonic throttled cancellable Progress, Evidence, Hash), `fs/` (FsAdapter + Memory/Node/Browser adapters), **all 13 extractors**, `linking/CrossRepoLinker.ts`, `inference/InferenceProvider.ts` (None + Copilot stub), `snapshot/AnalysisSnapshot.ts`, `mappers/toEngineerTeam.ts`, `ParallelRepoAnalyzer.ts`. Plus CLI `scripts/analyze.mjs`, `docs/analyzer.md`, 6 fixtures, 5 test files. **UI wiring into `EngineerTeamPage.tsx` not started; tests not yet run.**
- Existing feature modules unchanged in role: `architect.ts` (roster only from accepted findings; keyword/category role detection; always adds read-only Principal Reviewer; Orchestrator for large teams; generic Engineer fallback), pack composer (platform orchestrator + PROJECT_CONTEXT.md, 10-section agents, six handover templates, manifest), guardrail library (17 versioned hash-checked hard/soft rules), quality gate (hash check, evidence tracing, read-only enforcement, secrets scan, lint, size budgets, 4 adversarial sims). Rejected findings never contribute to roster.
- Analyzer constraints: TypeScript strict, no `any`, deterministic sorted output, stable hashed ids, no network/LLM calls, never import `vscode`, secrets path-only reporting, excerpts redacted ≤200 chars.

## Open questions & assumptions

- `tsc` inside the feature folder hangs/times out (2–10 min); the repo-root build is the source of truth (was passing pre-analyzer; needs re-verification).
- Known code issues to fix: `SharedCaches` missing `manifests` field; messy `commands` typing in `analyzeRepos`; `@babel/parser` types; `MemoryFsAdapter` root param.
- Remaining roadmap (per `.bolt/prompt`): UI wiring + verification of analyzer, real Copilot-driven generation (slot-fill/critic), `prompts/v1/` files, caching by input hash, handoff.json/state.json persistence, hard guardrails via platform controls, release benchmark on real repos.
- Phase 0 verifications open: Copilot temperature control; per-platform enforcement capabilities. Host must still provide: NodeFsAdapter wiring, Copilot adapter, file writing.
- A detailed handoff prompt for the next session (fix compile errors → run tests → wire UI → verify root build → final report) was delivered in chat; reuse it rather than regenerating.