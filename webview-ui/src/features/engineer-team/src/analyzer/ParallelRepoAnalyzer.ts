// ParallelRepoAnalyzer: public entry point. Runs extractors over one or more
// repos with bounded concurrency, weighted progress, and cancellation.
import { Scanner, DEFAULT_CAPS, type ScannerCaps } from "./core/Scanner";
import { Redactor } from "./core/Redactor";
import { ProgressTracker, type ProgressEvent } from "./core/Progress";
import { FactSink } from "./core/Evidence";
import { WorkerPool } from "./core/WorkerPool";
import { CrossRepoLinker } from "./linking/CrossRepoLinker";
import type { FsAdapter } from "./fs/FsAdapter";
import type {
  AnalysisResult, RepoFacts, AnalyzerFinding, Warning, ManifestFacts, RepoCommands, FrameworkFacts,
} from "./core/types";
import { ANALYZER_VERSION } from "./core/types";
import type { RepoContext, SharedCaches, Extractor } from "./extractors/Extractor";import { LanguageExtractor } from "./extractors/LanguageExtractor";
import { ManifestExtractor } from "./extractors/ManifestExtractor";
import { FrameworkExtractor } from "./extractors/FrameworkExtractor";
import { CommandExtractor } from "./extractors/CommandExtractor";
import { EntryPointExtractor } from "./extractors/EntryPointExtractor";
import { TopologyExtractor } from "./extractors/TopologyExtractor";
import { ApiSurfaceExtractor } from "./extractors/ApiSurfaceExtractor";
import { DataExtractor } from "./extractors/DataExtractor";
import { PatternExtractor } from "./extractors/PatternExtractor";
import { TestingExtractor } from "./extractors/TestingExtractor";
import { DevOpsExtractor } from "./extractors/DevOpsExtractor";
import { SecurityExtractor } from "./extractors/SecurityExtractor";
import { ConventionDocsExtractor } from "./extractors/ConventionDocsExtractor";
import { MemoryFsAdapter } from "./fs/MemoryFsAdapter";

export { ANALYZER_VERSION };

export interface AnalyzeRepoInput {
  repoId: string;
  label: string;
  rootPath: string;
  fs: FsAdapter;
}

export interface AnalyzerOptions {
  caps?: Partial<ScannerCaps>;
  userIgnores?: string[];
  signal?: AbortSignal;
  onProgress?: (event: ProgressEvent) => void;
  parallelRepos?: number;
  fileConcurrency?: number;
}

export const EXTRACTORS: Extractor[] = [
  new ManifestExtractor(),
  new FrameworkExtractor(),
  new CommandExtractor(),
  new LanguageExtractor(),
  new EntryPointExtractor(),
  new TopologyExtractor(),
  new ApiSurfaceExtractor(),
  new DataExtractor(),
  new PatternExtractor(),
  new TestingExtractor(),
  new DevOpsExtractor(),
  new SecurityExtractor(),
  new ConventionDocsExtractor(),
];

function emptySharedCaches(): SharedCaches {
  return {
    packageJson: null,
    packageJsonPath: null,
    manifests: [],
    parsedYaml: new Map(),
    parsedToml: new Map(),
    parsedXml: new Map(),
    parsedJson: new Map(),
    languages: [],
    frameworks: [],
    entryPoints: [],
    commands: { sources: [] },
    serverRoutes: [],
    clientCalls: [],
    apiSpecs: [],
    frontendRoutes: [],
    dataStores: [],
    entities: [],
    tests: { frameworks: [], testFiles: 0, sourceFiles: 0, ratio: 0, e2eDirs: [] },
    ci: [],
    containers: [],
    envVarNames: [],
    composeServices: [],
    conventionDocs: [],
    secretFileNames: [],
    monorepoPackages: [],
    moduleTree: { name: ".", path: "", children: [] },
    layering: [],
    namingConventions: { kebab: 0, camel: 0, pascal: 0, sampleSize: 0 },
    importAliases: [],
    proxies: [],
    baseUrls: [],
    externalServices: [],
  };
}

// ApiSurfaceExtractor needs a finalize pass; wrap it to expose the interface.
class ApiSurfaceWithFinalize implements Extractor {
  readonly id = "api";
  readonly weight = 3;
  private inner = new ApiSurfaceExtractor();

  appliesTo(_ctx: RepoContext): boolean {
    return this.inner.appliesTo();
  }

  async run(ctx: RepoContext, out: FactSink): Promise<void> {
    await this.inner.run(ctx, out);
    this.inner.finalize(ctx, out);
  }
}

export async function analyzeRepos(
  input: AnalyzeRepoInput[],
  _fs: FsAdapter | undefined,
  options: AnalyzerOptions = {},
): Promise<AnalysisResult> {
  const started = new Date().toISOString();
  const startTime = Date.now();
  const signal = options.signal ?? new AbortController().signal;
  const redactor = new Redactor();
  const warnings: Warning[] = [];

  const jobId = `job-${startTime}-${Math.random().toString(36).slice(2, 8)}`;
  const repoWeight = 1 / Math.max(1, input.length);
  const repoWeights = Object.fromEntries(input.map((r) => [r.repoId, repoWeight]));
  const tracker = new ProgressTracker(jobId, repoWeights, signal);
  if (options.onProgress) tracker.onProgress(options.onProgress);

  const findings: AnalyzerFinding[] = [];
  const repos: RepoFacts[] = [];
  const commandsMap: Record<string, RepoCommands> = {};

  let filesScanned = 0;
  let filesSkipped = 0;
  let bytesRead = 0;

  const extractorSet: Extractor[] = [
    ...EXTRACTORS.filter((e) => e.id !== "api"),
    new ApiSurfaceWithFinalize(),
  ];

  const pool = new WorkerPool(options.parallelRepos ?? Math.min(input.length, 4), signal);

  const analyzeOne = async (repo: AnalyzeRepoInput): Promise<void> => {
    if (signal.aborted) return;
    try {
      const scanner = new Scanner(repo.fs, { caps: options.caps, userIgnores: options.userIgnores, isGit: false });
      const index = await scanner.scan({ indexContents: true });
      filesScanned += index.files.length;
      filesSkipped += index.ignoredCount;
      for (const reason of index.truncatedReasons) {
        warnings.push({ repoId: repo.repoId, message: reason, severity: "info", code: "scan-truncated" });
        tracker.addWarning(reason, repo.repoId);
      }
      if (index.secretFileNames.length > 0) {
        const msg = `Skipped ${index.secretFileNames.length} secret file(s) (contents never read)`;
        warnings.push({
          repoId: repo.repoId,
          message: msg,
          severity: "info",
          code: "secret-files-skipped",
          details: index.secretFileNames,
        });
        tracker.addWarning(msg, repo.repoId);
      }

      const shared = emptySharedCaches();
      shared.secretFileNames = index.secretFileNames;

      const ctx: RepoContext = {
        repoId: repo.repoId,
        label: repo.label,
        rootPath: repo.rootPath,
        fs: repo.fs,
        index,
        files: index.files,
        readText: async (path: string, maxBytes = 1024 * 1024) => {
          if (Redactor.isSecretFile(path)) throw new Error(`Secret file contents are never read: ${path}`);
          bytesRead += maxBytes;
          return repo.fs.readText(path, maxBytes);
        },
        glob: (pattern: string) => globMatch(index.files, pattern) as typeof index.files,
        shared,
        signal,
        redactor,
        warnings: (message: string) => {
          warnings.push({ repoId: repo.repoId, message, severity: "warning" });
          tracker.addWarning(message, repo.repoId);
        },
      };

      // Pre-scan for manifests so all extractors can rely on them.
      const manifestExt = extractorSet.find((e) => e.id === "manifest")!;
      const manifestSink = new FactSink(repo.repoId, "manifest", (t) => redactor.redact(t));
      if (manifestExt.appliesTo(ctx)) await manifestExt.run(ctx, manifestSink);
      tracker.setPhase(repo.repoId, "Reading manifests");
      tracker.addUnits(repo.repoId, repoWeight * 0.2);

      const rest = extractorSet.filter((e) => e.id !== "manifest");
      const sink = new FactSink(repo.repoId, "extractor", (t) => redactor.redact(t));
      for (const ext of rest) {
        if (signal.aborted) return;
        tracker.setPhase(repo.repoId, phaseLabelFor(ext.id, repo.label));
        if (ext.appliesTo(ctx)) {
          try {
            await ext.run(ctx, sink);
          } catch (err) {
            if (signal.aborted) return;
            warnings.push({ repoId: repo.repoId, message: `Extractor ${ext.id} failed: ${err instanceof Error ? err.message : String(err)}`, severity: "warning" });
            tracker.addWarning(`Extractor ${ext.id} failed; continuing.`, repo.repoId);
          }
        }
        tracker.addUnits(repo.repoId, (repoWeight * 0.8) / rest.length);
      }

      findings.push(...manifestSink.all(), ...sink.all());

      // RepoFacts
      const repoFacts: RepoFacts = {
        repoId: repo.repoId,
        label: repo.label,
        rootPath: repo.rootPath,
        isGit: index.files.some((f) => f.path === ".git/config" || f.path.startsWith(".git/")) || false,
        languages: shared.languages,
        manifests: shared.manifests,
        frameworks: shared.frameworks as FrameworkFacts[],
        entryPoints: shared.entryPoints,
        moduleTree: [shared.moduleTree],
        layering: shared.layering,
        monorepoPackages: shared.monorepoPackages,
        serverRoutes: shared.serverRoutes,
        clientCalls: shared.clientCalls,
        apiSpecs: shared.apiSpecs,
        frontendRoutes: shared.frontendRoutes,
        dataStores: shared.dataStores,
        entities: shared.entities,
        tests: shared.tests,
        ci: shared.ci,
        containers: shared.containers,
        envVarNames: shared.envVarNames,
        conventionDocs: shared.conventionDocs,
        secretFileNames: shared.secretFileNames,
        namingConventions: shared.namingConventions,
        importAliases: shared.importAliases,
        proxies: shared.proxies,
        baseUrls: shared.baseUrls,
        externalServices: shared.externalServices,
        sizeLabel: `${index.files.length} files`,
      };
      repos.push(repoFacts);
      commandsMap[repo.repoId] = shared.commands;
    } catch (err) {
      if (!signal.aborted) {
        warnings.push({
          repoId: repo.repoId,
          message: `Repo analysis failed: ${err instanceof Error ? err.message : String(err)}`,
          severity: "error",
          code: "repo-scan-failed",
        });
        tracker.addWarning(`Repo analysis failed: ${err instanceof Error ? err.message : String(err)}`, repo.repoId);
      }
    }
  };

  await pool.run(input.map((repo) => () => analyzeOne(repo)));

  // Cross-repo linking
  tracker.setPhase(input[0]?.repoId ?? "", "Cross-repo linking");
  const linker = new CrossRepoLinker();
  const clientCalls: Record<string, RepoFacts["clientCalls"]> = {};
  const serverRoutes: Record<string, RepoFacts["serverRoutes"]> = {};
  const apiSpecs: Record<string, RepoFacts["apiSpecs"]> = {};
  const envVarNames: Record<string, string[]> = {};
  const composeServices: Record<string, string[]> = {};
  const dataStores: Record<string, RepoFacts["dataStores"]> = {};
  const manifests: Record<string, ManifestFacts[]> = {};
  for (const r of repos) {
    clientCalls[r.repoId] = r.clientCalls;
    serverRoutes[r.repoId] = r.serverRoutes;
    apiSpecs[r.repoId] = r.apiSpecs;
    envVarNames[r.repoId] = r.envVarNames;
    composeServices[r.repoId] = r.containers
      .filter((c) => c.kind === "compose")
      .map((c) => c.detail)
      .flatMap((d) => d.replace(/^services:\s*/i, "").split(/,\s*/).filter(Boolean));
    dataStores[r.repoId] = r.dataStores;
    manifests[r.repoId] = r.manifests;
  }
  const { links, graph, warnings: linkWarnings } = linker.link({
    repos, clientCalls, serverRoutes, apiSpecs, envVarNames, composeServices, dataStores, manifests,
  });
  warnings.push(...linkWarnings);

  if (!signal.aborted) tracker.finish();

  return {
    analyzerVersion: ANALYZER_VERSION,
    startedAt: started,
    finishedAt: new Date().toISOString(),
    repos: repos.sort((a, b) => a.repoId.localeCompare(b.repoId)),
    findings: findings.sort((a, b) => a.id.localeCompare(b.id)),
    crossRepoLinks: links,
    dependencyGraph: graph,
    commands: commandsMap,
    warnings,
    stats: {
      filesScanned,
      filesSkipped,
      bytesRead,
      durationMs: Date.now() - startTime,
    },
  };
}

function phaseLabelFor(extractorId: string, repoLabel: string): string {
  const labels: Record<string, string> = {
    manifest: `Reading manifests in ${repoLabel}`,
    framework: "Detecting frameworks",
    command: "Deriving canonical commands",
    language: "Measuring language share",
    entrypoint: "Locating entry points",
    topology: "Mapping module topology",
    api: "Detecting API routes and clients",
    data: "Parsing data models and stores",
    pattern: "Inferring code conventions",
    testing: "Discovering test frameworks",
    devops: "Reading CI and container config",
    security: "Scanning security surface",
    "convention-docs": "Reading project documentation",
  };
  return labels[extractorId] ?? `Extracting ${extractorId}`;
}

// Very small glob helper supporting ** and * path patterns.
export function globMatch(files: { path: string }[], pattern: string): { path: string }[] {
  const regex = new RegExp(
    "^" + pattern
      .split("/")
      .map((seg) => {
        if (seg === "**") return "(?:[^/]+/)*[^/]*";
        return seg.replace(/\*/g, "[^/]*").replace(/\?/g, "[^/]");
      })
      .join("/") + "$",
  );
  return files.filter((f) => regex.test(f.path));
}

// Re-export for tests.
export { MemoryFsAdapter, DEFAULT_CAPS };
