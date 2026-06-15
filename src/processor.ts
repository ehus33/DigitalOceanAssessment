import type { InferenceClient } from "./mockInferenceClient";
import type { JobStore } from "./jobStore";
import { inferWithRetry, type RetryOptions } from "./retry";

interface ProcessBatchInput {
  jobId: string;
  prompts: string[];
  store: JobStore;
  client: InferenceClient;
  concurrency?: number;
  retryOptions?: RetryOptions;
}

export async function processBatch({
  jobId,
  prompts,
  store,
  client,
  concurrency = 5,
  retryOptions = {}
}: ProcessBatchInput): Promise<void> {
  store.markRunning(jobId);

  let nextIndex = 0;
  const workerCount = Math.min(concurrency, prompts.length);

  async function worker(): Promise<void> {
    while (nextIndex < prompts.length) {
      const prompt = prompts[nextIndex];
      nextIndex += 1;

      try {
        const result = await inferWithRetry(prompt, client, retryOptions);
        store.addSuccess(jobId, result);
      } catch (error) {
        store.addFailure(jobId, prompt, error);
      }
    }
  }

  try {
    await Promise.all(Array.from({ length: workerCount }, worker));
    await store.markComplete(jobId);
  } catch (error) {
    store.markFailed(jobId, error);
  }
}
