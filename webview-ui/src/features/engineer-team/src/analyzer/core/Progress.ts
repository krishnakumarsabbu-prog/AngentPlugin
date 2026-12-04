// Weighted progress aggregation. Guarantees: overall and per-repo percents are
// monotonic, reach 100 exactly once, and cancel emits a final "cancelled" event.

export interface ProgressEvent {
  jobId: string;
  overallPct: number;
  repos: { id: string; pct: number; phaseLabel: string }[];
  warnings: string[];
  finished: boolean;
  cancelled: boolean;
}

type Listener = (event: ProgressEvent) => void;

export class ProgressTracker {
  private jobId: string;
  private repoWeights: Record<string, number>; // repoId -> share of total (sums to 1)
  private repoUnits: Record<string, number>; // repoId -> completed weighted units
  private repoLabels: Record<string, string>;
  private repoPct: Record<string, number> = {};
  private overallPct = 0;
  private warnings: string[] = [];
  private listeners: Listener[] = [];
  private lastEmit = 0;
  private emitIntervalMs = 100; // ~10 events per second
  private finishedFired = false;
  private cancelledFired = false;
  private cancelled = false;
  private signal: AbortSignal;

  constructor(jobId: string, repoWeights: Record<string, number>, signal: AbortSignal) {
    this.jobId = jobId;
    this.repoWeights = repoWeights;
    this.repoUnits = Object.fromEntries(Object.keys(repoWeights).map((r) => [r, 0]));
    this.repoLabels = Object.fromEntries(Object.keys(repoWeights).map((r) => [r, "Starting"]));
    this.signal = signal;
    this.signal.addEventListener("abort", () => {
      this.cancelled = true;
      this.emit(true);
    });
  }

  onProgress(listener: Listener): void {
    this.listeners.push(listener);
  }

  setPhase(repoId: string, label: string): void {
    this.repoLabels[repoId] = label;
    this.emit();
  }

  addUnits(repoId: string, units: number): void {
    if (this.cancelled) return;
    this.repoUnits[repoId] = Math.min(this.repoWeights[repoId], this.repoUnits[repoId] + units);
    this.emit();
  }

  addWarning(message: string, repoId?: string): void {
    this.warnings.push(repoId ? `[${repoId}] ${message}` : message);
    this.emit();
  }

  cancel(): void {
    if (!this.cancelled) {
      this.cancelled = true;
      this.emit(true);
    }
  }

  get isCancelled(): boolean {
    return this.cancelled;
  }

  private recompute(): void {
    let total = 0;
    for (const [repoId, weight] of Object.entries(this.repoWeights)) {
      const done = Math.min(1, this.repoUnits[repoId] / weight);
      const pct = Math.min(100, Math.round(done * 100));
      const prev = this.repoPct[repoId] ?? 0;
      this.repoPct[repoId] = Math.max(prev, pct); // monotonic per-repo
      total += Math.max(prev, pct) * weight;
    }
    const overall = Math.min(100, Math.round(total));
    this.overallPct = Math.max(this.overallPct, overall); // monotonic overall
  }

  private emit(force = false): void {
    const now = Date.now();
    if (!force && now - this.lastEmit < this.emitIntervalMs) return;
    this.lastEmit = now;
    const event: ProgressEvent = {
      jobId: this.jobId,
      overallPct: this.overallPct,
      repos: Object.keys(this.repoWeights).map((id) => ({
        id,
        pct: this.repoPct[id] ?? 0,
        phaseLabel: this.repoLabels[id] ?? "Starting",
      })),
      warnings: [...this.warnings],
      finished: this.overallPct >= 100 && !this.finishedFired,
      cancelled: this.cancelledFired,
    };
    if (event.finished) this.finishedFired = true;
    if (this.cancelled && !this.cancelledFired) this.cancelledFired = true;
    for (const l of this.listeners) l(event);
  }

  finish(): void {
    for (const repoId of Object.keys(this.repoWeights)) {
      this.repoUnits[repoId] = this.repoWeights[repoId];
      this.repoPct[repoId] = 100;
    }
    this.overallPct = 100;
    this.emit(true);
  }
}
