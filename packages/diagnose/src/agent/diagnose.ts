import "dotenv/config";
import { Type, getModel } from "@earendil-works/pi-ai/compat";
import { Agent, type AgentTool } from "@earendil-works/pi-agent-core";

const PROVIDER = process.env.PROBE_PROVIDER ?? "openrouter";
const MODEL = process.env.PROBE_MODEL ?? "openai/gpt-4o-mini";

export interface DiagnosisInput {
  testSource: string;
  rawOutput: string;
  targetUrl: string;
  error?: string;
}

export interface Diagnosis {
  rootCause: string;
  recommendedFix: string;
  failureKind: "assertion" | "timeout" | "exception" | "product-bug";
  confidence: "high" | "medium" | "low";
}

/**
 * SPEC §6.3 / §6.0 — Diagnose Agent. Reads the failed run's trace + test source
 * via tools and returns root-cause + fix + confidence. Guard's confidence (§6.2 ⑤)
 * is derived from this on the API side.
 */
export async function diagnoseFailure(input: DiagnosisInput): Promise<Diagnosis> {
  const model = getModel(PROVIDER as never, MODEL);

  const readTrace: AgentTool = {
    name: "read_trace",
    label: "Read Trace",
    description: "Read the run's raw stdout/stderr/trace output.",
    parameters: Type.Object({}),
    execute: async () => ({
      content: [{ type: "text" as const, text: input.rawOutput.slice(0, 8000) || "(empty)" }],
      details: {},
    }),
  };
  const readTestSource: AgentTool = {
    name: "read_test_source",
    label: "Read Test Source",
    description: "Read the Python test code that was executed.",
    parameters: Type.Object({}),
    execute: async () => ({
      content: [{ type: "text" as const, text: input.testSource || "(empty)" }],
      details: {},
    }),
  };

  const agent = new Agent({
    initialState: {
      systemPrompt:
        "You diagnose a failing API test. Use read_trace and read_test_source to inspect. " +
        'Output ONLY a JSON object: {"rootCause": string, "recommendedFix": string, ' +
        '"failureKind": "assertion"|"timeout"|"exception"|"product-bug", "confidence": "high"|"medium"|"low"}.',
      model,
      tools: [readTrace, readTestSource],
    },
  });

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
    `Test against ${input.targetUrl} failed. executor error: ${input.error ?? "n/a"}. ` +
      "Call read_trace and read_test_source, then output the JSON diagnosis.",
  );

  const match = finalText.match(/\{[\s\S]*\}/);
  if (!match) {
    return {
      rootCause: finalText.slice(0, 500) || "no diagnosis produced",
      recommendedFix: "",
      failureKind: "exception",
      confidence: "low",
    };
  }
  try {
    return JSON.parse(match[0]) as Diagnosis;
  } catch {
    return {
      rootCause: finalText.slice(0, 500),
      recommendedFix: "",
      failureKind: "exception",
      confidence: "low",
    };
  }
}
