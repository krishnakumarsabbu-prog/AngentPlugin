// Inference provider interface. Real LLM calls are opt-in and implemented in the
// host — the analyzer itself never makes network or LLM calls.

export interface InferenceProvider {
  readonly id: string;
  /** Given a prompt, return a completion or null. Implementations must be deterministic or absent. */
  complete(prompt: string): Promise<string | null>;
}

export class NoneProvider implements InferenceProvider {
  readonly id = "none";

  async complete(): Promise<string | null> {
    return null;
  }
}

export class ExistingCopilotLlmAdapter implements InferenceProvider {
  readonly id = "copilot-stub";

  async complete(): Promise<string | null> {
    throw new Error("not wired: implement in host");
  }
}
