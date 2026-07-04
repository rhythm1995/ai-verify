import { Module } from "@nestjs/common";
import { RunsController } from "./runs.controller";
import { RunsService } from "./runs.service";
import { DockerExecutor, TEST_EXECUTOR } from "@ai-verify/executor";

@Module({
  controllers: [RunsController],
  providers: [
    RunsService,
    { provide: TEST_EXECUTOR, useClass: DockerExecutor },
  ],
  exports: [RunsService],
})
export class RunsModule {}
