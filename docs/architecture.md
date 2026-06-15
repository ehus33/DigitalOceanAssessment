# Architecture Flow

```mermaid
flowchart LR
  Client[Client] -->|POST /batches| API[HTTP API]
  API -->|202 Accepted + job id| Client
  API --> Store[(In-memory job store)]
  API --> Queue[Prompt list]
  Queue --> Pool[Bounded worker pool]
  Pool --> WorkerA[Worker]
  Pool --> WorkerB[Worker]
  Pool --> WorkerN[Worker]
  WorkerA --> Retry[Retry loop with exponential backoff]
  WorkerB --> Retry
  WorkerN --> Retry
  Retry --> Mock[Mock rate-limited inference endpoint]
  Mock -->|200 result| Aggregate[Result aggregation]
  Mock -->|429| Retry
  Aggregate --> Store
  Aggregate --> Output[Local JSON output in data/]
  Client -->|GET /batches/:id| API
  Client -->|GET /batches/:id/results| API
```

The worker pool uses a fixed number of async workers. Each worker claims the next prompt from the batch and processes it through the retry loop. HTTP 429 responses sleep with exponential backoff before retrying, up to the configured retry limit.
