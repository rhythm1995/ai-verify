import { describe, it, expect } from "vitest";
import { astCheck } from "../src/ast/python-bridge";

const CLEAN = `
import requests
def test_health():
    r = requests.get("http://x/health")
    assert r.status_code == 200
test_health()
`;

describe("AST guard (stage ①)", () => {
  it("accepts a clean requests+pytest test", async () => {
    const res = await astCheck(CLEAN);
    expect(res.ok, res.errors.join("; ")).toBe(true);
  });

  it("rejects os.system", async () => {
    const res = await astCheck(`import os\nos.system("rm -rf /")\nassert True\n`);
    expect(res.ok).toBe(false);
    expect(res.errors.join()).toMatch(/dangerous|os\.system/);
  });

  it("rejects subprocess.run", async () => {
    const res = await astCheck(`import subprocess\ndef t():\n    subprocess.run(["ls"])\nassert True\nt()\n`);
    expect(res.ok).toBe(false);
  });

  it("rejects eval/exec", async () => {
    const res = await astCheck(`exec("import os")\nassert True\n`);
    expect(res.ok).toBe(false);
  });

  it("rejects forbidden import (torch)", async () => {
    const res = await astCheck(`import torch\nassert torch\n`);
    expect(res.ok).toBe(false);
    expect(res.errors.join()).toMatch(/torch/);
  });

  it("rejects missing assert/raise", async () => {
    const res = await astCheck(`import requests\nr = requests.get("http://x")\n`);
    expect(res.ok).toBe(false);
    expect(res.errors.join()).toMatch(/assert|raise/);
  });

  it("rejects syntax error", async () => {
    const res = await astCheck(`def t(:\n`);
    expect(res.ok).toBe(false);
  });

  it("rejects JSON-ism true/false/null (Python NameError)", async () => {
    const res = await astCheck(`x = true\nassert x\n`);
    expect(res.ok).toBe(false);
    expect(res.errors.join()).toMatch(/JSON-ism|true.*Python/);
  });
});
