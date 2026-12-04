# Project memory

## Product intent & audience

- Building an "Engineer Team" feature: generates/installs a team of AI coding agents (roles: database, security, devops, QA, reviewer, etc.) with an orchestrator, per-agent briefs, handoffs, and approval gates for multi-repo projects.
- A large specification exists in `.bolt/prompt` (orchestrator protocol, guardrails, slot-fill/critic generation pipeline, handoff.json/state.json schemas, quality gates, adversarial checks, release benchmark). Memory does not restate it; consult `.bolt/prompt` for authoritative details.
- Ships as a four-step wizard in a webview UI: repos → analyze → report → pack, with a team canvas, per-agent tray, and dry-run preview.

## Brand personality & voice

- Engineering-tool tone: precise, honest about limits (guardrails labeled "soft" vs "hard"; simulations labeled as such, not proof).

## Visual design & UX direction

- Webview app in `webview-ui/` (React + TypeScript), sidebar navigation driven by `webview-ui/src/navigation/registry.ts`; routes rendered in `AppLayout.tsx` as a chain of feature pages.
- Theme system is CSS-variable based with 4 themes; new UI must be theme-aware (no hardcoded colors).
- Conventions: features live self-contained in `webview-ui/src/features/<name>/`; wiring touches are minimal (one nav registry entry + one route hook). Existing demo-data features work fully client-side without host-bridge changes — the host bridge (large message switch) can stay untouched for this feature.

## Decisions, constraints & rationale

- Implement entirely in `webview-ui/src/features/engineer-team/`; only two wiring edits (sidebar entry, route hook) — keeps feature isolated and low-risk.
- Domain types and demo/sample data defined first; feature currently uses demo data client-side.
- First write of the main page came out corrupted mid-file; it was fully rewritten — verify page file integrity when resuming.

## Open questions & assumptions

- Typecheck status unverified: `npm install` eventually succeeded (slow registry, first run timed out), but `tsc` was extremely slow (suspected cold filesystem) and was moved to a background run writing output to a file — its result has not been seen yet. Confirm typecheck and build pass on resume.
- Remaining work: verify/adversarial dry-run preview wiring, ensure the page file is complete post-rewrite, and validate the two wiring edits.