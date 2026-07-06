import "dotenv/config";
import { getModel } from "@earendil-works/pi-ai/compat";
import { createAgent } from "./create-agent.js";

const PROVIDER = process.env.PROBE_PROVIDER ?? "openrouter";
const MODEL = process.env.PROBE_MODEL ?? "openai/gpt-4o-mini";

export interface CodegenInput {
  intent: string;
  targetUrl: string;
  authContext?: string;
  endpoint?: string;
  openapiSnippet?: string;
}

export interface PlanStep {
  name: string;
  endpoint?: string;
  category: "functional" | "auth" | "error" | "boundary" | "security";
  request: string;
  expect: string;
}

export interface GeneratedTest {
  name: string;
  code: string;
  endpoint?: string;
  category: "functional" | "auth" | "error" | "boundary" | "security";
  /** The plan step this test implements (C8 two-stage). */
  plan?: PlanStep;
}

/**
 * SPEC §6.0 / §6.4 — Codegen Agent, two-stage (C8): intent → plan (structured
 * steps) → code (requests). The plan is editable/cacheable; code is regenerated
 * from it. Multi-signal discovery is the Discovery Agent's job.
 */
export async function generateTests(input: CodegenInput): Promise<GeneratedTest[]> {
  const { candidates } = await generateTestCandidates(input, 1);
  return candidates[0] ?? [];
}

const RULES = [
  "You generate BE API tests in Python (requests + pytest, stdlib only).",
  '- read target base URL from os.environ["TARGET_URL"]',
  '- if auth required, header = os.environ.get("TEST_AUTH_HEADER","Authorization"); value = os.environ.get("TEST_AUTH_PREFIX","Bearer ")+os.environ.get("TEST_AUTH_TOKEN","")',
  "- one `def test_X():` per file, MUST call it at the bottom",
  "- assert on status code AND a response body field",
  "- DO NOT import subprocess/eval/exec/os.system; allowed imports: requests, json, os, sys, datetime, numpy, scipy",
  "- Python booleans/None are True/False/None (capitalized); NEVER true/false/null (that is JSON, it crashes Python)",
];

/** Stage 1: plan the tests as structured steps (no code yet). */
export async function bePlan(input: CodegenInput): Promise<PlanStep[]> {
  const model = getModel(PROVIDER as never, MODEL);
  const systemPrompt = [
    ...RULES,
    'You PLAN tests (no code). Output ONLY a JSON array of steps:',
    '[{"name": string, "endpoint"?: string, "category": "functional"|"auth"|"error"|"boundary"|"security", "request": string (what the test sends), "expect": string (what it asserts)}]. 1-3 steps. No prose.',
  ].join("\n");

  let out = "";
  const agent = createAgent({ systemPrompt, model, tools: [], onAssistantText: (t: string) => (out = t) });
  await agent.prompt(
    [
      `Plan 1-3 tests.`,
      `Intent: ${input.intent}`,
      `Auth: ${input.authContext ?? "none"}`,
      `Endpoint: ${input.endpoint ?? "(discover from intent)"}`,
      input.openapiSnippet ? `OpenAPI: ${input.openapiSnippet}` : "",
    ].join("\n"),
  );
  const m = out.match(/\[[\s\S]*\]/);
  if (!m) return [];
  try {
    return JSON.parse(m[0]) as PlanStep[];
  } catch {
    return [];
  }
}

/** Stage 2: generate Python code from a plan (one round). */
export async function beCodeFromPlan(steps: PlanStep[], input: CodegenInput, variant = 0): Promise<GeneratedTest[]> {
  if (steps.length === 0) return [];
  const model = getModel(PROVIDER as never, MODEL);
  const systemPrompt = [
    ...RULES,
    'Output ONLY a JSON array, one entry per plan step:',
    '[{"name": string, "code": string, "endpoint"?: string, "category": string}]. code is the full Python file. No prose.',
  ].join("\n");

  let out = "";
  const agent = createAgent({ systemPrompt, model, tools: [], onAssistantText: (t: string) => (out = t) });
  await agent.prompt(
    [
      `Generate Python code for each plan step${variant > 0 ? ` (variant #${variant + 1}, take a different angle)` : ""}.`,
      `Target base URL: ${input.targetUrl}`,
      `Plan:\n${JSON.stringify(steps, null, 2)}`,
    ].join("\n"),
  );
  const m = out.match(/\[[\s\S]*\]/);
  if (!m) return [];
  let parsed: { name: string; code: string; endpoint?: string; category?: string }[];
  try {
    parsed = JSON.parse(m[0]);
  } catch {
    return [];
  }
  // Re-attach the matching plan step by name for traceability.
  return parsed.map((p) => ({
    name: p.name,
    code: p.code,
    endpoint: p.endpoint,
    category: (p.category as GeneratedTest["category"]) ?? "functional",
    plan: steps.find((s) => s.name === p.name),
  }));
}

/**
 * SPEC §6.2 ④ — multi-generate: plan once, then run stage-2 `n` times for
 * diversity. Caller scores each candidate via guard and selects the best per name.
 */
export async function generateTestCandidates(
  input: CodegenInput,
  n = 3,
): Promise<{ plan: PlanStep[]; candidates: GeneratedTest[][] }> {
  const plan = await bePlan(input);
  const rounds: GeneratedTest[][] = [];
  for (let i = 0; i < Math.max(1, n); i++) {
    rounds.push(await beCodeFromPlan(plan, input, i));
  }
  return { plan, candidates: rounds };
}
