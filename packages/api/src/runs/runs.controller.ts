import { Body, Controller, Get, Param, Post, Query } from "@nestjs/common";
import { RunsService } from "./runs.service";
import { BatchRunDto } from "./dto/batch-run.dto";

@Controller("runs")
export class RunsController {
  constructor(private readonly svc: RunsService) {}

  /** SPEC §5.1 — GET /api/v1/runs?projectId=&testId=&limit= — run history. */
  @Get()
  list(
    @Query("projectId") projectId?: string,
    @Query("testId") testId?: string,
    @Query("limit") limit?: string,
  ) {
    return this.svc.list({
      projectId,
      testId,
      limit: limit ? Number(limit) : undefined,
    });
  }

  /** SPEC §5.1 — GET /api/v1/runs/{id}. */
  @Get(":id")
  get(@Param("id") id: string) {
    return this.svc.get(id);
  }

  /** SPEC §6.5 — POST /api/v1/runs/batch — run every test in a project. */
  @Post("batch")
  batch(@Body() dto: BatchRunDto) {
    return this.svc.runAll(dto.projectId);
  }

  /** SPEC §5.1 — POST /api/v1/runs/{id}/rerun — replay. */
  @Post(":id/rerun")
  rerun(@Param("id") id: string) {
    return this.svc.rerun(id);
  }

  /** SPEC-FE §10 — POST /api/v1/runs/{id}/auto-heal — heal a failed FE test. */
  @Post(":id/auto-heal")
  autoHeal(@Param("id") id: string) {
    return this.svc.autoHeal(id);
  }

  /** SPEC §5.1 / §6.3 — GET /api/v1/runs/{id}/failure — self-consistent bundle. */
  @Get(":id/failure")
  getFailure(@Param("id") id: string) {
    return this.svc.getFailure(id);
  }

  /** GET /api/v1/runs/{id}/logs — live execution logs (observability). */
  @Get(":id/logs")
  getLogs(@Param("id") id: string) {
    return this.svc.getLogs(id);
  }
}
