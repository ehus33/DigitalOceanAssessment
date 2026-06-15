import test from "node:test";
import assert from "node:assert/strict";
import { MockInferenceClient, RateLimitError, sleep } from "../src/mockInferenceClient";

test("MockInferenceClient returns a mock inference result", async () => {
  const client = new MockInferenceClient({ rateLimitEvery: 0, latencyMs: 0 });

  const result = await client.infer("hello");

  assert.deepEqual(result, {
    prompt: "hello",
    output: "mock inference for: hello"
  });
});

test("MockInferenceClient periodically throws RateLimitError", async () => {
  const client = new MockInferenceClient({ rateLimitEvery: 2, latencyMs: 0 });

  await client.infer("first");
  await assert.rejects(() => client.infer("second"), RateLimitError);
});

test("RateLimitError exposes status code 429", () => {
  const error = new RateLimitError("slow down");

  assert.equal(error.name, "RateLimitError");
  assert.equal(error.message, "slow down");
  assert.equal(error.statusCode, 429);
});

test("sleep resolves after the given delay", async () => {
  await assert.doesNotReject(() => sleep(0));
});
