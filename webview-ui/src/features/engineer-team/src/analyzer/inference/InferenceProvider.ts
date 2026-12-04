// Inference provider interface (spec 3.1, 16.3).
// Real LLM calls go only through ExistingCopilotLlmAdapter (or NoneProvider for deterministic mode).

export interface InferenceCompleteOptions {
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
}

export interface InferenceProvider {
  readonly id: string;
  readonly isDeterministicOnly: boolean;
  /** Given a prompt, return a completion or null. */
  complete(prompt: string, options?: InferenceCompleteOptions): Promise<string | null>;
}

export class NoneProvider implements InferenceProvider {
  readonly id = "none";
  readonly isDeterministicOnly = true;

  async complete(): Promise<string | null> {
    return null;
  }
}

export type CopilotTransport = (
  prompt: string,
  options?: InferenceCompleteOptions,
) => Promise<string | null>;

/**
 * Single adapter wrapping AgentForge's Copilot LLM integration (spec 16.3).
 * Accepts an injected transport (e.g. VS Code `vscode.lm` host bridge) or falls
 * back to `window.postMessage` bridge if registered; otherwise signals unavailable.
 */
export class ExistingCopilotLlmAdapter implements InferenceProvider {
  readonly id = "copilot";
  readonly isDeterministicOnly = false;
  private transport: CopilotTransport | null;

  constructor(transport: CopilotTransport | null = null) {
    this.transport = transport;
  }

  isAvailable(): boolean {
    return this.transport !== null;
  }

  async complete(prompt: string, options?: InferenceCompleteOptions): Promise<string | null> {
    if (!this.transport) {
      throw new Error("Copilot LLM transport is not wired in this environment; switch to deterministic-only mode (NoneProvider) or wire host transport.");
    }
    return this.transport(prompt, options);
  }
}

/**
 * Recorded-response provider for deterministic CI & offline tests (spec 11).
 */
export class RecordedResponseProvider implements InferenceProvider {
  readonly id = "recorded-copilot";
  readonly isDeterministicOnly = false;
  private queue: string[];
  public readonly calls: string[] = [];

  constructor(responses: string[]) {
    this.queue = [...responses];
  }

  async complete(prompt: string): Promise<string | null> {
    this.calls.push(prompt);
    return this.queue.shift() ?? null;
  }
}
