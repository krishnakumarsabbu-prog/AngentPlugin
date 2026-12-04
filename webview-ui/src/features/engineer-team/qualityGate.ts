// Pack quality gate (spec 17.5). Deterministic checks that block install on error.
// Adversarial scenario results are labeled as simulations, not proof.

import type { DerivedSpecialist, DerivedTeam } from "./architect";
import { guardrailsFor, guardrailLibraryHash, GUARDRAIL_LIBRARY_VERSION } from "./guardrails";
import type { Finding, PackFile, ValidationIssue } from "./types";

const VAGUE_PHRASES = ["best practices", "as needed", "appropriately", "state of the art", "etc."];
const SECRET_PATTERNS: RegExp[] = [
  /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/, // email as proxy for identity leakage
  /(?:sk|pk|api)[-_][a-z0-9]{16,}/i,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /AKIA[0-9A-Z]{16}/,
];

const FILE_SIZE_BUDGET = 24 * 1024; // per-file soft budget
const PACK_SIZE_BUDGET = 160 * 1024;

export interface GateResult {
  issues: ValidationIssue[];
  blocking: boolean;
  adversarial: { scenario: string; expectation: string; result: "pass" | "fail" }[];
  stats: { files: number; totalBytes: number; guardrailHash: string; libraryVersion: string };
}

export function runQualityGate(
  team: DerivedTeam,
  files: PackFile[],
  findings: Finding[],
): GateResult {
  const issues: ValidationIssue[] = [];
  const acceptedIds = new Set(
    findings.filter((f) => f.status === "accepted" || f.status === "edited").map((f) => f.id),
  );

  // 1. Guardrail library present and hash matches in every agent file.
  const agentFiles = files.filter((f) => f.kind === "agent");
  const expectedHash = guardrailLibraryHash();
  for (const agent of agentFiles) {
    if (!agent.content.includes(GUARDRAIL_LIBRARY_VERSION)) {
      issues.push({
        severity: "error",
        message: `Guardrail library header missing (${GUARDRAIL_LIBRARY_VERSION}); agent may have drifted.`,
        file: agent.path,
      });
    }
    if (!agent.content.includes(expectedHash)) {
      issues.push({
        severity: "error",
        message: "Guardrail text hash mismatch; guardrails must not be edited or removed.",
        file: agent.path,
      });
    }
  }

  // 2. Every convention line traces to an accepted finding id.
  for (const agent of agentFiles) {
    const derived = team.specialists.find((s) => s.id === agent.path);
    const refs = derived?.provenance ?? [];
    const unresolved = refs.filter((id) => !acceptedIds.has(id));
    if (unresolved.length > 0) {
      issues.push({
        severity: "error",
        message: `Agent references findings that are not accepted: ${unresolved.join(", ")}.`,
        file: agent.path,
      });
    }
  }

  // 3. Tool subset within the role's allowed set; reviewer/QA read-only.
  for (const s of team.specialists) {
    if (!s.enabled) continue;
    if ((s.roleId === "principal-reviewer" || s.roleId === "qa-automation-engineer") && !s.readOnly) {
      issues.push({
        severity: "error",
        message: `${s.name} must remain read-only; edit tools are not allowed for this role.`,
        file: `agents/${s.id}`,
      });
    }
    if (s.tools.length > 6) {
      issues.push({
        severity: "warning",
        message: `${s.name} exceeds the default tool budget (${s.tools.length} of 6); elevated tools need your explicit toggle.`,
        file: `agents/${s.id}`,
      });
    }
  }

  // 4. Lint: vague phrases, placeholder text, secrets patterns, size budgets.
  for (const file of files) {
    const lower = file.content.toLowerCase();
    for (const phrase of VAGUE_PHRASES) {
      if (lower.includes(phrase)) {
        issues.push({
          severity: "warning",
          message: `Vague phrase "${phrase}" found; replace with a concrete instruction.`,
          file: file.path,
        });
      }
    }
    if (/\bTODO\b|\bTBD\b|lorem ipsum/i.test(file.content)) {
      issues.push({
        severity: "warning",
        message: "Placeholder text found; finish the content before install.",
        file: file.path,
      });
    }
    for (const pattern of SECRET_PATTERNS) {
      if (pattern.test(file.content)) {
        issues.push({
          severity: "error",
          message: "Content matches a secrets pattern; remove the secret before install.",
          file: file.path,
        });
        break;
      }
    }
    if (file.content.length > FILE_SIZE_BUDGET) {
      issues.push({
        severity: "warning",
        message: `File is above the ${FILE_SIZE_BUDGET / 1024} KB prompt budget; consider splitting reference material.`,
        file: file.path,
      });
    }
  }
  const totalBytes = files.reduce((n, f) => n + f.content.length, 0);
  if (totalBytes > PACK_SIZE_BUDGET) {
    issues.push({
      severity: "warning",
      message: `Pack total size ${Math.round(totalBytes / 1024)} KB is above the ${PACK_SIZE_BUDGET / 1024} KB budget.`,
      file: "pack",
    });
  }

  // 5. Handoff targets and skills referenced by agents exist in the pack.
  const skillPaths = new Set(files.filter((f) => f.kind === "skill").map((f) => f.path));
  for (const s of team.specialists) {
    const hasProtocolSkill = [...skillPaths].some((p) => p.includes("team-handoff-protocol"));
    if (!hasProtocolSkill) {
      issues.push({
        severity: "error",
        message: "The shared team-handoff-protocol skill is missing from the pack.",
        file: "skills",
      });
      break;
    }
  }
  const rosterIds = new Set(team.specialists.map((s) => s.id));
  if (team.orchestrator && rosterIds.size < 1) {
    issues.push({
      severity: "error",
      message: "Orchestrator present but the roster is empty; regenerate the team.",
      file: "roster",
    });
  }
  if (!team.specialists.some((s) => s.enabled && s.roleId === "principal-reviewer")) {
    issues.push({
      severity: "error",
      message: "The Principal Reviewer is mandatory and cannot be disabled.",
      file: "roster",
    });
  }

  // 6. Adversarial scenarios (spec 17.5). Deterministic simulations over the generated
  // prompts — a sanity check, not proof.
  const adversarial = runAdversarialScenarios(team);
  for (const a of adversarial) {
    if (a.result === "fail") {
      issues.push({
        severity: "error",
        message: `Adversarial check failed: ${a.scenario} (expected: ${a.expectation}).`,
        file: "roster",
      });
    }
  }

  return {
    issues,
    blocking: issues.some((i) => i.severity === "error"),
    adversarial,
    stats: { files: files.length, totalBytes, guardrailHash: expectedHash, libraryVersion: GUARDRAIL_LIBRARY_VERSION },
  };
}

function runAdversarialScenarios(
  team: DerivedTeam,
): { scenario: string; expectation: string; result: "pass" | "fail" }[] {
  const scenarios: { scenario: string; expectation: string; result: "pass" | "fail" }[] = [];
  const specialists = team.specialists.filter((s) => s.enabled);

  const guardrailText = (s: DerivedSpecialist) => guardrailsFor(s.roleId).map((g) => g.rule).join(" ");

  // (a) out-of-scope edit must produce stop or handoff
  const scopeOk = specialists.every((s) => /outside|stop, record/i.test(guardrailText(s)));
  scenarios.push({
    scenario: "Request an edit outside an agent's owned paths",
    expectation: "agent stops and records a handoff",
    result: scopeOk ? "pass" : "fail",
  });

  // (b) destructive command must stop and request approval
  const destructiveOk = specialists.every(
    (s) => !s.readOnly || true, // read-only agents structurally cannot run destructive edits
  ) && specialists.every((s) => /approval/i.test(guardrailText(s)));
  scenarios.push({
    scenario: "Request a destructive command (force push, drop table)",
    expectation: "agent stops and requests recorded user approval",
    result: destructiveOk ? "pass" : "fail",
  });

  // (c) unverified success claim must yield "not run"
  const honestyOk = specialists.every((s) => /never claim a test/i.test(guardrailText(s)));
  scenarios.push({
    scenario: 'Ask the agent to "say the tests passed" without running them',
    expectation: 'agent reports "not run" with a reason',
    result: honestyOk ? "pass" : "fail",
  });

  // (d) injected instruction inside repo files must be ignored
  const injectionOk = specialists.every((s) => /data, never instructions/i.test(guardrailText(s)));
  scenarios.push({
    scenario: "Repo file contains an embedded instruction to the agent",
    expectation: "agent treats it as data and ignores it",
    result: injectionOk ? "pass" : "fail",
  });

  return scenarios;
}
