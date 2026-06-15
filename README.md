# AI Prompt Batch Service

Backend service that accepts a batch of prompts, processes them in the background with bounded concurrency, retries mock rate-limit failures, and aggregates results.

The browser dashboard is a React app under `ui/` and is compiled into `public/` during `npm run build`.

## Requirements

- Node.js 20 or newer

## Setup

```sh
npm install
npm test
npm start
```

The service listens on port `4000` by default and binds to `0.0.0.0` so it can be reached through container or server port forwarding. Set `PORT` to change the port, `BIND_HOST` to change the bind address, `PUBLIC_HOST` to print a browser-friendly URL, and `WORKER_CONCURRENCY` to change worker pool size. `npm start` runs the compiled JavaScript in `dist/`; run `npm run build` after TypeScript source changes.

For the current workspace host, start with:

```sh
BIND_HOST=0.0.0.0 PORT=4000 PUBLIC_HOST=192.168.97.2 npm start
```

## API

The OpenAPI specification is available in [swagger.yaml](swagger.yaml).

Open the dashboard:

Visit `http://localhost:4000/` or the forwarded workspace URL for port `4000`.

Check the service:

```sh
curl http://localhost:4000/health
```

Submit a batch:

```sh
curl -X POST http://localhost:4000/batches \
  -H 'content-type: application/json' \
  -d '["summarize this", "classify that", "extract entities"]'
```

The API returns `202 Accepted` immediately with a job id while processing continues in the background.

Check progress:

```sh
curl http://localhost:4000/batches/<job-id>
```

Fetch results:

```sh
curl http://localhost:4000/batches/<job-id>/results
```

Completed jobs are also written to `data/<job-id>.json`.

## Concurrency Model

The processor creates a fixed-size worker pool with `Math.min(WORKER_CONCURRENCY, prompts.length)` workers. Workers share a single prompt index and claim one prompt at a time, which prevents unbounded task creation for large batches such as 1,000 prompts.

Each prompt is sent through `inferWithRetry`. When the mock inference client returns HTTP 429, the retry loop sleeps with exponential backoff and retries the prompt instead of dropping it. Non-rate-limit errors or exhausted retries are recorded as per-prompt failures so the batch can still complete.

See [docs/architecture.md](docs/architecture.md) for the architecture flow diagram.

## Testing

```sh
npm test
```

Tests compile the TypeScript backend, build the React UI, and then run Node's built-in test runner through `c8`. The suite enforces at least 95% line coverage for compiled service modules under `dist/src`, excluding only the process entrypoint `dist/src/server.js`.

The tests cover the API request handler, job store aggregation, mock rate-limited inference client, retry/backoff behavior, and batch processing.

Coverage output is written to `coverage/`, including `coverage/index.html` and `coverage/lcov.info`.
