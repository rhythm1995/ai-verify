/**
 * Task 1.7 — prove function-calling works through Pi + company LLM gateway
 * (OpenRouter, OpenAI-compatible) BEFORE building the Diagnose Agent on it.
 *
 * Run: pnpm --filter @ai-verify/diagnose probe
 * Env: OPENROUTER_API_KEY (loaded from root .env)
 */
import "dotenv/config";
import { Type, getModel } from "@earendil-works/pi-ai/compat";
import { Agent, type AgentTool } from "@earendil-works/pi-agent-core";

const PROVIDER = process.env.PROBE_PROVIDER ?? "openrouter";
const MODEL = process.env.PROBE_MODEL ?? "openai/gpt-4o-mini";

if (!process.env.OPENROUTER_API_KEY || process.env.OPENROUTER_API_KEY.startsWith("sk-or-v1-replace")) {
  console.error("FAIL: OPENROUTER_API_KEY not set (or still placeholder)");
  process.exit(12);
}

const getWeather: AgentTool = {
  name: "get_weather",
  label: "Get Weather",
  description: "Get the current weather for a city. Always use this for weather questions.",
  parameters: Type.Object({
    city: Type.String({ description: "City name" }),
  }),
  execute: async (_id, params) => ({
    content: [{ type: "text" as const, text: `Sunny, 25°C in ${params.city}` }],
  }),
};

const events: string[] = [];

async function main(): Promise<void> {
  const model = getModel(PROVIDER as never, MODEL);

  const agent = new Agent({
    initialState: {
      systemPrompt: "You answer weather questions. Always call the get_weather tool.",
      model,
      tools: [getWeather],
    },
  });

  agent.subscribe((e) => {
    if (e.type === "tool_execution_start") events.push(`tool_start:${e.toolName}`);
    if (e.type === "tool_execution_end") events.push(`tool_end:${e.toolName}`);
    if (e.type === "turn_end") events.push("turn_end");
    if (e.type === "message_end" && e.message && (e.message as { role?: string }).role === "assistant") {
      const parts = ((e.message as { content?: Array<{ type: string; text?: string }> }).content ?? [])
        .filter((c) => c.type === "text")
        .map((c) => c.text ?? "");
      if (parts.length) events.push(`assistant:${parts.join("").slice(0, 150)}`);
    }
  });

  await agent.prompt(
    "I need the weather in Tokyo. You MUST call the get_weather tool with city='Tokyo' before answering.",
  );

  const hadToolCall = events.some((x) => x.startsWith("tool_start"));
  console.log("PROVIDER:", PROVIDER, "| MODEL:", MODEL);
  console.log("EVENTS:", JSON.stringify(events));
  console.log("HAS_TOOL_CALL:", hadToolCall);
  console.log(hadToolCall ? "PASS: function-calling works on the gateway" : "FAIL: no tool call");
  process.exit(hadToolCall ? 0 : 1);
}

void main();
