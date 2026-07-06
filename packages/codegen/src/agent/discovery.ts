import "dotenv/config";
import { Type, getModel } from "@earendil-works/pi-ai/compat";
import { buildTools, type ToolsCtx } from "./tools/index.js";
import { createAgent } from "./create-agent.js";

const PROVIDER = process.env.PROBE_PROVIDER ?? "openrouter";
const MODEL = process.env.PROBE_MODEL ?? "openai/gpt-4o-mini";

export interface DiscoveredEndpoint {
  method: string;
  path: string;
  description?: string;
  authRequired?: boolean;
  discoveryNote?: string;
}

export interface DiscoveryInput {
  intent?: string;
  openapi?: string;
  baseUrl?: string;
  probe?: boolean;
  /** Local path to the project's source code — enables route-code scanning (C9). */
  codePath?: string;
}

/**
 * SPEC §6.0 / §6.4 — Discovery Agent. Multi-signal: route code (grep_code) +
 * OpenAPI text + intent + optional live probe. Output is the union of discovered
 * endpoints with notes on inconsistencies (SPEC §6.4 — route-code-wins, recorded
 * in discoveryNotes).
 */
export async function discoverEndpoints(input: DiscoveryInput): Promise<{ endpoints: DiscoveredEndpoint[]; discoveryNotes: string[] }> {
  const model = getModel(PROVIDER as never, MODEL);

  const toolsCtx: ToolsCtx = {
    openapi: input.openapi,
    ...(input.codePath ? { projectRoot: input.codePath } : {}),
  };
  // http_probe isn't a file/code tool; append it ad-hoc when baseUrl + probe.
  const tools = buildTools(toolsCtx);
  if (input.baseUrl && input.probe) {
    tools.push({
      name: "http_probe",
      label: "HTTP Probe",
      description: "GET a URL under the target base to confirm it responds. Pass a path like '/health'.",
      parameters: Type.Object({ path: Type.String({ description: "path under base URL, e.g. /health" }) }),
      execute: async (_id: string, params: unknown) => {
        try {
          const path = (params as { path: string }).path;
          const url = input.baseUrl!.replace(/\/$/, "") + path;
          const r = await fetch(url, { method: "GET", signal: AbortSignal.timeout(5000) });
          return { content: [{ type: "text" as const, text: `${url} -> ${r.status}` }], details: { status: r.status } };
        } catch (e) {
          return { content: [{ type: "text" as const, text: `probe failed: ${String(e)}` }], details: {} };
        }
      },
    });
  }

  const systemPrompt = [
    "You discover API endpoints. Signals (priority: route code > OpenAPI > intent > probe):",
    input.codePath
      ? "- use grep_code to scan the source for route definitions (e.g. '@Controller|app\\.get|router\\.|@app\\.route|@Get|@Post'). route-code-wins: a route in code that's missing from OpenAPI is still a real endpoint."
      : "- (no source code available; rely on OpenAPI + intent + probe)",
    input.openapi ? "- use read_openapi to read the OpenAPI document." : "",
    "- use http_probe to confirm an endpoint responds.",
    "Output ONLY JSON:",
    '{"endpoints":[{"method":"GET"|"POST"|"PUT"|"DELETE","path": string,"description"?: string,"authRequired"?: boolean}], "discoveryNotes": [string]}.',
    "discoveryNotes records inconsistencies (route in code but not OpenAPI, ambiguous from intent, unprobeable). Be concise.",
  ].filter(Boolean).join("\n");

  let out = "";
  const agent = createAgent({ systemPrompt, model, tools, onAssistantText: (t: string) => (out = t) });

  await agent.prompt(
    [
      `Intent: ${input.intent ?? "(none)"}`,
      input.openapi ? "OpenAPI is available via the read_openapi tool." : "(no OpenAPI provided)",
      input.codePath ? `Source code at project root: ${input.codePath} (use grep_code / read_file)` : "(no source code)",
      input.baseUrl ? `Base URL (probe available): ${input.baseUrl}` : "(no base URL)",
      "Discover the endpoints. Scan code first if available, cross-check OpenAPI, probe the obvious ones to confirm.",
    ].join("\n"),
  );

  const m = out.match(/\{[\s\S]*\}/);
  if (!m) return { endpoints: [], discoveryNotes: ["no JSON produced"] };
  try {
    const parsed = JSON.parse(m[0]) as { endpoints?: DiscoveredEndpoint[]; discoveryNotes?: string[] };
    return { endpoints: parsed.endpoints ?? [], discoveryNotes: parsed.discoveryNotes ?? [] };
  } catch {
    return { endpoints: [], discoveryNotes: ["invalid JSON"] };
  }
}
