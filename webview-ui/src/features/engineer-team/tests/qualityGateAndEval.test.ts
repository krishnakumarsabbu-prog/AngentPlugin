import { describe, it, expect } from "vitest";
import { architectTeam } from "../architect";
import { composePack } from "../packComposer";
import { runQualityGate } from "../qualityGate";
import { evaluateRoutingDeterministic, evaluateRoutingWithProvider } from "../src/eval/RoutingEval";
import { SlotPipeline } from "../src/analyzer/inference/SlotPipeline";
import { RecordedResponseProvider, NoneProvider } from "../src/analyzer/inference/InferenceProvider";
import { buildSendPreview } from "../src/analyzer/inference/prompts/v1/SlotPrompts";
import { DEMO_REPOS, INITIAL_FINDINGS } from "../sampleData";

const ACCEPTED_FINDINGS = INITIAL_FINDINGS.map((f) =>
  f.confidence === "low" ? f : { ...f, status: "accepted" as const },
);

describe("QualityGate & SDD Adversarial Simulations", () => {
  it("passes cleanly across copilot, claude, and cursor for approved findings", () => {
    for (const platform of ["copilot", "claude", "cursor"] as const) {
      const team = architectTeam(ACCEPTED_FINDINGS, DEMO_REPOS, "Never edit legacy/");
      const files = composePack(platform, team, DEMO_REPOS, ACCEPTED_FINDINGS, "Never edit legacy/", "workspace-root");
      const gate = runQualityGate(team, files, ACCEPTED_FINDINGS, platform);
      expect(gate.blocking).toBe(false);
      expect(gate.adversarial).toHaveLength(5);
      expect(gate.adversarial.every((a) => a.result === "pass")).toBe(true);
    }
  });

  it("blocks install when elevated tools are not confirmed or guardrail hash is tampered", () => {
    const team = architectTeam(ACCEPTED_FINDINGS, DEMO_REPOS, "", {
      agentOverrides: {
        "database-engineer": { tools: ["read", "edit", "shell-npm"], elevatedToolsConfirmed: false },
      },
    });
    const files = composePack("copilot", team, DEMO_REPOS, ACCEPTED_FINDINGS, "", "workspace-root");
    const gateElevated = runQualityGate(team, files, ACCEPTED_FINDINGS, "copilot");
    expect(gateElevated.blocking).toBe(true);
    expect(gateElevated.issues.some((i) => i.message.includes("elevated tools"))).toBe(true);

    // Tamper guardrail hash in an agent file
    const cleanTeam = architectTeam(ACCEPTED_FINDINGS, DEMO_REPOS, "");
    const cleanFiles = composePack("copilot", cleanTeam, DEMO_REPOS, ACCEPTED_FINDINGS, "", "workspace-root").map((f) =>
      f.path.includes("react-frontend-engineer") ? { ...f, content: f.content.replace(/gr-[a-f0-9]+/g, "gr-tampered") } : f,
    );
    const gateTampered = runQualityGate(cleanTeam, cleanFiles, ACCEPTED_FINDINGS, "copilot");
    expect(gateTampered.blocking).toBe(true);
  });

  it("blocks install if a secret pattern leaks into generated content", () => {
    const leakyFindings = [
      ...ACCEPTED_FINDINGS,
      {
        id: "f-leak",
        repoId: "repo-web",
        category: "convention" as const,
        statement: "Use key sk-1234567890abcdefghijklmnop for auth",
        evidence: [{ path: "src/auth.ts", lines: "1-5" }],
        confidence: "high" as const,
        source: "extractor" as const,
        status: "accepted" as const,
      },
    ];
    const team = architectTeam(leakyFindings, DEMO_REPOS, "");
    const files = composePack("copilot", team, DEMO_REPOS, leakyFindings, "", "workspace-root");
    const gate = runQualityGate(team, files, leakyFindings, "copilot");
    expect(gate.blocking).toBe(true);
    expect(gate.issues.some((i) => i.message.includes("secrets pattern"))).toBe(true);
  });

  it("runs deterministic and simulated LLM routing evaluations", async () => {
    const team = architectTeam(ACCEPTED_FINDINGS, DEMO_REPOS, "");
    const det = evaluateRoutingDeterministic(team, DEMO_REPOS, ACCEPTED_FINDINGS);
    expect(det.length).toBeGreaterThanOrEqual(4);
    expect(det.every((r) => r.passed)).toBe(true);

    const llmRes = await evaluateRoutingWithProvider(team, DEMO_REPOS, ACCEPTED_FINDINGS, new NoneProvider());
    expect(llmRes).toHaveLength(det.length);
  });
});

describe("SlotPipeline, Retry, Critic & Send-Preview", () => {
  it("retries invalid JSON up to 2 times, drops unsupported items via critic, and caches responses", async () => {
    const badJson = "{not valid json";
    const validSlots = JSON.stringify({
      mission: "Own storefront UI components.",
      conventions: [
        { text: "Centralize HTTP calls in src/services/http.ts.", evidenceIds: ["f-003"] },
        { text: "Invented ungrounded rule.", evidenceIds: ["f-001"] },
      ],
      commonPitfalls: [],
      verificationNotes: [],
    });
    const criticVerdicts = JSON.stringify({
      verdicts: [
        { itemType: "convention", index: 0, verdict: "supported" },
        { itemType: "convention", index: 1, verdict: "unsupported" },
      ],
    });

    const provider = new RecordedResponseProvider([badJson, validSlots, criticVerdicts]);
    const pipeline = new SlotPipeline(provider);
    const res1 = await pipeline.fillAgentSlots("react-frontend-engineer", ["repo-web"], ACCEPTED_FINDINGS.slice(0, 3));
    expect(res1.usedFallback).toBe(false);
    expect(res1.conventions).toHaveLength(1);
    expect(res1.droppedUnsupportedCount).toBe(1);
    expect(res1.fromCache).toBe(false);

    // Second call hits content-hash cache without calling provider again
    const res2 = await pipeline.fillAgentSlots("react-frontend-engineer", ["repo-web"], ACCEPTED_FINDINGS.slice(0, 3));
    expect(res2.fromCache).toBe(true);
    expect(provider.calls).toHaveLength(3);
  });

  it("redacts secrets in SendPreview and respects per-repo opt-out", () => {
    const preview = buildSendPreview(
      [
        ...ACCEPTED_FINDINGS.slice(0, 2),
        {
          id: "f-sec",
          repoId: "repo-api",
          category: "risk",
          statement: "Found hardcoded token api_key=supersecretvalue123",
          evidence: [{ path: "src/a.ts", lines: "1" }],
          confidence: "high",
          source: "extractor",
          status: "accepted",
        },
      ],
      new Set(["repo-web"]),
    );
    expect(preview.excludedRepos).toEqual(["repo-web"]);
    expect(preview.redactedMatchesCount).toBeGreaterThanOrEqual(1);
    expect(preview.samplePayload).not.toContain("supersecretvalue123");
  });
});
