// Language detection by extension with line counts (share per language).
import type { Extractor, RepoContext, FactSinkLike } from "./Extractor";
import type { LanguageShareFacts } from "../core/types";

export class LanguageExtractor implements Extractor {
  readonly id = "language";
  readonly weight = 1;

  appliesTo(): boolean {
    return true;
  }

  async run(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    const linesByLang = new Map<string, { lines: number; files: number }>();
    let totalLines = 0;
    for (const file of ctx.files) {
      ctx.signal.throwIfAborted();
      if (!isCountableLanguage(file.language)) continue;
      let lines = 0;
      try {
        const text = await ctx.readText(file.path, 256 * 1024);
        lines = text.split("\n").length;
      } catch {
        continue;
      }
      const entry = linesByLang.get(file.language) ?? { lines: 0, files: 0 };
      entry.lines += lines;
      entry.files += 1;
      linesByLang.set(file.language, entry);
      totalLines += lines;
    }

    const shares: LanguageShareFacts[] = [...linesByLang.entries()]
      .map(([name, v]) => ({
        name,
        files: v.files,
        lines: v.lines,
        share: totalLines > 0 ? Math.round((v.lines / totalLines) * 1000) / 10 : 0,
      }))
      .sort((a, b) => b.lines - a.lines);

    ctx.shared.languages = shares;

    const top = shares.slice(0, 3).map((s) => `${s.name} ${s.share}%`);
    if (top.length > 0) {
      out.add({
        category: "tech",
        key: `languages:${shares[0].name}`,
        statement: `Primary languages by line share: ${top.join(", ")}.`,
        evidence: [out.evidence(ctx.files[0]?.path ?? ".", undefined, undefined)].filter((e) => e.path !== "."),
        confidence: "high",
      });
    }
  }
}

function isCountableLanguage(lang: string): boolean {
  return !["JSON", "YAML", "TOML", "XML", "Markdown", "Other"].includes(lang);
}
