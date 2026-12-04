// SecurityExtractor (medium/low): auth libs, RBAC, CORS, env var NAMES only,
// secret-looking strings (path + type only, never the value), risky patterns.
import type { Extractor, RepoContext, FactSinkLike } from "./Extractor";
import { lineRangeOf } from "./Extractor";

const AUTH_DEPS: Record<string, string> = {
  "passport": "Passport.js authentication",
  "jsonwebtoken": "JWT authentication",
  "@auth0/nextjs-auth0": "Auth0 authentication",
  "next-auth": "NextAuth authentication",
  "oauth2": "OAuth2 authentication",
  "keycloak-js": "Keycloak OIDC",
  "spring-boot-starter-security": "Spring Security",
  "flask-login": "Flask-Login sessions",
  "django-allauth": "Django AllAuth",
  "express-session": "cookie session middleware",
};

export class SecurityExtractor implements Extractor {
  readonly id = "security";
  readonly weight = 1.5;

  appliesTo(): boolean {
    return true;
  }

  async run(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    const deps = new Set<string>();
    for (const manifest of ctx.shared.manifests) {
      for (const d of manifest.dependencies) {
        deps.add(d.name.toLowerCase());
        const artifact = d.name.toLowerCase().split(":").pop();
        if (artifact) deps.add(artifact);
      }
    }

    // Auth libraries
    for (const [dep, label] of Object.entries(AUTH_DEPS)) {
      if (deps.has(dep)) {
        out.add({
          category: "security",
          key: `security:auth:${dep}`,
          statement: `Authentication via ${label}.`,
          evidence: [out.evidence(ctx.shared.manifests[0]?.path ?? ".", undefined, dep)].filter((e) => e.path !== "."),
          confidence: "high",
        });
      }
    }

    await this.rbacAndCors(ctx, out);
    await this.envVarNames(ctx, out);
    await this.riskyPatterns(ctx, out);
    await this.auditConfigs(ctx, out);
  }

  private async rbacAndCors(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    const files = ctx.files.filter((f) => [".ts", ".js", ".java", ".py"].includes(f.ext)).slice(0, 2000);
    const found: { label: string; path: string; lines: string }[] = [];
    for (const file of files) {
      ctx.signal.throwIfAborted();
      let raw: string;
      try {
        raw = await ctx.readText(file.path);
      } catch {
        continue;
      }
      if (/@PreAuthorize|@RolesAllowed|canActivate|RolesGuard/.test(raw)) {
        const m = raw.search(/@PreAuthorize|@RolesAllowed|canActivate|RolesGuard/);
        const lr = lineRangeOf(raw, m, 4);
        found.push({ label: "role-based access control annotations", path: file.path, lines: `${lr.start}-${lr.end}` });
      }
      if (/cors\s*\(|enableCors|Access-Control-Allow-Origin/.test(raw)) {
        const m = raw.search(/cors\s*\(|enableCors|Access-Control-Allow-Origin/);
        const lr = lineRangeOf(raw, m, 4);
        found.push({ label: "CORS configuration", path: file.path, lines: `${lr.start}-${lr.end}` });
      }
      if (/helmet\s*\(|csrf|CSRF/.test(raw)) {
        const m = raw.search(/helmet\s*\(|csrf|CSRF/);
        const lr = lineRangeOf(raw, m, 4);
        found.push({ label: "helmet/CSRF protection", path: file.path, lines: `${lr.start}-${lr.end}` });
      }
    }
    for (const f of found.slice(0, 20)) {
      out.add({
        category: "security",
        key: `security:${f.label}:${f.path}`,
        statement: `Security control found: ${f.label} (${f.path}).`,
        evidence: [out.evidence(f.path, f.lines, f.label)],
        confidence: "medium",
      });
    }
  }

  private async envVarNames(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    const envExample = ctx.files.find((f) => f.path === ".env.example" || f.path.endsWith("/.env.example"));
    const allNames = new Set<string>();

    // .env.example: names only (values ignored)
    if (envExample) {
      try {
        const raw = await ctx.readText(envExample.path);
        for (const line of raw.split("\n")) {
          const m = line.match(/^\s*(?:export\s+)?([A-Z_][A-Z0-9_]*)\s*[=:]/);
          if (m) allNames.add(m[1]);
        }
        out.add({
          category: "security",
          key: `security:env-example:${envExample.path}`,
          statement: `Environment contract documented in ${envExample.path} with ${allNames.size} variable name${allNames.size === 1 ? "" : "s"} (names only, values never read).`,
          evidence: [out.evidence(envExample.path, undefined, `${allNames.size} variable names`)],
          confidence: "high",
        });
      } catch {
        ctx.warnings(`Could not read ${envExample.path}`);
      }
    }

    // process.env references in code (names only)
    const jsFiles = ctx.files.filter((f) => [".ts", ".js", ".tsx", ".jsx"].includes(f.ext)).slice(0, 2000);
    for (const file of jsFiles) {
      ctx.signal.throwIfAborted();
      let raw: string;
      try {
        raw = await ctx.readText(file.path);
      } catch {
        continue;
      }
      for (const m of raw.matchAll(/process\.env\.([A-Z_][A-Z0-9_]*)/g)) allNames.add(m[1]);
    }

    if (allNames.size > 0 && !envExample) {
      out.add({
        category: "security",
        key: `security:env-names`,
        statement: `${allNames.size} distinct environment variable name${allNames.size === 1 ? "" : "s"} referenced (names only; values never read).`,
        evidence: [out.evidence(jsFiles[0]?.path ?? ".", undefined, [...allNames].slice(0, 10).sort().join(", "))].filter((e) => e.path !== "."),
        confidence: "medium",
      });
    }
    ctx.shared.envVarNames = [...allNames].sort();
  }

  private async riskyPatterns(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    const risks: { label: string; re: RegExp; category: "security" | "risk" }[] = [
      { label: "eval() usage", re: /\beval\s*\(/, category: "risk" },
      { label: "string-built SQL query", re: /(?:SELECT|INSERT\s+INTO|UPDATE|DELETE\s+FROM)[^;]*"\s*\+/i, category: "risk" },
      { label: "disabled TLS verification", re: /NODE_TLS_REJECT_UNAUTHORIZED\s*=\s*["']?0|rejectUnauthorized\s*:\s*false|verify\s*=\s*False/, category: "risk" },
    ];
    const files = ctx.files.filter((f) => [".ts", ".js", ".py", ".java"].includes(f.ext)).slice(0, 2000);
    for (const file of files) {
      ctx.signal.throwIfAborted();
      let raw: string;
      try {
        raw = await ctx.readText(file.path);
      } catch {
        continue;
      }
      for (const risk of risks) {
        const m = raw.search(risk.re);
        if (m !== -1) {
          const lr = lineRangeOf(raw, m, 4);
          out.add({
            category: risk.category,
            key: `risk:${risk.label}:${file.path}`,
            statement: `Risky pattern (${risk.label}) detected at ${file.path}:${lr.start}. Review and confirm.`,
            evidence: [out.evidence(file.path, `${lr.start}-${lr.end}`, risk.label)],
            confidence: "low",
          });
        }
      }
    }
  }

  private async auditConfigs(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    if (ctx.files.some((f) => f.path === ".github/dependabot.yml")) {
      out.add({
        category: "security",
        key: "security:dependabot",
        statement: "Dependabot dependency-audit configuration present.",
        evidence: [out.evidence(".github/dependabot.yml")],
        confidence: "high",
      });
    }
    if (ctx.files.some((f) => f.path === "renovate.json" || f.path === ".renovaterc")) {
      out.add({
        category: "security",
        key: "security:renovate",
        statement: "Renovate dependency-update configuration present.",
        evidence: [out.evidence("renovate.json")],
        confidence: "high",
      });
    }
  }
}
