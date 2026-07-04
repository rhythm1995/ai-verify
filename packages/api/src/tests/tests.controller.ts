import { Body, Controller, Get, NotFoundException, Param, Post, Query } from "@nestjs/common";
import { TestsService } from "./tests.service";
import { RunsService } from "../runs/runs.service";
import { CreateTestDto } from "./dto/create-test.dto";
import { GenerateTestsDto } from "./dto/generate-tests.dto";
import { DiscoverDto } from "./dto/discover.dto";
import { TriggerRunDto } from "../runs/dto/trigger-run.dto";

@Controller("tests")
export class TestsController {
  constructor(
    private readonly svc: TestsService,
    private readonly runs: RunsService,
  ) {}

  @Post()
  create(@Body() dto: CreateTestDto) {
    return this.svc.create(dto);
  }

  /** SPEC §6.4 — POST /api/v1/tests/generate — codegen intent → tests. */
  @Post("generate")
  generate(@Body() dto: GenerateTestsDto) {
    return this.svc.generate(dto);
  }

  /** SPEC §6.4 — POST /api/v1/tests/discover — Discovery Agent. */
  @Post("discover")
  discover(@Body() dto: DiscoverDto) {
    return this.svc.discover(dto);
  }

  @Get()
  list(@Query("projectId") projectId?: string) {
    return this.svc.list(projectId);
  }

  @Get(":id")
  get(@Param("id") id: string) {
    return this.svc.get(id);
  }

  /** SPEC §5.1 — POST /api/v1/tests/{testId}/runs — trigger a run. */
  @Post(":id/runs")
  async trigger(@Param("id") id: string, @Body() dto: TriggerRunDto) {
    const forRun = await this.svc.getForRun(id);
    if (!forRun?.test) throw new NotFoundException(`test ${id} not found`);
    if (!forRun.project) throw new NotFoundException(`project for test ${id} not found`);
    return this.runs.createRun(forRun.test, forRun.project, dto?.idempotencyKey);
  }
}
