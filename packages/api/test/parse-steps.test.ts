import { describe, it, expect } from "vitest";
import { parseStepBundle } from "../src/runs/parse-steps";

describe("C7 step-level bundle", () => {
  const SRC = [
    "import requests",
    "def test_create():",
    "    r = requests.post(TARGET + '/items', json={'name':'x'})",
    "    assert r.status_code == 201",
    "def test_list():",
    "    r = requests.get(TARGET + '/items')",
    "    assert r.status_code == 200",
    "test_create()",
    "test_list()",
  ].join("\n");

  it("localizes the failing line from a Python traceback", () => {
    const out = `Traceback (most recent call last):\n  File "/work/test.py", line 6, in test_list\n    r = requests.get(TARGET + '/items')\nAssertionError`;
    const b = parseStepBundle(out, SRC);
    expect(b.failedStep).toBeDefined();
    expect(b.failedStep!.stepIndex).toBe(6);
    expect(b.failedStep!.action).toContain("requests.get");
  });

  it("falls back to last assert line when no traceback location", () => {
    const b = parseStepBundle("some error with no file/line", SRC);
    expect(b.failedStep).toBeDefined();
    // last assert line in SRC is line 7
    expect(b.failedStep!.stepIndex).toBe(7);
  });

  it("returns empty when nothing locates", () => {
    const b = parseStepBundle("err", "no asserts here\n");
    expect(b.failedStep).toBeUndefined();
  });

  it("captures neighbor steps", () => {
    const out = `  File "/work/test.py", line 6, in test_list\nAssertionError`;
    const b = parseStepBundle(out, SRC);
    expect(b.neighborSteps?.length).toBeGreaterThan(0);
  });
});
