import type { Test } from "@prisma/client";

/**
 * SPEC §6.5 — wave scheduling. setup → (topo-ordered consumers) → teardown.
 * Within tests, producers run before consumers that `need` what they `produce`.
 * Cycles fall back to a single flat wave (no infinite loop).
 */
export function computeWaves(tests: Test[]): Test[][] {
  const asArr = (v: unknown): string[] => (Array.isArray(v) ? (v as string[]) : []);
  const setups = tests.filter((t) => t.setup === "setup");
  const middles = tests.filter((t) => t.setup === "test");
  const teardowns = tests.filter((t) => t.setup === "teardown");

  const waves: Test[][] = [];
  if (setups.length) waves.push(setups);
  waves.push(...topoWaves(middles, asArr));
  if (teardowns.length) waves.push(teardowns);
  return waves.filter((w) => w.length > 0);
}

/**
 * C13 — split waves into middle (setup + topo-ordered tests) and teardown, with
 * teardown REVERSED (last-created resource is torn down first, mirroring stack
 * unwinding). `runAll` runs middle in try / teardown in finally so cleanup always
 * runs even when a middle wave fails.
 */
export function splitWaves(tests: Test[]): { middle: Test[][]; teardown: Test[] } {
  const asArr = (v: unknown): string[] => (Array.isArray(v) ? (v as string[]) : []);
  const setups = tests.filter((t) => t.setup === "setup");
  const middles = tests.filter((t) => t.setup === "test");
  const teardowns = tests.filter((t) => t.setup === "teardown");

  const middle: Test[][] = [];
  if (setups.length) middle.push(setups);
  middle.push(...topoWaves(middles, asArr));
  return {
    middle: middle.filter((w) => w.length > 0),
    teardown: teardowns.reverse(),
  };
}

function topoWaves(tests: Test[], asArr: (v: unknown) => string[]): Test[][] {
  const waves: Test[][] = [];
  let remaining = [...tests];
  const produced = new Set<string>();
  while (remaining.length > 0) {
    const ready = remaining.filter((t) => asArr(t.needs).every((n) => produced.has(n)));
    if (ready.length === 0) {
      // cycle or unsatisfiable — dump the rest as one wave
      waves.push(remaining);
      break;
    }
    waves.push(ready);
    for (const t of ready) for (const p of asArr(t.produces)) produced.add(p);
    remaining = remaining.filter((t) => !ready.includes(t));
  }
  return waves;
}

/**
 * Producer captured vars: parse the last JSON object line of stdout as
 * { var: value }. The test prints it; the platform injects into downstream env.
 */
export function parseCaptured(rawOutput: string, produces: string[]): Record<string, string> {
  if (produces.length === 0) return {};
  const lines = rawOutput.split("\n").filter((l) => l.trim().startsWith("{"));
  const last = lines[lines.length - 1];
  if (!last) return {};
  try {
    const obj = JSON.parse(last) as Record<string, unknown>;
    const out: Record<string, string> = {};
    for (const p of produces) {
      if (p in obj) out[`CAPTURED_${p}`] = String(obj[p]);
    }
    return out;
  } catch {
    return {};
  }
}
