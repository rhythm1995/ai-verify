# ai-verify-platform

Internal AI code verification platform — BE (API testing) first. See `docs/SPEC.md`.

## Status

P1 (BE verify loop skeleton) — in progress.

## Layout

- `packages/shared` — pure types & contracts
- `packages/api` — NestJS HTTP API (planned)
- `packages/guard` — 5-stage validation layer (planned)
- `packages/executor` — Docker test-runner (planned)
- `packages/diagnose` — Pi agent diagnosis (planned)
- `runner-image` — Python sandbox Docker image (planned)
- `demo-target` — generated test target service (planned)

## Dev

```bash
npm install
npm test         # vitest run
npm run typecheck
```
