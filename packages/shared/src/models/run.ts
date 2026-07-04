/** Public run-status values. queued/running non-terminal; rest terminal. */
export type RunStatus =
  | "queued"
  | "running"
  | "passed"
  | "failed"
  | "blocked"
  | "cancelled";

export const TERMINAL_RUN_STATUSES: ReadonlySet<RunStatus> = new Set([
  "passed",
  "failed",
  "blocked",
  "cancelled",
]);

export function isTerminalStatus(status: RunStatus): boolean {
  return TERMINAL_RUN_STATUSES.has(status);
}

/** Which surface triggered the run. See SPEC §5.1. */
export type RunSource = "cli" | "api" | "ci" | "manual";

/** One execution of a test, trigger → terminal verdict. */
export interface Run {
  runId: string;
  testId: string;
  projectId: string;
  status: RunStatus;
  source: RunSource;
  /** Resolved at trigger time from the test row. */
  codeVersion: string;
  /** Shared by every artifact in this run's failure bundle. */
  snapshotId: string;
  /** Idempotency key dedup. */
  idempotencyKey?: string;
  error?: string;
  failureKind?: string;
  createdAt: string;
  startedAt?: string;
  finishedAt?: string;
}
