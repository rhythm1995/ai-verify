/** Stable exit-code contract (CLI/API shared). See SPEC §5.1. */
export enum ExitCode {
  Success = 0,
  Failed = 1,
  NotFound = 4,
  ValidationError = 5,
  Conflict = 6,
  Timeout = 7,
  NonRetriable = 12,
}

export const EXIT_CODE_MESSAGES: Record<ExitCode, string> = {
  [ExitCode.Success]: "success / passed",
  [ExitCode.Failed]: "failed / blocked",
  [ExitCode.NotFound]: "not found",
  [ExitCode.ValidationError]: "validation error / payload too large",
  [ExitCode.Conflict]: "conflict (etag / idempotency)",
  [ExitCode.Timeout]: "timeout",
  [ExitCode.NonRetriable]: "non-retriable (LLM gateway unreachable / codegen failed)",
};
