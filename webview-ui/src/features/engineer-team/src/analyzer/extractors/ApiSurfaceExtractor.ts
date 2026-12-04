// ApiSurfaceExtractor (medium): server routes, OpenAPI/GraphQL/proto specs,
// client calls, and frontend routes.
import type { Extractor, RepoContext, FactSinkLike } from "./Extractor";
import { lineRangeOf } from "./Extractor";
import { parse, type ParseResult } from "@babel/parser";
import type { RouteFacts, ApiClientCallFacts } from "../core/types";
import { normalizeApiPath, normalizeRouteTemplate } from "../core/types";

const JS_EXTS = new Set([".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs"]);
const HTTP_METHODS = ["get", "post", "put", "patch", "delete", "options", "head", "all"];

export class ApiSurfaceExtractor implements Extractor {
  readonly id: "api" = "api";
  readonly weight = 3;

  appliesTo(): boolean {
    return true;
  }

  async run(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    await Promise.all([
      this.jsServerRoutes(ctx, out),
      this.javaRoutes(ctx, out),
      this.pythonRoutes(ctx, out),
      this.specs(ctx, out),
      this.clientCalls(ctx, out),
      this.frontendRoutes(ctx, out),
    ]);
  }

  private pushRoute(ctx: RepoContext, out: FactSinkLike, route: RouteFacts): void {
    const list: (ApiClientCallFacts & RouteFacts)[] =
      route.kind === "client"
        ? (ctx.shared.clientCalls as (ApiClientCallFacts & RouteFacts)[])
        : (ctx.shared.serverRoutes as (ApiClientCallFacts & RouteFacts)[]);
    list.push(route as ApiClientCallFacts & RouteFacts);
  }

  // Express / Fastify / Koa / NestJS via Babel AST.
  private async jsServerRoutes(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    const jsFiles = ctx.files.filter((f) => JS_EXTS.has(f.ext) && !f.isTest).slice(0, 3000);
    for (const file of jsFiles) {
      ctx.signal.throwIfAborted();
      let raw: string;
      let ast: ParseResult | null = null;
      try {
        raw = await ctx.readText(file.path);
        ast = parse(raw, { sourceType: "unambiguous", plugins: ["typescript", "jsx"], errorRecovery: true });
      } catch {
        continue;
      }
      if (!ast?.program) continue;

      let classPath: string | null = null;
      const visit = (node: { type: string; [k: string]: unknown }): void => {
        if (node.type === "ClassDeclaration" || node.type === "ClassExpression") {
          const decorators = (node.decorators ?? []) as { expression?: { callee?: { name?: string; expression?: { name?: string } } } }[];
          for (const d of decorators) {
            const name = d.expression?.callee?.name ?? d.expression?.callee?.expression?.name;
            if (name === "Controller") classPath = "@Controller class";
          }
        }
        if (node.type === "CallExpression") {
          const callee = node.callee as { type: string; property?: { name: string }; object?: { name: string } };
          if (callee.type === "MemberExpression" && callee.property && typeof callee.property.name === "string") {
            const method = callee.property.name.toLowerCase();
            if (HTTP_METHODS.includes(method)) {
              const args = node.arguments as { type: string; value?: unknown }[];
              const first = args[0];
              if (first?.type === "StringLiteral" && typeof first.value === "string") {
                const rawPath = first.value;
                const lr = lineRangeOf(raw, (node as unknown as { start: number }).start ?? 0, 1);
                const route: RouteFacts = {
                  method: method === "all" ? undefined : method.toUpperCase(),
                  pathTemplate: normalizeRouteTemplate(rawPath),
                  rawPath,
                  framework: "express-style",
                  sourcePath: file.path,
                  lines: `${lr.start}-${lr.end}`,
                  kind: "server",
                };
                this.pushRoute(ctx, out, route);
              }
            }
          }
          // Decorator-style NestJS: @Get('/path') handled via CallExpression with decorator
          const calleeName = (node.callee as { name?: string }).name;
          if (calleeName && HTTP_METHODS.includes(calleeName.toLowerCase())) {
            const args = node.arguments as { type: string; value?: unknown }[];
            const first = args[0];
            if (first?.type === "StringLiteral" && typeof first.value === "string") {
              const lr = lineRangeOf(raw, (node as unknown as { start: number }).start ?? 0, 1);
              const route: RouteFacts = {
                method: calleeName.toUpperCase() === "ALL" ? undefined : calleeName.toUpperCase(),
                pathTemplate: normalizeRouteTemplate(first.value),
                rawPath: first.value,
                framework: "nestjs",
                sourcePath: file.path,
                lines: `${lr.start}-${lr.end}`,
                kind: "server",
              };
              this.pushRoute(ctx, out, route);
            }
          }
        }
        for (const key of Object.keys(node)) {
          if (key === "loc" || key === "start" || key === "end") continue;
          const value = node[key];
          if (Array.isArray(value)) {
            for (const item of value) {
              if (item && typeof item === "object" && "type" in (item as object)) {
                visit(item as { type: string; [k: string]: unknown });
              }
            }
          } else if (value && typeof value === "object" && "type" in (value as object)) {
            visit(value as { type: string; [k: string]: unknown });
          }
        }
      };
      visit(ast.program as unknown as { type: string; [k: string]: unknown });
      void classPath;
    }
  }

  // Spring: annotation-aware regex scanning (heuristic).
  private async javaRoutes(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    const javaFiles = ctx.files.filter((f) => f.ext === ".java").slice(0, 2000);
    const MAPPING_RE = /@(Get|Post|Put|Patch|Delete|Request)Mapping\s*(?:\(\s*(?:value\s*=\s*)?"([^"]*)"[^)]*\))?/g;
    const CLASS_RE = /@RequestMapping\s*\(\s*(?:value\s*=\s*)?"([^"]*)"/;
    for (const file of javaFiles) {
      ctx.signal.throwIfAborted();
      let raw: string;
      try {
        raw = await ctx.readText(file.path);
      } catch {
        continue;
      }
      const classMatch = raw.match(CLASS_RE);
      const classPrefix = classMatch?.[1] ?? "";
      let m: RegExpExecArray | null;
      while ((m = MAPPING_RE.exec(raw)) !== null) {
        const verb = m[1] === "Request" ? undefined : m[1].toUpperCase();
        const rawPath = classPrefix + (m[2] ?? "");
        const lr = lineRangeOf(raw, m.index, m[0].length);
        ctx.shared.serverRoutes.push({
          method: verb,
          pathTemplate: normalizeRouteTemplate(rawPath),
          rawPath,
          framework: "spring",
          sourcePath: file.path,
          lines: `${lr.start}-${lr.end}`,
          kind: "server",
        });
      }
    }
  }

  // FastAPI/Flask/Django: decorator-based regex scanning (heuristic).
  private async pythonRoutes(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    const pyFiles = ctx.files.filter((f) => f.ext === ".py").slice(0, 2000);
    const DECOR_RE = /@(?:app|router|api)\.(get|post|put|patch|delete)\s*\(\s*["']([^"']+)["']/g;
    const DJANGO_RE = /(?:path|re_path)\s*\(\s*["']([^"']+)["']/g;
    for (const file of pyFiles) {
      ctx.signal.throwIfAborted();
      let raw: string;
      try {
        raw = await ctx.readText(file.path);
      } catch {
        continue;
      }
      let m: RegExpExecArray | null;
      while ((m = DECOR_RE.exec(raw)) !== null) {
        const lr = lineRangeOf(raw, m.index, m[0].length);
        ctx.shared.serverRoutes.push({
          method: m[1].toUpperCase(),
          pathTemplate: normalizeRouteTemplate(m[2]),
          rawPath: m[2],
          framework: "fastapi-flask",
          sourcePath: file.path,
          lines: `${lr.start}-${lr.end}`,
          kind: "server",
        });
      }
      while ((m = DJANGO_RE.exec(raw)) !== null) {
        const lr = lineRangeOf(raw, m.index, m[0].length);
        ctx.shared.serverRoutes.push({
          method: undefined,
          pathTemplate: normalizeRouteTemplate(m[1]),
          rawPath: m[1],
          framework: "django",
          sourcePath: file.path,
          lines: `${lr.start}-${lr.end}`,
          kind: "server",
        });
      }
    }
  }

  // OpenAPI / GraphQL / proto / AsyncAPI specs.
  private async specs(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    const specFiles = ctx.files.filter((f) =>
      /openapi|swagger/i.test(f.path) ||
      f.ext === ".graphql" || f.ext === ".gql" || f.ext === ".proto" || /asyncapi/i.test(f.path),
    ).slice(0, 50);

    for (const file of specFiles) {
      ctx.signal.throwIfAborted();
      let raw: string;
      try {
        raw = await ctx.readText(file.path);
      } catch {
        continue;
      }
      if (file.ext === ".graphql" || file.ext === ".gql") {
        const typeRe = /type\s+(\w+)\s*\{[^}]*\}/g;
        const operations: string[] = [];
        let m: RegExpExecArray | null;
        while ((m = typeRe.exec(raw)) !== null) {
          if (["Query", "Mutation", "Subscription"].includes(m[1])) operations.push(m[1]);
        }
        ctx.shared.apiSpecs.push({
          pathTemplate: `graphql://${file.path}`,
          rawPath: file.path,
          framework: "graphql",
          sourcePath: file.path,
          kind: "spec",
        });
        out.add({
          category: "api",
          key: `api:graphql:${file.path}`,
          statement: `GraphQL schema with ${operations.length ? operations.join(", ") : "no"} root operations.`,
          evidence: [out.evidence(file.path)],
          confidence: "high",
        });
        continue;
      }
      if (file.ext === ".proto") {
        const rpcRe = /rpc\s+(\w+)\s*\(/g;
        let count = 0;
        while (rpcRe.exec(raw) !== null) count++;
        ctx.shared.apiSpecs.push({
          pathTemplate: `proto://${file.path}`,
          rawPath: file.path,
          framework: "grpc",
          sourcePath: file.path,
          kind: "spec",
        });
        out.add({
          category: "api",
          key: `api:proto:${file.path}`,
          statement: `gRPC service definition with ${count} RPC methods.`,
          evidence: [out.evidence(file.path)],
          confidence: "high",
        });
        continue;
      }
      // OpenAPI / AsyncAPI (yaml or json)
      try {
        const { parse: parseYaml } = await import("yaml");
        const spec = (file.ext === ".json" ? JSON.parse(raw) : parseYaml(raw)) as {
          paths?: Record<string, Record<string, unknown>>;
        } | null;
        if (spec?.paths) {
          for (const [rawPath, methods] of Object.entries(spec.paths)) {
            for (const method of Object.keys(methods)) {
              if (!HTTP_METHODS.includes(method.toLowerCase())) continue;
              ctx.shared.apiSpecs.push({
                method: method.toUpperCase(),
                pathTemplate: normalizeRouteTemplate(rawPath),
                rawPath,
                framework: "openapi",
                sourcePath: file.path,
                kind: "spec",
              });
            }
          }
          out.add({
            category: "api",
            key: `api:openapi:${file.path}`,
            statement: `OpenAPI spec with ${Object.keys(spec.paths).length} path${Object.keys(spec.paths).length === 1 ? "" : "s"}.`,
            evidence: [out.evidence(file.path)],
            confidence: "high",
          });
        }
      } catch {
        ctx.warnings(`Could not parse spec ${file.path}`);
      }
    }
  }

  // fetch/axios/ky/superagent client calls (AST when JS/TS, regex otherwise).
  private async clientCalls(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    const jsFiles = ctx.files.filter((f) => JS_EXTS.has(f.ext) && !f.isTest).slice(0, 3000);
    for (const file of jsFiles) {
      ctx.signal.throwIfAborted();
      let raw: string;
      try {
        raw = await ctx.readText(file.path);
      } catch {
        continue;
      }
      const LIBS: { name: string; re: RegExp }[] = [
        { name: "axios", re: /axios\s*\.\s*(get|post|put|patch|delete)\s*\(\s*[`'"]([^`'"]+)[`'"]/g },
        { name: "ky", re: /\bky\s*\.\s*(get|post|put|patch|delete)\s*\(\s*[`'"]([^`'"]+)[`'"]/g },
        { name: "superagent", re: /superagent\s*\.\s*(get|post|put|patch|delete)\s*\(\s*[`'"]([^`'"]+)[`'"]/g },
        { name: "fetch", re: /fetch\s*\(\s*[`'"]([^`'"]+)[`'"]\s*,?\s*\{?\s*method\s*:\s*["'](\w+)["']/g },
      ];
      for (const lib of LIBS) {
        lib.re.lastIndex = 0;
        let m: RegExpExecArray | null;
        while ((m = lib.re.exec(raw)) !== null) {
          const method = lib.name === "fetch" ? m[2] : m[1];
          const rawPath = lib.name === "fetch" ? m[1] : m[2];
          const lr = lineRangeOf(raw, m.index, m[0].length);
          ctx.shared.clientCalls.push({
            method: method.toUpperCase(),
            pathTemplate: normalizeApiPath(rawPath),
            rawPath,
            sourcePath: file.path,
            lines: `${lr.start}-${lr.end}`,
            library: lib.name,
          });
        }
      }
      // plain fetch without method
      const plainFetch = /fetch\s*\(\s*[`'"]([^`'"]+)[`'"]\s*[),]/g;
      plainFetch.lastIndex = 0;
      let m2: RegExpExecArray | null;
      while ((m2 = plainFetch.exec(raw)) !== null) {
        if (ctx.shared.clientCalls.some((c) => c.sourcePath === file.path && c.rawPath === m2![1])) continue;
        const lr = lineRangeOf(raw, m2.index, m2[0].length);
        ctx.shared.clientCalls.push({
          method: "GET",
          pathTemplate: normalizeApiPath(m2[1]),
          rawPath: m2[1],
          sourcePath: file.path,
          lines: `${lr.start}-${lr.end}`,
          library: "fetch",
        });
      }
    }
  }

  // React Router, Next.js file-based routing, Angular routing modules, Vue Router.
  private async frontendRoutes(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    const jsFiles = ctx.files.filter((f) => JS_EXTS.has(f.ext)).slice(0, 2000);
    for (const file of jsFiles) {
      ctx.signal.throwIfAborted();
      let raw: string;
      try {
        raw = await ctx.readText(file.path);
      } catch {
        continue;
      }
      const ROUTE_RE = /(?:path\s*:\s*["'`]([^"'`]+)["'`]|<Route\s+[^>]*path\s*=\s*["'`]([^"'`]+)["'`])/g;
      let m: RegExpExecArray | null;
      let found = 0;
      while ((m = ROUTE_RE.exec(raw)) !== null) {
        const rawPath = m[1] ?? m[2];
        if (!rawPath) continue;
        found++;
        const lr = lineRangeOf(raw, m.index, m[0].length);
        ctx.shared.frontendRoutes.push({
          pathTemplate: normalizeApiPath("/" + rawPath.replace(/^\//, "")),
          rawPath,
          framework: "react-router",
          sourcePath: file.path,
          lines: `${lr.start}-${lr.end}`,
          kind: "frontend",
        });
      }
      if (found > 0) {
        out.add({
          category: "api",
          key: `api:frontend:${file.path}`,
          statement: `${found} frontend route${found === 1 ? "" : "s"} defined in ${file.path}.`,
          evidence: [out.evidence(file.path)],
          confidence: "medium",
        });
      }
    }
  }

  // After all routes are gathered, emit one summary finding per repo.
  finalize(ctx: RepoContext, out: FactSinkLike): void {
    if (ctx.shared.serverRoutes.length > 0) {
      const sample = ctx.shared.serverRoutes[0];
      out.add({
        category: "api",
        key: "api:server-routes",
        statement: `${ctx.shared.serverRoutes.length} HTTP route${ctx.shared.serverRoutes.length === 1 ? "" : "s"} detected (sample: ${sample.method ?? "ANY"} ${sample.pathTemplate}).`,
        evidence: ctx.shared.serverRoutes.slice(0, 10).map((r) => out.evidence(r.sourcePath, r.lines, `${r.method ?? "ANY"} ${r.rawPath}`)),
        confidence: "medium",
      });
    }
    if (ctx.shared.clientCalls.length > 0) {
      const sample = ctx.shared.clientCalls[0];
      out.add({
        category: "api",
        key: "api:client-calls",
        statement: `${ctx.shared.clientCalls.length} outbound API call${ctx.shared.clientCalls.length === 1 ? "" : "s"} detected (sample: ${sample.method} ${sample.pathTemplate} via ${sample.library}).`,
        evidence: ctx.shared.clientCalls.slice(0, 10).map((c) => out.evidence(c.sourcePath, c.lines, `${c.method} ${c.rawPath}`)),
        confidence: "medium",
      });
    }
  }
}

export type { ApiClientCallFacts };
