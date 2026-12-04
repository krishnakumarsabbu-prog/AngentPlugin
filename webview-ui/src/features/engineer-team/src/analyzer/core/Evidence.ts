// Finding and evidence builders with stable content-hashed ids.
import { createHash } from "./Hash";
import type { AnalyzerEvidence, AnalyzerFinding, AnalyzerFindingCategory, AnalyzerConfidence } from "./types";

export function stableFindingId(repoId: string, category: string, key: string, statement: string): string {
  return `f-${createHash(`${repoId}::${category}::${key}::${statement}`).slice(0, 12)}`;
}

export class FactSink {
  private findings: AnalyzerFinding[] = [];
  private repoId: string;
  private extractorId: string;
  private redact: (text: string) => string;

  constructor(repoId: string, extractorId: string, redact: (text: string) => string) {
    this.repoId = repoId;
    this.extractorId = extractorId;
    this.redact = redact;
  }

  evidence(path: string, lines?: string, excerpt?: string): AnalyzerEvidence {
    return {
      repoId: this.repoId,
      path,
      lines: lines && lines !== "n/a" ? lines : undefined,
      excerpt: excerpt ? this.redact(excerpt) : undefined,
      extractorId: this.extractorId,
    };
  }

  add(params: {
    category: AnalyzerFindingCategory;
    key: string;
    statement: string;
    evidence: AnalyzerEvidence[];
    confidence: AnalyzerConfidence;
  }): void {
    if (params.evidence.length === 0) return; // no evidence, no finding
    const id = stableFindingId(this.repoId, params.category, params.key, params.statement);
    const normStmt = params.statement.trim().toLowerCase();
    if (
      this.findings.some(
        (f) => f.id === id || (f.category === params.category && f.statement.trim().toLowerCase() === normStmt),
      )
    ) {
      return;
    }
    this.findings.push({
      id,
      repoId: this.repoId,
      category: params.category,
      statement: params.statement,
      evidence: params.evidence,
      confidence: params.confidence,
      source: "extractor",
      status: "proposed",
    });
  }

  all(): AnalyzerFinding[] {
    return [...this.findings].sort((a, b) => a.id.localeCompare(b.id));
  }
}
