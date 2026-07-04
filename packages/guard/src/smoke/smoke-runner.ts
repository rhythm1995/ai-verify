export interface SmokeResult {
  ok: boolean;
  error?: string;
}

/**
 * SPEC §6.2 ② — smoke (dry-run) execution. P1 stub: a real dry-run needs the
 * executor (Chunk 3 / Docker). Returns ok=true so the pipeline can run
 * end-to-end; wired to the executor in Task 3.2.
 */
export async function smokeRun(_code: string): Promise<SmokeResult> {
  return { ok: true };
}
