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
}

export interface TestExecutor {
  run(spec: RunSpec): Promise<RunResult> | RunResult;
}
