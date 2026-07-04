import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { existsSync } from "node:fs";

export interface AstResult {
  ok: boolean;
  errors: string[];
}

/** SPEC §6.2 ① — AST static check via the Python ast_check.py helper. */
export function astCheck(code: string): AstResult {
  const script = resolve(__dirname, "../../python/ast_check.py");
  if (!existsSync(script)) {
    return { ok: false, errors: [`ast_check.py not found at ${script}`] };
  }
  const res = spawnSync("python3", [script], {
    input: code,
    timeout: 10_000,
    maxBuffer: 1024 * 1024,
    encoding: "utf8",
  });
  if (res.error) {
    return { ok: false, errors: [`spawn failed: ${String(res.error.message ?? res.error)}`] };
  }
  if (res.status !== 0) {
    return { ok: false, errors: [`python exited ${res.status}: ${(res.stderr ?? "").slice(0, 500)}`] };
  }
  return JSON.parse((res.stdout ?? "").trim()) as AstResult;
}
