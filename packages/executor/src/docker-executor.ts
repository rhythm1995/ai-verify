import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RunResult, RunSpec, TestExecutor } from "./executor-interface";
import { seccompProfilePath } from "./seccomp";

/**
 * SPEC §6.1 — Docker test-runner. Each test runs in a fresh, isolated container:
 * read-only rootfs, tmpfs /tmp, no-new-privileges, cap-drop ALL (BE), seccomp
 * profile (C5), resource limits. Code is mounted read-only at /work/test.py;
 * target URL + auth injected as env.
 *
 * Networking (C4): default network = `process.env.AIVERIFY_NETWORK ?? "host"`.
 * docker-compose sets AIVERIFY_NETWORK=aiverify-sandbox (an internal bridge with
 * only demo + minio attached → no external egress). Override via opts.network.
 */
export class DockerExecutor implements TestExecutor {
  constructor(
    private readonly image = "ai-verify/runner:latest",
    private readonly opts: { network?: string; memory?: string; cpus?: string } = {},
  ) {}

  async run(spec: RunSpec): Promise<RunResult> {
    const dir = mkdtempSync(join(tmpdir(), "aiv-run-"));
    const codePath = join(dir, "test.py");
    writeFileSync(codePath, spec.code, { mode: 0o444 });
    const image = spec.image ?? this.image;
    const network = this.opts.network ?? process.env.AIVERIFY_NETWORK ?? "host";
    const isFe = Boolean(spec.image);
    const seccomp = seccompProfilePath(isFe ? "fe" : "be");
    // C14: FE gets a rw /artifacts mount (screenshot/DOM/trace); kept after run for upload.
    const artifactsDir = isFe ? mkdtempSync(join(tmpdir(), "aiv-art-")) : undefined;

    const args = [
      "run", "--rm",
      "--read-only",
      "--tmpfs", "/tmp:rw,size=64m",
      ...(spec.shmSize ? ["--shm-size", spec.shmSize] : []),
      "--network", network,
      "--security-opt", "no-new-privileges",
      ...(seccomp ? ["--security-opt", `seccomp=${seccomp}`] : []),
      // NOTE: cap-drop ALL breaks Chromium (needs CLONE_NEWUSER / syscall access).
      // FE keeps caps; BE (default) drops them.
      ...(isFe ? [] : ["--cap-drop", "ALL"]),
      "--memory", spec.shmSize ? "2g" : (this.opts.memory ?? "512m"),
      "--cpus", spec.shmSize ? "2" : (this.opts.cpus ?? "1"),
      "--pids-limit", "256",
      "-e", `TARGET_URL=${spec.targetUrl}`,
      ...(Object.entries(spec.capturedEnv ?? {}).flatMap(([k, v]) => ["-e", `${k}=${v}`])),
      "-e", "http_proxy=",
      "-e", "https_proxy=",
      "-e", "HTTP_PROXY=",
      "-e", "HTTPS_PROXY=",
      "-e", "ALL_PROXY=",
      "-e", "no_proxy=*",
      ...(spec.authInjection
        ? [
            "-e", `TEST_AUTH_TOKEN=${spec.authInjection.token}`,
            "-e", `TEST_AUTH_HEADER=${spec.authInjection.headerName}`,
            "-e", `TEST_AUTH_PREFIX=${spec.authInjection.tokenPrefix}`,
          ]
        : []),
      // C16: FE browser login state (uiAuthConfig) injected as BROWSER_AUTH_JSON.
      ...(isFe && spec.browserAuth ? ["-e", `BROWSER_AUTH_JSON=${spec.browserAuth}`] : []),
      ...(artifactsDir ? ["-v", `${artifactsDir}:/artifacts:rw`] : []),
      "-v", `${codePath}:/work/test.py:ro`,
      image,
      "python", "/work/test.py",
    ];

    try {
      const { stdout, stderr, status, timedOut } = await runDocker(args, spec.timeoutMs, spec.onLog);
      if (timedOut) {
        return { status: "blocked", steps: [], rawOutput: stdout + stderr, error: "timeout" };
      }
      if (status === null) {
        return { status: "blocked", steps: [], rawOutput: stdout + stderr, error: "spawn error" };
      }
      const rawOutput = stdout + (stderr ? `\n[stderr]\n${stderr}` : "");
      // pytest convention: exit 0 = passed, nonzero = failed.
      const verdict: RunResult["status"] = status === 0 ? "passed" : "failed";
      // C14: lift the captured DOM snapshot (text) for the FE diagnose agent + bundle.
      let domSnapshot: string | undefined;
      if (artifactsDir) {
        const domPath = join(artifactsDir, "failure.dom.html");
        if (existsSync(domPath)) {
          try {
            domSnapshot = readFileSync(domPath, "utf8").slice(0, 20000);
          } catch {
            domSnapshot = undefined;
          }
        }
      }
      return {
        status: verdict,
        steps: [],
        rawOutput,
        error: verdict === "failed" ? `python exited ${status}` : undefined,
        ...(domSnapshot ? { domSnapshot } : {}),
        ...(artifactsDir ? { artifactsDir } : {}),
      };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
}

function runDocker(
  args: string[],
  timeoutMs: number,
  onLog?: (chunk: string) => void,
): Promise<{ stdout: string; stderr: string; status: number | null; timedOut: boolean }> {
  return new Promise((resolve) => {
    const child = spawn("docker", args, {});
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, timeoutMs);
    child.stdout.on("data", (d) => {
      const s = d.toString();
      stdout += s;
      onLog?.(s);
    });
    child.stderr.on("data", (d) => {
      const s = d.toString();
      stderr += s;
      onLog?.(s);
    });
    child.on("error", () => {
      clearTimeout(timer);
      resolve({ stdout, stderr, status: null, timedOut });
    });
    child.on("close", (status) => {
      clearTimeout(timer);
      resolve({ stdout, stderr, status: status ?? null, timedOut });
    });
  });
}
