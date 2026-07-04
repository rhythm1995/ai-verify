import { Body, Controller, Get, Param, Post } from "@nestjs/common";
import { TeamsService } from "./teams.service";
import { CreateTeamDto } from "./dto/create-team.dto";

@Controller("teams")
export class TeamsController {
  constructor(private readonly svc: TeamsService) {}

  @Post()
  create(@Body() dto: CreateTeamDto) {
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
}
