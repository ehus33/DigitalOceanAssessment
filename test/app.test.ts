import test from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "events";
import type http from "http";
import { createApp } from "../src/app";

test("GET / returns the dashboard HTML", async () => {
  const { server } = createApp();

  const response = await request(server, "GET", "/");

  assert.equal(response.statusCode, 200);
  assert.match(response.text, /AI Prompt Batch Service/);
  assert.match(response.text, /assets\/app\.js/);
});

test("GET /info returns service information", async () => {
  const { server } = createApp();

  const response = await request(server, "GET", "/info");

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.service, "ai-prompt-batch-service");
  assert.equal(response.body.status, "ok");
});

test("GET /assets/app.css returns static assets", async () => {
  const { server } = createApp();

  const response = await request(server, "GET", "/assets/app.css");

  assert.equal(response.statusCode, 200);
  assert.match(response.text, /\.panel/);
});

test("GET /health returns ok", async () => {
  const { server } = createApp();

  const response = await request(server, "GET", "/health");

  assert.equal(response.statusCode, 200);
  assert.deepEqual(response.body, { status: "ok" });
});

test("POST /batches accepts prompts and exposes status and results", async () => {
  const { server } = createApp({
    client: {
      async infer(prompt: string) {
        return { prompt, output: `ok ${prompt}` };
      }
    },
    concurrency: 2
  });

  const created = await request(server, "POST", "/batches", ["one", "two"]);
  assert.equal(created.statusCode, 202);
  assert.equal(created.body.total, 2);

  await waitFor(() => request(server, "GET", `/batches/${created.body.id}`), (response) => {
    return response.body.status === "completed";
  });

  const results = await request(server, "GET", `/batches/${created.body.id}/results`);

  assert.equal(results.statusCode, 200);
  assert.equal(results.body.completed, 2);
  assert.equal(results.body.results.length, 2);
});

test("POST /batches accepts an object with prompts", async () => {
  const { server } = createApp({
    client: {
      async infer(prompt: string) {
        return { prompt, output: "ok" };
      }
    }
  });

  const response = await request(server, "POST", "/batches", { prompts: ["one"] });

  assert.equal(response.statusCode, 202);
  assert.equal(response.body.total, 1);
});

test("POST /batches rejects invalid prompt bodies", async () => {
  const { server } = createApp();

  const response = await request(server, "POST", "/batches", { prompts: [123] });

  assert.equal(response.statusCode, 400);
  assert.match(response.body.error, /JSON array of prompt strings/);
});

test("request body parser rejects invalid JSON and oversized bodies", async () => {
  const invalidJson = createApp();
  const invalid = await request(invalidJson.server, "POST", "/batches", undefined, "{");

  const oversizedJson = createApp({ maxBodyBytes: 2 });
  const oversized = await request(oversizedJson.server, "POST", "/batches", ["too large"]);

  assert.equal(invalid.statusCode, 400);
  assert.deepEqual(invalid.body, { error: "Invalid JSON." });
  assert.equal(oversized.statusCode, 413);
  assert.deepEqual(oversized.body, { error: "Request body too large." });
});

test("unknown routes and job ids return 404", async () => {
  const { server } = createApp();

  const missingRoute = await request(server, "GET", "/missing");
  const missingStatus = await request(server, "GET", "/batches/missing");
  const missingResults = await request(server, "GET", "/batches/missing/results");

  assert.equal(missingRoute.statusCode, 404);
  assert.deepEqual(missingRoute.body, { error: "Not found." });
  assert.equal(missingStatus.statusCode, 404);
  assert.deepEqual(missingStatus.body, { error: "Job not found." });
  assert.equal(missingResults.statusCode, 404);
  assert.deepEqual(missingResults.body, { error: "Job not found." });
});

interface TestResponse {
  statusCode: number;
  body: any;
  text: string;
}

function request(
  server: http.Server,
  method: string,
  url: string,
  body?: unknown,
  rawBody?: string
): Promise<TestResponse> {
  return new Promise((resolve) => {
    const req = new EventEmitter() as http.IncomingMessage;
    req.method = method;
    req.url = url;
    req.destroy = () => req;

    const res = new EventEmitter() as http.ServerResponse & {
      statusCodeValue: number;
      responseBody: string;
    };
    res.statusCodeValue = 0;
    res.responseBody = "";
    res.writeHead = (statusCode: number) => {
      res.statusCodeValue = statusCode;
      return res;
    };
    res.end = (chunk?: unknown) => {
      res.responseBody = Buffer.isBuffer(chunk) ? chunk.toString("utf8") : String(chunk || "");
      resolve({
        statusCode: res.statusCodeValue,
        text: res.responseBody,
        body: parseJson(res.responseBody)
      });
      return res;
    };

    server.emit("request", req, res);

    setImmediate(() => {
      const payload = rawBody ?? (body === undefined ? "" : JSON.stringify(body));
      if (payload) {
        req.emit("data", Buffer.from(payload));
      }
      req.emit("end");
    });
  });
}

function parseJson(text: string): any {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

async function waitFor(
  check: () => Promise<TestResponse>,
  predicate: (response: TestResponse) => boolean
): Promise<TestResponse> {
  for (let i = 0; i < 20; i += 1) {
    const response = await check();
    if (predicate(response)) {
      return response;
    }
    await new Promise((resolve) => setTimeout(resolve, 10));
  }

  throw new Error("Timed out waiting for expected response.");
}
