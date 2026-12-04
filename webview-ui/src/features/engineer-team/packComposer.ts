// Pack composer (spec 6, 16.5, 17.2): renders the derived team into a platform FileSet.
// Deterministic: same approved report + same platform => same files, byte for byte.

import { buildDependencyGraph, type DerivedTeam, type DerivedSpecialist } from "./architect";
import { guardrailsFor, GUARDRAIL_LIBRARY_VERSION, guardrailLibraryHash } from "./guardrails";
import type { Finding, PackFile, PlatformId, RepoSummary } from "./types";

export interface HandoverDoc {
  name: string;
  purpose: string;
  writer: string;
}

export function buildHandoverDocs(agentId: string, roleName: string): HandoverDoc[] {
  return [
    {
      name: `10-${agentId}-brief.md`,
      purpose: `The exact task, scope, inputs and acceptance criteria for ${roleName}.`,
      writer: "orchestrator",
    },
    {
      name: `10-${agentId}-report.md`,
      purpose: "Work done, files changed, verification output and handoff to the next agent.",
      writer: roleName,
    },
    {
      name: `10-${agentId}-handoff.json`,
      purpose: "Machine-readable status, contracts touched and verification results for the ledger.",
      writer: roleName,
    },
  ];
}

export interface PlatformLayout {
  agentsDir: string;
  skillsDir: string;
  agentExt: string;
  orchestratorFile: string;
  orchestratorKind: PackFile["kind"];
  supportsAgentFrontmatter: boolean;
  supportsSkills: boolean;
  capabilitiesNote: string;
}

export function platformLayout(platform: PlatformId): PlatformLayout {
  switch (platform) {
    case "claude":
      return {
        agentsDir: ".claude/agents",
        skillsDir: ".claude/skills",
        agentExt: "md",
        orchestratorFile: "CLAUDE.md",
        orchestratorKind: "context",
        supportsAgentFrontmatter: true,
        supportsSkills: true,
        capabilitiesNote:
          "Claude Code subagents cannot spawn other subagents; orchestration is delivered as a delimited block in CLAUDE.md for the main session.",
      };
    case "copilot":
      return {
        agentsDir: ".github/agents",
        skillsDir: ".github/skills",
        agentExt: "agent.md",
        orchestratorFile: ".github/agents/team-orchestrator.agent.md",
        orchestratorKind: "agent",
        supportsAgentFrontmatter: true,
        supportsSkills: true,
        capabilitiesNote:
          "Copilot handoffs are typically user-triggered; the orchestrator prompt is written to work in both delegation modes.",
      };
    case "cursor":
      return {
        agentsDir: ".cursor/agents",
        skillsDir: ".cursor/skills",
        agentExt: "md",
        orchestratorFile: ".cursor/rules/engineer-team-orchestrator.mdc",
        orchestratorKind: "rules",
        supportsAgentFrontmatter: false,
        supportsSkills: true,
        capabilitiesNote:
          "Cursor falls back to scoped .mdc rules per specialist when custom subagents are unavailable; validation reports which mode was used.",
      };
  }
}

function fmtSize(content: string): string {
  const kb = content.length / 1024;
  return kb < 1 ? `${content.length} B` : `${kb.toFixed(1)} KB`;
}

export function composePack(
  platform: PlatformId,
  team: DerivedTeam,
  repos: RepoSummary[],
  findings: Finding[],
  projectRules: string,
  installMode: "workspace-root" | "per-repo" | "user-level",
): PackFile[] {
  const layout = platformLayout(platform);
  const active = team.specialists.filter((s) => s.enabled);
  const files: PackFile[] = [];

  // --- Orchestrator (spec 16.4 / 17.6) ---
  if (team.orchestrator) {
    files.push({
      path: layout.orchestratorFile,
      kind: layout.orchestratorKind,
      content: renderOrchestrator(team, active, repos, platform),
      sizeLabel: "",
      status: platform === "claude" ? "modify" : "create",
    });
  }

  // --- Shared context (spec 6: single PROJECT_CONTEXT.md) ---
  files.push({
    path: "PROJECT_CONTEXT.md",
    kind: "context",
    content: renderProjectContext(team, repos, findings, projectRules, installMode),
    sizeLabel: "",
    status: "create",
  });

  // --- Specialists (spec 17.2 anatomy, fixed section order) ---
  for (const s of active) {
    files.push({
      path: `${layout.agentsDir}/${s.id}.${layout.agentExt}`,
      kind: "agent",
      content: renderSpecialist(s, layout, installMode),
      sizeLabel: "",
      status: "create",
    });
  }

  // --- Skills: project conventions (from accepted findings) + handoff protocol ---
  files.push({
    path: `${layout.skillsDir}/project-conventions/SKILL.md`,
    kind: "skill",
    content: renderConventionsSkill(findings),
    sizeLabel: "",
    status: "create",
  });
  files.push({
    path: `${layout.skillsDir}/team-handoff-protocol/SKILL.md`,
    kind: "skill",
    content: renderHandoffProtocolSkill(),
    sizeLabel: "",
    status: "create",
  });

  // --- Handover templates (spec 16.5/17.6) ---
  files.push({
    path: ".engineer-team/templates/00-request-intake.md",
    kind: "rules",
    content: renderTemplateIntake(),
    sizeLabel: "",
    status: "create",
  });
  files.push({
    path: ".engineer-team/templates/01-agent-selection.md",
    kind: "rules",
    content: renderTemplateSelection(),
    sizeLabel: "",
    status: "create",
  });
  files.push({
    path: ".engineer-team/templates/NN-agent-brief.md",
    kind: "rules",
    content: renderTemplateBrief(),
    sizeLabel: "",
    status: "create",
  });
  files.push({
    path: ".engineer-team/templates/NN-agent-report.md",
    kind: "rules",
    content: renderTemplateReport(),
    sizeLabel: "",
    status: "create",
  });
  files.push({
    path: ".engineer-team/templates/90-review.md",
    kind: "rules",
    content: renderTemplateReview(),
    sizeLabel: "",
    status: "create",
  });
  files.push({
    path: ".engineer-team/templates/99-final-explanation.md",
    kind: "rules",
    content: renderTemplateFinal(),
    sizeLabel: "",
    status: "create",
  });

  // --- Machine-readable roster + dependency graph + manifest (spec 17.6, 9) ---
  files.push({
    path: ".engineer-team/team-roster.json",
    kind: "manifest",
    content: renderRosterJson(team, installMode),
    sizeLabel: "",
    status: "create",
  });
  files.push({
    path: ".engineer-team/dependency-graph.json",
    kind: "manifest",
    content: renderDependencyGraphJson(findings, repos),
    sizeLabel: "",
    status: "create",
  });
  files.push({
    path: ".agentforge-team-pack.json",
    kind: "manifest",
    content: renderManifest(platform, team, installMode, files),
    sizeLabel: "",
    status: "create",
  });

  for (const f of files) {
    if (!f.sizeLabel) f.sizeLabel = fmtSize(f.content);
  }
  return files;
}

// ---------- renderers ----------

function renderSpecialist(s: DerivedSpecialist, layout: PlatformLayout, installMode: string): string {
  const guardrails = guardrailsFor(s.roleId);
  const frontmatter = layout.supportsAgentFrontmatter
    ? `---
name: ${s.id}
description: ${s.mission.split(". ")[0]}.
tools: ${s.tools.join(", ")}
${s.readOnly ? "readOnly: true\n" : ""}---
`
    : "";

  return `${frontmatter}# ${s.name} (${s.id})

## 1. Mission
${s.mission}

## 2. Scope
- Owned repos: ${s.repoIds.join(", ") || "none"}
- Install mode: ${installMode}
- Out of scope: anything outside owned paths — stop, record it in the report, hand off.

## 3. Operating procedure
Receive brief, acknowledge, read context, plan, act, verify, report.
Mandatory first reads: the brief, state.json, previous reports, PROJECT_CONTEXT.md, assigned skills.

## 4. Project conventions
Read .claude and project conventions from the project-conventions skill; every statement there cites its evidence file. Do not act on conventions you cannot trace to evidence.

## 5. Guardrails (${GUARDRAIL_LIBRARY_VERSION}, hash ${guardrailLibraryHash()})
${guardrails.map((g) => `- ${g.name}: ${g.rule}`).join("\n")}

## 6. Tools and permissions
- Allowed: ${s.tools.join(", ")}
- Least privilege: no network tools; destructive tools require recorded user approval.
${s.readOnly ? "- This role is read-only by design.\n" : ""}
## 7. Verification requirements
Run the repo's real build, test and lint commands (see PROJECT_CONTEXT.md). Never claim a pass that was not run in this step.

## 8. Handoff contract
End every turn with a Work Report and a Handoff block; write NN-${s.id}-report.md and NN-${s.id}-handoff.json in the handover folder. Follow .engineer-team/templates/.

## 9. Escalation and stop conditions
Ambiguity, conflicting instructions, scope breach, or verification failing twice: set status blocked and ask the user. Do not improvise.

## 10. Definition of Done
- [ ] Brief restated in a Received block
- [ ] Changes verified with real commands
- [ ] Contracts touched listed
- [ ] Report and handoff.json written
- [ ] Acceptance criteria addressed one by one`;
}

function renderOrchestrator(
  team: DerivedTeam,
  active: DerivedSpecialist[],
  repos: RepoSummary[],
  platform: PlatformId,
): string {
  const layout = platformLayout(platform);
  const roster = active
    .map((s) => `- ${s.id}: ${s.name} — repos: ${s.repoIds.join(", ") || "none"}; tools: ${s.tools.join("/")}`)
    .join("\n");

  const body = `# Engineer Team — Orchestration Protocol

## Selection procedure
1. Classify the request (UI change, new field end to end, API change, database change, security-sensitive, infra/CI, bug fix, refactor).
2. Match to the roster by repo, path, capability and trigger.
3. Add upstream/downstream agents from dependency-graph.json.
4. Add mandatory gates: reviewer for code, QA for behavior changes, security for auth/data/input changes.
5. Prune to the minimum set.
6. Record why each agent was selected or skipped (01-agent-selection.md).
7. Present the plan to the user when it touches an approval point.

## Roster
${roster}

## Repos
${repos.map((r) => `- ${r.name} (${r.roleHint}) — ${r.path}`).join("\n")}

## Protocol
Intake -> Agent selection -> Execution plan -> Delegation (brief/report per step) -> Review -> Final explanation assembled from handover documents only.

Never skip selection. Never invoke an agent without a brief. Never accept work without a report.
Stop and ask the user when blocked or when a step fails verification. Retry cap: 2. Re-plan cap: 3.

Handover folder: .engineer-team/handovers/<NNN>-<request-slug>/ per the team-handoff-protocol skill.`;

  if (platform === "claude") {
    return `<!-- agentforge-team:begin (${GUARDRAIL_LIBRARY_VERSION}) -->\n${body}\n<!-- agentforge-team:end -->`;
  }
  if (platform === "cursor") {
    return `---\ndescription: Engineer Team orchestrator routing rules\nalwaysApply: true\n---\n\n${body}`;
  }
  return body;
}

function renderProjectContext(
  team: DerivedTeam,
  repos: RepoSummary[],
  findings: Finding[],
  projectRules: string,
  installMode: string,
): string {
  const crossRepo = findings.filter(
    (f) => (f.status === "accepted" || f.status === "edited") && f.statement.toLowerCase().includes("cross-repo"),
  );
  return `# PROJECT_CONTEXT.md

Single source of truth for volatile project facts. Agents reference this file instead of embedding copies.

## Repos
${repos.map((r) => `- **${r.name}** (${r.roleHint}) — ${r.path} — ${r.languages.map((l) => `${l.name} ${l.share}%`).join(", ")}`).join("\n")}

## Detected stacks
${team.detectedStacks.length ? team.detectedStacks.map((s) => `- ${s}`).join("\n") : "- (none recorded)"}

## Cross-repo contracts
${crossRepo.length ? crossRepo.map((f) => `- ${f.statement} (evidence: ${f.evidence.map((e) => `${e.path}:${e.lines}`).join("; ")})`).join("\n") : "- (none detected)"}

## Commands
Discover and record the real build/test/lint commands per repo here; agents must use these, never invent new ones.

## Rules
${projectRules.split("\n").filter(Boolean).map((r) => `- ${r.trim()}`).join("\n") || "- (none)"}

## Install mode
${installMode}`;
}

function renderConventionsSkill(findings: Finding[]): string {
  const accepted = findings.filter((f) => f.status === "accepted" || f.status === "edited");
  return `---
name: project-conventions
description: Evidence-backed project conventions; every line traces to an accepted finding.
---

# Project Conventions

${accepted
  .filter((f) => f.category === "convention" || f.category === "pattern")
  .map((f) => `- ${f.statement} (evidence: ${f.evidence.map((e) => `${e.path}:${e.lines}`).join("; ")}) [${f.id}]`)
  .join("\n") || "- (no convention findings accepted yet)"}`;
}

function renderHandoffProtocolSkill(): string {
  return `---
name: team-handoff-protocol
description: Naming, numbering and required documents for the .engineer-team/handovers folder.
---

# Team Handoff Protocol

- Folder: .engineer-team/handovers/<NNN>-<request-slug>/
- 00-request-intake.md, 01-agent-selection.md, 02-execution-plan.md, 03-status-ledger.md by the orchestrator.
- NN-<agent-id>-brief.md then NN-<agent-id>-report.md and NN-<agent-id>-handoff.json per step.
- 90-review.md by the principal reviewer; 99-final-explanation.md written last from the documents only.
- Every statement links its source document; write "missing evidence" rather than guessing.
- Pickup protocol: a fresh session resumes by reading README.md, state.json, its brief and earlier reports; its report starts with a Received block restating the task.`;
}

function renderTemplateIntake(): string {
  return `# Request Intake

- Request: <one line>
- Scope: <repos/paths in scope>
- Assumptions: <list>
- Open questions: <list; ask the user if ambiguous>`;
}

function renderTemplateSelection(): string {
  return `# Agent Selection

| Agent | Selected / Skipped | Reason |
| ----- | ------------------ | ------ |
${"<rows for every roster agent>"}

Minimum set chosen; mandatory gates included (reviewer, QA for behavior changes).`;
}

function renderTemplateBrief(): string {
  return `# Brief: <agent-id> (step <n> of <total>)

- Request: <id and one-line summary>; Prior steps: <links to earlier reports>
- Task: <specific work for this agent only>
- Repo and paths in scope: <paths>; Out of scope: <list>
- Inputs from previous agents: <contracts, files, decisions>
- Conventions to follow: <links to project skills>
- Acceptance criteria: <testable list>
- Required output: write <NN-agent-report.md> using the report template
- If blocked: <what to do and who to notify>`;
}

function renderTemplateReport(): string {
  return `# Report: <agent-id> (step <n>)

- Status: done | partial | blocked | failed
- Work done: <summary in plain words>
- Files changed: <path - what changed - why>
- Decisions and assumptions: <list>
- Verification: <commands run, actual output summary, or "not run" with reason>
- Acceptance criteria result: <each criterion: met / not met + evidence>
- Contracts touched: <API / schema / events>
- Open issues and risks: <list>
- Handoff: next agent <id or orchestrator or user>; what they need from this work>`;
}

function renderTemplateReview(): string {
  return `# Review (Principal Reviewer, read-only)

- Reviewed: <list of reports>
- Acceptance criteria: <per criterion pass/fail with evidence>
- Findings: <list; reviewer cannot fix findings directly>
- Verdict: pass | fail`;
}

function renderTemplateFinal(): string {
  return `# Final Explanation

Assembled from the documents in this folder only. Every statement links its source; write "missing evidence" rather than guessing.

1. Request and agreed interpretation (00)
2. Agents selected and skipped, with reasons (01)
3. Pipeline as executed (02, 03, briefs)
4. What each agent did (reports)
5. Files changed (table: file, agent, reason)
6. Verification evidence and acceptance-criteria results
7. Review outcome (90)
8. Open risks, follow-ups, rollback`;
}

function renderRosterJson(team: DerivedTeam, installMode: string): string {
  return JSON.stringify(
    {
      generatedBy: GUARDRAIL_LIBRARY_VERSION,
      installMode,
      orchestrator: team.orchestrator
        ? {
            id: team.orchestrator.id,
            name: team.orchestrator.name,
            allowedHandoffTargets: team.specialists.filter((s) => s.enabled).map((s) => s.id),
            approvalRequiredActions: [
              "data deletion or destructive migrations",
              "auth or permission changes",
              "breaking API contract changes",
              "new dependencies",
              "infra or CI changes",
              "anything touching secrets or production configuration",
            ],
          }
        : null,
      agents: team.specialists
        .filter((s) => s.enabled)
        .map((s) => ({
          id: s.id,
          name: s.name,
          repos: s.repoIds,
          capabilities: s.tools,
          readOnly: s.readOnly,
          triggerSignals: s.provenance,
        })),
      skippedRoles: team.skippedRoles,
    },
    null,
    2,
  );
}

function renderDependencyGraphJson(findings: Finding[], repos: RepoSummary[]): string {
  const edges = buildDependencyGraph(findings);
  return JSON.stringify(
    {
      edges: edges.map((e) => ({
        from: repos.find((r) => r.id === e.from)?.name ?? e.from,
        to: repos.find((r) => r.id === e.to)?.name ?? e.to,
        what: e.what,
        findingId: e.findingId,
      })),
    },
    null,
    2,
  );
}

function renderManifest(
  platform: PlatformId,
  team: DerivedTeam,
  installMode: string,
  files: PackFile[],
): string {
  return JSON.stringify(
    {
      packId: "agentforge.engineer-team",
      version: "1.0.0",
      platform,
      installMode,
      generatorVersion: "1.0.0",
      guardrailLibrary: GUARDRAIL_LIBRARY_VERSION,
      guardrailHash: guardrailLibraryHash(),
      agents: team.specialists.filter((s) => s.enabled).map((s) => s.id),
      files: files.map((f) => ({ path: f.path, kind: f.kind })),
    },
    null,
    2,
  );
}
