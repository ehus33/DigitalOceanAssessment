import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

interface JobSummary {
  id: string;
  status: string;
  total: number;
  completed: number;
  failed: number;
  outputPath: string | null;
}

interface InferenceResult {
  prompt: string;
  output: string;
}

interface JobResults extends JobSummary {
  results: InferenceResult[];
  errors: Array<{ prompt?: string; message: string }>;
}

const samplePrompts = [
  "Summarize the launch notes for the product team",
  "Classify this customer message by urgency",
  "Extract named entities from this support ticket",
  "Generate a short title for this incident report",
  "Identify the likely sentiment of this review"
];

function App() {
  const [input, setInput] = useState("");
  const [health, setHealth] = useState("Checking");
  const [job, setJob] = useState<JobSummary | null>(null);
  const [results, setResults] = useState<JobResults | null>(null);
  const [message, setMessage] = useState("Submit a batch to watch progress in real time.");
  const [isError, setIsError] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const prompts = useMemo(() => {
    return input
      .split(/\r?\n/)
      .map((prompt) => prompt.trim())
      .filter(Boolean);
  }, [input]);

  useEffect(() => {
    fetch("/health")
      .then((response) => {
        if (!response.ok) {
          throw new Error("Health check failed");
        }
        setHealth("Online");
      })
      .catch(() => setHealth("Offline"));
  }, []);

  useEffect(() => {
    if (!job || isFinished(job.status)) {
      return;
    }

    const timer = window.setInterval(async () => {
      try {
        const nextJob = await getJson<JobSummary>(`/batches/${job.id}`);
        setJob(nextJob);

        if (isFinished(nextJob.status)) {
          window.clearInterval(timer);
          const nextResults = await getJson<JobResults>(`/batches/${job.id}/results`);
          setResults(nextResults);
          setMessage(`Batch ${nextResults.status}.`);
          setIsError(nextResults.errors.length > 0);
        }
      } catch (error) {
        window.clearInterval(timer);
        setMessage(error instanceof Error ? error.message : String(error));
        setIsError(true);
      }
    }, 500);

    return () => window.clearInterval(timer);
  }, [job]);

  async function submitBatch() {
    if (prompts.length === 0) {
      setMessage("Add at least one prompt.");
      setIsError(true);
      return;
    }

    setSubmitting(true);
    setResults(null);
    setMessage("Submitting batch...");
    setIsError(false);

    try {
      const created = await postJson<JobSummary>("/batches", prompts);
      setJob(created);
      setMessage("Batch accepted. Processing started.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
      setIsError(true);
    } finally {
      setSubmitting(false);
    }
  }

  function loadSample() {
    setInput(samplePrompts.join("\n"));
    setMessage("Sample prompts loaded.");
    setIsError(false);
  }

  function clearPrompts() {
    setInput("");
    setJob(null);
    setResults(null);
    setMessage("Prompt input cleared.");
    setIsError(false);
  }

  const completed = job?.completed ?? 0;
  const total = job?.total ?? 0;
  const percent = total === 0 ? 0 : Math.round((completed / total) * 100);

  return (
    <main className="shell">
      <section className="workspace" aria-labelledby="app-title">
        <div className="topbar">
          <div>
            <p className="eyebrow">Batch processor</p>
            <h1 id="app-title">AI Prompt Batch Service</h1>
          </div>
          <div className={`health ${health === "Online" ? "ok" : ""}`}>{health}</div>
        </div>

        <div className="layout">
          <section className="panel input-panel" aria-labelledby="prompt-title">
            <div className="panel-heading">
              <h2 id="prompt-title">Prompts</h2>
              <span>{prompts.length} {prompts.length === 1 ? "prompt" : "prompts"}</span>
            </div>
            <textarea
              spellCheck={false}
              placeholder="One prompt per line"
              value={input}
              onChange={(event) => setInput(event.target.value)}
            />
            <div className="actions">
              <button type="button" onClick={submitBatch} disabled={submitting}>Submit batch</button>
              <button type="button" className="secondary" onClick={loadSample}>Sample</button>
              <button type="button" className="secondary" onClick={clearPrompts}>Clear</button>
            </div>
          </section>

          <section className="panel status-panel" aria-labelledby="status-title">
            <div className="panel-heading">
              <h2 id="status-title">Job Status</h2>
              <span>{job ? job.id.slice(0, 8) : "No job"}</span>
            </div>
            <div className="progress-frame" aria-label="Batch progress">
              <div className="progress-bar" style={{ width: `${percent}%` }} />
            </div>
            <dl className="metrics">
              <Metric label="Status" value={job?.status ?? "Idle"} />
              <Metric label="Completed" value={`${completed} / ${total}`} />
              <Metric label="Failed" value={String(job?.failed ?? 0)} />
              <Metric label="Output" value={job?.outputPath || "Pending"} />
            </dl>
          </section>
        </div>

        <section className="panel results-panel" aria-labelledby="results-title">
          <div className="panel-heading">
            <h2 id="results-title">Results</h2>
            <span>{results?.results.length ?? 0} results</span>
          </div>
          <div className={`message ${isError ? "error" : ""}`}>{message}</div>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Prompt</th>
                  <th>Output</th>
                </tr>
              </thead>
              <tbody>
                {(results?.results ?? []).map((result) => (
                  <tr key={`${result.prompt}-${result.output}`}>
                    <td>{result.prompt}</td>
                    <td>{result.output}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </section>
    </main>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}

async function getJson<T>(url: string): Promise<T> {
  const response = await fetch(url);
  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload.error || "Request failed");
  }

  return payload;
}

async function postJson<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body)
  });
  const payload = await response.json();

  if (!response.ok) {
    throw new Error(payload.error || "Request failed");
  }

  return payload;
}

function isFinished(status: string): boolean {
  return status === "completed" || status === "completed_with_errors" || status === "failed";
}

const root = createRoot(document.getElementById("root") as HTMLElement);
root.render(<App />);
