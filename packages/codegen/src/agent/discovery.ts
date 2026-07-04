import "dotenv/config";
import { Type, getModel } from "@earendil-works/pi-ai/compat";
import { Agent, type AgentTool } from "@earendil-works/pi-agent-core";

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
}

/**
 * SPEC §6.0 / §6.4 — Discovery Agent. Multi-signal: OpenAPI text + intent +
 * optional live probe. Output is the union of discovered endpoints with notes
 * on inconsistencies (SPEC §6.4 — route-code-wins, recorded in discoveryNotes).
 */
export async function discoverEndpoints(input: DiscoveryInput): Promise<{ endpoints: DiscoveredEndpoint[]; discoveryNotes: string[] }> {
  const model = getModel(PROVIDER as never, MODEL);

  const tools: AgentTool[] = [];
  if (input.baseUrl && input.probe) {
    tools.push({
      name: "http_probe",
      label: "HTTP Probe",
      description: "GET a URL under the target base to confirm it responds. Pass a path like '/health'.",
      parameters: Type.Object({ path: Type.String({ description: "path under base URL, e.g. /health" }) }),
      execute: async (_id, params) => {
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
    "You discover API endpoints. Use http_probe to confirm endpoints respond. Output ONLY JSON:",
    '{"endpoints":[{"method":"GET"|"POST"|"PUT"|"DELETE","path": string,"description"?: string,"authRequired"?: boolean}], "discoveryNotes": [string]}.',
    "discoveryNotes records inconsistencies (e.g. ambiguous from intent, unprobeable). Be concise.",
  ].join("\n");

  const agent = new Agent({ initialState: { systemPrompt, model, tools } });

  let out = "";
  agent.subscribe((e) => {
    if (e.type === "message_end" && (e.message as { role?: string }).role === "assistant") {
      out = ((e.message as { content?: Array<{ type: string; text?: string }> }).content ?? [])
        .filter((c) => c.type === "text").map((c) => c.text ?? "").join("");
    }
  });

  await agent.prompt(
    [
      `Intent: ${input.intent ?? "(none)"}`,
      input.openapi ? `OpenAPI:\n${input.openapi.slice(0, 6000)}` : "(no OpenAPI provided)",
      input.baseUrl ? `Base URL (probe available): ${input.baseUrl}` : "(no base URL)",
      "Discover the endpoints. Probe the obvious ones to confirm.",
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
