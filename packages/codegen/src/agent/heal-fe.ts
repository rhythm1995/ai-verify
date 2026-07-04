import "dotenv/config";
import { getModel } from "@earendil-works/pi-ai/compat";
import { Agent } from "@earendil-works/pi-agent-core";

const PROVIDER = process.env.PROBE_PROVIDER ?? "openrouter";
const MODEL = process.env.PROBE_MODEL ?? "openai/gpt-4o-mini";

export interface HealFeInput {
  code: string;
  trace: string;
  targetUrl: string;
}

/**
 * SPEC-FE §10 — auto-heal skeleton. Given a failing Playwright test + its trace,
 * produce a healed version (re-derive locators against the current DOM described
 * in the trace). Real TestSprite-style heal re-decides at run time; this P7
 * version regenerates the code from the failure trace.
 */
export async function healFeCode(input: HealFeInput): Promise<string> {
  const model = getModel(PROVIDER as never, MODEL);
  const systemPrompt = [
    "You heal a failing Python + Playwright test. The failure trace shows what broke",
    "(usually a UI selector/locator that drifted). Re-derive robust locators (role/label)",
    "and keep the same intent. Output ONLY the Python code, no prose, no markdown fences.",
  ].join(" ");
  const agent = new Agent({ initialState: { systemPrompt, model, tools: [] } });

  let out = "";
  agent.subscribe((e) => {
    if (e.type === "message_end" && (e.message as { role?: string }).role === "assistant") {
      out = ((e.message as { content?: Array<{ type: string; text?: string }> }).content ?? [])
        .filter((c) => c.type === "text").map((c) => c.text ?? "").join("");
    }
  });

  await agent.prompt(
    [
      `Target: ${input.targetUrl}`,
      `Failing code:\n${input.code}`,
      `Failure trace:\n${input.trace.slice(0, 4000)}`,
      "Output the healed Python code only.",
    ].join("\n"),
  );

  // strip markdown fences if present
  return out.replace(/^```python\n?/m, "").replace(/```\s*$/m, "").trim();
}
