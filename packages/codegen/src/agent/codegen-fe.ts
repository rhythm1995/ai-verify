import "dotenv/config";
import { getModel } from "@earendil-works/pi-ai/compat";
import { Agent } from "@earendil-works/pi-agent-core";
import type { GeneratedTest } from "./codegen.js";

const PROVIDER = process.env.PROBE_PROVIDER ?? "openrouter";
const MODEL = process.env.PROBE_MODEL ?? "openai/gpt-4o-mini";

export interface FeCodegenInput {
  intent: string;
  targetUrl: string;
  authContext?: string;
}

interface FePlan {
  name: string;
  steps: { type: "action" | "assertion"; description: string }[];
}

/**
 * SPEC-FE §5 — two-stage FE codegen: intent → planSteps → Playwright code.
 * Plan first (editable), then code. TestSprite-style: describe intent, not selectors.
 */
export async function generateFeTests(input: FeCodegenInput): Promise<GeneratedTest[]> {
  const plans = await fePlan(input);
  if (plans.length === 0) return [];
  return feCodeFromPlan(input, plans);
}

async function fePlan(input: FeCodegenInput): Promise<FePlan[]> {
  const model = getModel(PROVIDER as never, MODEL);
  const systemPrompt = [
    "You write UI test PLANS (not code). Describe a user journey as ordered steps.",
    "Rules: one verb per step; describe intent not selectors; final step(s) are assertions",
    'on visible state. Output ONLY JSON array: [{"name": string, "steps": [{"type":"action"|"assertion","description": string}]}].',
  ].join("\n");
  const agent = new Agent({ initialState: { systemPrompt, model, tools: [] } });
  let out = "";
  agent.subscribe((e) => {
    if (e.type === "message_end" && (e.message as { role?: string }).role === "assistant") {
      out = ((e.message as { content?: Array<{ type: string; text?: string }> }).content ?? [])
        .filter((c) => c.type === "text").map((c) => c.text ?? "").join("");
    }
  });
  await agent.prompt(`Plan 1-2 UI tests. Intent: ${input.intent}\nTarget: ${input.targetUrl}\nAuth: ${input.authContext ?? "none"}`);
  const m = out.match(/\[[\s\S]*\]/);
  if (!m) return [];
  try { return JSON.parse(m[0]) as FePlan[]; } catch { return []; }
}

async function feCodeFromPlan(input: FeCodegenInput, plans: FePlan[]): Promise<GeneratedTest[]> {
  const model = getModel(PROVIDER as never, MODEL);
  const systemPrompt = [
    "You turn a UI test PLAN into Python + Playwright (playwright.sync_api).",
    "Rules: read base URL from os.environ['TARGET_URL']; use role/label locators (get_by_role/get_by_label);",
    "one def test_X(): per file, MUST call it at the bottom; assert visible state from the plan;",
    "do NOT import subprocess/eval/exec/os.system.",
    // C14 + C16: every test uses the ai-verify runtime for browserAuth + artifact capture.
    "MANDATORY structure — import the runtime, drive via its context, capture on failure:",
    "  from aiverify_runtime import start, capture_on_failure",
    "  from playwright.sync_api import sync_playwright",
    "  import os",
    "  def test_X():",
    "      with sync_playwright() as p:",
    "          browser, context, page = start(p, os.environ['TARGET_URL'])",
    "          try:",
    "              page.goto(os.environ['TARGET_URL'] + '/path')",
    "              ... # actions + assertions",
    "          except Exception:",
    "              capture_on_failure(context, page)  # writes screenshot/DOM/trace to /artifacts",
    "              raise",
    "          finally:",
    "              browser.close()",
    "  test_X()",
    "Do NOT call page.goto with a hardcoded absolute URL; build from TARGET_URL.",
    'Output ONLY JSON array: [{"name": string, "code": string, "category": "functional"}].',
  ].join("\n");
  const agent = new Agent({ initialState: { systemPrompt, model, tools: [] } });
  let out = "";
  agent.subscribe((e) => {
    if (e.type === "message_end" && (e.message as { role?: string }).role === "assistant") {
      out = ((e.message as { content?: Array<{ type: string; text?: string }> }).content ?? [])
        .filter((c) => c.type === "text").map((c) => c.text ?? "").join("");
    }
  });
  await agent.prompt(
    `Target: ${input.targetUrl}\nAuth: ${input.authContext ?? "none"}\nPlans:\n${JSON.stringify(plans)}\nGenerate Playwright code for each plan, using the mandatory aiverify_runtime structure.`,
  );
  const m = out.match(/\[[\s\S]*\]/);
  if (!m) return [];
  try { return JSON.parse(m[0]) as GeneratedTest[]; } catch { return []; }
}
