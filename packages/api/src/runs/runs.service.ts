import { Inject, Injectable } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import type { Project, Test } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { TEST_EXECUTOR, type AuthInjection, type TestExecutor } from "@ai-verify/executor";
import { signTestJwt } from "../auth/jwt-signer";

interface InjectionRule {
  injectAs: string;
  headerName: string;
  tokenPrefix: string;
  tokenSource?: { kind: string; secret?: string };
}

@Injectable()
export class RunsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(TEST_EXECUTOR) private readonly executor: TestExecutor,
  ) {}

  /**
   * SPEC §5.1 — create + dispatch a run. Idempotent on idempotencyKey.
   * Caller resolves test/project (avoids a circular dep on TestsService).
   */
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
    void this.execute(run.id, test.code, project.baseUrl, project.authConfig);
    return run;
  }

  private async execute(runId: string, code: string, targetUrl: string, authConfig: unknown): Promise<void> {
    try {
      await this.prisma.run.update({
        where: { id: runId },
        data: { status: "running", startedAt: new Date() },
      });
      const authInjection = resolveAuth(authConfig);
      const result = await this.executor.run({ code, targetUrl, authInjection, timeoutMs: 60000 });
      await this.prisma.run.update({
        where: { id: runId },
        data: {
          status: result.status,
          finishedAt: new Date(),
          error: result.error ?? null,
          failureKind: result.status === "failed" ? "exception" : null,
        },
      });
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      await this.prisma.run.update({
        where: { id: runId },
        data: { status: "failed", finishedAt: new Date(), error: msg, failureKind: "exception" },
      });
    }
  }

  get(id: string) {
    return this.prisma.run.findUnique({ where: { id } });
  }
}

function resolveAuth(authConfig: unknown): AuthInjection | undefined {
  if (!authConfig || typeof authConfig !== "object") return undefined;
  const rule = (authConfig as { injectionRule?: InjectionRule }).injectionRule;
  if (!rule || rule.tokenSource?.kind !== "self-sign" || !rule.tokenSource.secret) return undefined;
  return signTestJwt(rule.tokenSource.secret);
}
