# ai-verify-platform

Internal AI code verification platform — BE (API testing) first. See `../SPEC.md` and `../SPEC-FE.md`.

## Status: P1–P7 complete

| Phase | Status | What |
|---|---|---|
| P1 BE verify loop | ✅ | guard + executor + diagnose + failure bundle |
| P2 codegen + suite | ✅ | intent→Python tests, run-all batch, rerun |
| P3 CLI + skills + frontend v1 | ✅ | `ai-verify` CLI, agent install, Next.js dashboard |
| P4 frontend generate | ✅ | /generate page |
| P5 FE execution | ✅ | Playwright fe-runner image, Chromium in container |
| P6 FE codegen | ✅ | intent → plan → Playwright (two-stage) |
| extras | ✅ | minio trace upload, DAG wave + captured vars, Discovery Agent (OpenAPI/intent+probe), FE plan two-stage |
| P7 auto-heal | ✅ (simplified) | POST /runs/{id}/auto-heal — heal failed FE test from trace + rerun |

End-to-end loop is live locally:

```
create test (guard 5-stage validates)
  → trigger run
  → DockerExecutor (sandboxed container per test, JWT-injected) [BE: runner image / FE: fe-runner Playwright]
  → on failure: Diagnose Agent (pi-agent-core + OpenRouter) reads trace → rootCause/fix/confidence
  → GET /runs/{id}/failure → self-consistent bundle (single snapshotId)
```

## Layout

- `packages/shared` — types & contracts
- `packages/api` — NestJS HTTP API (teams/projects/tests/runs)
- `packages/guard` — 5-stage validation (Python AST via spawnSync + heuristics)
- `packages/executor` — Docker test-runner (per-test isolated container)
- `packages/diagnose` — pi-agent-core Diagnose Agent (ESM, reached via dynamic import)
- `runner-image` — Python sandbox image (requests + pytest)
- `demo-target` — Express service under test (CRUD /todos behind HS256 JWT)

## Quickstart (local docker)

```bash
cp .env.example .env          # fill OPENROUTER_API_KEY
docker compose up -d mysql minio demo

# runner image (proxy must be bypassed in this env)
docker build --build-arg http_proxy= --build-arg https_proxy= \
             -t ai-verify/runner:latest runner-image/

pnpm install
pnpm --filter @ai-verify/api prisma:generate
pnpm --filter @ai-verify/api prisma:push
pnpm --filter @ai-verify/shared --filter @ai-verify/executor \
     --filter @ai-verify/guard --filter @ai-verify/diagnose build
pnpm --filter @ai-verify/api build

cd packages/api && node dist/main.js     # API on :3001; demo on :3002
```

## End-to-end check

```bash
# pass: protected-endpoint test via JWT
python3 /tmp/e2e.py        # (script creates team→project(testSecret)→test→run; expect passed)
# fail + diagnose + bundle
python3 /tmp/e2e_fail.py   # assert 1==2 → failed; GET /runs/{id}/failure → bundle
```

## Notes on completeness

- Discovery Agent uses OpenAPI text + intent + live probe (route-code source-scan is a future enhancement; the contract is in place).
- DAG wave scheduling is role-based (setup→test→teardown) + produces/needs topological; captured vars flow via `CAPTURED_<var>` env. Variable type/contract validation is a future refinement.
- auto-heal regenerates the test from the failure trace (simplified); run-time selector re-deciding (TestSprite's exact approach) is the long-form version.
- minio uploads raw trace text; binary artifacts (screenshots/video) are a future addition.
