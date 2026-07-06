/** LLM diagnosis confidence, surfaced to the agent. See SPEC §6.2 ⑤ / §6.3. */
export type Confidence = "high" | "medium" | "low";

/** Classified failure kind — drives the recovery path. See SPEC §6.3 / §10. */
export type FailureKind =
  | "assertion"
  | "timeout"
  | "blocked"
  | "exception"
  | "product-bug"
  | "plan-quality"
  | "ui-drift";

/**
 * Self-consistent, run-scoped failure diagnostic. Every artifact shares one
 * snapshotId; the platform refuses to stitch data across runs. See SPEC §6.3.
 */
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
  failureKind: FailureKind;
  confidence: Confidence;
  traceUrl?: string;
}
