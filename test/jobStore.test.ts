import test from "node:test";
import assert from "node:assert/strict";
import fs from "fs/promises";
import os from "os";
import path from "path";
import { JobStore } from "../src/jobStore";

test("JobStore records successes and writes completed output", async () => {
  const outputDir = await fs.mkdtemp(path.join(os.tmpdir(), "job-store-"));
  const store = new JobStore({ outputDir });
  const job = store.create(["hello"]);

  store.markRunning(job.id);
  store.addSuccess(job.id, { prompt: "hello", output: "ok" });
  await store.markComplete(job.id);

  const summary = store.summary(job);
  const output = JSON.parse(await fs.readFile(job.outputPath || "", "utf8"));

  assert.equal(summary.status, "completed");
  assert.equal(summary.completed, 1);
  assert.equal(output.results.length, 1);
  assert.equal(output.errors.length, 0);
});

test("JobStore records failures and completes with errors", async () => {
  const outputDir = await fs.mkdtemp(path.join(os.tmpdir(), "job-store-"));
  const store = new JobStore({ outputDir });
  const job = store.create(["bad"]);

  store.addFailure(job.id, "bad", "plain failure");
  await store.markComplete(job.id);

  const output = JSON.parse(await fs.readFile(job.outputPath || "", "utf8"));

  assert.equal(job.status, "completed_with_errors");
  assert.equal(job.completed, 1);
  assert.equal(job.failed, 1);
  assert.deepEqual(output.errors, [{ prompt: "bad", message: "plain failure" }]);
});

test("JobStore can mark an entire job as failed", () => {
  const store = new JobStore();
  const job = store.create(["hello"]);

  store.markFailed(job.id, new Error("disk full"));

  assert.equal(job.status, "failed");
  assert.deepEqual(job.errors, [{ message: "disk full" }]);
});

test("JobStore throws for unknown job ids", () => {
  const store = new JobStore();

  assert.throws(() => store.markRunning("missing"), /Job not found: missing/);
});
