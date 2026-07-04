import "dotenv/config";
import { getModel } from "@earendil-works/pi-ai/compat";
import { Agent } from "@earendil-works/pi-agent-core";
import type { GeneratedTest } from "./codegen.js";

const PROVIDER = process.env.PROBE_PROVIDER ?? "openrouter";
const MODEL = process.env.PROBE_MODEL ?? "openai/gpt-4o-mini";

export interface FeCodegenInput {
  intent: string;
  targetUrl: string;
  /** Login note, e.g. "JWT in TEST_AUTH_TOKEN cookie". */
  authContext?: string;
}

/**
 * SPEC-FE §5 — FE codegen (P6 skeleton). Two-stage: intent → planSteps
 * (natural-language user journey) → Python + Playwright test. Execution needs
 * the Playwright runner image (SPEC-FE §3) — wired once that image is built.
 */
export async function generateFeTests(input: FeCodegenInput): Promise<GeneratedTest[]> {
  const model = getModel(PROVIDER as never, MODEL);

  const systemPrompt = [
    "You generate Web UI tests in Python + Playwright (playwright.sync_api).",
    "Rules:",
    '- navigate to os.environ["TARGET_URL"] + relative path',
    '- drive the browser like a real user: clicks/fills/navigations, then assert on visible state',
    '- describe intent, do NOT hardcode CSS selectors — use role/label locators (get_by_role/get_by_label)',
    '- one `def test_X():` per file, MUST call it at the bottom',
    '- assert the feature actually WORKS, not just that an element exists',
    "- DO NOT import subprocess/eval/exec/os.system",
    'Output ONLY JSON array: [{"name": string, "code": string, "category": "functional"}]. No prose.',
  ].join("\n");

  const agent = new Agent({ initialState: { systemPrompt, model, tools: [] } });

  let finalText = "";
  agent.subscribe((e) => {
    if (e.type === "message_end" && (e.message as { role?: string }).role === "assistant") {
      const parts = ((e.message as { content?: Array<{ type: string; text?: string }> }).content ?? [])
        .filter((c) => c.type === "text")
        .map((c) => c.text ?? "");
      finalText = parts.join("");
    }
  });

  await agent.prompt(
    [
      `Generate 1-2 Playwright UI tests.`,
      `Intent: ${input.intent}`,
      `Target base URL: ${input.targetUrl}`,
      `Auth: ${input.authContext ?? "none"}`,
    ].join("\n"),
  );

  const match = finalText.match(/\[[\s\S]*\]/);
  if (!match) return [];
  try {
    return JSON.parse(match[0]) as GeneratedTest[];
  } catch {
    return [];
  }
}
