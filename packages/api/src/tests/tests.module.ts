import { Module } from "@nestjs/common";
import { TestsController } from "./tests.controller";
import { TestsService } from "./tests.service";
import { RunsModule } from "../runs/runs.module";

@Module({
  imports: [RunsModule],
  controllers: [TestsController],
  providers: [TestsService],
})
export class TestsModule {}
