# ai-verify-platform

Internal AI code verification platform — BE (API testing) first. See `../SPEC.md` and `../SPEC-FE.md`.

## Status: P1 (BE verify-loop skeleton) — ✅ complete

End-to-end loop is live locally:

```
create test (guard 5-stage validates)
  → trigger run
  → DockerExecutor (sandboxed container per test, JWT-injected)
  → on failure: Diagnose Agent (pi-agent-core + OpenRouter) reads trace → rootCause/fix/confidence
  → GET /runs/{id}/failure → self-consistent bundle (single snapshotId)
```

Verified scenarios:
- guard: rejects `os.system` / `subprocess` / `eval` / `import torch` / missing-assert / syntax-error (stage `ast`); degenerate asserts (stage `quality`).
- executor: `assert 1+1==2` → passed; `assert 1==2` → failed (Docker-isolated, read-only/cap-drop/no-new-privileges/mem-cpu limits).
- demo + JWT: protected `POST /todos` test passes via self-signed HS256 injection.
- diagnose: `assert 1==2` → `{failureKind:"assertion", confidence:"high", rootCause:..., recommendedFix:...}`.
- bundle: `GET /runs/{id}/failure` → snapshotId + verdict + diag.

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

## Out of P1 scope (see SPEC §1.5)

codegen (Discovery/Codegen agents), durable suite + DAG, CLI + skills, Next.js dashboard, FE/UI testing.
