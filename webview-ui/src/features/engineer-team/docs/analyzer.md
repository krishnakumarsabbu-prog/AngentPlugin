# Engineer Team Analyzer

Read-only repository analysis layer. Scans one or more repos, extracts facts
with evidence-backed findings, links repos (including same-repo fullstack wiring
and external services), and feeds deterministic intelligence reports and team
pack generation.

## Warning & Note Severity Model

- `error`: a repository scan failed or could not be accessed; results are incomplete.
- `warning`: an extractor or config parser failed on a specific file.
- `info`: expected limitations or API coverage summaries (for example, grouped unmatched client calls, uncalled server routes, or skipped `.env`/key files). Unmatched client calls are always collapsed into **one single `info` entry** grouped by file and base path.

## API Surface & Route Resolution

- Resolves Vite/webpack/Next.js dev proxy rules, `.env*.example` base URL variables (`VITE_API_URL`, `NEXT_PUBLIC_API_URL`, etc.), and axios/fetch wrapper base URLs.
- Resolves Express `app.use('/prefix', router)`, NestJS `@Controller(...)`, Spring `@RequestMapping`, and FastAPI `APIRouter(prefix=...)` + `app.include_router(..., prefix=...)`.
- Matches client calls across all selected repos **including same-repo fullstack projects**.
- Classifies third-party API URLs and SDKs (Stripe, Supabase, Firebase, Auth0, OpenAI, Anthropic, AWS) as `external` service links rather than unmatched routes.
- Frontend route detection strictly requires router imports or router constructs (`<Route>`, `createBrowserRouter`, `useRoutes`, `RouterModule`, `createRouter`), ignoring UI breadcrumb/navigation helper components.

## CLI on a real repo

From `engineer-team/`:

```
npx tsx scripts/analyze.mjs /path/to/repo --out analysis.json --md report.md
```
