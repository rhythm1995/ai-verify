import "dotenv/config";
import { getModel } from "@earendil-works/pi-ai/compat";
import { Agent } from "@earendil-works/pi-agent-core";

const PROVIDER = process.env.PROBE_PROVIDER ?? "openrouter";
const MODEL = process.env.PROBE_MODEL ?? "openai/gpt-4o-mini";

export interface CodegenInput {
  intent: string;
  targetUrl: string;
  authContext?: string;
  endpoint?: string;
  openapiSnippet?: string;
}

export interface GeneratedTest {
  name: string;
  code: string;
  endpoint?: string;
  category: "functional" | "auth" | "error" | "boundary" | "security";
}

/**
 * SPEC §6.0 / §6.4 — Codegen Agent. P2 MVP: intent (natural language) + auth
 * context → 1-3 Python tests. Multi-signal (OpenAPI/code/probe) discovery is
 * the Discovery Agent's job (added next).
 */
export async function generateTests(input: CodegenInput): Promise<GeneratedTest[]> {
  const model = getModel(PROVIDER as never, MODEL);

  const systemPrompt = [
    "You generate BE API tests in Python (requests + pytest, stdlib only).",
    "Rules:",
    '- read target base URL from os.environ["TARGET_URL"]',
    '- if auth required, header = os.environ.get("TEST_AUTH_HEADER","Authorization"); value = os.environ.get("TEST_AUTH_PREFIX","Bearer ")+os.environ.get("TEST_AUTH_TOKEN","")',
    "- one `def test_X():` per file, MUST call it at the bottom",
    "- assert on status code AND a response body field",
    "- DO NOT import subprocess/eval/exec/os.system; allowed imports: requests, json, os, sys, datetime",
    "- Python booleans/None are True/False/None (capitalized); NEVER true/false/null (that is JSON, it crashes Python)",
    'Output ONLY a JSON array: [{"name": string, "code": string, "endpoint"?: string, "category": "functional"|"auth"|"error"|"boundary"|"security"}]. No prose.',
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
      `Generate 1-3 tests.`,
      `Intent: ${input.intent}`,
      `Target base URL: ${input.targetUrl}`,
      `Auth: ${input.authContext ?? "none"}`,
      `Endpoint: ${input.endpoint ?? "(discover from intent)"}`,
      input.openapiSnippet ? `OpenAPI: ${input.openapiSnippet}` : "",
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
