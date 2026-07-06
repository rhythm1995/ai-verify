import { describe, it, expect } from "vitest";
import { smokeRun, type SmokeExec } from "../src/smoke/smoke-runner";
import { guardPipeline, scoreCandidate } from "../src";

const fakeExec = (output: string, status: "passed" | "failed" | "blocked" = "failed"): SmokeExec => ({
  run: async () => ({ status, rawOutput: output, error: undefined }),
});

describe("C1 smoke execution", () => {
  it("skips (ok) when no executor is wired", async () => {
    const res = await smokeRun("code");
    expect(res.ok).toBe(true);
  });

  it("fails on collection-level NameError (JSON-ism survivor)", async () => {
    const res = await smokeRun("code", { exec: fakeExec("NameError: name 'true' is not defined"), targetUrl: "http://x" });
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/collection/);
  });

  it("fails on ImportError", async () => {
    const res = await smokeRun("code", { exec: fakeExec("ModuleNotFoundError: No module named 'numpy'"), targetUrl: "http://x" });
    expect(res.ok).toBe(false);
  });

  it("passes when the test ran (only an AssertionError)", async () => {
    const res = await smokeRun("code", { exec: fakeExec("AssertionError: status 200 != 404"), targetUrl: "http://x" });
    expect(res.ok).toBe(true);
  });

  it("fails when the executor blocks (timeout/spawn)", async () => {
    const res = await smokeRun("code", { exec: fakeExec("timeout", "blocked"), targetUrl: "http://x" });
    expect(res.ok).toBe(false);
  });
});

describe("C2 select-best scoring", () => {
  it("passes guard ranks above any failing stage", async () => {
    const code = `import requests\ndef t():\n    r = requests.get("http://x")\n    assert r.status_code == 200\nt()\n`;
    const passing = await guardPipeline(code);
    const dangerous = await guardPipeline(`import os\nos.system("x")\nassert True\n`);
    expect(scoreCandidate(passing)).toBeGreaterThan(scoreCandidate(dangerous));
  });

  it("AST-OK-but-smoke-fail scores higher than AST-fail", async () => {
    const astOk = { passed: false, failedStage: "smoke" as const, ast: { ok: true, errors: [] }, smoke: { ok: false }, quality: { ok: false, issues: [] }, confidence: "low" as const, errors: ["x"] };
    const astFail = { passed: false, failedStage: "ast" as const, ast: { ok: false, errors: ["e"] }, smoke: { ok: false }, quality: { ok: false, issues: [] }, confidence: "low" as const, errors: ["e"] };
    expect(scoreCandidate(astOk)).toBeGreaterThan(scoreCandidate(astFail));
  });
});
