/** The verify skill handed to coding agents (SPEC §5.3). */
export const VERIFY_SKILL = `---
name: ai-verify-verify
description: Verify AI-generated backend code by running real isolated tests via the ai-verify platform. Use after writing or changing backend code, before claiming a task done.
---

# AI-Verify Verification Loop

After you write or change backend code, verify it with the ai-verify platform
before reporting the task done. Spec review and unit tests catch correctness;
only running a real test against the live target catches what breaks for a user.

## Setup (one-time)
- \`ai-verify --version\` installed?
- \`AI_VERIFY_API_URL\` set (or --api-url)?

## The loop
1. **Find the project**: \`ai-verify projects list\`
2. **Is the behavior already covered?** → \`ai-verify runs batch --project <id>\`
   (replays the project's durable suite).
3. **New behavior?** → \`ai-verify tests generate --project <id> --intent "<what to test>"\`,
   then \`ai-verify runs trigger --test <id>\`.
4. **On failure** → \`ai-verify runs failure --run <id>\` → read \`rootCause\` +
   \`recommendedFix\` + \`confidence\`. Fix the code, then \`ai-verify runs rerun --run <id>\`.

## Rules
- Run at least one test to a terminal verdict (passed/failed) before claiming done.
- Tests run in an isolated container against the project's live target URL.
- Read the failure bundle, but DON'T auto-fix blindly on the LLM's recommendation —
  verify the rootCause against the actual code first.
- High-confidence diagnoses are usually right; low-confidence → investigate.
`;

/** C12 — the onboard skill: first-run project setup walkthrough. */
export const ONBOARD_SKILL = `---
name: ai-verify-onboard
description: Onboard a new service onto the ai-verify verification platform. Use when wiring up a project for the first time (team, project, auth, demo target).
---

# AI-Verify Onboarding

Walk a service owner through connecting their service to ai-verify exactly once.
Each step ends with a checkable artifact; do not skip ahead.

## 1. Team + project
- \`ai-verify projects list\` — does a project for this service already exist?
- If not: pick a team id, then create the project:
  \`ai-verify projects create --team <id> --name "<service>" --url "<base URL>"\`
- Record the returned \`projectId\`.

## 2. Auth (if the service requires it)
- Describe the service's auth in one natural-language line, e.g.
  "Bearer JWT signed with secret X" or "API key abc in X-API-Key header".
- POST it to \`/api/v1/projects/<projectId>/auth/compile\` — the Auth Agent
  compiles it into a structured injection rule stored on the project.
- Re-check: a generated test that hits a protected endpoint should pass auth.

## 3. Smoke the durable suite
- \`ai-verify runs batch --project <projectId>\` — runs every existing test.
- Expected on first run: few/no tests yet. That's fine; the next step seeds them.

## 4. Seed initial tests
- \`ai-verify tests generate --project <projectId> --intent "<the core happy path>"\`.
- Confirm a passing run exists: \`ai-verify runs get --run <runId>\`.

## Done when
- \`projectId\` recorded, auth (if any) compiles, at least one test passes.
- Install the verify skill (\`ai-verify agent install claude\`) so the coding
  agent runs the verify loop after every code change.
`;

