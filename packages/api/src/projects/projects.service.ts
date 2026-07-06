import { Injectable, NotFoundException } from "@nestjs/common";
import { Prisma } from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { toProject } from "../mappers";
import type { CreateProjectDto } from "./dto/create-project.dto";

@Injectable()
export class ProjectsService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * SPEC §6.0 — Auth Agent (C3). Compile a natural-language auth description
   * into a structured injection rule, persist it on the project, and return it.
   */
  async compileAuth(id: string, description: string) {
    const project = await this.prisma.project.findUnique({ where: { id } });
    if (!project) throw new NotFoundException(`project ${id} not found`);
    const { compileAuth } = await import("@ai-verify/codegen");
    const { injectionRule } = await compileAuth({ description });
    const authConfig = { authDescription: description, injectionRule } as unknown as Prisma.InputJsonValue;
    await this.prisma.project.update({ where: { id }, data: { authConfig } });
    return { projectId: id, authConfig };
  }

  async create(dto: CreateProjectDto) {
    const authConfig = dto.authSecret
      ? {
          authDescription: dto.authDescription ?? "self-sign HS256 Bearer",
          injectionRule: {
            injectAs: "authorization-header",
            headerName: "Authorization",
            tokenPrefix: "Bearer ",
            tokenSource: {
              kind: "self-sign",
              algorithm: "HS256",
              secret: dto.authSecret,
              claims: { sub: "ai-verify-runner" },
            },
          },
        }
      : { authDescription: dto.authDescription ?? "" };

    return toProject(await this.prisma.project.create({
      data: {
        teamId: dto.teamId,
        name: dto.name,
        baseUrl: dto.baseUrl,
        authConfig,
        discoveryConfig:
          dto.openapiUrl != null || dto.codeRepo != null
            ? {
                openapiUrl: dto.openapiUrl,
                codeRepo: dto.codeRepo,
                probeEnabled: dto.probeEnabled ?? true,
              }
            : undefined,
      },
    }));
  }

  async list() {
    return (await this.prisma.project.findMany({ orderBy: { createdAt: "desc" } })).map(toProject);
  }

  async get(id: string) {
    const p = await this.prisma.project.findUnique({ where: { id } });
    return p ? toProject(p) : null;
  }
}
