import { describe, it, expect } from "vitest";
import { analyzeRepos } from "../src/analyzer/ParallelRepoAnalyzer";
import { loadFixtures, reactVite, springBootOrders, fastapiPricing, nodeExpressApi, npmMonorepo } from "./fixtures";
import { MemoryFsAdapter } from "../src/analyzer/fs/MemoryFsAdapter";

const fixtures = loadFixtures();

function makeInput(name: string, fs: MemoryFsAdapter) {
  return { repoId: name, label: name, rootPath: `/fixtures/${name}`, fs };
}

describe("ManifestExtractor", () => {
  it("finds npm deps, scripts, and workspaces", async () => {
    const result = await analyzeRepos([makeInput("react-vite-frontend", fixtures["react-vite-frontend"])], undefined);
    const manifest = result.repos[0].manifests[0];
    expect(manifest.kind).toBe("npm");
    expect(manifest.dependencies.some((d) => d.name === "react")).toBe(true);
    expect(manifest.scripts?.build).toBe("vite build");
  });

  it("finds maven deps and java version", async () => {
    const result = await analyzeRepos([makeInput("spring-boot-orders", fixtures["spring-boot-orders"])], undefined);
    const manifest = result.repos[0].manifests[0];
    expect(manifest.kind).toBe("maven");
    expect(manifest.javaVersion).toBe("17");
    expect(manifest.dependencies.some((d) => d.name.includes("spring"))).toBe(true);
  });

  it("parses pyproject dependencies", async () => {
    const result = await analyzeRepos([makeInput("fastapi-pricing", fixtures["fastapi-pricing"])], undefined);
    expect(result.repos[0].manifests[0].dependencies.some((d) => d.name === "fastapi")).toBe(true);
  });

  it("does not emit manifest findings without evidence", async () => {
    const empty = new MemoryFsAdapter("", { "README.md": "# empty" });
    const result = await analyzeRepos([makeInput("empty", empty)], undefined);
    expect(result.findings.filter((f) => f.category === "tech")).toHaveLength(0);
  });
});

describe("FrameworkExtractor", () => {
  it("detects React with version from package.json", async () => {
    const result = await analyzeRepos([makeInput("react-vite-frontend", fixtures["react-vite-frontend"])], undefined);
    const react = result.repos[0].frameworks.find((f) => f.name === "React");
    expect(react?.confidence).toBe("high");
  });

  it("detects Spring Boot in the maven repo", async () => {
    const result = await analyzeRepos([makeInput("spring-boot-orders", fixtures["spring-boot-orders"])], undefined);
    expect(result.repos[0].frameworks.some((f) => f.name === "Spring Boot")).toBe(true);
  });

  it("detects FastAPI and SQLAlchemy in the python repo", async () => {
    const result = await analyzeRepos([makeInput("fastapi-pricing", fixtures["fastapi-pricing"])], undefined);
    const names = result.repos[0].frameworks.map((f) => f.name);
    expect(names).toContain("FastAPI");
    expect(names).toContain("SQLAlchemy");
  });
});

describe("CommandExtractor", () => {
  it("derives build/test/lint commands from npm scripts", async () => {
    const result = await analyzeRepos([makeInput("react-vite-frontend", fixtures["react-vite-frontend"])], undefined);
    const cmds = result.findings.filter((f) => f.category === "command");
    expect(cmds.some((c) => c.statement.includes("vite build"))).toBe(true);
    expect(cmds.some((c) => c.statement.includes("vitest run"))).toBe(true);
    expect(cmds.some((c) => c.statement.includes("eslint src"))).toBe(true);
  });

  it("derives maven commands", async () => {
    const result = await analyzeRepos([makeInput("spring-boot-orders", fixtures["spring-boot-orders"])], undefined);
    expect(result.findings.some((f) => f.statement.includes("mvn test"))).toBe(true);
  });
});

describe("EntryPointExtractor", () => {
  it("finds Spring Boot entry point", async () => {
    const result = await analyzeRepos([makeInput("spring-boot-orders", fixtures["spring-boot-orders"])], undefined);
    expect(result.findings.some((f) => f.statement.includes("Spring Boot application entry point"))).toBe(true);
  });

  it("finds FastAPI entry point", async () => {
    const result = await analyzeRepos([makeInput("fastapi-pricing", fixtures["fastapi-pricing"])], undefined);
    expect(result.findings.some((f) => f.statement.includes("FastAPI application instance"))).toBe(true);
  });

  it("finds Dockerfile CMD", async () => {
    const result = await analyzeRepos([makeInput("node-express-api", fixtures["node-express-api"])], undefined);
    expect(result.findings.some((f) => f.statement.includes("Container start command"))).toBe(true);
  });
});

describe("TopologyExtractor", () => {
  it("detects npm workspaces in the monorepo", async () => {
    const result = await analyzeRepos([makeInput("npm-monorepo", fixtures["npm-monorepo"])], undefined);
    expect(result.findings.some((f) => f.statement.includes("npm workspaces monorepo"))).toBe(true);
    expect(result.repos[0].monorepoPackages.length).toBeGreaterThan(0);
  });

  it("infers folder layering", async () => {
    const result = await analyzeRepos([makeInput("react-vite-frontend", fixtures["react-vite-frontend"])], undefined);
    expect(result.repos[0].layering).toContain("hooks");
    expect(result.repos[0].layering).toContain("components");
  });
});

describe("ApiSurfaceExtractor", () => {
  it("finds express routes", async () => {
    const result = await analyzeRepos([makeInput("node-express-api", fixtures["node-express-api"])], undefined);
    const routes = result.repos[0].serverRoutes;
    expect(routes.some((r) => r.pathTemplate === "/api/v1/orders" && r.method === "GET")).toBe(true);
    expect(routes.some((r) => r.pathTemplate === "/api/v1/customers/{}")).toBe(true);
  });

  it("finds spring routes with class prefix", async () => {
    const result = await analyzeRepos([makeInput("spring-boot-orders", fixtures["spring-boot-orders"])], undefined);
    const routes = result.repos[0].serverRoutes;
    expect(routes.some((r) => r.pathTemplate === "/api/v1/orders/{}" && r.method === "GET")).toBe(true);
  });

  it("finds fastapi routes", async () => {
    const result = await analyzeRepos([makeInput("fastapi-pricing", fixtures["fastapi-pricing"])], undefined);
    const routes = result.repos[0].serverRoutes;
    expect(routes.some((r) => r.pathTemplate === "/api/v1/prices/{}")).toBe(true);
  });

  it("finds axios client calls", async () => {
    const result = await analyzeRepos([makeInput("react-vite-frontend", fixtures["react-vite-frontend"])], undefined);
    const calls = result.repos[0].clientCalls;
    expect(calls.some((c) => c.library === "axios" && c.pathTemplate === "/orders")).toBe(true);
  });

  it("finds OpenAPI spec paths", async () => {
    const result = await analyzeRepos([makeInput("shared-contracts", fixtures["shared-contracts"])], undefined);
    expect(result.repos[0].apiSpecs.length).toBeGreaterThan(0);
    expect(result.repos[0].apiSpecs.some((s) => s.pathTemplate === "/api/v1/orders")).toBe(true);
  });

  it("finds frontend routes", async () => {
    const result = await analyzeRepos([makeInput("react-vite-frontend", fixtures["react-vite-frontend"])], undefined);
    expect(result.repos[0].frontendRoutes.some((r) => r.pathTemplate === "/orders")).toBe(true);
  });
});

describe("DataExtractor", () => {
  it("finds prisma-free JPA entities in the spring repo", async () => {
    const result = await analyzeRepos([makeInput("spring-boot-orders", fixtures["spring-boot-orders"])], undefined);
    expect(result.repos[0].entities.some((e) => e.name === "Order")).toBe(true);
  });

  it("detects PostgreSQL as a dependency of the spring repo", async () => {
    const result = await analyzeRepos([makeInput("spring-boot-orders", fixtures["spring-boot-orders"])], undefined);
    expect(result.repos[0].dataStores.some((d) => d.name === "PostgreSQL")).toBe(true);
  });

  it("detects mongo in docker-compose", async () => {
    const result = await analyzeRepos([makeInput("node-express-api", fixtures["node-express-api"])], undefined);
    expect(result.repos[0].dataStores.some((d) => d.name === "MongoDB")).toBe(true);
  });
});

describe("PatternExtractor", () => {
  it("reports naming convention with sample size", async () => {
    const result = await analyzeRepos([makeInput("react-vite-frontend", fixtures["react-vite-frontend"])], undefined);
    const naming = result.findings.find((f) => f.statement.startsWith("File naming convention"));
    expect(naming).toBeDefined();
    expect(naming?.statement).toMatch(/sampled files/);
  });

  it("detects import aliases", async () => {
    const result = await analyzeRepos([makeInput("react-vite-frontend", fixtures["react-vite-frontend"])], undefined);
    expect(result.repos[0].importAliases.some((a) => a.alias === "@/*")).toBe(true);
  });
});

describe("TestingExtractor", () => {
  it("detects vitest and computes test ratio", async () => {
    const result = await analyzeRepos([makeInput("react-vite-frontend", fixtures["react-vite-frontend"])], undefined);
    expect(result.repos[0].tests.frameworks).toContain("Vitest");
    expect(result.repos[0].tests.testFiles).toBeGreaterThan(0);
  });

  it("detects jest in the express repo", async () => {
    const result = await analyzeRepos([makeInput("node-express-api", fixtures["node-express-api"])], undefined);
    expect(result.repos[0].tests.frameworks).toContain("Jest");
  });
});

describe("DevOpsExtractor", () => {
  it("parses github actions workflow", async () => {
    const result = await analyzeRepos([makeInput("node-express-api", fixtures["node-express-api"])], undefined);
    const ci = result.repos[0].ci;
    expect(ci.some((c) => c.platform === "github-actions" && c.jobs.includes("build"))).toBe(true);
  });

  it("parses dockerfile and compose", async () => {
    const result = await analyzeRepos([makeInput("node-express-api", fixtures["node-express-api"])], undefined);
    const kinds = result.repos[0].containers.map((c) => c.kind);
    expect(kinds).toContain("dockerfile");
    expect(kinds).toContain("compose");
  });
});

describe("SecurityExtractor", () => {
  it("reports env variable names only", async () => {
    const result = await analyzeRepos([makeInput("react-vite-frontend", fixtures["react-vite-frontend"])], undefined);
    expect(result.repos[0].envVarNames).toContain("VITE_API_URL");
  });

  it("flags risky eval and string-built SQL as low confidence", async () => {
    const result = await analyzeRepos([makeInput("node-express-api", fixtures["node-express-api"])], undefined);
    const risky = result.findings.filter((f) => f.category === "risk" && f.confidence === "low");
    expect(risky.some((f) => f.statement.includes("string-built SQL"))).toBe(true);
  });
});

describe("ConventionDocsExtractor", () => {
  it("reports README presence with headings", async () => {
    const readme = { "README.md": "# Sample\n\n## Install\n\n## Run\n" };
    const fs = new MemoryFsAdapter("", readme);
    const result = await analyzeRepos([makeInput("readme-only", fs)], undefined);
    expect(result.repos[0].conventionDocs.some((d) => d.path === "README.md")).toBe(true);
  });
});
