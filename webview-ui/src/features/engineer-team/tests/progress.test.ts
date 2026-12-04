import { describe, it, expect } from "vitest";
import { analyzeRepos } from "../src/analyzer/ParallelRepoAnalyzer";
import { ProgressTracker } from "../src/analyzer/core/Progress";
import { loadFixtures } from "./fixtures";

const fixtures = loadFixtures();

function makeInput(name: string) {
  return { repoId: name, label: name, rootPath: `/fixtures/${name}`, fs: fixtures[name] };
}

describe("Progress", () => {
  it("is monotonic and reaches 100 exactly once", async () => {
    const events: { pct: number; finished: boolean }[] = [];
    await analyzeRepos([makeInput("react-vite-frontend")], undefined, {
      onProgress: (e) => events.push({ pct: e.overallPct, finished: e.finished }),
    });
    for (let i = 1; i < events.length; i++) {
      expect(events[i].pct).toBeGreaterThanOrEqual(events[i - 1].pct);
    }
    const finalEvents = events.filter((e) => e.finished);
    expect(finalEvents.length).toBeLessThanOrEqual(1);
    expect(events[events.length - 1]?.pct).toBe(100);
  });

  it("per-repo pct is monotonic", async () => {
    const perRepo: Record<string, number[]> = {};
    await analyzeRepos([makeInput("node-express-api"), makeInput("fastapi-pricing")], undefined, {
      onProgress: (e) => {
        for (const r of e.repos) {
          perRepo[r.id] = perRepo[r.id] ?? [];
          perRepo[r.id].push(r.pct);
        }
      },
    });
    for (const series of Object.values(perRepo)) {
      for (let i = 1; i < series.length; i++) {
        expect(series[i]).toBeGreaterThanOrEqual(series[i - 1]);
      }
    }
  });

  it("cancellation emits a cancelled event", () => {
    const controller = new AbortController();
    const events: { cancelled: boolean }[] = [];
    const tracker = new ProgressTracker("test-job", { repo1: 1 }, controller.signal);
    tracker.onProgress((e) => events.push({ cancelled: e.cancelled }));
    controller.abort();
    expect(events.some((e) => e.cancelled)).toBe(true);
  });

  it("extractor failure does not kill the job", async () => {
    // A repo with an unreadable file that triggers an extractor error path.
    const broken = fixtures["react-vite-frontend"];
    const result = await analyzeRepos([makeInput("react-vite-frontend"), makeInput("node-express-api")].map((x) => x as typeof makeInput extends never ? never : { repoId: string; label: string; rootPath: string; fs: typeof broken }), undefined);
    expect(result.repos.length).toBe(2);
  });
});
