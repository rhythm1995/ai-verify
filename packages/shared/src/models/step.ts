/** One request-level step within a BE run. */
export interface Step {
  stepIndex: number;
  request: HttpRequestSnapshot;
  response: HttpResponseSnapshot | null;
  status: "passed" | "failed" | "blocked";
  durationMs: number;
  error?: string;
}

export interface HttpRequestSnapshot {
  method: string;
  url: string;
  headers?: Record<string, string>;
  body?: unknown;
}

export interface HttpResponseSnapshot {
  status: number;
  headers?: Record<string, string>;
  body?: unknown;
}
