// Analyzer output model. All shapes are deterministic: ids are content-hashed,
// lists are sorted, and excerpts are always redacted before being stored.

export type AnalyzerConfidence = "high" | "medium" | "low";

export type AnalyzerFindingCategory =
  | "tech"
  | "architecture"
  | "pattern"
  | "convention"
  | "api"
  | "data"
  | "security"
  | "testing"
  | "devops"
  | "risk"
  | "command";

export interface AnalyzerEvidence {
  repoId: string;
  path: string;
  lines?: string;
  excerpt?: string; // redacted, max 200 chars
  extractorId: string;
}

export interface AnalyzerFinding {
  id: string;
  repoId: string;
  category: AnalyzerFindingCategory;
  statement: string;
  evidence: AnalyzerEvidence[];
  confidence: AnalyzerConfidence;
  source: "extractor" | "inference";
  status: "proposed";
}

export type WarningSeverity = "error" | "warning" | "info";

export interface Warning {
  repoId?: string;
  message: string;
  severity: WarningSeverity;
  code?: string;
  details?: string[];
  hint?: string;
}

export interface LanguageShareFacts {
  name: string;
  files: number;
  lines: number;
  share: number; // 0-100 by line count
}

export interface ManifestFacts {
  kind: string; // "npm" | "maven" | "gradle" | "pip" | "poetry" | "go" | "cargo" | "nuget" | "composer"
  path: string;
  name?: string;
  version?: string;
  dependencies: { name: string; version?: string; dev: boolean }[];
  scripts?: Record<string, string>;
  workspaces?: string[];
  engines?: Record<string, string>;
  moduleType?: string;
  javaVersion?: string;
  modules?: string[];
  rawEvidencePath: string;
}

export interface FrameworkFacts {
  name: string;
  version?: string;
  kind: "framework" | "ui" | "state" | "server" | "orm" | "tooling";
  confidence: AnalyzerConfidence;
  evidencePath: string;
}

export interface EntryPointFacts {
  kind: string; // "main" | "http" | "app-dir" | "docker-cmd" | "cli"
  path?: string;
  detail: string;
  confidence: AnalyzerConfidence;
}

export interface ModuleTreeNode {
  name: string;
  path: string;
  children: ModuleTreeNode[];
}

export interface RouteFacts {
  method?: string;
  pathTemplate: string; // normalized, e.g. /orders/{}
  rawPath: string;
  framework: string;
  sourcePath: string;
  lines?: string;
  kind: "server" | "client" | "frontend" | "spec";
}

export interface DataStoreFacts {
  kind: "database" | "cache" | "search" | "queue" | "topic";
  name: string; // engine or entity name
  detail?: string;
  confidence: AnalyzerConfidence;
  evidencePath: string;
}

export interface EntityFacts {
  name: string;
  sourcePath: string;
  lines?: string;
  fields: string[];
  confidence: AnalyzerConfidence;
}

export interface TestFacts {
  frameworks: string[];
  testFiles: number;
  sourceFiles: number;
  ratio: number; // test-to-source ratio, 2 decimals
  coverageConfig?: string;
  e2eDirs: string[];
}

export interface CiFacts {
  platform: "github-actions" | "gitlab-ci" | "azure-pipelines" | "jenkins" | "circleci";
  path: string;
  triggers: string[];
  jobs: string[];
  runSteps: string[];
}

export interface ContainerFacts {
  kind: "dockerfile" | "compose" | "kubernetes" | "helm" | "terraform" | "bicep";
  path: string;
  detail: string;
  confidence: AnalyzerConfidence;
}

export interface MonorepoPackageFacts {
  name: string;
  path: string;
  kind: "npm-workspaces" | "pnpm" | "turborepo" | "nx" | "lerna" | "maven-module" | "gradle-include";
}

export interface CommandFacts {
  kind: "build" | "test" | "lint" | "run" | "dev";
  command: string;
  detail?: string;
  evidence: AnalyzerEvidence[];
}

export interface RepoCommands {
  build?: CommandFacts;
  test?: CommandFacts;
  lint?: CommandFacts;
  run?: CommandFacts;
  dev?: CommandFacts;
  sources: AnalyzerEvidence[];
}

export interface ApiClientCallFacts {
  method?: string;
  pathTemplate: string;
  rawPath: string;
  sourcePath: string;
  lines?: string;
  library: string;
  isExternal?: boolean;
  externalHost?: string;
}

export interface ProxyRuleFacts {
  prefix: string;
  target: string;
  sourcePath: string;
}

export interface ExternalServiceFacts {
  name: string;
  kind: "api" | "auth" | "payments" | "storage" | "ai" | "baas";
  host?: string;
  evidencePath: string;
}

export interface RepoFacts {
  repoId: string;
  label: string;
  rootPath: string;
  isGit: boolean;
  languages: LanguageShareFacts[];
  manifests: ManifestFacts[];
  frameworks: FrameworkFacts[];
  entryPoints: EntryPointFacts[];
  moduleTree: ModuleTreeNode[];
  layering: string[];
  monorepoPackages: MonorepoPackageFacts[];
  serverRoutes: RouteFacts[];
  clientCalls: ApiClientCallFacts[];
  apiSpecs: RouteFacts[];
  frontendRoutes: RouteFacts[];
  dataStores: DataStoreFacts[];
  entities: EntityFacts[];
  tests: TestFacts;
  ci: CiFacts[];
  containers: ContainerFacts[];
  envVarNames: string[];
  conventionDocs: { path: string; headings: string[] }[];
  secretFileNames: string[]; // names only, never contents
  namingConventions: { kebab: number; camel: number; pascal: number; sampleSize: number };
  importAliases: { alias: string; target: string }[];
  proxies?: ProxyRuleFacts[];
  baseUrls?: string[];
  externalServices?: ExternalServiceFacts[];
  sizeLabel: string;
}

export interface CrossRepoLink {
  id: string;
  fromRepoId: string;
  toRepoId: string;
  kind: "http" | "contract" | "event" | "database" | "package" | "external";
  detail: string;
  evidence: AnalyzerEvidence[];
  confidence: AnalyzerConfidence;
}

export interface DependencyGraph {
  nodes: { repoId: string; role: string }[];
  edges: {
    from: string; // consumer
    to: string; // provider
    kind: CrossRepoLink["kind"];
    evidence: AnalyzerEvidence[];
    confidence: AnalyzerConfidence;
  }[];
}

export interface AnalysisStats {
  filesScanned: number;
  filesSkipped: number;
  bytesRead: number;
  durationMs: number;
}

export interface AnalysisResult {
  analyzerVersion: string;
  startedAt: string;
  finishedAt: string;
  repos: RepoFacts[];
  findings: AnalyzerFinding[];
  crossRepoLinks: CrossRepoLink[];
  dependencyGraph: DependencyGraph;
  commands: Record<string, RepoCommands>;
  warnings: Warning[];
  stats: AnalysisStats;
}

export const ANALYZER_VERSION = "1.0.0";

export type RepoRole = "frontend" | "backend" | "library" | "contracts" | "infra" | "unknown";

export function repoRole(repo: RepoFacts): RepoRole {
  if (repo.frameworks.some((f) => ["React", "Vue", "Angular", "Svelte", "Next.js", "Nuxt"].includes(f.name))) {
    return "frontend";
  }
  if (repo.frameworks.some((f) => ["Express", "Fastify", "NestJS", "Koa", "FastAPI", "Flask", "Django", "Spring Boot", "ASP.NET", "Gin"].includes(f.name))) {
    return "backend";
  }
  if (repo.manifests.some((m) => m.kind === "npm" && m.workspaces?.length)) return "library";
  if (repo.languages.some((l) => ["HCL", "YAML"].includes(l.name)) && repo.containers.length > 0) return "infra";
  if (repo.apiSpecs.length > 0 && repo.serverRoutes.length === 0 && repo.clientCalls.length === 0) return "contracts";
  return "unknown";
}

// Normalize path parameters only (keeps /api, /v1 prefixes): used for RepoFacts.
export function normalizeRouteTemplate(raw: string): string {
  let p = raw.trim().replace(/^https?:\/\/[^/]+/i, "");
  p = p.replace(/:id\b/g, "{}");
  p = p.replace(/\$\{[^}]*\}/g, "{}");
  p = p.replace(/\{[^}:]*\}/g, "{}");
  p = p.replace(/<[^:>]*>/g, "{}");
  p = p.replace(/:([a-zA-Z_][a-zA-Z0-9_]*)/g, "{}");
  p = p.replace(/\([^)]*\)/g, "");
  p = p.replace(/\/{2,}/g, "/");
  if (p.length > 1 && p.endsWith("/")) p = p.slice(0, -1);
  return p || "/";
}

// Full normalization: parameters plus common prefix stripping. Used when
// matching client calls against server routes and specs.
export function normalizeApiPath(raw: string): string {
  let p = normalizeRouteTemplate(raw);
  // a leading "{}" segment comes from a template-literal base URL: drop it
  p = p.replace(/^\{\}\//, "/");
  // strip common prefixes, repeatedly (/api/v1/orders -> /orders)
  let stripped = true;
  while (stripped) {
    stripped = false;
    for (const prefix of ["/api", "/v1", "/v2"]) {
      if (p.startsWith(prefix + "/")) {
        p = p.slice(prefix.length);
        stripped = true;
        break;
      }
    }
  }
  return p || "/";
}
