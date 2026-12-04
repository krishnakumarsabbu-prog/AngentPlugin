// ExistingAssetsReader (spec 15.4): reads AgentForge's existing agents, skills,
// and personas read-only from any FsAdapter. Never fails if directories are absent.

import type { FsAdapter } from "../fs/FsAdapter";

export interface ExistingAssetTemplate {
  kind: "agent" | "skill" | "persona";
  id: string;
  name: string;
  description: string;
  sourcePath: string;
  keywords: string[];
  excerpt: string;
}

function parseFrontmatter(raw: string): { meta: Record<string, string>; body: string } {
  const m = raw.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  if (!m) return { meta: {}, body: raw };
  const meta: Record<string, string> = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([a-zA-Z0-9_-]+):\s*(.+)$/);
    if (kv) meta[kv[1].trim()] = kv[2].trim().replace(/^['"]|['"]$/g, "");
  }
  return { meta, body: m[2] };
}

function extractKeywords(text: string): string[] {
  const tokens = text
    .toLowerCase()
    .split(/[^a-z0-9+-]+/)
    .filter((w) => w.length >= 3);
  return [...new Set(tokens)].slice(0, 20);
}

export class ExistingAssetsReader {
  async readFromFs(fs: FsAdapter): Promise<ExistingAssetTemplate[]> {
    const assets: ExistingAssetTemplate[] = [];

    // 1. .github/agents/*.agent.md and .claude/agents/*.md
    for (const dir of [".github/agents", ".claude/agents"]) {
      const entries = await this.safeListDir(fs, dir);
      for (const entry of entries) {
        if (!entry.isFile || !entry.name.endsWith(".md")) continue;
        const raw = await this.safeRead(fs, entry.path);
        if (!raw) continue;
        const { meta, body } = parseFrontmatter(raw);
        const id = entry.name.replace(/\.agent\.md$|\.md$/, "");
        const name = meta.name || id;
        const description = meta.description || body.trim().split("\n")[0]?.slice(0, 140) || "";
        assets.push({
          kind: "agent",
          id,
          name,
          description,
          sourcePath: entry.path,
          keywords: extractKeywords(`${id} ${name} ${description}`),
          excerpt: body.trim().slice(0, 320),
        });
      }
    }

    // 2. skills/*/SKILL.md, .github/skills/*/SKILL.md, .claude/skills/*/SKILL.md
    for (const dir of ["skills", ".github/skills", ".claude/skills"]) {
      const subdirs = await this.safeListDir(fs, dir);
      for (const sub of subdirs) {
        if (!sub.isDirectory) continue;
        const skillPath = `${sub.path}/SKILL.md`;
        const raw = await this.safeRead(fs, skillPath);
        if (!raw) continue;
        const { meta, body } = parseFrontmatter(raw);
        const id = meta.name || sub.name;
        const description = meta.description || body.trim().split("\n")[0]?.slice(0, 140) || "";
        assets.push({
          kind: "skill",
          id,
          name: id,
          description,
          sourcePath: skillPath,
          keywords: extractKeywords(`${id} ${description}`),
          excerpt: body.trim().slice(0, 320),
        });
      }
    }

    // 3. .agentforge/persona/*.json
    const personaEntries = await this.safeListDir(fs, ".agentforge/persona");
    for (const entry of personaEntries) {
      if (!entry.isFile || !entry.name.endsWith(".json") || entry.name === "versions.json") continue;
      const raw = await this.safeRead(fs, entry.path);
      if (!raw) continue;
      try {
        const parsed = JSON.parse(raw) as { id?: string; name?: string; description?: string; personas?: string[] };
        const id = parsed.id || entry.name.replace(/\.json$/, "");
        const name = parsed.name || id;
        const description = parsed.description || (parsed.personas ? `Personas: ${parsed.personas.join(", ")}` : "");
        assets.push({
          kind: "persona",
          id,
          name,
          description,
          sourcePath: entry.path,
          keywords: extractKeywords(`${id} ${name} ${description}`),
          excerpt: description.slice(0, 320),
        });
      } catch {
        // ignore invalid persona json
      }
    }

    return assets;
  }

  private async safeListDir(fs: FsAdapter, path: string) {
    try {
      return await fs.listDir(path);
    } catch {
      return [];
    }
  }

  private async safeRead(fs: FsAdapter, path: string): Promise<string | null> {
    try {
      return await fs.readText(path, 64 * 1024);
    } catch {
      return null;
    }
  }
}
