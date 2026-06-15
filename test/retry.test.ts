import test from "node:test";
import assert from "node:assert/strict";
import { inferWithRetry, isRateLimitError } from "../src/retry";
import { RateLimitError, type InferenceClient } from "../src/mockInferenceClient";

test("inferWithRetry backs off on 429 and returns a later success", async () => {
  const delays: number[] = [];
  let calls = 0;
  const client: InferenceClient = {
    async infer(prompt: string) {
      calls += 1;
      if (calls === 1) {
        const error = new Error("rate limited") as Error & { statusCode: number };
        error.statusCode = 429;
        throw error;
      }
      return { prompt, output: "ok" };
    }
  };

  const result = await inferWithRetry("hello", client, {
    maxRetries: 2,
    baseDelayMs: 50,
    sleepFn: async (ms: number) => {
      delays.push(ms);
    }
  });

  assert.deepEqual(result, { prompt: "hello", output: "ok" });
  assert.equal(calls, 2);
  assert.deepEqual(delays, [50]);
});

test("inferWithRetry stops after max retries", async () => {
  const delays: number[] = [];
  const client: InferenceClient = {
    async infer() {
      const error = new Error("still limited") as Error & { statusCode: number };
      error.statusCode = 429;
      throw error;
    }
  };

  await assert.rejects(
    () => inferWithRetry("hello", client, {
      maxRetries: 2,
      baseDelayMs: 10,
      sleepFn: async (ms: number) => {
        delays.push(ms);
      }
    }),
    /still limited/
  );

  assert.deepEqual(delays, [10, 20]);
});

test("inferWithRetry does not retry non-rate-limit errors", async () => {
  const delays: number[] = [];
  const client: InferenceClient = {
    async infer() {
      throw new Error("bad input");
    }
  };

  await assert.rejects(
    () => inferWithRetry("hello", client, {
      sleepFn: async (ms: number) => {
        delays.push(ms);
      }
    }),
    /bad input/
  );

  assert.deepEqual(delays, []);
});

test("isRateLimitError recognizes supported 429 error shapes", () => {
  assert.equal(isRateLimitError(new RateLimitError()), true);
  assert.equal(isRateLimitError({ statusCode: 429 }), true);
  assert.equal(isRateLimitError(null), false);
  assert.equal(isRateLimitError("429"), false);
});
