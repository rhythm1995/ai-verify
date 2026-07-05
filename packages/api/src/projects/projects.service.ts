import { Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import { toProject } from "../mappers";
import type { CreateProjectDto } from "./dto/create-project.dto";

@Injectable()
export class ProjectsService {
  constructor(private readonly prisma: PrismaService) {}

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
