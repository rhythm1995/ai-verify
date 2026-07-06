export const TEST_EXECUTOR = Symbol("TEST_EXECUTOR");

export interface AuthInjection {
  headerName: string;
  tokenPrefix: string;
  token: string;
}

export interface RunSpec {
  code: string;
  targetUrl: string;
  authInjection?: AuthInjection;
  timeoutMs: number;
  /** Override runner image (e.g. Playwright for FE). */
  image?: string;
  /** Dev /dev/shm size, e.g. "2g" for Chromium. */
  shmSize?: string;
  /** Producer-captured vars (DAG) injected as CAPTURED_<key> env. */
  capturedEnv?: Record<string, string>;
  /** C16: browser login state JSON (uiAuthConfig) injected as BROWSER_AUTH_JSON for FE. */
  browserAuth?: string;
  /** Live stdout/stderr chunks (observability). */
  onLog?: (chunk: string) => void;
}

export type RunVerdict = "passed" | "failed" | "blocked";

export interface RunStepResult {
  stepIndex: number;
  status: "passed" | "failed";
  durationMs: number;
  error?: string;
}

export interface RunResult {
  status: RunVerdict;
  steps: RunStepResult[];
  rawOutput: string;
  error?: string;
  /** C14: DOM snapshot text captured at the FE failure point. */
  domSnapshot?: string;
  /** C14: temp dir holding FE artifacts (screenshot.png / trace.zip). Caller uploads + cleans. */
  artifactsDir?: string;
}

export interface TestExecutor {
  run(spec: RunSpec): Promise<RunResult> | RunResult;
}
