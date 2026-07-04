import { Module } from "@nestjs/common";
import { RunsController } from "./runs.controller";
import { RunsService } from "./runs.service";
import { MockExecutor } from "./mock-executor";
import { TEST_EXECUTOR } from "./executor.interface";

@Module({
  controllers: [RunsController],
  providers: [
    RunsService,
    { provide: TEST_EXECUTOR, useClass: MockExecutor },
  ],
  exports: [RunsService],
})
export class RunsModule {}
