import type { AstResult } from "../ast/python-bridge";
import type { QualityResult } from "../quality/quality-check";

export type Confidence = "high" | "medium" | "low";

/** SPEC §6.2 ⑤ — derive a confidence label from the upstream stage results. */
export function deriveConfidence(ast: AstResult, quality: QualityResult): Confidence {
  if (!ast.ok || quality.issues.length > 1) return "low";
  if (quality.issues.length === 1) return "medium";
  return "high";
}
