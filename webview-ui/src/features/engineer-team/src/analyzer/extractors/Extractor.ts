// Extractor contract. Every extractor emits findings backed by evidence or not at all.
import type { FsAdapter } from "../fs/FsAdapter";
import type { IndexedFile, ScanResult } from "../core/Scanner";
import type { Redactor } from "../core/Redactor";
import type {
  AnalyzerEvidence,
  AnalyzerFinding,
  AnalyzerFindingCategory,
  AnalyzerConfidence,
  ManifestFacts,
  RepoFacts,
  RouteFacts,
  ApiClientCallFacts,
  DataStoreFacts,
  EntityFacts,
  CiFacts,
  ContainerFacts,
  MonorepoPackageFacts,
  ModuleTreeNode,
  EntryPointFacts,
  RepoCommands,
  ProxyRuleFacts,
  ExternalServiceFacts,
} from "../core/types";

export interface RepoContext {
  repoId: string;
  label: string;
  rootPath: string;
  fs: FsAdapter;
  index: ScanResult;
  files: IndexedFile[];
  readText(path: string, maxBytes?: number): Promise<string>;
  /** Returns files matching a glob-like pattern (e.g. "**​/*.json", "src/**​/*.ts"). */
  glob(pattern: string): IndexedFile[];
  shared: SharedCaches;
  signal: AbortSignal;
  redactor: Redactor;
  warnings: (message: string) => void;
}

export interface SharedCaches {
  packageJson: Record<string, unknown> | null;
  packageJsonPath: string | null;
  manifests: ManifestFacts[];
  parsedYaml: Map<string, unknown>;
  parsedToml: Map<string, unknown>;
  parsedXml: Map<string, unknown>;
  parsedJson: Map<string, unknown>;
  languages: { name: string; files: number; lines: number; share: number }[];
  frameworks: { name: string; version?: string; kind: string; confidence: AnalyzerConfidence; evidencePath: string }[];
  entryPoints: EntryPointFacts[];
  commands: RepoCommands;
  serverRoutes: RouteFacts[];
  clientCalls: ApiClientCallFacts[];
  apiSpecs: RouteFacts[];
  frontendRoutes: RouteFacts[];
  dataStores: DataStoreFacts[];
  entities: EntityFacts[];
  tests: { frameworks: string[]; testFiles: number; sourceFiles: number; ratio: number; coverageConfig?: string; e2eDirs: string[] };
  ci: CiFacts[];
  containers: ContainerFacts[];
  envVarNames: string[];
  composeServices: string[];
  conventionDocs: { path: string; headings: string[] }[];
  secretFileNames: string[];
  monorepoPackages: MonorepoPackageFacts[];
  moduleTree: ModuleTreeNode;
  layering: string[];
  namingConventions: { kebab: number; camel: number; pascal: number; sampleSize: number };
  importAliases: { alias: string; target: string }[];
  proxies: ProxyRuleFacts[];
  baseUrls: string[];
  externalServices: ExternalServiceFacts[];
}

export interface FactSinkLike {
  evidence(path: string, lines?: string, excerpt?: string): AnalyzerEvidence;
  add(params: {
    category: AnalyzerFindingCategory;
    key: string;
    statement: string;
    evidence: AnalyzerEvidence[];
    confidence: AnalyzerConfidence;
  }): void;
  all(): AnalyzerFinding[];
}

export interface Extractor {
  id: string;
  weight: number;
  appliesTo(ctx: RepoContext): boolean;
  run(ctx: RepoContext, out: FactSinkLike): Promise<void>;
}

// ---- shared parse helpers (cached) -----------------------------------------

export async function readJson(ctx: RepoContext, path: string): Promise<Record<string, unknown> | null> {
  if (ctx.shared.parsedJson.has(path)) return ctx.shared.parsedJson.get(path) as Record<string, unknown> | null;
  let parsed: Record<string, unknown> | null = null;
  try {
    const raw = await ctx.readText(path, 2 * 1024 * 1024);
    parsed = JSON.parse(raw) as Record<string, unknown>;
  } catch {
    parsed = null;
  }
  ctx.shared.parsedJson.set(path, parsed);
  return parsed;
}

export async function readYaml(ctx: RepoContext, path: string): Promise<unknown | null> {
  if (ctx.shared.parsedYaml.has(path)) return ctx.shared.parsedYaml.get(path);
  let parsed: unknown = null;
  try {
    const { parse: parseYaml } = await import("yaml");
    const raw = await ctx.readText(path);
    parsed = parseYaml(raw);
  } catch {
    parsed = null;
  }
  ctx.shared.parsedYaml.set(path, parsed);
  return parsed;
}

export async function readToml(ctx: RepoContext, path: string): Promise<Record<string, unknown> | null> {
  if (ctx.shared.parsedToml.has(path)) return ctx.shared.parsedToml.get(path) as Record<string, unknown> | null;
  let parsed: Record<string, unknown> | null = null;
  try {
    const { parse: parseToml } = await import("smol-toml");
    const raw = await ctx.readText(path);
    parsed = parseToml(raw) as Record<string, unknown>;
  } catch {
    parsed = null;
  }
  ctx.shared.parsedToml.set(path, parsed);
  return parsed;
}

export async function readXml(ctx: RepoContext, path: string): Promise<unknown | null> {
  if (ctx.shared.parsedXml.has(path)) return ctx.shared.parsedXml.get(path);
  let parsed: unknown = null;
  try {
    const { XMLParser } = await import("fast-xml-parser");
    const raw = await ctx.readText(path);
    parsed = new XMLParser({ ignoreAttributes: false }).parse(raw);
  } catch {
    parsed = null;
  }
  ctx.shared.parsedXml.set(path, parsed);
  return parsed;
}

export async function readJsonc(ctx: RepoContext, path: string): Promise<Record<string, unknown> | null> {
  if (ctx.shared.parsedJson.has(path)) return ctx.shared.parsedJson.get(path) as Record<string, unknown> | null;
  let parsed: Record<string, unknown> | null = null;
  try {
    const { parse: parseJsonc, stripComments } = await import("jsonc-parser");
    const raw = await ctx.readText(path);
    const errors: import("jsonc-parser").ParseError[] = [];
    parsed = parseJsonc(stripComments(raw), errors, { allowTrailingComma: true }) as Record<string, unknown>;
    if (errors.length > 0) parsed = null;
  } catch {
    parsed = null;
  }
  ctx.shared.parsedJson.set(path, parsed);
  return parsed;
}

// Extract line range of a matched substring inside a source file.
export function lineRangeOf(source: string, matchIndex: number, matchLength: number): { start: number; end: number } {
  const before = source.slice(0, matchIndex);
  const start = before.split("\n").length;
  const end = start + source.slice(matchIndex, matchIndex + matchLength).split("\n").length - 1;
  return { start, end };
}
