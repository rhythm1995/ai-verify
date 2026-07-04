import type { RunResult, RunSpec, TestExecutor } from "./executor.interface";

/**
 * P1 placeholder executor (Task 1.6). Pretends the test passed without running
 * real code. Replaced by DockerExecutor in Task 3.2.
 */
export class MockExecutor implements TestExecutor {
  async run(spec: RunSpec): Promise<RunResult> {
    return {
      status: "passed",
      steps: [],
      rawOutput: `[mock-executor] accepted ${spec.code.length} bytes against ${spec.targetUrl}`,
    };
  }
}
