import http from "http";
import fs from "fs/promises";
import path from "path";
import { URL } from "url";
import { JobStore } from "./jobStore";
import { type InferenceClient, MockInferenceClient } from "./mockInferenceClient";
import { processBatch } from "./processor";

interface CreateAppOptions {
  store?: JobStore;
  client?: InferenceClient;
  concurrency?: number;
  maxBodyBytes?: number;
}

interface HttpError extends Error {
  statusCode?: number;
}

type JsonPayload = Record<string, unknown> | unknown[];

const publicDir = path.join(process.cwd(), "public");
const staticAssets: Record<string, { fileName: string; contentType: string }> = {
  "/assets/app.css": { fileName: "assets/app.css", contentType: "text/css; charset=utf-8" },
  "/assets/app.js": { fileName: "assets/app.js", contentType: "application/javascript; charset=utf-8" }
};

export function createApp(options: CreateAppOptions = {}): { server: http.Server; store: JobStore } {
  const store = options.store || new JobStore();
  const client = options.client || new MockInferenceClient();
  const concurrency = options.concurrency || Number(process.env.WORKER_CONCURRENCY || 5);
  const maxBodyBytes = options.maxBodyBytes || 2_000_000;

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url || "/", "http://localhost");

      if (req.method === "GET" && url.pathname === "/") {
        return sendFile(res, path.join(publicDir, "index.html"), "text/html; charset=utf-8");
      }

      if (req.method === "GET" && staticAssets[url.pathname]) {
        const asset = staticAssets[url.pathname];
        return sendFile(res, path.join(publicDir, asset.fileName), asset.contentType);
      }

      if (req.method === "GET" && url.pathname === "/info") {
        return sendJson(res, 200, {
          service: "ai-prompt-batch-service",
          status: "ok",
          endpoints: ["POST /batches", "GET /batches/:id", "GET /batches/:id/results", "GET /health", "GET /info"]
        });
      }

      if (req.method === "GET" && url.pathname === "/health") {
        return sendJson(res, 200, { status: "ok" });
      }

      if (req.method === "POST" && url.pathname === "/batches") {
        const body = await readJson(req, maxBodyBytes);
        const prompts = Array.isArray(body) ? body : body.prompts;

        if (!Array.isArray(prompts) || prompts.some((prompt) => typeof prompt !== "string")) {
          return sendJson(res, 400, { error: "Request body must be a JSON array of prompt strings or { prompts: [...] }." });
        }

        const job = store.create(prompts);

        setImmediate(() => {
          processBatch({ jobId: job.id, prompts, store, client, concurrency });
        });

        return sendJson(res, 202, store.summary(job));
      }

      const statusMatch = url.pathname.match(/^\/batches\/([^/]+)$/);
      if (req.method === "GET" && statusMatch) {
        const job = store.get(statusMatch[1]);
        if (!job) {
          return sendJson(res, 404, { error: "Job not found." });
        }

        return sendJson(res, 200, store.summary(job));
      }

      const resultMatch = url.pathname.match(/^\/batches\/([^/]+)\/results$/);
      if (req.method === "GET" && resultMatch) {
        const job = store.get(resultMatch[1]);
        if (!job) {
          return sendJson(res, 404, { error: "Job not found." });
        }

        return sendJson(res, 200, {
          id: job.id,
          status: job.status,
          total: job.total,
          completed: job.completed,
          failed: job.failed,
          results: job.results,
          errors: job.errors
        });
      }

      return sendJson(res, 404, { error: "Not found." });
    } catch (error) {
      const httpError = error as HttpError;
      return sendJson(res, httpError.statusCode || 500, {
        error: error instanceof Error ? error.message : String(error)
      });
    }
  });

  return { server, store };
}

function readJson(req: http.IncomingMessage, maxBodyBytes: number): Promise<JsonPayload> {
  return new Promise((resolve, reject) => {
    let body = "";

    req.on("data", (chunk: Buffer) => {
      body += chunk.toString();
      if (body.length > maxBodyBytes) {
        const error = new Error("Request body too large.") as HttpError;
        error.statusCode = 413;
        reject(error);
        req.destroy();
      }
    });

    req.on("end", () => {
      try {
        resolve(JSON.parse(body || "null") as JsonPayload);
      } catch {
        const error = new Error("Invalid JSON.") as HttpError;
        error.statusCode = 400;
        reject(error);
      }
    });

    req.on("error", reject);
  });
}

function sendJson(res: http.ServerResponse, statusCode: number, payload: unknown): void {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    "content-type": "application/json",
    "content-length": Buffer.byteLength(body)
  });
  res.end(body);
}

async function sendFile(res: http.ServerResponse, filePath: string, contentType: string): Promise<void> {
  const body = await fs.readFile(filePath);
  res.writeHead(200, {
    "content-type": contentType,
    "content-length": body.length
  });
  res.end(body);
}
