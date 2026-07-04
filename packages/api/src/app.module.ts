import { Module } from "@nestjs/common";
import { HealthController } from "./health/health.controller";
import { PrismaModule } from "./prisma/prisma.module";
import { StorageModule } from "./storage/storage.module";
import { TeamsModule } from "./teams/teams.module";
import { ProjectsModule } from "./projects/projects.module";
import { TestsModule } from "./tests/tests.module";
import { RunsModule } from "./runs/runs.module";

@Module({
  imports: [PrismaModule, StorageModule, TeamsModule, ProjectsModule, TestsModule, RunsModule],
  controllers: [HealthController],
})
export class AppModule {}
