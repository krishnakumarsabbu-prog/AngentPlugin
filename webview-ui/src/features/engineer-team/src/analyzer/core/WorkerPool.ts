// Bounded concurrency with cooperative yielding and AbortSignal support.
export class WorkerPool {
  private concurrency: number;
  private signal: AbortSignal;

  constructor(concurrency: number, signal: AbortSignal = new AbortController().signal) {
    this.concurrency = Math.max(1, concurrency);
    this.signal = signal;
  }

  get cancelled(): boolean {
    return this.signal.aborted;
  }

  async run<T>(tasks: (() => Promise<T>)[]): Promise<T[]> {
    const results: T[] = new Array(tasks.length);
    let next = 0;
    const workers = Array.from({ length: Math.min(this.concurrency, tasks.length) }, async () => {
      while (true) {
        if (this.signal.aborted) return;
        const idx = next++;
        if (idx >= tasks.length) return;
        results[idx] = await tasks[idx]();
        await yieldToMacrotask();
      }
    });
    await Promise.all(workers);
    return results;
  }
}

export async function yieldToMacrotask(): Promise<void> {
  await new Promise<void>((resolve) => {
    if (typeof setTimeout === "function") setTimeout(resolve, 0);
    else resolve();
  });
}
