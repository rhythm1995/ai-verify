import { astCheck, type AstResult } from "../ast/python-bridge";
import { qualityCheck, type QualityResult } from "../quality/quality-check";
import { smokeRun, type SmokeContext } from "../smoke/smoke-runner";
import { deriveConfidence, type Confidence } from "../confidence/confidence";

export type FailedStage = "ast" | "smoke" | "quality" | null;

export interface GuardResult {
  passed: boolean;
  failedStage: FailedStage;
  ast: AstResult;
  smoke: { ok: boolean };
  quality: QualityResult;
  confidence: Confidence;
  errors: string[];
}

/**
 * SPEC §6.2 — 5-stage guard pipeline. Runs ① AST → ② smoke → ③ quality →
 * ⑤ confidence (④ multi-generate/select-best is orchestrated by the caller via
 * guard-scoring each candidate — see codegen generateTestCandidates). Short-
 * circuits on the first failing stage.
 *
 * `smokeCtx` wires stage ② to the real executor; omit it to skip smoke (unit tests).
 */
export async function guardPipeline(
  code: string,
  type: "backend" | "frontend" = "backend",
  smokeCtx?: SmokeContext,
): Promise<GuardResult> {
  const ast = await astCheck(code);
  if (!ast.ok) {
    return {
      passed: false,
      failedStage: "ast",
      ast,
      smoke: { ok: false },
      quality: { ok: false, issues: [] },
      confidence: "low",
      errors: ast.errors,
    };
  }

  const smoke = await smokeRun(code, smokeCtx);
  if (!smoke.ok) {
    return {
      passed: false,
      failedStage: "smoke",
      ast,
      smoke,
      quality: { ok: false, issues: [] },
      confidence: "low",
      errors: [smoke.error ?? "smoke failed"],
    };
  }

  const quality = qualityCheck(code, ast, type);
  if (!quality.ok) {
    return {
      passed: false,
      failedStage: "quality",
      ast,
      smoke,
      quality,
      confidence: "low",
      errors: quality.issues,
    };
  }

  const confidence = deriveConfidence(ast, quality);
  return { passed: true, failedStage: null, ast, smoke, quality, confidence, errors: [] };
}
