export interface InferenceResult {
  prompt: string;
  output: string;
}

export interface InferenceClient {
  infer(prompt: string): Promise<InferenceResult>;
}

interface MockInferenceClientOptions {
  rateLimitEvery?: number;
  latencyMs?: number;
}

export class RateLimitError extends Error {
  statusCode = 429;

  constructor(message = "Too Many Requests") {
    super(message);
    this.name = "RateLimitError";
  }
}

export class MockInferenceClient implements InferenceClient {
  private readonly rateLimitEvery: number;
  private readonly latencyMs: number;
  private calls = 0;

  constructor({ rateLimitEvery = 7, latencyMs = 25 }: MockInferenceClientOptions = {}) {
    this.rateLimitEvery = rateLimitEvery;
    this.latencyMs = latencyMs;
  }

  async infer(prompt: string): Promise<InferenceResult> {
    this.calls += 1;

    await sleep(this.latencyMs);

    if (this.rateLimitEvery > 0 && this.calls % this.rateLimitEvery === 0) {
      throw new RateLimitError();
    }

    return {
      prompt,
      output: `mock inference for: ${prompt}`
    };
  }
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
