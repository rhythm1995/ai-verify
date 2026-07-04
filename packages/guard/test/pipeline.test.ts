import { describe, it, expect } from "vitest";
import { guardPipeline } from "../src/pipeline/guard.pipeline";

describe("guard pipeline ①②③⑤", () => {
  it("passes a clean test with high confidence", async () => {
    const code = `import requests\ndef t():\n    r = requests.get("http://x")\n    assert r.status_code == 200\nt()\n`;
    const res = await guardPipeline(code);
    expect(res.passed, res.errors.join("; ")).toBe(true);
    expect(res.failedStage).toBeNull();
    expect(res.confidence).toBe("high");
  });

  it("fails on dangerous call at stage ast", async () => {
    const code = `import os\nos.system("x")\nassert True\n`;
    const res = await guardPipeline(code);
    expect(res.passed).toBe(false);
    expect(res.failedStage).toBe("ast");
  });

  it("fails on degenerate assert at stage quality", async () => {
    const code = `import requests\ndef t():\n    r = requests.get("http://x")\n    assert True\nt()\n`;
    const res = await guardPipeline(code);
    expect(res.passed).toBe(false);
    expect(res.failedStage).toBe("quality");
  });

  it("low confidence when nothing references the response", async () => {
    const code = `import requests\ndef t():\n    requests.get("http://x")\n    assert 1 == 1\nt()\n`;
    const res = await guardPipeline(code);
    expect(res.passed).toBe(false);
    expect(res.failedStage).toBe("quality");
  });
});
