// PlatformAdapter contract and per-platform renderers (spec 7).
// Each adapter ships with capability metadata, tool mappings, and lastVerified date.

import { guardrailsFor, GUARDRAIL_LIBRARY_VERSION, guardrailLibraryHash } from "../../guardrails";
import type { DerivedSpecialist, DerivedTeam } from "../../architect";
import { CAPABILITY_VERIFICATION } from "./capabilities.meta";
import type {
  InstallMode,
  PackFile,
  PlatformCapabilities,
  PlatformId,
  RepoSummary,
  ToolMappingResult,
  ValidationIssue,
} from "../../types";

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

export interface AdapterRenderContext {
  team: DerivedTeam;
  activeSpecialists: DerivedSpecialist[];
  repos: RepoSummary[];
  installMode: InstallMode;
  useCursorRulesFallback?: boolean;
  handoverBaseDir: string;
  renderSpecialistBody: (s: DerivedSpecialist, layout: PlatformLayout) => string;
  renderOrchestratorBody: (team: DerivedTeam, active: DerivedSpecialist[], repos: RepoSummary[]) => string;
}

export interface PlatformAdapter {
  readonly id: PlatformId;
  capabilities(): PlatformCapabilities;
  layout(useCursorRulesFallback?: boolean): PlatformLayout;
  mapTools(neutralTools: string[]): ToolMappingResult;
  renderTeamFiles(ctx: AdapterRenderContext): PackFile[];
  validate(files: PackFile[]): ValidationIssue[];
}

const COPILOT_TOOL_MAP: Record<string, string[]> = {
  read: ["readFile", "fileSearch", "textSearch"],
  edit: ["editFiles"],
  "run-tests": ["runInTerminal"],
  "shell-npm": ["runInTerminal"],
  linter: ["problems"],
};

const CLAUDE_TOOL_MAP: Record<string, string[]> = {
  read: ["Read", "Grep", "Glob"],
  edit: ["Edit", "Write"],
  "run-tests": ["Bash"],
  "shell-npm": ["Bash"],
  linter: ["Bash"],
};

const CURSOR_TOOL_MAP: Record<string, string[]> = {
  read: ["read_file", "grep_search", "file_search"],
  edit: ["edit_file"],
  "run-tests": ["run_terminal_cmd"],
  "shell-npm": ["run_terminal_cmd"],
  linter: ["read_lints"],
};

function mapToolSet(neutralTools: string[], table: Record<string, string[]>): ToolMappingResult {
  const mapped: string[] = [];
  const unmapped: string[] = [];
  for (const t of neutralTools) {
    const entries = table[t];
    if (!entries) {
      unmapped.push(t);
    } else {
      for (const e of entries) {
        if (!mapped.includes(e)) mapped.push(e);
      }
    }
  }
  return { mapped, unmapped };
}

function parseFrontmatterBlock(content: string): { ok: boolean; fields: Record<string, string> } {
  const m = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!m) return { ok: false, fields: {} };
  const fields: Record<string, string> = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/);
    if (kv) fields[kv[1].trim()] = kv[2].trim();
  }
  return { ok: true, fields };
}

class CopilotAdapter implements PlatformAdapter {
  readonly id: PlatformId = "copilot";

  capabilities(): PlatformCapabilities {
    return {
      id: "copilot",
      label: "GitHub Copilot (VS Code)",
      supportsSubagents: true,
      supportsHandoffs: true,
      supportsSkills: true,
      supportsPathScoping: true,
      lastVerified: CAPABILITY_VERIFICATION.copilot.lastVerifiedAt,
      verifiedBy: CAPABILITY_VERIFICATION.copilot.verifiedBy,
      docsUrl: "https://code.visualstudio.com/docs/copilot/customization/custom-agents",
      notes: "Copilot handoffs are user-triggered transitions or subagent calls; orchestrator prompt supports both modes.",
    };
  }

  layout(): PlatformLayout {
    return {
      agentsDir: ".github/agents",
      skillsDir: ".github/skills",
      agentExt: "agent.md",
      orchestratorFile: ".github/agents/team-orchestrator.agent.md",
      orchestratorKind: "agent",
      supportsAgentFrontmatter: true,
      supportsSkills: true,
      capabilitiesNote: this.capabilities().notes,
    };
  }

  mapTools(neutralTools: string[]): ToolMappingResult {
    return mapToolSet(neutralTools, COPILOT_TOOL_MAP);
  }

  renderTeamFiles(ctx: AdapterRenderContext): PackFile[] {
    const layout = this.layout();
    const files: PackFile[] = [];

    if (ctx.team.orchestrator) {
      const handoffTargets = ctx.activeSpecialists
        .map((s) => `  - label: "Hand off to ${s.name}"\n    agent: ${s.id}\n    prompt: "Execute brief in ${ctx.handoverBaseDir}/"`)
        .join("\n");
      const orchTools = this.mapTools(["read"]).mapped;
      const frontmatter = `---
name: team-orchestrator
description: ${ctx.team.orchestrator.mission}
tools: [${orchTools.join(", ")}]
readOnly: true
handoffs:
${handoffTargets}
---

`;
      const body = ctx.renderOrchestratorBody(ctx.team, ctx.activeSpecialists, ctx.repos);
      files.push({
        path: layout.orchestratorFile,
        kind: layout.orchestratorKind,
        content: frontmatter + body,
        sizeLabel: "",
        status: "create",
      });
    }

    for (const s of ctx.activeSpecialists) {
      const mapped = this.mapTools(s.tools);
      const frontmatter = `---
name: ${s.id}
description: ${s.mission.split(". ")[0]}.
tools: [${mapped.mapped.join(", ")}]
${s.readOnly ? "readOnly: true\n" : ""}---

`;
      files.push({
        path: `${layout.agentsDir}/${s.id}.${layout.agentExt}`,
        kind: "agent",
        content: frontmatter + ctx.renderSpecialistBody(s, layout),
        sizeLabel: "",
        status: "create",
      });
    }

    return files;
  }

  validate(files: PackFile[]): ValidationIssue[] {
    const issues: ValidationIssue[] = [];
    for (const f of files.filter((x) => x.kind === "agent")) {
      const fm = parseFrontmatterBlock(f.content);
      if (!fm.ok) {
        issues.push({ severity: "error", message: "Copilot .agent.md missing YAML frontmatter.", file: f.path });
      } else {
        if (!fm.fields.name) issues.push({ severity: "error", message: "Copilot frontmatter missing required `name`.", file: f.path });
        if (!fm.fields.description) issues.push({ severity: "error", message: "Copilot frontmatter missing required `description`.", file: f.path });
        if (!fm.fields.tools) issues.push({ severity: "warning", message: "Copilot frontmatter missing `tools` list.", file: f.path });
      }
    }
    return issues;
  }
}

class ClaudeAdapter implements PlatformAdapter {
  readonly id: PlatformId = "claude";

  capabilities(): PlatformCapabilities {
    return {
      id: "claude",
      label: "Claude Code",
      supportsSubagents: true,
      supportsHandoffs: false,
      supportsSkills: true,
      supportsPathScoping: true,
      lastVerified: CAPABILITY_VERIFICATION.claude.lastVerifiedAt,
      verifiedBy: CAPABILITY_VERIFICATION.claude.verifiedBy,
      docsUrl: "https://docs.anthropic.com/en/docs/claude-code/sub-agents",
      notes: "Claude Code subagents cannot spawn subagents; orchestration rules live in a delimited block in CLAUDE.md.",
    };
  }

  layout(): PlatformLayout {
    return {
      agentsDir: ".claude/agents",
      skillsDir: ".claude/skills",
      agentExt: "md",
      orchestratorFile: "CLAUDE.md",
      orchestratorKind: "context",
      supportsAgentFrontmatter: true,
      supportsSkills: true,
      capabilitiesNote: this.capabilities().notes,
    };
  }

  mapTools(neutralTools: string[]): ToolMappingResult {
    return mapToolSet(neutralTools, CLAUDE_TOOL_MAP);
  }

  renderTeamFiles(ctx: AdapterRenderContext): PackFile[] {
    const layout = this.layout();
    const files: PackFile[] = [];

    if (ctx.team.orchestrator) {
      const body = ctx.renderOrchestratorBody(ctx.team, ctx.activeSpecialists, ctx.repos);
      const delimited = `<!-- agentforge-team:begin (${GUARDRAIL_LIBRARY_VERSION}, hash ${guardrailLibraryHash()}) -->\n${body}\n<!-- agentforge-team:end -->`;
      files.push({
        path: layout.orchestratorFile,
        kind: layout.orchestratorKind,
        content: delimited,
        sizeLabel: "",
        status: "modify",
      });
    }

    for (const s of ctx.activeSpecialists) {
      const mapped = this.mapTools(s.tools);
      const frontmatter = `---
name: ${s.id}
description: ${s.mission.split(". ")[0]}. Use proactively for tasks in ${s.repoIds.join(", ") || "assigned scope"}.
tools: ${mapped.mapped.join(", ")}
${s.readOnly ? "permissionMode: plan\n" : ""}---

`;
      files.push({
        path: `${layout.agentsDir}/${s.id}.${layout.agentExt}`,
        kind: "agent",
        content: frontmatter + ctx.renderSpecialistBody(s, layout),
        sizeLabel: "",
        status: "create",
      });
    }

    return files;
  }

  validate(files: PackFile[]): ValidationIssue[] {
    const issues: ValidationIssue[] = [];
    for (const f of files.filter((x) => x.kind === "agent")) {
      const fm = parseFrontmatterBlock(f.content);
      if (!fm.ok) {
        issues.push({ severity: "error", message: "Claude subagent .md missing YAML frontmatter.", file: f.path });
      } else {
        if (!fm.fields.name) issues.push({ severity: "error", message: "Claude frontmatter missing `name`.", file: f.path });
        if (!fm.fields.description) issues.push({ severity: "error", message: "Claude frontmatter missing `description`.", file: f.path });
      }
    }
    const claudeMd = files.find((f) => f.path === "CLAUDE.md");
    if (claudeMd && (!claudeMd.content.includes("<!-- agentforge-team:begin") || !claudeMd.content.includes("<!-- agentforge-team:end -->"))) {
      issues.push({ severity: "error", message: "CLAUDE.md block must be wrapped in agentforge-team begin/end delimiters.", file: "CLAUDE.md" });
    }
    return issues;
  }
}

class CursorAdapter implements PlatformAdapter {
  readonly id: PlatformId = "cursor";

  capabilities(): PlatformCapabilities {
    return {
      id: "cursor",
      label: "Cursor",
      supportsSubagents: true,
      supportsHandoffs: false,
      supportsSkills: true,
      supportsPathScoping: true,
      lastVerified: CAPABILITY_VERIFICATION.cursor.lastVerifiedAt,
      verifiedBy: CAPABILITY_VERIFICATION.cursor.verifiedBy,
      docsUrl: "https://docs.cursor.com/context/rules",
      notes: "Emits .cursor/rules/engineer-team-orchestrator.mdc plus .cursor/agents/<id>.md (or scoped .mdc rule fallback when toggle is enabled).",
    };
  }

  layout(useCursorRulesFallback = false): PlatformLayout {
    return {
      agentsDir: useCursorRulesFallback ? ".cursor/rules" : ".cursor/agents",
      skillsDir: ".cursor/skills",
      agentExt: useCursorRulesFallback ? "mdc" : "md",
      orchestratorFile: ".cursor/rules/engineer-team-orchestrator.mdc",
      orchestratorKind: "rules",
      supportsAgentFrontmatter: true,
      supportsSkills: true,
      capabilitiesNote: this.capabilities().notes,
    };
  }

  mapTools(neutralTools: string[]): ToolMappingResult {
    return mapToolSet(neutralTools, CURSOR_TOOL_MAP);
  }

  renderTeamFiles(ctx: AdapterRenderContext): PackFile[] {
    const fallback = Boolean(ctx.useCursorRulesFallback);
    const layout = this.layout(fallback);
    const files: PackFile[] = [];

    if (ctx.team.orchestrator) {
      const body = ctx.renderOrchestratorBody(ctx.team, ctx.activeSpecialists, ctx.repos);
      const mdc = `---
description: Engineer Team orchestrator routing and SDD handover rules
alwaysApply: true
---

${body}`;
      files.push({
        path: layout.orchestratorFile,
        kind: layout.orchestratorKind,
        content: mdc,
        sizeLabel: "",
        status: "create",
      });
    }

    for (const s of ctx.activeSpecialists) {
      const repoGlobs = s.repoIds.map((rid) => {
        const repo = ctx.repos.find((r) => r.id === rid);
        return repo ? `${repo.name}/**/*` : "**/*";
      });
      if (fallback) {
        const frontmatter = `---
description: ${s.name} (${s.id}) — ${s.mission.split(". ")[0]}
globs: ${repoGlobs.join(", ")}
alwaysApply: false
---

`;
        files.push({
          path: `${layout.agentsDir}/agent-${s.id}.mdc`,
          kind: "agent",
          content: frontmatter + ctx.renderSpecialistBody(s, layout),
          sizeLabel: "",
          status: "create",
        });
      } else {
        const mapped = this.mapTools(s.tools);
        const frontmatter = `---
name: ${s.id}
description: ${s.mission.split(". ")[0]}.
tools: ${mapped.mapped.join(", ")}
${s.readOnly ? "readOnly: true\n" : ""}---

`;
        files.push({
          path: `${layout.agentsDir}/${s.id}.${layout.agentExt}`,
          kind: "agent",
          content: frontmatter + ctx.renderSpecialistBody(s, layout),
          sizeLabel: "",
          status: "create",
        });
      }
    }

    return files;
  }

  validate(files: PackFile[]): ValidationIssue[] {
    const issues: ValidationIssue[] = [];
    for (const f of files.filter((x) => x.kind === "agent" || x.path.endsWith(".mdc"))) {
      const fm = parseFrontmatterBlock(f.content);
      if (!fm.ok) {
        issues.push({ severity: "error", message: "Cursor agent/rule file missing YAML frontmatter.", file: f.path });
      }
    }
    return issues;
  }
}

const ADAPTERS: Record<PlatformId, PlatformAdapter> = {
  copilot: new CopilotAdapter(),
  claude: new ClaudeAdapter(),
  cursor: new CursorAdapter(),
};

export function getPlatformAdapter(platform: PlatformId): PlatformAdapter {
  return ADAPTERS[platform];
}

export function listPlatformAdapters(): PlatformAdapter[] {
  return [ADAPTERS.copilot, ADAPTERS.claude, ADAPTERS.cursor];
}

export function renderGuardrailSummaryNote(roleId: string): string {
  return guardrailsFor(roleId)
    .map((g) => `- ${g.name} [${g.enforcement}]: ${g.rule}`)
    .join("\n");
}
