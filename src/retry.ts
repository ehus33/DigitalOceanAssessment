import { type InferenceClient, type InferenceResult, RateLimitError, sleep } from "./mockInferenceClient";

export interface RetryOptions {
  maxRetries?: number;
  baseDelayMs?: number;
  sleepFn?: (ms: number) => Promise<void>;
}

interface ErrorWithStatus {
  statusCode?: number;
}

export async function inferWithRetry(
  prompt: string,
  client: InferenceClient,
  options: RetryOptions = {}
): Promise<InferenceResult> {
  const {
    maxRetries = 3,
    baseDelayMs = 250,
    sleepFn = sleep
  } = options;

  let attempt = 0;

  while (true) {
    try {
      return await client.infer(prompt);
    } catch (error) {
      if (!isRateLimitError(error) || attempt >= maxRetries) {
        throw error;
      }

      const delayMs = baseDelayMs * 2 ** attempt;
      attempt += 1;
      await sleepFn(delayMs);
    }
  }
}

export function isRateLimitError(error: unknown): boolean {
  return error instanceof RateLimitError || getStatusCode(error) === 429;
}

function getStatusCode(error: unknown): number | undefined {
  if (typeof error !== "object" || error === null) {
    return undefined;
  }

  return (error as ErrorWithStatus).statusCode;
}
