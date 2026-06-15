import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { JobStore } from "../src/jobStore";
import type { InferenceClient } from "../src/mockInferenceClient";
import { processBatch } from "../src/processor";

test("processBatch completes prompts after retrying 429 responses", async () => {
  const outputDir = await fs.mkdtemp(path.join(os.tmpdir(), "batch-service-"));
  const store = new JobStore({ outputDir });
  const prompts = ["one", "two", "three"];
  const job = store.create(prompts);
  const callsByPrompt = new Map<string, number>();
  const delays: number[] = [];

  const client: InferenceClient = {
    async infer(prompt: string) {
      const calls = (callsByPrompt.get(prompt) || 0) + 1;
      callsByPrompt.set(prompt, calls);

      if (prompt === "two" && calls === 1) {
        const error = new Error("rate limited") as Error & { statusCode: number };
        error.statusCode = 429;
        throw error;
      }

      return { prompt, output: `ok ${prompt}` };
    }
  };

  await processBatch({
    jobId: job.id,
    prompts,
    store,
    client,
    concurrency: 2,
    retryOptions: {
      maxRetries: 2,
      baseDelayMs: 5,
      sleepFn: async (ms: number) => {
        delays.push(ms);
      }
    }
  });

  assert.equal(job.status, "completed");
  assert.equal(job.completed, 3);
  assert.equal(job.failed, 0);
  assert.equal(job.results.length, 3);
  assert.deepEqual(delays, [5]);
});

test("processBatch records per-prompt failures without failing the batch", async () => {
  const outputDir = await fs.mkdtemp(path.join(os.tmpdir(), "batch-service-"));
  const store = new JobStore({ outputDir });
  const prompts = ["good", "bad"];
  const job = store.create(prompts);

  const client: InferenceClient = {
    async infer(prompt: string) {
      if (prompt === "bad") {
        throw new Error("model failed");
      }

      return { prompt, output: "ok" };
    }
  };

  await processBatch({
    jobId: job.id,
    prompts,
    store,
    client,
    concurrency: 5
  });

  assert.equal(job.status, "completed_with_errors");
  assert.equal(job.completed, 2);
  assert.equal(job.failed, 1);
  assert.equal(job.results.length, 1);
  assert.deepEqual(job.errors, [{ prompt: "bad", message: "model failed" }]);
});
