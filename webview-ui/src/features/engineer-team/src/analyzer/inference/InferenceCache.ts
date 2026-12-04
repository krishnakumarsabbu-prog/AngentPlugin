// Content-hash keyed inference cache (spec 3.1 / 17.4).
// Ensures unchanged inputs are never re-sent to the LLM.

import { createHash } from "../core/Hash";

export class InferenceCache {
  private entries = new Map<string, string>();

  keyFor(promptVersion: string, inputPayload: string): string {
    return `${promptVersion}:${createHash(inputPayload)}`;
  }

  get(key: string): string | undefined {
    return this.entries.get(key);
  }

  set(key: string, value: string): void {
    this.entries.set(key, value);
  }

  has(key: string): boolean {
    return this.entries.has(key);
  }

  clear(): void {
    this.entries.clear();
  }

  get size(): number {
    return this.entries.size;
  }
}
