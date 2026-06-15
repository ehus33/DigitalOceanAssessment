import fs from "node:fs/promises";
import path from "path";
import crypto from "crypto";
import type { InferenceResult } from "./mockInferenceClient";

export type JobStatus = "queued" | "running" | "completed" | "completed_with_errors" | "failed";

export interface JobError {
  prompt?: string;
  message: string;
}

export interface Job {
  id: string;
  status: JobStatus;
  total: number;
  completed: number;
  failed: number;
  results: InferenceResult[];
  errors: JobError[];
  outputPath: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface JobSummary {
  id: string;
  status: JobStatus;
  total: number;
  completed: number;
  failed: number;
  outputPath: string | null;
  createdAt: string;
  updatedAt: string;
}

interface JobStoreOptions {
  outputDir?: string;
}

export class JobStore {
  private readonly outputDir: string;
  private readonly jobs = new Map<string, Job>();

  constructor({ outputDir = path.join(process.cwd(), "data") }: JobStoreOptions = {}) {
    this.outputDir = outputDir;
  }

  create(prompts: string[]): Job {
    const id = crypto.randomUUID();
    const job: Job = {
      id,
      status: "queued",
      total: prompts.length,
      completed: 0,
      failed: 0,
      results: [],
      errors: [],
      outputPath: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    this.jobs.set(id, job);
    return job;
  }

  get(id: string): Job | undefined {
    return this.jobs.get(id);
  }

  markRunning(id: string): void {
    this.update(id, { status: "running" });
  }

  addSuccess(id: string, result: InferenceResult): void {
    const job = this.requireJob(id);
    job.completed += 1;
    job.results.push(result);
    job.updatedAt = new Date().toISOString();
  }

  addFailure(id: string, prompt: string, error: unknown): void {
    const job = this.requireJob(id);
    job.completed += 1;
    job.failed += 1;
    job.errors.push({
      prompt,
      message: error instanceof Error ? error.message : String(error)
    });
    job.updatedAt = new Date().toISOString();
  }

  async markComplete(id: string): Promise<void> {
    const job = this.requireJob(id);
    const status: JobStatus = job.failed > 0 ? "completed_with_errors" : "completed";
    const outputPath = path.join(this.outputDir, `${id}.json`);

    await fs.mkdir(this.outputDir, { recursive: true });
    await fs.writeFile(outputPath, JSON.stringify({
      id: job.id,
      status,
      total: job.total,
      completed: job.completed,
      failed: job.failed,
      results: job.results,
      errors: job.errors
    }, null, 2));

    this.update(id, { status, outputPath });
  }

  markFailed(id: string, error: unknown): void {
    this.update(id, {
      status: "failed",
      errors: [{ message: error instanceof Error ? error.message : String(error) }]
    });
  }

  summary(job: Job): JobSummary {
    return {
      id: job.id,
      status: job.status,
      total: job.total,
      completed: job.completed,
      failed: job.failed,
      outputPath: job.outputPath,
      createdAt: job.createdAt,
      updatedAt: job.updatedAt
    };
  }

  private update(id: string, fields: Partial<Job>): void {
    const job = this.requireJob(id);
    Object.assign(job, fields, { updatedAt: new Date().toISOString() });
  }

  private requireJob(id: string): Job {
    const job = this.get(id);
    if (!job) {
      throw new Error(`Job not found: ${id}`);
    }
    return job;
  }
}
