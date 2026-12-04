// ApiSurfaceExtractor (medium): server routes, router prefixes, OpenAPI/GraphQL/proto specs,
// client calls (with proxy/base-URL & external-service classification), and strict frontend routes.
import type { Extractor, RepoContext, FactSinkLike } from "./Extractor";
import { lineRangeOf } from "./Extractor";
import { parse, type ParseResult } from "@babel/parser";
import type { RouteFacts, ApiClientCallFacts, ExternalServiceFacts } from "../core/types";
import { normalizeApiPath, normalizeRouteTemplate } from "../core/types";

const JS_EXTS = new Set([".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs"]);
const HTTP_METHODS = ["get", "post", "put", "patch", "delete", "options", "head", "all"];

const EXTERNAL_DOMAINS: { pattern: RegExp; name: string; kind: ExternalServiceFacts["kind"] }[] = [
  { pattern: /stripe\.com/i, name: "Stripe", kind: "payments" },
  { pattern: /supabase\.co/i, name: "Supabase", kind: "baas" },
  { pattern: /firebase(?:io|apis)?\.com/i, name: "Firebase", kind: "baas" },
  { pattern: /auth0\.com/i, name: "Auth0", kind: "auth" },
  { pattern: /api\.openai\.com/i, name: "OpenAI", kind: "ai" },
  { pattern: /api\.anthropic\.com/i, name: "Anthropic", kind: "ai" },
  { pattern: /amazonaws\.com/i, name: "AWS", kind: "storage" },
  { pattern: /googleapis\.com/i, name: "Google APIs", kind: "api" },
];

const EXTERNAL_SDKS: { dep: string; name: string; kind: ExternalServiceFacts["kind"] }[] = [
  { dep: "stripe", name: "Stripe", kind: "payments" },
  { dep: "@stripe/stripe-js", name: "Stripe", kind: "payments" },
  { dep: "@supabase/supabase-js", name: "Supabase", kind: "baas" },
  { dep: "firebase", name: "Firebase", kind: "baas" },
  { dep: "@auth0/auth0-react", name: "Auth0", kind: "auth" },
  { dep: "@auth0/nextjs-auth0", name: "Auth0", kind: "auth" },
  { dep: "openai", name: "OpenAI", kind: "ai" },
  { dep: "@anthropic-ai/sdk", name: "Anthropic", kind: "ai" },
  { dep: "@aws-sdk/client-s3", name: "AWS S3", kind: "storage" },
];

function joinRoutePaths(prefix: string, sub: string): string {
  const p = prefix.trim().replace(/\/+$/, "");
  const s = sub.trim().replace(/^\/+/, "");
  if (!p && !s) return "/";
  if (!p) return s.startsWith("/") ? s : `/${s}`;
  if (!s) return p.startsWith("/") ? p : `/${p}`;
  return `${p.startsWith("/") ? p : `/${p}`}/${s}`;
}

function classifyExternalUrl(rawPath: string): { isExternal: boolean; host?: string; service?: ExternalServiceFacts["kind"] } {
  const m = rawPath.match(/^https?:\/\/([^/:?#]+)/i);
  if (!m) return { isExternal: false };
  const host = m[1].toLowerCase();
  if (host === "localhost" || host === "127.0.0.1" || host === "0.0.0.0") {
    return { isExternal: false };
  }
  const known = EXTERNAL_DOMAINS.find((d) => d.pattern.test(host));
  return { isExternal: true, host: known?.name ?? host, service: known?.kind ?? "api" };
}

export class ApiSurfaceExtractor implements Extractor {
  readonly id: "api" = "api";
  readonly weight = 3;

  appliesTo(): boolean {
    return true;
  }

  async run(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    await this.resolveProxiesAndBaseUrls(ctx);
    this.detectExternalSdks(ctx);
    await Promise.all([
      this.jsServerRoutes(ctx),
      this.javaRoutes(ctx),
      this.pythonRoutes(ctx),
      this.specs(ctx, out),
      this.clientCalls(ctx),
      this.frontendRoutes(ctx, out),
    ]);
  }

  private detectExternalSdks(ctx: RepoContext): void {
    const seen = new Set<string>();
    for (const m of ctx.shared.manifests) {
      for (const d of m.dependencies) {
        const hit = EXTERNAL_SDKS.find((s) => s.dep === d.name.toLowerCase());
        if (hit && !seen.has(hit.name)) {
          seen.add(hit.name);
          ctx.shared.externalServices.push({
            name: hit.name,
            kind: hit.kind,
            evidencePath: m.path,
          });
        }
      }
    }
  }

  // Resolve Vite/webpack/Next proxy prefixes, .env*.example base URLs, and axios/fetch wrapper bases.
  private async resolveProxiesAndBaseUrls(ctx: RepoContext): Promise<void> {
    const configFiles = ctx.files.filter((f) =>
      /(^|\/)(vite\.config|webpack\.config|next\.config)\.[cm]?[jt]s$/i.test(f.path) ||
      f.path === "package.json" ||
      /(^|\/)\.env(?:\.\w+)?\.example$/i.test(f.path),
    );

    for (const file of configFiles) {
      let raw: string;
      try {
        raw = await ctx.readText(file.path);
      } catch {
        continue;
      }

      // Vite / webpack proxy: proxy: { "/api": "http://localhost:8000" } or "/api": { target: "..." }
      const proxyBlockRe = /["'](\/[^"']+)["']\s*:\s*(?:["']([^"']+)["']|\{[^}]*target\s*:\s*["']([^"']+)["'])/g;
      let m: RegExpExecArray | null;
      while ((m = proxyBlockRe.exec(raw)) !== null) {
        ctx.shared.proxies.push({
          prefix: m[1],
          target: m[2] ?? m[3] ?? "",
          sourcePath: file.path,
        });
      }

      // Next.js rewrites: source: "/api/:path*", destination: "http://..."
      const nextRewriteRe = /source\s*:\s*["'](\/[^"'*]+)/g;
      while ((m = nextRewriteRe.exec(raw)) !== null) {
        const prefix = m[1].replace(/\/$/, "") || "/";
        if (prefix !== "/") {
          ctx.shared.proxies.push({ prefix, target: "next-rewrite", sourcePath: file.path });
        }
      }

      // package.json "proxy"
      if (file.path === "package.json" && ctx.shared.packageJson && typeof ctx.shared.packageJson.proxy === "string") {
        ctx.shared.proxies.push({ prefix: "/api", target: ctx.shared.packageJson.proxy, sourcePath: file.path });
      }

      // .env*.example base URL variables (e.g. VITE_API_URL=/api/v1)
      if (/\.env/i.test(file.path)) {
        const envRe = /(?:VITE_API_URL|NEXT_PUBLIC_API_URL|REACT_APP_API_URL|API_BASE_URL|API_URL)\s*=\s*([^\r\n#]+)/g;
        while ((m = envRe.exec(raw)) !== null) {
          const val = m[1].trim().replace(/^['"]|['"]$/g, "");
          if (val && !ctx.shared.baseUrls.includes(val)) ctx.shared.baseUrls.push(val);
        }
      }
    }
  }

  private pushRoute(ctx: RepoContext, route: RouteFacts): void {
    const list: (ApiClientCallFacts & RouteFacts)[] =
      route.kind === "client"
        ? (ctx.shared.clientCalls as (ApiClientCallFacts & RouteFacts)[])
        : (ctx.shared.serverRoutes as (ApiClientCallFacts & RouteFacts)[]);
    list.push(route as ApiClientCallFacts & RouteFacts);
  }

  // Express / Fastify / Koa / NestJS via Babel AST + router mount prefixes.
  private async jsServerRoutes(ctx: RepoContext): Promise<void> {
    const jsFiles = ctx.files.filter((f) => JS_EXTS.has(f.ext) && !f.isTest).slice(0, 3000);
    const mountPrefixes = new Map<string, string>(); // identifier -> mounted prefix
    const pendingRoutes: { file: string; routerId?: string; route: RouteFacts }[] = [];
    const CLIENT_OBJECTS = new Set(["axios", "ky", "superagent", "apiclient", "httpclient", "client", "http", "got"]);

    for (const file of jsFiles) {
      ctx.signal.throwIfAborted();
      let raw: string;
      let ast: ParseResult | null = null;
      try {
        raw = await ctx.readText(file.path);
        ast = parse(raw, { sourceType: "unambiguous", plugins: ["typescript", "jsx", "decorators-legacy"], errorRecovery: true });
      } catch {
        continue;
      }
      if (!ast?.program) continue;
      // Skip files that import axios/ky/superagent unless they also reference express/fastify/koa/nestjs/router
      const importsHttpClient = /\bfrom\s+["'](?:axios|ky|superagent|got)["']/.test(raw);
      const hasServerContext = /\b(?:express|fastify|koa|hono|@nestjs\/common|Router\s*\(|@Controller)\b/.test(raw);
      if (importsHttpClient && !hasServerContext) continue;

      // Capture import aliases -> source stem for mounted routers
      const importStemByLocal = new Map<string, string>();
      const visit = (node: { type: string; [k: string]: unknown }, controllerPrefix = ""): void => {
        if (node.type === "ImportDeclaration") {
          const src = (node.source as { value?: string } | undefined)?.value ?? "";
          const stem = src.split("/").pop()?.replace(/\.[cm]?[jt]s$/, "") ?? "";
          for (const spec of (node.specifiers as { local?: { name?: string } }[] | undefined) ?? []) {
            if (spec.local?.name && stem) importStemByLocal.set(spec.local.name, stem);
          }
        }

        let nextControllerPrefix = controllerPrefix;
        if (node.type === "ClassDeclaration" || node.type === "ClassExpression") {
          const decorators = (node.decorators ?? []) as {
            expression?: { callee?: { name?: string; expression?: { name?: string } }; arguments?: { type: string; value?: unknown }[] };
          }[];
          for (const d of decorators) {
            const name = d.expression?.callee?.name ?? d.expression?.callee?.expression?.name;
            if (name === "Controller") {
              const arg = d.expression?.arguments?.[0];
              if (arg?.type === "StringLiteral" && typeof arg.value === "string") {
                nextControllerPrefix = arg.value;
              }
            }
          }
        }

        if (node.type === "CallExpression") {
          const callee = node.callee as { type: string; property?: { name: string }; object?: { name?: string } };
          if (callee.type === "MemberExpression" && callee.property && typeof callee.property.name === "string") {
            const prop = callee.property.name.toLowerCase();
            const args = (node.arguments ?? []) as { type: string; value?: unknown; name?: string }[];
            // Express mount: app.use("/api/v1", ordersRouter)
            if (prop === "use" && args[0]?.type === "StringLiteral" && typeof args[0].value === "string") {
              const prefix = args[0].value;
              for (const arg of args.slice(1)) {
                if (arg.type === "Identifier" && arg.name) {
                  mountPrefixes.set(arg.name, prefix);
                  const stem = importStemByLocal.get(arg.name);
                  if (stem) mountPrefixes.set(stem, prefix);
                }
              }
            }
            if (HTTP_METHODS.includes(prop)) {
              const objName = callee.object?.name;
              if (objName && CLIENT_OBJECTS.has(objName.toLowerCase())) {
                return;
              }
              const first = args[0];
              if (first?.type === "StringLiteral" && typeof first.value === "string") {
                const rawPath = first.value;
                const lr = lineRangeOf(raw, (node as unknown as { start: number }).start ?? 0, 1);
                const stem = file.path.split("/").pop()?.replace(/\.[cm]?[jt]s$/, "") ?? "";
                pendingRoutes.push({
                  file: file.path,
                  routerId: objName && objName !== "app" ? `${objName}|${stem}` : stem,
                  route: {
                    method: prop === "all" ? undefined : prop.toUpperCase(),
                    pathTemplate: normalizeRouteTemplate(rawPath),
                    rawPath,
                    framework: "express-style",
                    sourcePath: file.path,
                    lines: `${lr.start}-${lr.end}`,
                    kind: "server",
                  },
                });
              }
            }
          }

          // NestJS method decorator: @Get('/path')
          const calleeName = (node.callee as { name?: string }).name;
          if (calleeName && HTTP_METHODS.includes(calleeName.toLowerCase())) {
            const args = (node.arguments ?? []) as { type: string; value?: unknown }[];
            const first = args[0];
            const subPath = first?.type === "StringLiteral" && typeof first.value === "string" ? first.value : "";
            const fullRaw = joinRoutePaths(nextControllerPrefix, subPath);
            const lr = lineRangeOf(raw, (node as unknown as { start: number }).start ?? 0, 1);
            this.pushRoute(ctx, {
              method: calleeName.toUpperCase() === "ALL" ? undefined : calleeName.toUpperCase(),
              pathTemplate: normalizeRouteTemplate(fullRaw),
              rawPath: fullRaw,
              framework: "nestjs",
              sourcePath: file.path,
              lines: `${lr.start}-${lr.end}`,
              kind: "server",
            });
          }
        }

        for (const key of Object.keys(node)) {
          if (key === "loc" || key === "start" || key === "end") continue;
          const value = node[key];
          if (Array.isArray(value)) {
            for (const item of value) {
              if (item && typeof item === "object" && "type" in (item as object)) {
                visit(item as { type: string; [k: string]: unknown }, nextControllerPrefix);
              }
            }
          } else if (value && typeof value === "object" && "type" in (value as object)) {
            visit(value as { type: string; [k: string]: unknown }, nextControllerPrefix);
          }
        }
      };
      visit(ast.program as unknown as { type: string; [k: string]: unknown });
    }

    for (const item of pendingRoutes) {
      const keys = (item.routerId ?? "").split("|").filter(Boolean);
      const prefix = keys.map((k) => mountPrefixes.get(k)).find(Boolean) ?? "";
      const combined = prefix ? joinRoutePaths(prefix, item.route.rawPath) : item.route.rawPath;
      this.pushRoute(ctx, {
        ...item.route,
        rawPath: combined,
        pathTemplate: normalizeRouteTemplate(combined),
      });
    }
  }

  // Spring: annotation-aware regex scanning.
  private async javaRoutes(ctx: RepoContext): Promise<void> {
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
        const rawPath = joinRoutePaths(classPrefix, m[2] ?? "");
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

  // FastAPI / Flask / Django with APIRouter(prefix=...), include_router(..., prefix=...), Blueprint(url_prefix=...).
  private async pythonRoutes(ctx: RepoContext): Promise<void> {
    const pyFiles = ctx.files.filter((f) => f.ext === ".py").slice(0, 2000);
    const fileTexts = new Map<string, string>();
    const includePrefixes = new Map<string, string>(); // stem/routerVar -> outer prefix

    for (const file of pyFiles) {
      ctx.signal.throwIfAborted();
      try {
        const raw = await ctx.readText(file.path);
        fileTexts.set(file.path, raw);
        // Track app.include_router(mod.router, prefix="/api/v1") or include_router(exec_router, prefix="/api/v1")
        const importMap = new Map<string, string>();
        const impRe = /from\s+[\w.]*?(\w+)\s+import\s+([\w,\s]+)|import\s+[\w.]*?(\w+)(?:\s+as\s+(\w+))?/g;
        let im: RegExpExecArray | null;
        while ((im = impRe.exec(raw)) !== null) {
          if (im[1] && im[2]) {
            for (const item of im[2].split(",")) {
              const parts = item.trim().split(/\s+as\s+/);
              const local = (parts[1] ?? parts[0]).trim();
              if (local) importMap.set(local, im[1]);
            }
          } else if (im[3]) {
            importMap.set(im[4] ?? im[3], im[3]);
          }
        }

        const incRe = /include_router\s*\(\s*([\w.]+)\s*,[^)]*prefix\s*=\s*["']([^"']+)["']/g;
        let rm: RegExpExecArray | null;
        while ((rm = incRe.exec(raw)) !== null) {
          const target = rm[1];
          const prefix = rm[2];
          const rootId = target.split(".")[0];
          const mappedStem = importMap.get(rootId) ?? rootId;
          includePrefixes.set(mappedStem, prefix);
          includePrefixes.set(rootId, prefix);
        }
      } catch {
        continue;
      }
    }

    const DECOR_RE = /@(\w+)\.(get|post|put|patch|delete|route)\s*\(\s*["']([^"']+)["']([^)]*)\)/g;
    const DJANGO_RE = /(?:path|re_path)\s*\(\s*["']([^"']+)["']/g;
    const ROUTER_PREFIX_RE = /(\w+)\s*=\s*(?:APIRouter|Blueprint)\s*\([^)]*(?:prefix|url_prefix)\s*=\s*["']([^"']+)["']/g;

    for (const [filePath, raw] of fileTexts) {
      const localPrefixes = new Map<string, string>();
      let pm: RegExpExecArray | null;
      ROUTER_PREFIX_RE.lastIndex = 0;
      while ((pm = ROUTER_PREFIX_RE.exec(raw)) !== null) {
        localPrefixes.set(pm[1], pm[2]);
      }

      const stem = filePath.split("/").pop()?.replace(/\.py$/, "") ?? "";
      const outerPrefix = includePrefixes.get(stem) ?? "";

      DECOR_RE.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = DECOR_RE.exec(raw)) !== null) {
        const varName = m[1];
        const verb = m[2] === "route" ? "GET" : m[2].toUpperCase();
        const subPath = m[3];
        const routerPrefix = localPrefixes.get(varName) ?? "";
        const combined = joinRoutePaths(joinRoutePaths(outerPrefix, routerPrefix), subPath);
        const lr = lineRangeOf(raw, m.index, m[0].length);
        ctx.shared.serverRoutes.push({
          method: verb,
          pathTemplate: normalizeRouteTemplate(combined),
          rawPath: combined,
          framework: "fastapi-flask",
          sourcePath: filePath,
          lines: `${lr.start}-${lr.end}`,
          kind: "server",
        });
      }

      DJANGO_RE.lastIndex = 0;
      while ((m = DJANGO_RE.exec(raw)) !== null) {
        if (m[0].includes("include(")) continue;
        const lr = lineRangeOf(raw, m.index, m[0].length);
        ctx.shared.serverRoutes.push({
          method: undefined,
          pathTemplate: normalizeRouteTemplate(m[1]),
          rawPath: m[1],
          framework: "django",
          sourcePath: filePath,
          lines: `${lr.start}-${lr.end}`,
          kind: "server",
        });
      }
    }
  }

  // OpenAPI / GraphQL / proto / AsyncAPI specs.
  private async specs(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    const specFiles = ctx.files
      .filter((f) => /openapi|swagger/i.test(f.path) || f.ext === ".graphql" || f.ext === ".gql" || f.ext === ".proto" || /asyncapi/i.test(f.path))
      .slice(0, 50);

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

  // fetch/axios/ky/superagent + wrapper calls, base URL extraction, and external URL classification.
  private async clientCalls(ctx: RepoContext): Promise<void> {
    const jsFiles = ctx.files.filter((f) => JS_EXTS.has(f.ext) && !f.isTest).slice(0, 3000);
    for (const file of jsFiles) {
      ctx.signal.throwIfAborted();
      let raw: string;
      try {
        raw = await ctx.readText(file.path);
      } catch {
        continue;
      }

      // Extract local baseURL variables like `const base = process.env.VITE_API_URL ?? "/api/v1"` or `axios.create({ baseURL: "/api/v1" })`
      const baseRe = /(?:baseURL|API_BASE(?:_URL)?|BASE_URL)\s*[:=]\s*[`'"]([^`'"]+)[`'"]/gi;
      let bm: RegExpExecArray | null;
      let fileBaseUrl = "";
      while ((bm = baseRe.exec(raw)) !== null) {
        fileBaseUrl = bm[1];
        if (!ctx.shared.baseUrls.includes(bm[1])) ctx.shared.baseUrls.push(bm[1]);
      }

      const LIBS: { name: string; re: RegExp }[] = [
        { name: "axios", re: /\b(?:axios|apiClient|httpClient|http|client|api)\s*\.\s*(get|post|put|patch|delete)\s*(?:<[^>]+>)?\s*\(\s*[`'"]([^`'"]+)[`'"]/g },
        { name: "ky", re: /\bky\s*\.\s*(get|post|put|patch|delete)\s*\(\s*[`'"]([^`'"]+)[`'"]/g },
        { name: "superagent", re: /superagent\s*\.\s*(get|post|put|patch|delete)\s*\(\s*[`'"]([^`'"]+)[`'"]/g },
        { name: "fetch", re: /\bfetch\s*\(\s*[`'"]([^`'"]+)[`'"]\s*,?\s*\{[^}]*method\s*:\s*["'](\w+)["']/g },
        { name: "wrapper", re: /\b(?:request|apiFetch|apiRequest)\s*(?:<[^>]+>)?\s*\(\s*[`'"]([^`'"]+)[`'"]\s*(?:,\s*\{[^}]*method\s*:\s*["'](\w+)["'])?/g },
      ];

      for (const lib of LIBS) {
        lib.re.lastIndex = 0;
        let m: RegExpExecArray | null;
        while ((m = lib.re.exec(raw)) !== null) {
          const isPathFirst = lib.name === "fetch" || lib.name === "wrapper";
          const method = (isPathFirst ? m[2] ?? "GET" : m[1]).toUpperCase();
          let rawPath = isPathFirst ? m[1] : m[2];
          if (!rawPath || rawPath.startsWith("#")) continue;

          // Resolve `${base}/orders` using fileBaseUrl if available
          if (rawPath.startsWith("${") && fileBaseUrl && !fileBaseUrl.startsWith("http")) {
            rawPath = joinRoutePaths(fileBaseUrl, rawPath.replace(/^\$\{[^}]*\}/, ""));
          }

          const ext = classifyExternalUrl(rawPath);
          const lr = lineRangeOf(raw, m.index, m[0].length);
          const normPath = normalizeApiPath(rawPath);
          if (ctx.shared.clientCalls.some((c) => c.sourcePath === file.path && c.rawPath === rawPath && c.method === method)) {
            continue;
          }
          ctx.shared.clientCalls.push({
            method,
            pathTemplate: normPath,
            rawPath,
            sourcePath: file.path,
            lines: `${lr.start}-${lr.end}`,
            library: lib.name === "wrapper" ? "fetch" : lib.name,
            isExternal: ext.isExternal,
            externalHost: ext.host,
          });
          if (ext.isExternal && ext.host && !ctx.shared.externalServices.some((s) => s.name === ext.host)) {
            ctx.shared.externalServices.push({
              name: ext.host,
              kind: ext.service ?? "api",
              host: ext.host,
              evidencePath: file.path,
            });
          }
        }
      }

      // Plain fetch("/path")
      const plainFetch = /\bfetch\s*\(\s*[`'"]([^`'"]+)[`'"]\s*[),]/g;
      plainFetch.lastIndex = 0;
      let m2: RegExpExecArray | null;
      while ((m2 = plainFetch.exec(raw)) !== null) {
        const rawPath = m2[1];
        if (ctx.shared.clientCalls.some((c) => c.sourcePath === file.path && c.rawPath === rawPath)) continue;
        const ext = classifyExternalUrl(rawPath);
        const lr = lineRangeOf(raw, m2.index, m2[0].length);
        ctx.shared.clientCalls.push({
          method: "GET",
          pathTemplate: normalizeApiPath(rawPath),
          rawPath,
          sourcePath: file.path,
          lines: `${lr.start}-${lr.end}`,
          library: "fetch",
          isExternal: ext.isExternal,
          externalHost: ext.host,
        });
      }
    }
  }

  // Strict frontend router detection (A3): requires real router imports/definitions.
  // Components like Breadcrumbs.tsx that merely hold path strings are ignored.
  private async frontendRoutes(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    const jsFiles = ctx.files.filter((f) => JS_EXTS.has(f.ext) && !f.isTest).slice(0, 2000);
    const ROUTER_IMPORT_RE = /from\s+["'](?:react-router(?:-dom)?|@tanstack\/react-router|vue-router|@angular\/router)["']/;
    const ROUTER_CONSTRUCT_RE = /<Routes\b|<Route\s+[^>]*path\s*=|createBrowserRouter\s*\(|createHashRouter\s*\(|createMemoryRouter\s*\(|useRoutes\s*\(|RouterModule\.for(?:Root|Child)\s*\(|createRouter\s*\(/;

    for (const file of jsFiles) {
      ctx.signal.throwIfAborted();
      let raw: string;
      try {
        raw = await ctx.readText(file.path);
      } catch {
        continue;
      }
      if (!ROUTER_IMPORT_RE.test(raw) && !ROUTER_CONSTRUCT_RE.test(raw)) {
        continue;
      }

      const JSX_ROUTE_RE = /<Route\s+[^>]*path\s*=\s*["'`]([^"'`]+)["'`]/g;
      const OBJ_ROUTE_RE = /\bpath\s*:\s*["'`]([^"'`]+)["'`]/g;
      const matchedPaths: { rawPath: string; lines: string }[] = [];

      let m: RegExpExecArray | null;
      while ((m = JSX_ROUTE_RE.exec(raw)) !== null) {
        const lr = lineRangeOf(raw, m.index, m[0].length);
        matchedPaths.push({ rawPath: m[1], lines: `${lr.start}-${lr.end}` });
      }
      if (ROUTER_CONSTRUCT_RE.test(raw) && /createBrowserRouter|createHashRouter|createMemoryRouter|useRoutes|RouterModule|createRouter/.test(raw)) {
        while ((m = OBJ_ROUTE_RE.exec(raw)) !== null) {
          const lr = lineRangeOf(raw, m.index, m[0].length);
          matchedPaths.push({ rawPath: m[1], lines: `${lr.start}-${lr.end}` });
        }
      }

      for (const item of matchedPaths) {
        ctx.shared.frontendRoutes.push({
          pathTemplate: normalizeApiPath("/" + item.rawPath.replace(/^\//, "")),
          rawPath: item.rawPath,
          framework: "router",
          sourcePath: file.path,
          lines: item.lines,
          kind: "frontend",
        });
      }

      if (matchedPaths.length > 0) {
        out.add({
          category: "api",
          key: `api:frontend:${file.path}`,
          statement: `${matchedPaths.length} frontend route${matchedPaths.length === 1 ? "" : "s"} defined in ${file.path}.`,
          evidence: [out.evidence(file.path, matchedPaths[0].lines)],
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
    if (ctx.shared.externalServices.length > 0) {
      out.add({
        category: "api",
        key: "api:external-services",
        statement: `Integrates with external service(s): ${ctx.shared.externalServices.map((s) => s.name).join(", ")}.`,
        evidence: ctx.shared.externalServices.map((s) => out.evidence(s.evidencePath, undefined, s.name)),
        confidence: "high",
      });
    }
  }
}

export type { ApiClientCallFacts };
