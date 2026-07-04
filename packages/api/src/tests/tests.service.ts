import { BadRequestException, Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { guardPipeline } from "@ai-verify/guard";
import type { CreateTestDto } from "./dto/create-test.dto";
import type { GenerateTestsDto } from "./dto/generate-tests.dto";
import type { DiscoverDto } from "./dto/discover.dto";

@Injectable()
export class TestsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateTestDto) {
    // SPEC §6.2 — guard pipeline runs before a test enters the suite.
    const guard = await guardPipeline(dto.code, (dto.type as "backend" | "frontend") ?? "backend");
    if (!guard.passed) {
      throw new BadRequestException({ stage: guard.failedStage, errors: guard.errors });
    }
    const project = await this.prisma.project.findUnique({ where: { id: dto.projectId } });
    if (!project) throw new NotFoundException(`project ${dto.projectId} not found`);
    return this.prisma.test.create({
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
    });
  }

  /** SPEC §6.4 — codegen intent → Python tests, each guard-validated before save. */
  async generate(dto: GenerateTestsDto) {
    const project = await this.prisma.project.findUnique({ where: { id: dto.projectId } });
    if (!project) throw new NotFoundException(`project ${dto.projectId} not found`);

    const type = (dto.type as "backend" | "frontend") ?? "backend";
    const isFe = type === "frontend";
    const mod = await import("@ai-verify/codegen");
    const generated = isFe
      ? await mod.generateFeTests({
          intent: dto.intent,
          targetUrl: project.baseUrl,
        })
      : await mod.generateTests({
          intent: dto.intent,
          targetUrl: project.baseUrl,
          endpoint: dto.endpoint,
          authContext: project.authConfig ? JSON.stringify(project.authConfig) : undefined,
        });

    const created = [];
    const rejected: { name: string; stage: string; errors: string[] }[] = [];
    for (const t of generated) {
      const guard = await guardPipeline(t.code, type);
      if (!guard.passed) {
        rejected.push({ name: t.name, stage: guard.failedStage ?? "?", errors: guard.errors });
        continue;
      }
      const test = await this.prisma.test.create({
        data: {
          projectId: dto.projectId,
          name: t.name,
          code: t.code,
          type,
          endpoint: t.endpoint ?? null,
          category: t.category ?? "functional",
        },
      });
      created.push(test);
    }
    return { generated: generated.length, created: created.length, rejected, tests: created };
  }

  list(projectId?: string) {
    return this.prisma.test.findMany({
      where: projectId ? { projectId } : undefined,
      orderBy: { createdAt: "desc" },
    });
  }

  /** SPEC §6.4 — Discovery Agent: intent + OpenAPI + probe -> endpoints. */
  async discover(dto: DiscoverDto) {
    const project = await this.prisma.project.findUnique({ where: { id: dto.projectId } });
    if (!project) throw new NotFoundException(`project ${dto.projectId} not found`);
    const { discoverEndpoints } = await import("@ai-verify/codegen");
    return discoverEndpoints({
      intent: dto.intent,
      openapi: dto.openapi,
      baseUrl: project.baseUrl,
      probe: dto.probe ?? true,
    });
  }

  get(id: string) {
    return this.prisma.test.findUnique({ where: { id } });
  }

  async getForRun(id: string) {
    const test = await this.prisma.test.findUnique({ where: { id } });
    if (!test) return null;
    const project = await this.prisma.project.findUnique({ where: { id: test.projectId } });
    return { test, project };
  }
}
