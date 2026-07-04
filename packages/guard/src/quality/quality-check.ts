import type { AstResult } from "../ast/python-bridge";

export interface QualityResult {
  ok: boolean;
  issues: string[];
}

const DEGENERATE_ASSERTS: RegExp[] = [
  /\bassert\s+True\b/,
  /\bassert\s+False\b/,
  /\bassert\s+\d+\s*$/,
  /\bassert\s+["'].*["']\s*$/,
];

/** SPEC §6.2 ③ — reject degenerate / vacuous assertions (text heuristics, P1). */
export function qualityCheck(code: string, ast: AstResult, type: "backend" | "frontend" = "backend"): QualityResult {
  const issues: string[] = [];

  for (const re of DEGENERATE_ASSERTS) {
    if (re.test(code)) {
      issues.push(`degenerate assertion matched: ${re.source}`);
    }
  }

  // BE: a meaningful API test references the response. FE (Playwright) asserts visible state instead.
  if (type === "backend" && !/status_code|\.status\b|\.json\(\)|response/i.test(code)) {
    issues.push("no response/status/json reference: test may not verify real behavior");
  }

  // If AST already flagged "no assert", surface it as a quality issue too.
  if (!ast.ok && ast.errors.some((e) => e.includes("assert"))) {
    issues.push("AST stage flagged missing assertion");
  }

  return { ok: issues.length === 0, issues };
}
