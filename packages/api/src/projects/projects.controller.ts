import { Body, Controller, Get, Param, Post } from "@nestjs/common";
import { ProjectsService } from "./projects.service";
import { CreateProjectDto } from "./dto/create-project.dto";

@Controller("projects")
export class ProjectsController {
  constructor(private readonly svc: ProjectsService) {}

  @Post()
  create(@Body() dto: CreateProjectDto) {
    return this.svc.create(dto);
  }

  @Get()
  list() {
    return this.svc.list();
  }

  @Get(":id")
  get(@Param("id") id: string) {
    return this.svc.get(id);
  }

  /** SPEC §6.0 — Auth Agent (C3): NL description → structured injection rule. */
  @Post(":id/auth/compile")
  compileAuth(@Param("id") id: string, @Body() body: { description: string }) {
    return this.svc.compileAuth(id, body.description ?? "");
  }
}
