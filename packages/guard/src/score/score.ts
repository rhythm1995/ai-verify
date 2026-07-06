import type { GuardResult } from "../pipeline/guard.pipeline";

/**
 * SPEC §6.2 ④ — score a generated candidate by its guard result, used to select
 * the best across N codegen rounds. Higher is better.
 *
 * - A candidate that passed guard ranks above any that didn't.
 * - Among passing candidates, fewer quality issues + higher confidence wins.
 * - A candidate that failed every stage still gets a small non-negative score
 *   so the caller can pick the "least bad" one and flag low confidence.
 */
export function scoreCandidate(g: GuardResult): number {
  if (!g.passed) {
    // AST passing but smoke/quality failing is "closer" than AST failing.
    let s = 0;
    if (g.ast.ok) s += 5;
    if (g.smoke.ok) s += 4;
    return s;
  }
  let s = 50;
  s += Math.max(0, 10 - g.quality.issues.length * 2);
  s += g.confidence === "high" ? 10 : g.confidence === "medium" ? 5 : 0;
  return s;
}
