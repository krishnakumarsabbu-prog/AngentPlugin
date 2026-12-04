// FrameworkExtractor (high from manifests, medium from config files).
import type { Extractor, RepoContext, FactSinkLike } from "./Extractor";
import type { FrameworkFacts } from "../core/types";

interface FrameworkRule {
  name: string;
  kind: FrameworkFacts["kind"];
  deps: string[]; // npm/pip/cargo/go names that imply this framework
  versionDep?: string; // which dep holds the version
  configFiles?: string[]; // filenames whose presence implies it (medium confidence)
}

const RULES: FrameworkRule[] = [
  { name: "React", kind: "framework", deps: ["react"], versionDep: "react" },
  { name: "Next.js", kind: "framework", deps: ["next"], versionDep: "next", configFiles: ["next.config.js", "next.config.mjs", "next.config.ts"] },
  { name: "Vite", kind: "tooling", deps: ["vite"], versionDep: "vite", configFiles: ["vite.config.ts", "vite.config.js"] },
  { name: "Angular", kind: "framework", deps: ["@angular/core"], versionDep: "@angular/core", configFiles: ["angular.json"] },
  { name: "Vue", kind: "framework", deps: ["vue"], versionDep: "vue" },
  { name: "Nuxt", kind: "framework", deps: ["nuxt"], versionDep: "nuxt", configFiles: ["nuxt.config.ts", "nuxt.config.js"] },
  { name: "Svelte", kind: "framework", deps: ["svelte"], versionDep: "svelte", configFiles: ["svelte.config.js"] },
  { name: "Express", kind: "server", deps: ["express"], versionDep: "express" },
  { name: "NestJS", kind: "server", deps: ["@nestjs/core"], versionDep: "@nestjs/core" },
  { name: "Fastify", kind: "server", deps: ["fastify"], versionDep: "fastify" },
  { name: "Koa", kind: "server", deps: ["koa"], versionDep: "koa" },
  { name: "FastAPI", kind: "server", deps: ["fastapi"] },
  { name: "Flask", kind: "server", deps: ["flask"] },
  { name: "Django", kind: "server", deps: ["django"], configFiles: ["manage.py"] },
  { name: "Spring Boot", kind: "server", deps: ["org.springframework.boot:spring-boot", "spring-boot-starter", "org.springframework.boot:spring-boot-starter-web"], configFiles: ["application.properties", "application.yml"] },
  { name: "Quarkus", kind: "server", deps: ["io.quarkus:quarkus-core"], configFiles: ["quarkus.properties"] },
  { name: "Micronaut", kind: "server", deps: ["io.micronaut:micronaut-core"] },
  { name: "ASP.NET", kind: "server", deps: ["Microsoft.AspNetCore.App"] },
  { name: "Gin", kind: "server", deps: ["github.com/gin-gonic/gin"] },
  { name: "MUI", kind: "ui", deps: ["@mui/material", "@material-ui/core"] },
  { name: "Ant Design", kind: "ui", deps: ["antd"] },
  { name: "Tailwind CSS", kind: "ui", deps: ["tailwindcss"], configFiles: ["tailwind.config.js", "tailwind.config.ts"] },
  { name: "shadcn/ui", kind: "ui", deps: ["class-variance-authority", "clsx"], configFiles: ["components.json"] },
  { name: "Redux Toolkit", kind: "state", deps: ["@reduxjs/toolkit"] },
  { name: "Zustand", kind: "state", deps: ["zustand"] },
  { name: "MobX", kind: "state", deps: ["mobx"] },
  { name: "Pinia", kind: "state", deps: ["pinia"] },
  { name: "NgRx", kind: "state", deps: ["@ngrx/store"] },
  { name: "React Query", kind: "state", deps: ["@tanstack/react-query", "react-query"] },
  { name: "Prisma", kind: "orm", deps: ["prisma", "@prisma/client"], configFiles: ["prisma/schema.prisma"] },
  { name: "TypeORM", kind: "orm", deps: ["typeorm"] },
  { name: "Sequelize", kind: "orm", deps: ["sequelize"] },
  { name: "Mongoose", kind: "orm", deps: ["mongoose"] },
  { name: "SQLAlchemy", kind: "orm", deps: ["sqlalchemy"] },
  { name: "Pydantic", kind: "orm", deps: ["pydantic"] },
];

export class FrameworkExtractor implements Extractor {
  readonly id = "framework";
  readonly weight = 2;

  appliesTo(): boolean {
    return true;
  }

  async run(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    const depVersions = new Map<string, string>();
    for (const manifest of ctx.shared.manifests) {
      for (const dep of manifest.dependencies) {
        if (!depVersions.has(dep.name)) depVersions.set(dep.name, dep.version ?? "");
      }
    }

    const found: FrameworkFacts[] = [];
    const seen = new Set<string>();

    for (const rule of RULES) {
      // Manifest-based: high confidence (also match maven-style "group:artifact"
      // deps against rule names, e.g. "org.springframework.boot:spring-boot-starter-web")
      const versionDep = rule.versionDep ?? rule.deps[0];
      const matched = depVersions.has(versionDep)
        ? versionDep
        : rule.deps.find((d) => depVersions.has(d)) ??
          [...depVersions.keys()].find(
            (dep) => dep.endsWith(":" + (rule.deps[0] ?? "")) || rule.deps.some((d) => dep === d || dep.endsWith(":" + d)),
          );
      if (matched) {
        found.push({
          name: rule.name,
          version: depVersions.get(matched)?.replace(/[^0-9.^~*]/g, "") || undefined,
          kind: rule.kind,
          confidence: "high",
          evidencePath: ctx.shared.manifests[0]?.path ?? "package.json",
        });
        seen.add(rule.name);
        continue;
      }
      // Config-file presence: medium confidence
      if (rule.configFiles?.length) {
        const hit = ctx.files.find((f) => rule.configFiles!.includes(f.path.split("/").pop() ?? ""));
        if (hit) {
          found.push({ name: rule.name, kind: rule.kind, confidence: "medium", evidencePath: hit.path });
          seen.add(rule.name);
        }
      }
    }

    found.sort((a, b) => a.name.localeCompare(b.name));
    ctx.shared.frameworks = found;

    for (const f of found) {
      out.add({
        category: "tech",
        key: `framework:${f.name}`,
        statement: `Uses ${f.name}${f.version ? ` ${f.version}` : ""} (${f.kind}).`,
        evidence: [out.evidence(f.evidencePath, undefined, `${f.name}${f.version ? `@${f.version}` : ""}`)],
        confidence: f.confidence,
      });
    }
  }
}
