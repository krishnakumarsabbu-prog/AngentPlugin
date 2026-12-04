# Project memory

## Product intent & audience

- "Engineer Team" feature: generates/installs a team of AI coding agents (database, security, devops, QA, reviewer, etc.) with an orchestrator, per-agent briefs, handoffs, and approval gates for multi-repo projects. Large spec lives in `.bolt/prompt` (orchestrator protocol, guardrails, slot-fill/critic pipeline, handoff/state schemas, quality gates, adversarial checks, release benchmark); memory does not restate it.
- Four-step wizard: repos → analyze → report → pack, with team canvas, per-agent inspector tray, dry-run preview, report markdown export.
- Build now includes a **real client-side pipeline** (no longer just canned demo content): roster derivation, pack composer, guardrail library, quality gate. Still a deterministic simulation — real repo scanning / disk writes need extension-side host wiring, not yet connected (user was asked; awaiting go-ahead).

## Brand personality & voice

- Engineering-tool tone: precise, honest about limits — guardrails labeled "hard" vs "soft"; adversarial checks labeled "simulation, not proof".

## Visual design & UX direction

- Webview app in `webview-ui/` (React + TypeScript); sidebar nav via `webview-ui/src/navigation/registry.ts`; routes rendered in `AppLayout.tsx`.
- Theme system is CSS-variable based with 4 themes; new UI must be theme-aware (no hardcoded colors, no edits to shared stylesheet — inline feature CSS preferred).
- Conventions: features self-contained in `webview-ui/src/features/<name>/`; wiring is minimal (one nav registry entry + one route hook).
- Implemented wizard UX: weighted analysis progress bar with phase labels; findings with accept/edit/reject, confidence badges, evidence refs, low-confidence filter, editable project rules; pack step with platform choice (Copilot, Claude Code, Cursor), blueprint canvas, inspector with handover docs (brief/report/handoff.json), validation panel with gate pass/fail badges + adversarial results + guardrail hard/soft summary, dry-run file preview modal, report export with copy-to-clipboard. Roster, file tree, and gate badges recompute live as user disables agents, rejects findings, or edits notes.

## Decisions, constraints & rationale

- All code in `webview-ui/src/features/engineer-team/`, split into focused modules: `architect.ts` (derives roster from accepted findings only; keyword/category role detection for frontend/API/Python/database/DevOps/security/QA; always adds read-only Principal Reviewer; Orchestrator when team is large; generic Engineer fallback for unsupported stacks), pack composer (platform-specific orchestrator file + PROJECT_CONTEXT.md, 10-section specialist agents, skills, six handover templates, roster/dependency-graph JSON, manifest), guardrail library (17 versioned hash-checked rules, hard/soft labels, role add-ons, approval points), quality gate (hash check, evidence tracing, read-only enforcement, secrets scan, lint, size budgets, 4 adversarial simulations).
- Only two wiring edits outside the feature (sidebar entry, route hook). Sample data module pruned: superseded demo builders removed; kept `PHASE_LABELS`, findings, and report markdown builder. Rejected findings never contribute to roster.
- Host-bridge left untouched deliberately (files outside feature folder off-limits per user).

## Open questions & assumptions

- Standalone `tsc` from subdirectory can't resolve modules; the project's own build is the source of truth (currently passing).
- Spec features still not implemented (later sections of `.bolt/prompt`): real Copilot-driven generation (slot-fill/critic), prompt files in `prompts/v1/`, caching by input hash, handoff.json/state.json persistence and pickup protocol enforcement, hard guardrails via real platform controls, release benchmark on real repos.
- Phase 0 verifications open: whether Copilot service exposes temperature control; per-platform enforcement capabilities.
- Awaiting user decision on wiring the pipeline to real repo scanning / disk writes via the extension host.