import { Controller, Get, Param } from "@nestjs/common";
import { RunsService } from "./runs.service";

@Controller("runs")
export class RunsController {
  constructor(private readonly svc: RunsService) {}

  /** SPEC §5.1 — GET /api/v1/runs/{id}. Long-poll via ?waitSeconds added later. */
  @Get(":id")
  get(@Param("id") id: string) {
    return this.svc.get(id);
  }

  /** SPEC §5.1 / §6.3 — GET /api/v1/runs/{id}/failure — self-consistent bundle. */
  @Get(":id/failure")
  getFailure(@Param("id") id: string) {
    return this.svc.getFailure(id);
  }
}
