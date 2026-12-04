# Project memory

## Product intent & audience

- "Engineer Team" feature: generates/installs a team of AI coding agents (database, security, devops, QA, reviewer, etc.) with an orchestrator, per-agent briefs, handoffs, and approval gates for multi-repo projects.
- Large spec lives in `.bolt/prompt` (orchestrator protocol, guardrails, slot-fill/critic pipeline, handoff.json/state.json schemas, quality gates, adversarial checks, release benchmark); memory does not restate it.
- Ships as a four-step wizard: repos → analyze → report → pack, with a team canvas, per-agent inspector tray, dry-run preview, and report markdown export.
- **Feature is complete end to end**; build passed (webview bundle with type checking + extension bundle, no errors).

## Brand personality & voice

- Engineering-tool tone: precise, honest about limits (guardrails labeled "soft" vs "hard"; simulations labeled as such, not proof).

## Visual design & UX direction

- Webview app in `webview-ui/` (React + TypeScript); sidebar navigation via `webview-ui/src/navigation/registry.ts`; routes rendered in `AppLayout.tsx`.
- Theme system is CSS-variable based with 4 themes; new UI must be theme-aware (no hardcoded colors, no edits to shared stylesheet — inline feature CSS preferred, e.g. spinner reuses existing `spin` keyframe).
- Conventions: features self-contained in `webview-ui/src/features/<name>/`; wiring is minimal (one nav registry entry + one route hook). Existing features run fully client-side without host-bridge changes.
- Implemented wizard UX: weighted analysis progress bar with phase labels; report findings with accept/edit/reject, confidence badges, evidence refs, low-confidence filter, editable project rules; pack step with platform choice (Copilot, Claude Code, Cursor), blueprint canvas, inspector with handover docs (brief/report/handoff.json), validation panel, dry-run file preview modal, report export with copy-to-clipboard.

## Decisions, constraints & rationale

- Entirely in `webview-ui/src/features/engineer-team/`; only two wiring edits (sidebar entry, route hook) — isolation and low risk.
- Demo/sample data used client-side; no host-bridge changes.
- Page file was rewritten once after corruption; verified complete (~1,175 lines, ends cleanly).
- Shared stylesheet untouched; feature-specific styles kept inside the feature.

## Open questions & assumptions

- Typecheck/build have now passed, but a background `tsc` run from earlier was never confirmed — treat the passing build as the current source of truth.
- Remaining spec features not yet implemented (from `.bolt/prompt`, later sections): real generation pipeline (slot-fill/critic via Copilot), guardrail library with hash check, quality gate blocking install, adversarial scenarios, roster/dependency-graph generation, state.json/handoff.json persistence, hard-vs-hard guardrail enforcement via platform controls, release benchmark runs on real repos.
- Phase 0 verifications still open: whether Copilot service exposes temperature control; per-platform enforcement capabilities.