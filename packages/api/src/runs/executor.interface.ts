/** SPEC §6.1 — abstract test executor. P1: DockerExecutor; here the contract. */

export const TEST_EXECUTOR = Symbol("TEST_EXECUTOR");

export interface AuthInjection {
  headerName: string;
  tokenPrefix: string;
  token: string;
}

export interface RunSpec {
  /** Python test source. */
  code: string;
  /** Base URL of the service under test. */
  targetUrl: string;
  authInjection?: AuthInjection;
  timeoutMs: number;
}

export type RunVerdict = "passed" | "failed" | "blocked";

export interface RunStepResult {
  stepIndex: number;
  request?: unknown;
  response?: unknown;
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
  run(spec: RunSpec): Promise<RunResult>;
}
