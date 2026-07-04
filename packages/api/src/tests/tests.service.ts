import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import type { CreateTestDto } from "./dto/create-test.dto";

@Injectable()
export class TestsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(dto: CreateTestDto) {
    const project = await this.prisma.project.findUnique({ where: { id: dto.projectId } });
    if (!project) throw new NotFoundException(`project ${dto.projectId} not found`);
    return this.prisma.test.create({
      data: {
        projectId: dto.projectId,
        name: dto.name,
        code: dto.code,
        codeVersion: dto.codeVersion ?? "v1",
        endpoint: dto.endpoint ?? null,
        category: dto.category ?? "functional",
        produces: dto.produces ?? [],
        needs: dto.needs ?? [],
        setup: dto.setup ?? "test",
      },
    });
  }

  list(projectId?: string) {
    return this.prisma.test.findMany({
      where: projectId ? { projectId } : undefined,
      orderBy: { createdAt: "desc" },
    });
  }

  get(id: string) {
    return this.prisma.test.findUnique({ where: { id } });
  }

  /** Fetch code + target URL for the executor. */
  async getForRun(id: string) {
    const test = await this.prisma.test.findUnique({ where: { id } });
    if (!test) return null;
    const project = await this.prisma.project.findUnique({ where: { id: test.projectId } });
    return { test, project };
  }
}
