// Loads all test fixtures into MemoryFsAdapter instances.
import { MemoryFsAdapter } from "../../src/analyzer/fs/MemoryFsAdapter";

function reactVite(): Record<string, string> {
  return {
    "package.json": JSON.stringify({
      name: "react-vite-frontend",
      version: "1.0.0",
      type: "module",
      scripts: { build: "vite build", dev: "vite", test: "vitest run", lint: "eslint src" },
      dependencies: { react: "^18.2.0", "react-router-dom": "^6.11.0", axios: "^1.4.0", zustand: "^4.3.0" },
      devDependencies: { vite: "^5.0.0", vitest: "^1.2.0", eslint: "^8.40.0", "@types/react": "^18.2.0" },
    }),
    "tsconfig.json": JSON.stringify({ compilerOptions: { paths: { "@/*": ["./src/*"] } } }),
    "vite.config.ts": 'import { defineConfig } from "vite";\nexport default defineConfig({});\n',
    ".gitignore": "node_modules\ndist\n",
    "src/main.tsx": 'import { createRoot } from "react-dom/client";\ncreateRoot(document.getElementById("root")!).render(<div/>);\n',
    "src/App.tsx": 'import { Route, Routes } from "react-router-dom";\nexport function App() {\n  return <Routes><Route path="/" element={<div/>}/><Route path="/orders" element={<div/>}/></Routes>;\n}\n',
    "src/features/orders/hooks/useOrders.ts": "export function useOrders() { return []; }\n",
    "src/services/api.ts": 'import axios from "axios";\nconst base = process.env.VITE_API_URL ?? "/api/v1";\nexport async function fetchOrders(): Promise<unknown> {\n  return axios.get(`${base}/orders`);\n}\nexport async function createOrder(payload: unknown): Promise<unknown> {\n  return axios.post(`${base}/orders`, payload);\n}\n',
    "src/services/api.test.ts": 'import { describe, it } from "vitest";\ndescribe("api", () => { it("works", () => {}); });\n',
  };
}

function springBootOrders(): Record<string, string> {
  return {
    "pom.xml": `<?xml version="1.0"?>
<project>
  <artifactId>spring-boot-orders</artifactId>
  <properties><java.version>17</java.version></properties>
  <dependencies>
    <dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-web</artifactId><version>3.1.0</version></dependency>
    <dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-data-jpa</artifactId></dependency>
    <dependency><groupId>org.postgresql</groupId><artifactId>postgresql</artifactId></dependency>
    <dependency><groupId>org.springframework.boot</groupId><artifactId>spring-boot-starter-security</artifactId></dependency>
  </dependencies>
</project>`,
    "src/main/java/com/example/orders/OrdersApplication.java": `package com.example.orders;\nimport org.springframework.boot.SpringApplication;\nimport org.springframework.boot.autoconfigure.SpringBootApplication;\n@SpringBootApplication\npublic class OrdersApplication { public static void main(String[] args) { SpringApplication.run(OrdersApplication.class, args); } }\n`,
    "src/main/java/com/example/orders/OrderController.java": `package com.example.orders;\nimport org.springframework.web.bind.annotation.*;\n@RestController\n@RequestMapping("/api/v1/orders")\npublic class OrderController {\n  @GetMapping("/{id}")\n  public Order get(@PathVariable Long id) { return null; }\n  @PostMapping\n  public Order create(@RequestBody Order o) { return o; }\n}\n`,
    "src/main/java/com/example/orders/Order.java": `package com.example.orders;\nimport jakarta.persistence.*;\n@Entity\npublic class Order { @Id private Long id; private String status; }\n`,
  };
}

function fastapiPricing(): Record<string, string> {
  return {
    "pyproject.toml": `[project]\nname = "fastapi-pricing"\ndependencies = ["fastapi>=0.100", "pydantic>=2.0", "sqlalchemy>=2.0", "psycopg2", "redis", "pytest"]\n`,
    "app/main.py": 'from fastapi import FastAPI\napp = FastAPI()\n\n@app.get("/api/v1/prices/{item_id}")\ndef get_price(item_id: str):\n    return {"item": item_id}\n\n@app.post("/api/v1/prices")\ndef set_price(payload: dict):\n    return payload\n',
    "app/models.py": 'from sqlalchemy.orm import declarative_base\nfrom sqlalchemy import Column, Integer, String\nBase = declarative_base()\nclass Price(Base):\n    __tablename__ = "prices"\n    id = Column(Integer, primary_key=True)\n',
  };
}

function nodeExpressApi(): Record<string, string> {
  return {
    "package.json": JSON.stringify({
      name: "node-express-api",
      scripts: { build: "tsc", test: "jest", start: "node dist/main.js" },
      dependencies: { express: "^4.18.0", mongoose: "^7.0.0", zod: "^3.21.0", jsonwebtoken: "^9.0.0", winston: "^3.8.0" },
      devDependencies: { jest: "^29.0.0" },
    }),
    "Dockerfile": "FROM node:20-alpine\nEXPOSE 3000\nCMD [\"node\", \"dist/main.js\"]\n",
    "docker-compose.yml": "services:\n  api:\n    image: node:20\n    ports: [\"3000:3000\"]\n  mongo:\n    image: mongo:7\n",
    ".github/workflows/ci.yml": "on:\n  push:\njobs:\n  build:\n    steps:\n      - run: npm ci\n      - run: npm test\n      - run: npm run build\n",
    "src/main.ts": 'import express from "express";\nconst app = express();\napp.get("/api/v1/orders", (_req, res) => res.json([]));\napp.post("/api/v1/orders", (_req, res) => res.json({}));\napp.get("/api/v1/customers/:id", (_req, res) => res.json({}));\napp.listen(3000);\n',
    "src/routes/legacy.ts": 'app.get("/v1/legacy", (req, res) => {\n  const q = "SELECT * FROM orders WHERE id = " + req.params.id;\n  db.query(q);\n  res.send("ok");\n});\n',
  };
}

function sharedContracts(): Record<string, string> {
  return {
    "openapi.yaml": "openapi: 3.0.0\npaths:\n  /api/v1/orders:\n    get:\n      operationId: listOrders\n    post:\n      operationId: createOrder\n",
    "proto/orders.proto": 'syntax = "proto3";\nservice Orders {\n  rpc GetOrder (OrderRequest) returns (OrderReply);\n}\n',
  };
}

function npmMonorepo(): Record<string, string> {
  return {
    "package.json": JSON.stringify({
      name: "npm-monorepo",
      workspaces: ["packages/*"],
      scripts: { build: "turbo run build", test: "turbo run test" },
      devDependencies: { turbo: "^1.10.0" },
    }),
    "turbo.json": '{"tasks": {}}',
    "packages/web/package.json": JSON.stringify({ name: "@mono/web", dependencies: { react: "^18.0.0" } }),
    "packages/api/package.json": JSON.stringify({ name: "@mono/api", dependencies: { express: "^4.18.0" } }),
    "packages/web/src/index.ts": "export const web = true;\n",
    "packages/api/src/index.ts": "export const api = true;\n",
  };
}

function hostileSecrets(): Record<string, string> {
  return {
    ".env": "API_KEY=sk-1234567890abcdef1234\nPASSWORD=hunter2secret\n",
    "config/settings.py": 'API_KEY = "AKIAIOSFODNN7EXAMPLE"\nTOKEN = "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U"\nDB_URL = "postgres://admin:secretpw@db.example.com:5432/app"\n',
    "src/app.ts": 'const apiKey = process.env.API_KEY;\nconst cfg = { password: "super-secret-123" };\neval("1+1");\n',
  };
}

function reactFastapiSameRepo(): Record<string, string> {
  return {
    "package.json": JSON.stringify({
      name: "coherence-fullstack",
      scripts: { dev: "vite", build: "vite build", test: "vitest run" },
      dependencies: { react: "^19.0.0", "react-router-dom": "^6.22.0", axios: "^1.6.0", "@supabase/supabase-js": "^2.40.0" },
      devDependencies: { vite: "^5.0.0", vitest: "^1.4.0" },
    }),
    "vite.config.ts": 'import { defineConfig } from "vite";\nexport default defineConfig({ server: { proxy: { "/api": "http://localhost:8000" } } });\n',
    ".env.example": "VITE_API_URL=/api/v1\nSUPABASE_URL=https://demo.supabase.co\n",
    "src/components/shell/Breadcrumbs.tsx": 'export function Breadcrumbs() { const crumbs = [{ path: "/executions", label: "Executions" }, { path: "/pipelines", label: "Pipelines" }]; return crumbs.map(c => c.label).join("/"); }\n',
    "src/App.tsx": 'import { Routes, Route } from "react-router-dom";\nexport function App() { return <Routes><Route path="/executions" element={<div/>} /><Route path="/pipelines" element={<div/>} /></Routes>; }\n',
    "src/lib/executionApi.ts": 'import axios from "axios";\nexport const listExecutions = () => axios.get("/executions");\nexport const createExecution = (d: unknown) => axios.post("/executions", d);\nexport const listPipelines = () => axios.get("/pipelines");\nexport const stripeCharge = () => fetch("https://api.stripe.com/v1/charges", { method: "POST" });\n',
    "pyproject.toml": '[project]\nname = "coherence-backend"\ndependencies = ["fastapi>=0.110", "sqlalchemy>=2.0", "pydantic>=2.0", "pytest"]\n',
    "backend/main.py": 'from fastapi import FastAPI\nfrom .routers import executions, pipelines\napp = FastAPI()\napp.include_router(executions.router, prefix="/api/v1")\napp.include_router(pipelines.router, prefix="/api/v1")\n',
    "backend/routers/executions.py": 'from fastapi import APIRouter\nrouter = APIRouter(prefix="/executions")\n@router.get("")\ndef list_executions(): return []\n@router.post("")\ndef create_execution(): return {}\n',
    "backend/routers/pipelines.py": 'from fastapi import APIRouter\nrouter = APIRouter()\n@router.get("/pipelines")\ndef list_pipelines(): return []\n',
  };
}

export interface FixtureSet {
  [name: string]: MemoryFsAdapter;
}

export function loadFixtures(): FixtureSet {
  return {
    "react-vite-frontend": new MemoryFsAdapter(reactVite()),
    "spring-boot-orders": new MemoryFsAdapter(springBootOrders()),
    "fastapi-pricing": new MemoryFsAdapter(fastapiPricing()),
    "node-express-api": new MemoryFsAdapter(nodeExpressApi()),
    "shared-contracts": new MemoryFsAdapter(sharedContracts()),
    "npm-monorepo": new MemoryFsAdapter(npmMonorepo()),
    "hostile-secrets": new MemoryFsAdapter(hostileSecrets()),
    "react-fastapi-same-repo": new MemoryFsAdapter(reactFastapiSameRepo()),
  };
}

export { reactVite, springBootOrders, fastapiPricing, nodeExpressApi, sharedContracts, npmMonorepo, hostileSecrets, reactFastapiSameRepo };
