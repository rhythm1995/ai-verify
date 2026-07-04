import { describe, it, expect } from "vitest";
import type { Project } from "../src/index.js";

describe("shared smoke", () => {
  it("can construct a Project", () => {
    const p: Project = { id: "proj_1", name: "demo", baseUrl: "http://demo" };
    expect(p.id).toBe("proj_1");
    expect(p.name).toBe("demo");
  });
});
