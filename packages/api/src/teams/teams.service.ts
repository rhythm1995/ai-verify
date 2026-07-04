import { Injectable } from "@nestjs/common";
import { PrismaService } from "../prisma/prisma.service";
import type { CreateTeamDto } from "./dto/create-team.dto";

@Injectable()
export class TeamsService {
  constructor(private readonly prisma: PrismaService) {}

  create(dto: CreateTeamDto) {
    return this.prisma.team.create({
      data: { name: dto.name, members: dto.members ?? [] },
    });
  }

  list() {
    return this.prisma.team.findMany({ orderBy: { createdAt: "desc" } });
  }

  get(id: string) {
    return this.prisma.team.findUnique({ where: { id } });
  }
}
