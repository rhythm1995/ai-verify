import { BadRequestException, Inject, Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { TEST_EXECUTOR, type TestExecutor } from "@ai-verify/executor";
import { guardPipeline, scoreCandidate, type SmokeContext } from "@ai-verify/guard";
import { resolveAuth } from "../auth/resolve-auth";
import { toTest } from "../mappers";
import type { Project } from "@prisma/client";
import type { CreateTestDto } from "./dto/create-test.dto";
import type { GenerateTestsDto } from "./dto/generate-tests.dto";
import type { DiscoverDto } from "./dto/discover.dto";

@Injectable()
export class TestsService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(TEST_EXECUTOR) private readonly executor: TestExecutor,
  ) {}

  /** Build the guard smoke context (executor + target/auth/image) for a project + type. */
  private buildSmokeCtx(project: Project, type: "backend" | "frontend"): SmokeContext {
    const isFe = type === "frontend";
    return {
      exec: this.executor,
      targetUrl: project.baseUrl,
      authInjection: resolveAuth(project.authConfig),
      ...(isFe ? { image: "ai-verify/fe-runner:latest", shmSize: "2g" } : {}),
    };
  }

  async create(dto: CreateTestDto) {
    const type = (dto.type as "backend" | "frontend") ?? "backend";
    const project = await this.prisma.project.findUnique({ where: { id: dto.projectId } });
    if (!project) throw new NotFoundException(`project ${dto.projectId} not found`);

    const guard = await guardPipeline(dto.code, type, this.buildSmokeCtx(project, type));
    if (!guard.passed) {
      throw new BadRequestException({ stage: guard.failedStage, errors: guard.errors });
    }
    return toTest(await this.prisma.test.create({
      data: {
        projectId: dto.projectId,
        name: dto.name,
        code: dto.code,
        type: dto.type ?? "backend",
        codeVersion: dto.codeVersion ?? "v1",
        endpoint: dto.endpoint ?? null,
        category: dto.category ?? "functional",
        produces: dto.produces ?? [],
        needs: dto.needs ?? [],
        setup: dto.setup ?? "test",
      },
    }));
  }

  /**
   * SPEC §6.2 ④ — generate N candidate rounds (codegen), score each via guard
   * (AST + smoke + quality), select the best candidate per test name. Candidates
   * whose best variant still fails guard are reported in `rejected`.
   */
  async generate(dto: GenerateTestsDto) {
    const project = await this.prisma.project.findUnique({ where: { id: dto.projectId } });
    if (!project) throw new NotFoundException(`project ${dto.projectId} not found`);

    const type = (dto.type as "backend" | "frontend") ?? "backend";
    const isFe = type === "frontend";
    const smokeCtx = this.buildSmokeCtx(project, type);
    const mod = await import("@ai-verify/codegen");

    // C8: BE codegen is two-stage (plan → code). C2: N candidates from one plan.
    // FE stays single-shot (FE select-best is C17 territory).
    let rounds: { name: string; code: string; endpoint?: string; category?: string; plan?: unknown }[][];
    if (isFe) {
      rounds = [await mod.generateFeTests({ intent: dto.intent, targetUrl: project.baseUrl })];
    } else {
      const res = await mod.generateTestCandidates(
        {
          intent: dto.intent,
          targetUrl: project.baseUrl,
          endpoint: dto.endpoint,
          authContext: project.authConfig ? JSON.stringify(project.authConfig) : undefined,
        },
        3,
      );
      rounds = res.candidates;
    }

    // Group candidates by name across all rounds.
    const byName = new Map<string, { code: string; endpoint?: string; category?: string; plan?: unknown }[]>();
    for (const round of rounds) {
      for (const t of round) {
        const arr = byName.get(t.name) ?? [];
        arr.push({ code: t.code, endpoint: t.endpoint, category: t.category, plan: t.plan });
        byName.set(t.name, arr);
      }
    }

    const created = [];
    const rejected: { name: string; stage: string; errors: string[] }[] = [];
    for (const [name, cands] of byName) {
      // Score every candidate via guard; pick the highest-scoring variant.
      const scored = [];
      for (const cand of cands) {
        const guard = await guardPipeline(cand.code, type, smokeCtx);
        scored.push({ cand, guard, score: scoreCandidate(guard) });
      }
      const winner = scored.reduce((a, b) => (b.score > a.score ? b : a));
      if (!winner.guard.passed) {
        rejected.push({ name, stage: winner.guard.failedStage ?? "?", errors: winner.guard.errors });
        continue;
      }
      const test = await this.prisma.test.create({
        data: {
          projectId: dto.projectId,
          name,
          code: winner.cand.code,
          type,
          endpoint: winner.cand.endpoint ?? null,
          category: (winner.cand.category as "functional" | "auth" | "error" | "boundary" | "security") ?? "functional",
          ...(winner.cand.plan ? { plan: winner.cand.plan as Prisma.InputJsonValue } : {}),
        },
      });
      created.push(toTest(test));
    }
    return {
      rounds: rounds.length,
      candidates: rounds.reduce((n, r) => n + r.length, 0),
      created: created.length,
      rejected,
      tests: created,
    };
  }

  async list(projectId?: string) {
    const rows = await this.prisma.test.findMany({
      where: projectId ? { projectId } : undefined,
      orderBy: { createdAt: "desc" },
    });
    return rows.map(toTest);
  }

  async get(id: string) {
    const t = await this.prisma.test.findUnique({ where: { id } });
    return t ? toTest(t) : null;
  }

  async getForRun(id: string) {
    const test = await this.prisma.test.findUnique({ where: { id } });
    if (!test) return null;
    const project = await this.prisma.project.findUnique({ where: { id: test.projectId } });
    return { test, project };
  }

  async discover(dto: DiscoverDto) {
    const project = await this.prisma.project.findUnique({ where: { id: dto.projectId } });
    if (!project) throw new NotFoundException(`project ${dto.projectId} not found`);
    const { discoverEndpoints } = await import("@ai-verify/codegen");
    return discoverEndpoints({
      intent: dto.intent,
      openapi: dto.openapi,
      baseUrl: project.baseUrl,
      probe: dto.probe ?? true,
      codePath: project.codePath ?? undefined,
    });
  }
}
