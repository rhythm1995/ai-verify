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

      if (result.status === "failed") {
        // SPEC §6.3 — Diagnose Agent on failure.
        let diag: { rootCause?: string; recommendedFix?: string; failureKind?: string; confidence?: string } | null = null;
        try {
          const { diagnoseFailure } = await import("@ai-verify/diagnose");
          diag = await diagnoseFailure({
            testSource: code,
            rawOutput: result.rawOutput,
            targetUrl,
            error: result.error,
          });
        } catch {
          diag = null;
        }
        await this.prisma.run.update({
          where: { id: runId },
          data: {
            status: "failed",
            finishedAt: new Date(),
            error: diag ? JSON.stringify(diag) : (result.error ?? ""),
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
