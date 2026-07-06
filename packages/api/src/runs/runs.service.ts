import { Inject, Injectable, NotFoundException } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { existsSync, rmSync } from "node:fs";
import { join } from "node:path";
import type { Project, Run, Test } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { TEST_EXECUTOR, type RunResult, type TestExecutor } from "@ai-verify/executor";
import { resolveAuth } from "../auth/resolve-auth";
import { MinioService } from "../storage/minio.service";
import { splitWaves, parseCaptured } from "./dag";
import { parseStepBundle } from "./parse-steps";
import { toRun } from "../mappers";

@Injectable()
export class RunsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(TEST_EXECUTOR) private readonly executor: TestExecutor,
    private readonly minio: MinioService,
  ) {}

  async createRun(test: Test, project: Project, idempotencyKey?: string) {
    const key = idempotencyKey ?? `auto_${randomUUID()}`;
    const existing = await this.prisma.run.findUnique({ where: { idempotencyKey: key } });
    if (existing) return existing;

    const run = await this.prisma.run.create({
      data: {
        testId: test.id,
        projectId: test.projectId,
        source: "api",
        codeVersion: test.codeVersion,
        idempotencyKey: key,
        status: "queued",
      },
    });
    void this.execute(run.id, test.code, project.baseUrl, project.authConfig, project.uiAuthConfig, test.type);
    return toRun(run);
  }

  /**
   * SPEC §6.5 — wave-ordered run: setup → topo(tests) → teardown, captured vars
   * flow forward. C13: teardown runs in finally (best-effort cleanup even if a
   * middle wave fails) and in reverse order (last-created first).
   */
  async runAll(projectId: string) {
    const project = await this.prisma.project.findUnique({ where: { id: projectId } });
    if (!project) throw new NotFoundException(`project ${projectId} not found`);
    const tests = await this.prisma.test.findMany({ where: { projectId } });
    const { middle, teardown } = splitWaves(tests);
    const captured: Record<string, string> = {};
    const authInjection = resolveAuth(project.authConfig);
    const runs: Run[] = [];
    let middleFailed = false;

    const runOne = async (t: Test) => {
      const run = await this.prisma.run.create({
        data: {
          testId: t.id,
          projectId,
          source: "api",
          codeVersion: t.codeVersion,
          idempotencyKey: `auto_${randomUUID()}`,
          status: "queued",
        },
      });
      runs.push(run);
      const isFe = t.type === "frontend";
      const collector = this.startLogCollector(run.id);
      const result = await this.executor.run({
        code: t.code,
        targetUrl: project.baseUrl,
        authInjection,
        capturedEnv: captured,
        timeoutMs: isFe ? 120000 : 60000,
        ...(isFe
          ? { image: "ai-verify/fe-runner:latest", shmSize: "2g", browserAuth: project.uiAuthConfig ? JSON.stringify(project.uiAuthConfig) : undefined }
          : {}),
        onLog: collector.onLog,
      });
      await collector.finalize();
      if (isFe) await this.collectFeArtifacts(run.id, result);
      await this.applyResult(run.id, t.code, project.baseUrl, result, isFe ? "frontend" : "backend");
      Object.assign(
        captured,
        parseCaptured(result.rawOutput, Array.isArray(t.produces) ? (t.produces as string[]) : []),
      );
      return result.status;
    };

    // Middle waves: setup + topo-ordered tests.
    for (const wave of middle) {
      for (const t of wave) {
        try {
          const status = await runOne(t);
          if (status === "failed" || status === "blocked") middleFailed = true;
        } catch {
          middleFailed = true;
        }
      }
    }

    // Teardown: best-effort, always runs (even after a middle failure).
    const teardownStatus: { testId: string; status: string }[] = [];
    for (const t of teardown) {
      try {
        const status = await runOne(t);
        teardownStatus.push({ testId: t.id, status });
      } catch (e) {
        teardownStatus.push({ testId: t.id, status: `teardown-error: ${e instanceof Error ? e.message : String(e)}` });
      }
    }

    return {
      dispatched: runs.length,
      runs: runs.map(toRun),
      waves: middle.length + (teardown.length ? 1 : 0),
      middleFailed,
      teardown: teardownStatus,
    };
  }

  /** SPEC §5.1 — rerun: replay the test of an existing run. */
  async rerun(runId: string) {
    const orig = await this.prisma.run.findUnique({ where: { id: runId } });
    if (!orig) throw new NotFoundException(`run ${runId} not found`);
    const test = await this.prisma.test.findUnique({ where: { id: orig.testId } });
    const project = await this.prisma.project.findUnique({ where: { id: orig.projectId } });
    if (!test || !project) throw new NotFoundException(`test/project for run ${runId} not found`);
    return this.createRun(test, project);
  }

  /** SPEC-FE §10 — auto-heal: regenerate a failed FE test from its trace, update, rerun. */
  async autoHeal(runId: string) {
    const run = await this.prisma.run.findUnique({ where: { id: runId } });
    if (!run) throw new NotFoundException(`run ${runId} not found`);
    const test = await this.prisma.test.findUnique({ where: { id: run.testId } });
    const project = await this.prisma.project.findUnique({ where: { id: run.projectId } });
    if (!test || !project) throw new NotFoundException(`test/project for run ${runId} not found`);

    let trace = "";
    try {
      const diag = run.error ? JSON.parse(run.error) : {};
      trace = String(diag.rawError ?? run.error ?? "");
    } catch {
      trace = run.error ?? "";
    }

    const { healFeCode } = await import("@ai-verify/codegen");
    const healed = await healFeCode({ code: test.code, trace, targetUrl: project.baseUrl });

    const updated = await this.prisma.test.update({
      where: { id: test.id },
      data: { code: healed, codeVersion: `heal-${Date.now()}` },
    });
    const newRun = await this.createRun(updated, project);
    return { healed: true, testId: updated.id, runId: (newRun as { runId: string }).runId };
  }

  private async execute(runId: string, code: string, targetUrl: string, authConfig: unknown, uiAuthConfig: unknown, type: string): Promise<void> {
    try {
      await this.prisma.run.update({
        where: { id: runId },
        data: { status: "running", startedAt: new Date() },
      });
      const authInjection = resolveAuth(authConfig);
      const isFe = type === "frontend";
      const collector = this.startLogCollector(runId);
      const result = await this.executor.run({
        code,
        targetUrl,
        authInjection,
        timeoutMs: isFe ? 120000 : 60000,
        ...(isFe
          ? { image: "ai-verify/fe-runner:latest", shmSize: "2g", browserAuth: uiAuthConfig ? JSON.stringify(uiAuthConfig) : undefined }
          : {}),
        onLog: collector.onLog,
      });
      await collector.finalize();
      if (isFe) await this.collectFeArtifacts(runId, result);
      await this.applyResult(runId, code, targetUrl, result, isFe ? "frontend" : "backend");
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await this.prisma.run.update({
        where: { id: runId },
        data: { status: "failed", finishedAt: new Date(), error: msg, failureKind: "exception" },
      });
    }
  }

  /** C14: upload FE artifacts (screenshot/trace) to minio, then clean the temp dir. Mutates result with URLs. */
  private async collectFeArtifacts(runId: string, result: RunResult): Promise<void> {
    if (!result.artifactsDir) return;
    const dir = result.artifactsDir;
    try {
      const png = join(dir, "failure.png");
      if (existsSync(png)) {
        const url = await this.minio.uploadFile(`runs/${runId}/screenshot.png`, png).catch(() => undefined);
        if (url) (result as RunResult & { screenshotUrl?: string }).screenshotUrl = url;
      }
      const trace = join(dir, "trace.zip");
      if (existsSync(trace)) {
        const url = await this.minio.uploadFile(`runs/${runId}/trace.zip`, trace).catch(() => undefined);
        if (url) (result as RunResult & { traceZipUrl?: string }).traceZipUrl = url;
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  /** Shared result applier: status update + (on fail) minio trace upload + Diagnose. */
  private async applyResult(
    runId: string,
    code: string,
    targetUrl: string,
    result: { status: string; rawOutput: string; error?: string; domSnapshot?: string; screenshotUrl?: string; traceZipUrl?: string },
    type: "backend" | "frontend" = "backend",
  ): Promise<void> {
    if (result.status === "failed") {
      const traceUrl = await this.minio
        .uploadText(`runs/${runId}/trace.txt`, result.rawOutput)
        .catch(() => undefined);
      let diag: { rootCause?: string; recommendedFix?: string; failureKind?: string; confidence?: string } | null = null;
      try {
        if (type === "frontend") {
          const { diagnoseFeFailure } = await import("@ai-verify/diagnose");
          diag = await diagnoseFeFailure({
            testSource: code,
            rawOutput: result.rawOutput,
            targetUrl,
            error: result.error,
            domSnapshot: result.domSnapshot,
          });
        } else {
          const { diagnoseFailure } = await import("@ai-verify/diagnose");
          diag = await diagnoseFailure({ testSource: code, rawOutput: result.rawOutput, targetUrl, error: result.error });
        }
      } catch {
        diag = null;
      }
      await this.prisma.run.update({
        where: { id: runId },
        data: {
          status: "failed",
          finishedAt: new Date(),
          error: JSON.stringify({
            ...(diag ?? {}),
            traceUrl,
            rawError: result.error,
            domSnapshot: result.domSnapshot,
            screenshotUrl: result.screenshotUrl,
            traceZipUrl: result.traceZipUrl,
          }),
          failureKind: diag?.failureKind ?? "exception",
        },
      });
    } else {
      await this.prisma.run.update({
        where: { id: runId },
        data: {
          status: result.status,
          finishedAt: new Date(),
          error: result.status === "blocked" ? (result.error ?? null) : null,
          failureKind: result.status === "blocked" ? "blocked" : null,
        },
      });
    }
  }

  async get(id: string) {
    const r = await this.prisma.run.findUnique({ where: { id } });
    return r ? toRun(r) : null;
  }

  async getLogs(id: string): Promise<{ logs: string }> {
    const r = await this.prisma.run.findUnique({ where: { id }, select: { logs: true } });
    return { logs: r?.logs ?? "" };
  }

  /** Live-log collector: buffers executor stdout/stderr, flushes to run.logs every 1s. */
  private startLogCollector(runId: string): { onLog: (chunk: string) => void; finalize: () => Promise<void> } {
    let buf = "";
    let timer: ReturnType<typeof setTimeout> | undefined;
    const flush = () => {
      timer = undefined;
      if (buf) this.prisma.run.update({ where: { id: runId }, data: { logs: buf } }).catch(() => {});
    };
    return {
      onLog: (chunk: string) => {
        buf += chunk;
        if (!timer) timer = setTimeout(flush, 1000);
      },
      finalize: async () => {
        if (timer) clearTimeout(timer);
        if (buf) await this.prisma.run.update({ where: { id: runId }, data: { logs: buf } }).catch(() => {});
      },
    };
  }

  /** SPEC §5.1 — list runs, optionally filtered by project or test. */
  async list(opts: { projectId?: string; testId?: string; limit?: number } = {}) {
    const where: { projectId?: string; testId?: string } = {};
    if (opts.projectId) where.projectId = opts.projectId;
    if (opts.testId) where.testId = opts.testId;
    const rows = await this.prisma.run.findMany({
      where,
      orderBy: { createdAt: "desc" },
      take: Math.min(opts.limit ?? 50, 200),
    });
    return rows.map(toRun);
  }

  async getFailure(id: string): Promise<Record<string, unknown> | null> {
    const run = await this.prisma.run.findUnique({ where: { id } });
    if (!run) return null;
    if (run.status !== "failed") {
      return { verdict: run.status, reason: "no_failing_run", runId: run.id };
    }
    const test = await this.prisma.test.findUnique({ where: { id: run.testId } });
    let diag: {
      rootCause?: string;
      recommendedFix?: string;
      failureKind?: string;
      confidence?: string;
      rawError?: string;
      traceUrl?: string;
      domSnapshot?: string;
      screenshotUrl?: string;
      traceZipUrl?: string;
    } = {};
    try {
      diag = run.error ? JSON.parse(run.error) : {};
    } catch {
      diag = {};
    }
    const isBe = test?.type !== "frontend";
    // C7: step-level localization for BE tests (trace → failing line + neighbors).
    const steps = isBe && test?.code ? parseStepBundle(diag.rawError ?? run.error ?? "", test.code) : {};
    return {
      snapshotId: run.snapshotId,
      runId: run.id,
      testId: run.testId,
      verdict: "failed" as const,
      rootCause: diag.rootCause ?? run.error ?? "",
      recommendedFix: diag.recommendedFix ?? "",
      failureKind: run.failureKind ?? diag.failureKind ?? "exception",
      confidence: diag.confidence ?? "low",
      testSource: test?.code ?? "",
      traceUrl: diag.traceUrl,
      ...(steps.failedStep ? { failedStep: steps.failedStep } : {}),
      ...(steps.neighborSteps ? { neighborSteps: steps.neighborSteps } : {}),
      // C14: FE artifacts surfaced for FE failures.
      ...(diag.screenshotUrl ? { screenshotUrl: diag.screenshotUrl } : {}),
      ...(diag.traceZipUrl ? { videoUrl: diag.traceZipUrl } : {}),
      ...(diag.domSnapshot ? { domSnapshot: diag.domSnapshot } : {}),
    };
  }
}

