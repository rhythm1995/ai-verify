import type { Project, Run, Test } from "@prisma/client";

/** Map Prisma rows (id) to SPEC wire types (projectId/testId/runId). */
export const toProject = (p: Project) => ({
  projectId: p.id,
  teamId: p.teamId,
  name: p.name,
  baseUrl: p.baseUrl,
  authConfig: p.authConfig,
  uiAuthConfig: p.uiAuthConfig,
  discoveryConfig: p.discoveryConfig,
  codePath: p.codePath,
  createdAt: p.createdAt,
});

export const toTest = (t: Test) => ({
  testId: t.id,
  projectId: t.projectId,
  name: t.name,
  code: t.code,
  codeVersion: t.codeVersion,
  endpoint: t.endpoint,
  category: t.category,
  produces: t.produces,
  needs: t.needs,
  setup: t.setup,
  type: t.type,
  createdAt: t.createdAt,
  updatedAt: t.updatedAt,
});

export const toRun = (r: Run) => ({
  runId: r.id,
  testId: r.testId,
  projectId: r.projectId,
  status: r.status,
  source: r.source,
  codeVersion: r.codeVersion,
  snapshotId: r.snapshotId,
  idempotencyKey: r.idempotencyKey,
  error: r.error,
  failureKind: r.failureKind,
  logs: r.logs,
  createdAt: r.createdAt,
  startedAt: r.startedAt,
  finishedAt: r.finishedAt,
});
