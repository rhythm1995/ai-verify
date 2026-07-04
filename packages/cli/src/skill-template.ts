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
