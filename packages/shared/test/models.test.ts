import { describe, it, expect } from "vitest";
import {
  ExitCode,
  EXIT_CODE_MESSAGES,
  TERMINAL_RUN_STATUSES,
  isTerminalStatus,
  type Project,
  type Test,
  type Run,
  type FailureBundle,
} from "../src/index.js";

describe("exit codes (SPEC §5.1)", () => {
  it("has the documented values", () => {
    expect(ExitCode.Success).toBe(0);
    expect(ExitCode.Failed).toBe(1);
    expect(ExitCode.NotFound).toBe(4);
    expect(ExitCode.ValidationError).toBe(5);
    expect(ExitCode.Conflict).toBe(6);
    expect(ExitCode.Timeout).toBe(7);
    expect(ExitCode.NonRetriable).toBe(12);
  });

  it("every code has a message", () => {
    for (const code of Object.values(ExitCode)) {
      if (typeof code === "number") {
        expect(EXIT_CODE_MESSAGES[code as ExitCode]).toBeTruthy();
      }
    }
  });
});

describe("run status (SPEC §4)", () => {
  it("marks only the four terminal statuses", () => {
    expect(isTerminalStatus("queued")).toBe(false);
    expect(isTerminalStatus("running")).toBe(false);
    expect(isTerminalStatus("passed")).toBe(true);
    expect(isTerminalStatus("failed")).toBe(true);
    expect(isTerminalStatus("blocked")).toBe(true);
    expect(isTerminalStatus("cancelled")).toBe(true);
    expect(TERMINAL_RUN_STATUSES.size).toBe(4);
  });
});

describe("data models are constructible", () => {
  it("Project", () => {
    const p: Project = {
      projectId: "proj_1",
      teamId: "team_1",
      name: "demo",
      baseUrl: "http://demo",
      authConfig: { authDescription: "self-sign HS256, Bearer header" },
      createdAt: "2026-07-05T00:00:00Z",
    };
    expect(p.projectId).toBe("proj_1");
    expect(p.authConfig.authDescription).toBeTruthy();
  });

  it("Test", () => {
    const t: Test = {
      testId: "test_1",
      projectId: "proj_1",
      name: "GET /health returns 200",
      code: "import requests\ndef test_health():\n    pass\n",
      codeVersion: "v1",
      category: "functional",
      produces: [],
      needs: [],
      setup: "test",
      createdAt: "2026-07-05T00:00:00Z",
      updatedAt: "2026-07-05T00:00:00Z",
    };
    expect(t.codeVersion).toBe("v1");
  });

  it("Run", () => {
    const r: Run = {
      runId: "run_1",
      testId: "test_1",
      projectId: "proj_1",
      status: "passed",
      source: "api",
      codeVersion: "v1",
      snapshotId: "snap_1",
      createdAt: "2026-07-05T00:00:00Z",
    };
    expect(r.snapshotId).toBe("snap_1");
  });

  it("FailureBundle", () => {
    const b: FailureBundle = {
      snapshotId: "snap_1",
      runId: "run_1",
      testId: "test_1",
      verdict: "failed",
      testSource: "...",
      rootCause: "POST /x returned 500",
      recommendedFix: "check db constraint",
      failureKind: "assertion",
      confidence: "high",
    };
    expect(b.verdict).toBe("failed");
    expect(b.confidence).toBe("high");
  });
});
