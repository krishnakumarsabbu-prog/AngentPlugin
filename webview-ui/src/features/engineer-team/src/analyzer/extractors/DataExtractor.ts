// DataExtractor (high/medium): ORMs, schemas, migrations, engines, messaging.
import type { Extractor, RepoContext, FactSinkLike } from "./Extractor";
import { lineRangeOf } from "./Extractor";
import type { DataStoreFacts, EntityFacts } from "../core/types";

const DB_ENGINES: { name: string; kind: DataStoreFacts["kind"]; deps: string[] }[] = [
  { name: "PostgreSQL", kind: "database", deps: ["pg", "postgresql", "psycopg2", "asyncpg", "postgres"] },
  { name: "MySQL", kind: "database", deps: ["mysql", "mysql2"] },
  { name: "MongoDB", kind: "database", deps: ["mongodb", "mongoose", "pymongo"] },
  { name: "Redis", kind: "cache", deps: ["redis", "ioredis"] },
  { name: "Elasticsearch", kind: "search", deps: ["elasticsearch", "@elastic/elasticsearch"] },
  { name: "SQLite", kind: "database", deps: ["sqlite3", "better-sqlite3"] },
  { name: "SQL Server", kind: "database", deps: ["mssql", "tedious"] },
];

const MQ_ENGINES: { name: string; deps: string[] }[] = [
  { name: "Kafka", deps: ["kafka", "kafkajs", "kafka-python", "confluent-kafka"] },
  { name: "RabbitMQ", deps: ["amqplib", "rabbitmq", "pika", "rabbitmq-admin"] },
  { name: "AWS SQS", deps: ["aws-sdk", "@aws-sdk/client-sqs", "boto3"] },
];

export class DataExtractor implements Extractor {
  readonly id = "data";
  readonly weight = 2;

  appliesTo(): boolean {
    return true;
  }

  async run(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    const deps = new Set<string>();
    for (const manifest of ctx.shared.manifests) {
      for (const d of manifest.dependencies) deps.add(d.name.toLowerCase());
    }

    // DB engines from deps. Maven-style "group:artifact" deps match on the
    // artifact suffix (e.g. org.postgresql:postgresql -> PostgreSQL).
    const depMatches = (depNames: string[]): boolean =>
      depNames.some((d) => deps.has(d) || [...deps].some((x) => x.endsWith(":" + d)));
    for (const engine of DB_ENGINES) {
      if (depMatches(engine.deps)) {
        ctx.shared.dataStores.push({
          kind: engine.kind, name: engine.name, confidence: "high",
          evidencePath: ctx.shared.manifests[0]?.path ?? ".",
        });
        out.add({
          category: "data",
          key: `data:engine:${engine.name}`,
          statement: `Uses ${engine.kind} ${engine.name} (declared as a dependency).`,
          evidence: [out.evidence(ctx.shared.manifests[0]?.path ?? ".", undefined, engine.name)],
          confidence: "high",
        });
      }
    }
    for (const mq of MQ_ENGINES) {
      if (mq.deps.some((d) => deps.has(d))) {
        ctx.shared.dataStores.push({ kind: "queue", name: mq.name, confidence: "medium", evidencePath: "dependencies" });
        out.add({
          category: "data",
          key: `data:mq:${mq.name}`,
          statement: `Messaging via ${mq.name}.`,
          evidence: [out.evidence(ctx.shared.manifests[0]?.path ?? ".", undefined, mq.name)],
          confidence: "medium",
        });
      }
    }

    await this.prisma(ctx, out);
    await this.typeormSequelizeMongoose(ctx, out);
    await this.jpaEntities(ctx, out);
    await this.sqlAlchemyDjango(ctx, out);
    await this.migrations(ctx, out);
    await this.dockerComposeEngines(ctx, out);
  }

  private async prisma(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    const schema = ctx.files.find((f) => f.path === "prisma/schema.prisma" || f.path.endsWith("/prisma/schema.prisma"));
    if (!schema) return;
    let raw: string;
    try {
      raw = await ctx.readText(schema.path);
    } catch {
      return;
    }
    const models: EntityFacts[] = [];
    const modelRe = /model\s+(\w+)\s*\{([^}]*)\}/g;
    let m: RegExpExecArray | null;
    while ((m = modelRe.exec(raw)) !== null) {
      const fields = m[2].split("\n").map((l) => l.trim().split(/\s+/)[0]).filter((f) => f && !f.startsWith("@") && !f.startsWith("//"));
      models.push({ name: m[1], sourcePath: schema.path, fields: fields.slice(0, 20), confidence: "high" });
    }
    ctx.shared.entities.push(...models);
    out.add({
      category: "data",
      key: `data:prisma:${schema.path}`,
      statement: `Prisma schema with ${models.length} model${models.length === 1 ? "" : "s"}: ${models.map((mo) => mo.name).slice(0, 8).join(", ")}${models.length > 8 ? ", …" : ""}.`,
      evidence: [out.evidence(schema.path, undefined, `${models.length} models`)],
      confidence: "high",
    });
  }

  private async typeormSequelizeMongoose(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    const jsFiles = ctx.files.filter((f) => [".ts", ".js", ".tsx"].includes(f.ext)).slice(0, 2000);
    for (const file of jsFiles) {
      ctx.signal.throwIfAborted();
      let raw: string;
      try {
        raw = await ctx.readText(file.path);
      } catch {
        continue;
      }
      const entityRe = /@(?:Entity|Schema)\s*\(\s*(?:\{[^}]*\})?\s*\)\s*(?:export\s+)?class\s+(\w+)/g;
      let m: RegExpExecArray | null;
      while ((m = entityRe.exec(raw)) !== null) {
        const lr = lineRangeOf(raw, m.index, m[0].length);
        ctx.shared.entities.push({ name: m[1], sourcePath: file.path, lines: `${lr.start}-${lr.end}`, fields: [], confidence: "high" });
        out.add({
          category: "data",
          key: `data:entity:${file.path}:${m[1]}`,
          statement: `ORM entity "${m[1]}" defined in ${file.path}.`,
          evidence: [out.evidence(file.path, `${lr.start}-${lr.end}`, `class ${m[1]}`)],
          confidence: "high",
        });
      }
    }
  }

  private async jpaEntities(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    const javaFiles = ctx.files.filter((f) => f.ext === ".java").slice(0, 2000);
    for (const file of javaFiles) {
      ctx.signal.throwIfAborted();
      let raw: string;
      try {
        raw = await ctx.readText(file.path);
      } catch {
        continue;
      }
      const entityRe = /@(?:Entity|Table)\s*(?:\(\s*name\s*=\s*"([^"]+)"\s*\))?\s*(?:public\s+)?class\s+(\w+)/g;
      let m: RegExpExecArray | null;
      while ((m = entityRe.exec(raw)) !== null) {
        const lr = lineRangeOf(raw, m.index, m[0].length);
        ctx.shared.entities.push({ name: m[2], sourcePath: file.path, lines: `${lr.start}-${lr.end}`, fields: [], confidence: "high" });
        out.add({
          category: "data",
          key: `data:jpa:${file.path}:${m[2]}`,
          statement: `JPA entity "${m[2]}" defined in ${file.path}.`,
          evidence: [out.evidence(file.path, `${lr.start}-${lr.end}`, `@Entity class ${m[2]}`)],
          confidence: "high",
        });
      }
    }
  }

  private async sqlAlchemyDjango(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    const pyFiles = ctx.files.filter((f) => f.ext === ".py").slice(0, 2000);
    for (const file of pyFiles) {
      ctx.signal.throwIfAborted();
      let raw: string;
      try {
        raw = await ctx.readText(file.path);
      } catch {
        continue;
      }
      // SQLAlchemy declarative models
      const saRe = /class\s+(\w+)\s*\([^)]*(?:Base|db\.Model)[^)]*\)\s*:/g;
      let m: RegExpExecArray | null;
      while ((m = saRe.exec(raw)) !== null) {
        const lr = lineRangeOf(raw, m.index, m[0].length);
        ctx.shared.entities.push({ name: m[1], sourcePath: file.path, lines: `${lr.start}-${lr.end}`, fields: [], confidence: "high" });
        out.add({
          category: "data",
          key: `data:sqlalchemy:${file.path}:${m[1]}`,
          statement: `SQLAlchemy/Django model "${m[1]}" defined in ${file.path}.`,
          evidence: [out.evidence(file.path, `${lr.start}-${lr.end}`, `class ${m[1]}`)],
          confidence: "high",
        });
      }
      // Django models.py
      if (file.path.endsWith("models.py")) {
        const djRe = /class\s+(\w+)\s*\(\s*(?:models\.Model|db\.Model)\s*\)/g;
        while ((m = djRe.exec(raw)) !== null) {
          ctx.shared.entities.push({ name: m[1], sourcePath: file.path, fields: [], confidence: "high" });
        }
      }
    }
  }

  private async migrations(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    const tools: { name: string; pattern: RegExp }[] = [
      { name: "Flyway", pattern: /(^|\/)db\/migration\// },
      { name: "Liquibase", pattern: /(^|\/)(liquibase|changelog)\//i },
      { name: "Alembic", pattern: /(^|\/)alembic\/versions\// },
      { name: "Knex", pattern: /(^|\/)migrations\// },
      { name: "Prisma Migrate", pattern: /(^|\/)prisma\/migrations\// },
      { name: "Django migrations", pattern: /(^|\/)migrations\/.*\.py$/ },
    ];
    for (const tool of tools) {
      const hits = ctx.files.filter((f) => tool.pattern.test(f.path));
      if (hits.length > 0) {
        out.add({
          category: "data",
          key: `data:migrations:${tool.name}`,
          statement: `${tool.name} migrations: ${hits.length} file${hits.length === 1 ? "" : "s"} (e.g. ${hits[0].path}).`,
          evidence: [out.evidence(hits[0].path, undefined, `${hits.length} files`)],
          confidence: "high",
        });
      }
    }
  }

  private async dockerComposeEngines(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    const composeFile = ctx.files.find((f) => /docker-compose.*\.ya?ml$/.test(f.path));
    if (!composeFile) return;
    try {
      const { parse: parseYaml } = await import("yaml");
      const raw = await ctx.readText(composeFile.path);
      const doc = parseYaml(raw) as { services?: Record<string, { image?: string }> } | null;
      if (!doc?.services) return;
      for (const [svc, def] of Object.entries(doc.services)) {
        const image = def?.image ?? "";
        const engine = DB_ENGINES.find((e) => image.toLowerCase().includes(e.name.toLowerCase().replace(/\s+/g, "")));
        if (engine) {
          ctx.shared.dataStores.push({ kind: engine.kind, name: engine.name, detail: `docker-compose service "${svc}"`, confidence: "high", evidencePath: composeFile.path });
          out.add({
            category: "data",
            key: `data:compose:${svc}`,
            statement: `docker-compose runs ${engine.name} as service "${svc}" (image: ${image}).`,
            evidence: [out.evidence(composeFile.path, undefined, `service: ${svc}, image: ${image}`)],
            confidence: "high",
          });
        }
      }
    } catch {
      ctx.warnings(`Could not parse ${composeFile.path}`);
    }
  }
}
