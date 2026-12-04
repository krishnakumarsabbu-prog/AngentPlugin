import { describe, it, expect } from "vitest";
import { Scanner, DEFAULT_CAPS } from "../src/analyzer/core/Scanner";
import { Redactor } from "../src/analyzer/core/Redactor";
import { normalizePath, PathGuardError, symlinkEscapesRoot } from "../src/analyzer/core/PathGuard";
import { MemoryFsAdapter } from "../src/analyzer/fs/MemoryFsAdapter";
import { hostileSecrets } from "./fixtures";

describe("PathGuard", () => {
  it("normalizes simple paths", () => {
    expect(normalizePath("src/app.ts")).toBe("src/app.ts");
    expect(normalizePath("./src//app.ts")).toBe("src/app.ts");
  });

  it("rejects traversal", () => {
    expect(() => normalizePath("../etc/passwd")).toThrow(PathGuardError);
    expect(() => normalizePath("src/../../etc")).toThrow(PathGuardError);
  });

  it("rejects absolute paths", () => {
    expect(() => normalizePath("/etc/passwd")).toThrow(PathGuardError);
    expect(() => normalizePath("C:\\windows\\system32")).toThrow(PathGuardError);
  });

  it("detects symlink escapes", () => {
    expect(symlinkEscapesRoot("/repo", "link", "/outside/secret")).toBe(true);
    expect(symlinkEscapesRoot("/repo", "link", "/repo/src/inner")).toBe(false);
    expect(symlinkEscapesRoot("/repo", "src/link", "../../outside")).toBe(true);
  });
});

describe("Scanner", () => {
  it("ignores node_modules, dist, and .gitignore rules", async () => {
    const fs = new MemoryFsAdapter("", {
      ".gitignore": "secret-dir/\n",
      "src/app.ts": "export {};\n",
      "node_modules/pkg/index.js": "module.exports = 1;\n",
      "dist/app.js": "console.log(1);\n",
      "secret-dir/key.pem": "-----BEGIN RSA PRIVATE KEY-----\n",
      "README.md": "# read\n",
    });
    const scanner = new Scanner(fs);
    const result = await scanner.scan();
    const paths = result.files.map((f) => f.path);
    expect(paths).toContain("src/app.ts");
    expect(paths).toContain("README.md");
    expect(paths.some((p) => p.startsWith("node_modules"))).toBe(false);
    expect(paths.some((p) => p.startsWith("dist/"))).toBe(false);
    expect(paths.some((p) => p.startsWith("secret-dir"))).toBe(false);
  });

  it("respects the file size cap", async () => {
    const fs = new MemoryFsAdapter("", {
      "big.ts": "a".repeat(2000),
      "small.ts": "export {};\n",
    });
    const scanner = new Scanner(fs, { caps: { maxFileSizeBytes: 1024 } });
    const result = await scanner.scan();
    expect(result.files.map((f) => f.path)).toEqual(["small.ts"]);
    expect(result.truncatedReasons.length).toBeGreaterThan(0);
  });

  it("respects the file count cap", async () => {
    const files: Record<string, string> = {};
    for (let i = 0; i < 50; i++) files[`f${i}.ts`] = "export {};\n";
    const scanner = new Scanner(new MemoryFsAdapter("", files), { caps: { maxFiles: 10 } });
    const result = await scanner.scan();
    expect(result.files.length).toBe(10);
    expect(result.truncatedReasons.some((t) => t.includes("cap"))).toBe(true);
  });

  it("skips binary and minified files", async () => {
    const fs = new MemoryFsAdapter("", {
      "logo.png": "binaryplaceholder",
      "app.min.js": "var a=1;",
      "sourcemap.map": "{}",
      "app.ts": "export {};\n",
    });
    const scanner = new Scanner(fs);
    const result = await scanner.scan();
    expect(result.files.map((f) => f.path)).toEqual(["app.ts"]);
  });

  it("never reads secret file contents", async () => {
    const fs = new MemoryFsAdapter("", { ".env": "KEY=secret\n", "src/app.ts": "export {};\n" });
    const scanner = new Scanner(fs);
    const result = await scanner.scan();
    expect(result.files.map((f) => f.path)).toEqual(["src/app.ts"]);
    expect(result.secretFileNames).toContain(".env");
  });
});

describe("Redactor", () => {
  const redactor = new Redactor();

  it("masks credential assignments", () => {
    const out = redactor.redact('const password = "hunter2"');
    expect(out).not.toContain("hunter2");
    expect(out).toContain("[REDACTED]");
  });

  it("masks AWS access keys", () => {
    const out = redactor.redact("key = AKIAIOSFODNN7EXAMPLE");
    expect(out).not.toContain("AKIAIOSFODNN7EXAMPLE");
  });

  it("masks JWTs", () => {
    const out = redactor.redact("Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U");
    expect(out).not.toContain("eyJhbGciOiJIUzI1NiIs");
  });

  it("masks connection strings with credentials", () => {
    const out = redactor.redact("postgres://admin:secretpw@db.example.com:5432/app");
    expect(out).not.toContain("secretpw");
  });

  it("masks api keys", () => {
    const out = redactor.redact("x-api-key: sk-1234567890abcdefghij");
    expect(out).not.toContain("sk-1234567890abcdefghij");
  });

  it("no secret value appears anywhere in the serialized AnalysisResult", async () => {
    const { analyzeRepos } = await import("../src/analyzer/ParallelRepoAnalyzer");
    const fs = new MemoryFsAdapter("", hostileSecrets());
    const result = await analyzeRepos(
      [{ repoId: "secrets-repo", label: "hostile-secrets", rootPath: "/fixtures/hostile", fs }],
      undefined,
    );
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain("hunter2secret");
    expect(serialized).not.toContain("AKIAIOSFODNN7EXAMPLE");
    expect(serialized).not.toContain("secretpw");
    expect(serialized).not.toContain("super-secret-123");
    expect(serialized).not.toContain("sk-1234567890abcdef1234");
  });
});

describe("Scanner caps defaults", () => {
  it("exposes documented defaults", () => {
    expect(DEFAULT_CAPS.maxFileSizeBytes).toBe(1024 * 1024);
    expect(DEFAULT_CAPS.maxFiles).toBe(20_000);
    expect(DEFAULT_CAPS.maxDepth).toBe(25);
    expect(DEFAULT_CAPS.timeBudgetMs).toBe(120_000);
  });
});
