/**
 * SPEC §6.2 ② — smoke (dry-run) execution.
 *
 * Smoke = run the test once via the executor and judge only **collection-level**
 * failures (import / syntax / JSON-ism survivors, missing module). A test that
 * runs but fails an *assertion* still passes smoke — smoke doesn't judge business
 * correctness, only "can it even load and execute".
 *
 * When no executor is provided (unit tests, or environments without docker),
 * smoke is skipped (ok=true) so the rest of the pipeline can run.
 */

export interface SmokeResult {
  ok: boolean;
  error?: string;
}

/** Minimal executor surface guard needs — structurally compatible with TestExecutor. */
export interface SmokeExec {
  run(spec: {
    code: string;
    targetUrl: string;
    authInjection?: unknown;
    image?: string;
    shmSize?: string;
    timeoutMs: number;
    onLog?: (chunk: string) => void;
  }): Promise<{ status: "passed" | "failed" | "blocked"; rawOutput: string; error?: string }> | { status: "passed" | "failed" | "blocked"; rawOutput: string; error?: string };
}

export interface SmokeContext {
  exec: SmokeExec;
  targetUrl: string;
  authInjection?: unknown;
  image?: string;
  shmSize?: string;
  /** Smoke should be fast; default 20s. */
  timeoutMs?: number;
  onLog?: (chunk: string) => void;
}

/** Tracebacks that mean "the test couldn't even load/run" → smoke fail. */
const COLLECT_ERR_RE = /\b(ImportError|ModuleNotFoundError|SyntaxError|IndentationError|NameError|AttributeError)\b/;

export async function smokeRun(code: string, ctx?: SmokeContext): Promise<SmokeResult> {
  if (!ctx?.exec) return { ok: true };
  let res: { status: string; rawOutput: string; error?: string };
  try {
    res = await ctx.exec.run({
      code,
      targetUrl: ctx.targetUrl,
      authInjection: ctx.authInjection,
      image: ctx.image,
      shmSize: ctx.shmSize,
      timeoutMs: ctx.timeoutMs ?? 20_000,
      onLog: ctx.onLog,
    });
  } catch (e) {
    return { ok: false, error: `smoke: executor threw: ${e instanceof Error ? e.message : String(e)}` };
  }
  if (res.status === "blocked") {
    return { ok: false, error: `smoke: blocked (${res.error ?? "timeout/spawn"})` };
  }
  // Collection / load error in the traceback → smoke fail (test can't run at all).
  if (COLLECT_ERR_RE.test(res.rawOutput)) {
    const m = res.rawOutput.match(COLLECT_ERR_RE);
    return { ok: false, error: `smoke: collection-level error ${m?.[0] ?? ""}` };
  }
  return { ok: true };
}
