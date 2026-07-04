import { describe, it, expect } from "vitest";
import { computeWaves, parseCaptured } from "../src/runs/dag";
import type { Test } from "@prisma/client";

const mk = (id: string, setup: Test["setup"] = "test", produces: string[] = [], needs: string[] = []): Test =>
  ({ id, setup, produces, needs, name: id, type: "backend" } as unknown as Test);

describe("computeWaves (SPEC §6.5)", () => {
  it("orders setup -> test -> teardown", () => {
    const waves = computeWaves([mk("a", "teardown"), mk("b", "setup"), mk("c", "test")]);
    expect(waves.map((w) => w.map((x) => x.id))).toEqual([["b"], ["c"], ["a"]]);
  });

  it("topologically orders producers before consumers", () => {
    const waves = computeWaves([mk("consumer", "test", [], ["token"]), mk("producer", "test", ["token"], [])]);
    expect(waves[0][0].id).toBe("producer");
    expect(waves[1][0].id).toBe("consumer");
  });

  it("dumps a cycle into one wave (no infinite loop)", () => {
    const waves = computeWaves([mk("x", "test", ["y"], ["y"]), mk("y", "test", ["y"], ["y"])]);
    expect(waves.length).toBeGreaterThanOrEqual(1);
  });
});

describe("parseCaptured", () => {
  it("parses last JSON line for produced vars", () => {
    const caps = parseCaptured('noise\n{"token":"abc","other":1}\n', ["token"]);
    expect(caps).toEqual({ CAPTURED_token: "abc" });
  });

  it("returns empty when no JSON line", () => {
    expect(parseCaptured("no json here", ["token"])).toEqual({});
  });
});
