// DevOpsExtractor (high): CI workflows, Dockerfiles, compose, Kubernetes, Helm,
// Terraform, Bicep.
import type { Extractor, RepoContext, FactSinkLike } from "./Extractor";
import type { CiFacts, ContainerFacts } from "../core/types";

export class DevOpsExtractor implements Extractor {
  readonly id = "devops";
  readonly weight = 2;

  appliesTo(): boolean {
    return true;
  }

  async run(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    await this.githubActions(ctx, out);
    await this.gitlabCi(ctx, out);
    await this.jenkins(ctx, out);
    await this.azurePipelines(ctx, out);
    await this.dockerfile(ctx, out);
    await this.compose(ctx, out);
    await this.kubernetes(ctx, out);
    await this.terraformAndBicep(ctx, out);
  }

  private async githubActions(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    const workflows = [...ctx.glob(".github/workflows/*.yml"), ...ctx.glob(".github/workflows/*.yaml")].slice(0, 20);
    for (const wf of workflows) {
      ctx.signal.throwIfAborted();
      try {
        const { parse: parseYaml } = await import("yaml");
        const raw = await ctx.readText(wf.path);
        const doc = parseYaml(raw) as {
          on?: string[] | Record<string, unknown> | true;
          jobs?: Record<string, { steps?: { run?: string; name?: string; uses?: string }[] }>;
        } | null;
        if (!doc) continue;

        let triggers: string[] = [];
        if (doc.on === true) triggers = ["push", "pull_request"];
        else if (Array.isArray(doc.on)) triggers = doc.on.map(String);
        else if (doc.on && typeof doc.on === "object") triggers = Object.keys(doc.on);

        const jobs = Object.keys(doc.jobs ?? {});
        const runSteps: string[] = [];
        for (const job of Object.values(doc.jobs ?? {})) {
          for (const step of job.steps ?? []) {
            if (step.run) runSteps.push(step.run.slice(0, 160));
          }
        }

        const facts: CiFacts = { platform: "github-actions", path: wf.path, triggers, jobs, runSteps };
        ctx.shared.ci.push(facts);

        out.add({
          category: "devops",
          key: `devops:gha:${wf.path}`,
          statement: `GitHub Actions workflow (${jobs.length} job${jobs.length === 1 ? "" : "s"}, triggers: ${triggers.join(", ") || "none"}).`,
          evidence: [out.evidence(wf.path, undefined, `jobs: ${jobs.join(", ")}`)],
          confidence: "high",
        });
        for (const step of runSteps.slice(0, 10)) {
          out.add({
            category: "devops",
            key: `devops:gha-step:${wf.path}:${runSteps.indexOf(step)}`,
            statement: `CI step runs: ${step}.`,
            evidence: [out.evidence(wf.path, undefined, step)],
            confidence: "high",
          });
        }
      } catch {
        ctx.warnings(`Could not parse workflow ${wf.path}`);
      }
    }
  }

  private async gitlabCi(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    const f = ctx.files.find((x) => x.path === ".gitlab-ci.yml");
    if (!f) return;
    try {
      const { parse: parseYaml } = await import("yaml");
      const doc = (await parseYaml(await ctx.readText(f.path))) as Record<string, unknown> | null;
      if (!doc) return;
      const jobs = Object.keys(doc).filter((k) => !k.startsWith(".") && !["stages", "variables", "include", "workflow", "default"].includes(k));
      const stages = Array.isArray(doc.stages) ? doc.stages.map(String) : [];
      ctx.shared.ci.push({ platform: "gitlab-ci", path: f.path, triggers: stages, jobs, runSteps: [] });
      out.add({
        category: "devops",
        key: `devops:gitlab:${f.path}`,
        statement: `GitLab CI with ${jobs.length} job${jobs.length === 1 ? "" : "s"}${stages.length ? ` across stages: ${stages.join(", ")}` : ""}.`,
        evidence: [out.evidence(f.path, undefined, `jobs: ${jobs.join(", ")}`)],
        confidence: "high",
      });
    } catch {
      ctx.warnings(`Could not parse .gitlab-ci.yml`);
    }
  }

  private async jenkins(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    const f = ctx.files.find((x) => x.path === "Jenkinsfile");
    if (!f) return;
    const raw = await ctx.readText(f.path);
    const stages = [...raw.matchAll(/stage\s*\(\s*['"]([^'"]+)['"]\s*\)/g)].map((m) => m[1]);
    ctx.shared.ci.push({ platform: "jenkins", path: f.path, triggers: [], jobs: stages, runSteps: [] });
    out.add({
      category: "devops",
      key: `devops:jenkins:${f.path}`,
      statement: `Jenkins pipeline with ${stages.length} stage${stages.length === 1 ? "" : "s"}: ${stages.slice(0, 8).join(", ")}.`,
      evidence: [out.evidence(f.path, undefined, `stages: ${stages.join(", ")}`)],
      confidence: "high",
    });
  }

  private async azurePipelines(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    const f = ctx.files.find((x) => /azure-pipelines\.ya?ml$/.test(x.path));
    if (!f) return;
    ctx.shared.ci.push({ platform: "azure-pipelines", path: f.path, triggers: [], jobs: [], runSteps: [] });
    out.add({
      category: "devops",
      key: `devops:azure:${f.path}`,
      statement: "Azure Pipelines configuration present.",
      evidence: [out.evidence(f.path)],
      confidence: "high",
    });
  }

  private async dockerfile(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    const files = ctx.files.filter((f) => /(^|\/)Dockerfile(\.\w+)?$/.test(f.path)).slice(0, 10);
    for (const f of files) {
      try {
        const raw = await ctx.readText(f.path);
        const base = raw.match(/^FROM\s+(\S+)/m)?.[1];
        const ports = [...raw.matchAll(/^EXPOSE\s+(\d+)/gm)].map((m) => m[1]);
        const cmd = raw.match(/^CMD\s+(.+)$/m)?.[1];
        const detail = [base ? `base image ${base}` : null, ports.length ? `exposes ${ports.join(", ")}` : null, cmd ? `cmd: ${cmd.slice(0, 60)}` : null]
          .filter(Boolean)
          .join("; ");
        const facts: ContainerFacts = { kind: "dockerfile", path: f.path, detail, confidence: "high" };
        ctx.shared.containers.push(facts);
        out.add({
          category: "devops",
          key: `devops:dockerfile:${f.path}`,
          statement: `Dockerfile${detail ? `: ${detail}.` : " present."}`,
          evidence: [out.evidence(f.path, undefined, detail)],
          confidence: "high",
        });
      } catch {
        ctx.warnings(`Could not read ${f.path}`);
      }
    }
  }

  private async compose(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    const files = ctx.files.filter((f) => /docker-compose.*\.ya?ml$/.test(f.path)).slice(0, 5);
    for (const f of files) {
      try {
        const { parse: parseYaml } = await import("yaml");
        const doc = (await parseYaml(await ctx.readText(f.path))) as {
          services?: Record<string, { ports?: unknown[]; depends_on?: string[]; environment?: unknown[] }> | null;
        } | null;
        if (!doc?.services) continue;
        const services = Object.keys(doc.services);
        const facts: ContainerFacts = { kind: "compose", path: f.path, detail: `${services.length} services: ${services.join(", ")}`, confidence: "high" };
        ctx.shared.containers.push(facts);
        out.add({
          category: "devops",
          key: `devops:compose:${f.path}`,
          statement: `docker-compose with ${services.length} service${services.length === 1 ? "" : "s"}: ${services.join(", ")}.`,
          evidence: [out.evidence(f.path, undefined, `services: ${services.join(", ")}`)],
          confidence: "high",
        });
        ctx.shared.composeServices.push(...services);
      } catch {
        ctx.warnings(`Could not parse ${f.path}`);
      }
    }
  }

  private async kubernetes(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    const files = ctx.files.filter((f) => f.ext === ".yaml" && /(^|\/)(k8s|kubernetes|manifests|charts)\//.test(f.path)).slice(0, 30);
    for (const f of files) {
      try {
        const { parse: parseYaml } = await import("yaml");
        const raw = await ctx.readText(f.path);
        const docs = raw.split(/^---\s*$/m);
        for (const doc of docs) {
          const parsed = parseYaml(doc) as { apiVersion?: string; kind?: string; metadata?: { name?: string } } | null;
          if (!parsed?.kind) continue;
          ctx.shared.containers.push({ kind: "kubernetes", path: f.path, detail: `${parsed.kind}${parsed.metadata?.name ? ` "${parsed.metadata.name}"` : ""}`, confidence: "high" });
          out.add({
            category: "devops",
            key: `devops:k8s:${f.path}:${parsed.kind}`,
            statement: `Kubernetes ${parsed.kind}${parsed.metadata?.name ? ` "${parsed.metadata.name}"` : ""} in ${f.path}.`,
            evidence: [out.evidence(f.path, undefined, `kind: ${parsed.kind}`)],
            confidence: "high",
          });
        }
      } catch {
        ctx.warnings(`Could not parse ${f.path}`);
      }
    }
  }

  private async terraformAndBicep(ctx: RepoContext, out: FactSinkLike): Promise<void> {
    const tfFiles = ctx.files.filter((f) => f.ext === ".tf" || f.path.endsWith(".tfvars")).slice(0, 30);
    for (const f of tfFiles) {
      ctx.shared.containers.push({ kind: "terraform", path: f.path, detail: "terraform config", confidence: "high" });
      out.add({
        category: "devops",
        key: `devops:tf:${f.path}`,
        statement: `Terraform configuration in ${f.path}.`,
        evidence: [out.evidence(f.path)],
        confidence: "high",
      });
    }
    const bicepFiles = ctx.files.filter((f) => f.ext === ".bicep").slice(0, 30);
    for (const f of bicepFiles) {
      ctx.shared.containers.push({ kind: "bicep", path: f.path, detail: "bicep config", confidence: "high" });
      out.add({
        category: "devops",
        key: `devops:bicep:${f.path}`,
        statement: `Bicep template in ${f.path}.`,
        evidence: [out.evidence(f.path)],
        confidence: "high",
      });
    }
  }
}
