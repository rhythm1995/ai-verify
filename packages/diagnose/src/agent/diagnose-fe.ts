import "dotenv/config";
import { Type, getModel } from "@earendil-works/pi-ai/compat";
import { Agent, type AgentTool } from "@earendil-works/pi-agent-core";

const PROVIDER = process.env.PROBE_PROVIDER ?? "openrouter";
const MODEL = process.env.PROBE_MODEL ?? "openai/gpt-4o-mini";

export interface FeDiagnosisInput {
  testSource: string;
  rawOutput: string;
  targetUrl: string;
  error?: string;
  /** Textual DOM snapshot at failure (if captured). */
  domSnapshot?: string;
}

export interface FeDiagnosis {
  rootCause: string;
  recommendedFix: string;
  /** FE failure classification — the core of SPEC-FE §10. */
  failureKind: "ui-drift" | "product-bug" | "plan-quality" | "timeout" | "exception";
  confidence: "high" | "medium" | "low";
}

/**
 * SPEC-FE §10 / §6.0 — FE Diagnose Agent (C17). Reads the trace + DOM snapshot +
 * Playwright test source and classifies the failure:
 *   - ui-drift: UI changed but the flow's intent still holds (button renamed,
 *     component swapped, copy tweaked) → not a product regression.
 *   - product-bug: the feature is genuinely broken (missing, erroring, 404).
 *   - plan-quality: the plan was too vague for the test to test the right thing.
 * This drives the auto-heal vs report-bug vs refine-plan split.
 */
export async function diagnoseFeFailure(input: FeDiagnosisInput): Promise<FeDiagnosis> {
  const model = getModel(PROVIDER as never, MODEL);

  const readTrace: AgentTool = {
    name: "read_trace",
    label: "Read Trace",
    description: "Read the run's raw stdout/stderr/trace.",
    parameters: Type.Object({}),
    execute: async () => ({
      content: [{ type: "text" as const, text: input.rawOutput.slice(0, 8000) || "(empty)" }],
      details: {},
    }),
  };
  const readDom: AgentTool = {
    name: "read_dom",
    label: "Read DOM",
    description: "Read the DOM snapshot captured at the failure point.",
    parameters: Type.Object({}),
    execute: async () => ({
      content: [{ type: "text" as const, text: (input.domSnapshot ?? "(no DOM snapshot)").slice(0, 8000) }],
      details: {},
    }),
  };
  const readTestSource: AgentTool = {
    name: "read_test_source",
    label: "Read Test Source",
    description: "Read the Playwright test code.",
    parameters: Type.Object({}),
    execute: async () => ({
      content: [{ type: "text" as const, text: input.testSource || "(empty)" }],
      details: {},
    }),
  };

  const systemPrompt = [
    "You diagnose a FAILING Playwright UI test and CLASSIFY it. Read the trace, DOM snapshot, and test source.",
    'Output ONLY JSON: {"rootCause": string, "recommendedFix": string, "failureKind": "ui-drift"|"product-bug"|"plan-quality"|"timeout"|"exception", "confidence": "high"|"medium"|"low"}.',
    "Classification rules:",
    "- ui-drift: the element/flow is still functionally present but a selector/copy/structure changed (e.g. button renamed, layout shifted but action reachable). NOT a product bug — regenerate the test.",
    "- product-bug: the feature is actually broken (element gone, JS error, 4xx/5xx, broken image, action no-op). Report it.",
    "- plan-quality: the test's plan was ambiguous so it didn't test the intended behavior (e.g. asserts only presence, vague step). Refine the plan.",
    "- timeout/exception: infrastructure (page timeout, navigation error) — pick when no UI semantics are involved.",
  ].join("\n");

  const agent = new Agent({
    initialState: { systemPrompt, model, tools: [readTrace, readDom, readTestSource] },
  });

  let finalText = "";
  agent.subscribe((e) => {
    if (e.type === "message_end" && (e.message as { role?: string }).role === "assistant") {
      const parts = ((e.message as { content?: Array<{ type: string; text?: string }> }).content ?? [])
        .filter((c) => c.type === "text")
        .map((c) => (c.text ?? ""));
      finalText = parts.join("");
    }
  });

  await agent.prompt(
    `UI test against ${input.targetUrl} failed. executor error: ${input.error ?? "n/a"}. ` +
      "Call read_trace, read_dom (if available), and read_test_source, then output the JSON diagnosis.",
  );

  const match = finalText.match(/\{[\s\S]*\}/);
  if (!match) {
    return { rootCause: finalText.slice(0, 500) || "no diagnosis", recommendedFix: "", failureKind: "exception", confidence: "low" };
  }
  try {
    return JSON.parse(match[0]) as FeDiagnosis;
  } catch {
    return { rootCause: finalText.slice(0, 500), recommendedFix: "", failureKind: "exception", confidence: "low" };
  }
}
