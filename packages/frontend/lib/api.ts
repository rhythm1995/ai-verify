/**
 * Frontend API client. The frontend owns its own copies of the domain types
 * (mirroring packages/shared/src/models) instead of importing the workspace
 * package, so this build stays standalone.
 */

export const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

/** HTTP-layer error with a status code; message is safe to show users. */
export class ApiError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

function extractMessage(body: unknown): string | undefined {
  if (body && typeof body === "object") {
    const b = body as Record<string, unknown>;
    const m = b.message ?? b.error;
    if (typeof m === "string") return m;
  }
  return undefined;
}

async function parseBody(res: Response): Promise<unknown> {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API}${path}`, {
      ...init,
      headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) },
    });
  } catch {
    // Network failure (backend down, CORS, DNS). Surface a actionable message
    // instead of the raw browser error which leaks nothing useful.
    throw new ApiError(0, `Cannot reach API at ${API}. Is the backend running?`);
  }

  const body = await parseBody(res);
  if (!res.ok) {
    throw new ApiError(res.status, extractMessage(body) ?? `${res.status} ${res.statusText}`);
  }
  return body as T;
}

/** GET helper. */
export const apiGet = <T>(path: string) => apiFetch<T>(path);

/** POST helper; body is JSON-encoded. */
export const apiPost = <T>(path: string, body?: unknown) =>
  apiFetch<T>(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });

// Domain types ---------------------------------------------------------------

export interface Project {
  projectId: string;
  teamId: string;
  name: string;
  baseUrl: string;
  authConfig?: unknown;
  discoveryConfig?: { openapiUrl?: string; codeRepo?: string; probeEnabled: boolean };
  createdAt: string;
}

export type TestCategory = "functional" | "auth" | "error" | "boundary" | "security";

export interface Test {
  testId: string;
  projectId: string;
  name: string;
  code: string;
  codeVersion: string;
  endpoint?: string;
  category: TestCategory;
  produces: string[];
  needs: string[];
  setup: "setup" | "test" | "teardown";
  createdAt: string;
  updatedAt: string;
}

export type RunStatus = "queued" | "running" | "passed" | "failed" | "blocked" | "cancelled";
export type RunSource = "cli" | "api" | "ci" | "manual";

export interface Run {
  runId: string;
  testId: string;
  projectId: string;
  status: RunStatus;
  source: RunSource | string;
  codeVersion: string;
  snapshotId: string;
  idempotencyKey?: string;
  error?: string;
  failureKind?: string;
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
}

export type FailureKind =
  | "assertion"
  | "timeout"
  | "blocked"
  | "exception"
  | "product-bug"
  | "plan-quality";
export type Confidence = "high" | "medium" | "low";

export interface FailureBundle {
  snapshotId: string;
  runId: string;
  testId: string;
  verdict: "failed";
  failedStep?: {
    stepIndex: number;
    request?: unknown;
    response?: unknown;
    assertion?: string;
    actual?: unknown;
  };
  neighborSteps?: unknown[];
  testSource: string;
  rootCause: string;
  recommendedFix: string;
  failureKind: FailureKind | string;
  confidence: Confidence | string;
  traceUrl?: string;
}

/** Codegen result shape is loosely defined server-side; render defensively. */
export type GenerateResult = Record<string, unknown>;
