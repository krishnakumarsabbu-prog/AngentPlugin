// Sandboxed read-only traversal with ignore rules, caps, binary detection.
import ignore, { type Ignore } from "ignore";
import type { FsAdapter, DirEntry } from "../fs/FsAdapter";
import { extname } from "./PathGuard";
import { Redactor } from "./Redactor";

export interface ScannerCaps {
  maxFileSizeBytes: number;
  maxFiles: number;
  maxDepth: number;
  timeBudgetMs: number;
}

export const DEFAULT_CAPS: ScannerCaps = {
  maxFileSizeBytes: 1024 * 1024,
  maxFiles: 20_000,
  maxDepth: 25,
  timeBudgetMs: 120_000,
};

const DEFAULT_IGNORES = [
  "node_modules", ".git", "dist", "build", "out", "target", "bin", "obj",
  ".next", ".nuxt", "coverage", ".venv", "venv", "__pycache__", ".gradle",
  ".idea", ".vscode", "vendor",
];

const BINARY_EXTENSIONS = new Set([
  ".png", ".jpg", ".jpeg", ".gif", ".webp", ".ico", ".bmp", ".tiff",
  ".woff", ".woff2", ".ttf", ".otf", ".eot",
  ".zip", ".gz", ".tar", ".rar", ".7z", ".bz2",
  ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx",
  ".exe", ".dll", ".so", ".dylib", ".a", ".lib",
  ".jar", ".class", ".war", ".ear",
  ".pyc", ".pyo", ".wasm",
  ".mp3", ".mp4", ".mov", ".avi", ".mkv", ".wav",
  ".db", ".sqlite", ".sqlite3",
  ".lock",
]);

const MINIFIED_EXTENSIONS = new Set([".min.js", ".min.css", ".bundle.js", ".map"]);

export interface IndexedFile {
  path: string; // repo-relative
  size: number;
  ext: string;
  language: string;
  isTest: boolean;
}

export interface ScanResult {
  files: IndexedFile[];
  candidateCount: number; // pre-pass count used for progress weighting
  ignoredCount: number;
  truncatedReasons: string[];
  secretFileNames: string[];
  gitignoreRules: Ignore | null;
}

export interface ScanOptions {
  caps?: Partial<ScannerCaps>;
  userIgnores?: string[];
  isGit?: boolean;
}

function languageFor(ext: string, path: string): string {
  const map: Record<string, string> = {
    ".ts": "TypeScript", ".tsx": "TypeScript", ".mts": "TypeScript", ".cts": "TypeScript",
    ".js": "JavaScript", ".jsx": "JavaScript", ".mjs": "JavaScript", ".cjs": "JavaScript",
    ".py": "Python", ".java": "Java", ".kt": "Kotlin", ".kts": "Kotlin", ".scala": "Scala",
    ".cs": "C#", ".go": "Go", ".rs": "Rust", ".rb": "Ruby", ".php": "PHP", ".swift": "Swift",
    ".c": "C", ".h": "C", ".cpp": "C++", ".cc": "C++", ".hpp": "C++", ".hh": "C++",
    ".dart": "Dart", ".zig": "Zig", ".vue": "Vue", ".svelte": "Svelte",
    ".css": "CSS", ".scss": "SCSS", ".less": "Less", ".html": "HTML", ".htm": "HTML",
    ".md": "Markdown", ".mdx": "Markdown", ".json": "JSON", ".yaml": "YAML", ".yml": "YAML",
    ".toml": "TOML", ".xml": "XML", ".sql": "SQL", ".sh": "Shell", ".bash": "Shell",
    ".proto": "Protobuf", ".graphql": "GraphQL", ".gql": "GraphQL",
    ".prisma": "Prisma", ".dockerfile": "Dockerfile", ".hcl": "HCL", ".tf": "HCL",
  };
  if (path.endsWith("Dockerfile") || path.startsWith("Dockerfile")) return "Dockerfile";
  return map[ext] ?? "Other";
}

function isMinified(path: string): boolean {
  const lower = path.toLowerCase();
  return [...MINIFIED_EXTENSIONS].some((m) => lower.endsWith(m)) || /\.min\.[a-z]+$/.test(lower);
}

export function isTestFile(path: string): boolean {
  const lower = path.toLowerCase();
  if (/(^|\/)(tests?|__tests?__|spec)(\/|$)/.test(lower)) return true;
  if (/\.(test|spec)\.[a-z]+$/.test(lower)) return true;
  if (/(_test|_spec)\.(py|go|rs)$/.test(lower)) return true;
  if (/Test\.java$/.test(path) || /Tests\.java$/.test(path) || /IT\.java$/.test(path)) return true;
  return false;
}

export class Scanner {
  private fs: FsAdapter;
  private caps: ScannerCaps;
  private userIgnores: string[];

  constructor(fs: FsAdapter, options: ScanOptions = {}) {
    this.fs = fs;
    this.caps = { ...DEFAULT_CAPS, ...options.caps };
    this.userIgnores = options.userIgnores ?? [];
  }

  // Two-phase scan: cheap pre-pass count (for progress) then the full index.
  async prepassCount(): Promise<number> {
    const result = await this.scan({ indexContents: false });
    return result.candidateCount;
  }

  async scan(options: { indexContents?: boolean } = {}): Promise<ScanResult> {
    const started = Date.now();
    const files: IndexedFile[] = [];
    const truncatedReasons: string[] = [];
    const secretFileNames: string[] = [];
    let ignoredCount = 0;
    let bytesRead = 0;

    const ig = ignore();
    for (const rule of DEFAULT_IGNORES) ig.add(rule);
    for (const rule of this.userIgnores) ig.add(rule);

    // Repo .gitignore
    let gitignoreRules: Ignore | null = null;
    try {
      const gi = await this.fs.readText(".gitignore", 64 * 1024);
      gitignoreRules = ignore();
      gitignoreRules.add(gi.split("\n").map((l) => l.trim()).filter((l) => l && !l.startsWith("#")));
    } catch {
      gitignoreRules = null;
    }

    const stack: { path: string; depth: number }[] = [{ path: "", depth: 0 }];
    let binarySkipped = 0;

    while (stack.length > 0) {
      if (Date.now() - started > this.caps.timeBudgetMs) {
        truncatedReasons.push(`Time budget of ${this.caps.timeBudgetMs / 1000}s exceeded; scan stopped gracefully.`);
        break;
      }
      const current = stack.shift()!;
      if (current.depth > this.caps.maxDepth) {
        truncatedReasons.push(`Max depth ${this.caps.maxDepth} exceeded at ${current.path}.`);
        continue;
      }

      let entries: DirEntry[];
      try {
        entries = await this.fs.listDir(current.path);
      } catch {
        continue;
      }

      for (const entry of entries) {
        if (entry.isSymbolicLink) continue; // never follow symlinks
        const rel = entry.path;
        if (ig.ignores(rel) || (gitignoreRules?.ignores(rel) ?? false)) {
          ignoredCount++;
          continue;
        }
        if (entry.isDirectory) {
          stack.push({ path: rel, depth: current.depth + 1 });
          continue;
        }
        if (!entry.isFile) continue;

        if (files.length >= this.caps.maxFiles) {
          truncatedReasons.push(`File cap of ${this.caps.maxFiles} reached; remaining files skipped.`);
          stack = [];
          break;
        }

        const ext = extname(rel);
        if (Redactor.isSecretFile(rel)) {
          secretFileNames.push(rel);
          continue;
        }
        if (BINARY_EXTENSIONS.has(ext) || isMinified(rel)) {
          ignoredCount++;
          continue;
        }

        let size = 0;
        try {
          const st = await this.fs.stat(rel);
          if (!st.isFile) continue;
          size = st.size;
        } catch {
          continue;
        }
        if (size > this.caps.maxFileSizeBytes) {
          truncatedReasons.push(`File ${rel} is ${size} bytes, above the ${this.caps.maxFileSizeBytes} byte cap; skipped.`);
          ignoredCount++;
          continue;
        }

        const indexed: IndexedFile = {
          path: rel,
          size,
          ext,
          language: languageFor(ext, rel),
          isTest: isTestFile(rel),
        };

        // Binary null-byte detection only when indexing contents.
        if (options.indexContents !== false) {
          try {
            const head = await this.fs.readText(rel, 8192);
            if (head.includes("\0")) {
              binarySkipped++;
              ignoredCount++;
              continue;
            }
            files.push(indexed);
          } catch {
            ignoredCount++;
            continue;
          }
        } else {
          files.push(indexed);
        }
      }
    }

    files.sort((a, b) => a.path.localeCompare(b.path));
    return {
      files,
      candidateCount: files.length,
      ignoredCount: ignoredCount + binarySkipped,
      truncatedReasons,
      secretFileNames,
      gitignoreRules,
    };
  }

  get capsInUse(): ScannerCaps {
    return this.caps;
  }

  get bytesRead(): number {
    return this._bytesRead;
  }
  private _bytesRead = 0;

  recordBytes(n: number): void {
    this._bytesRead += n;
  }
}
