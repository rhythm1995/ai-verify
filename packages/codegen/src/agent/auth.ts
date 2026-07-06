import "dotenv/config";
import { getModel } from "@earendil-works/pi-ai/compat";
import { createAgent } from "./create-agent.js";

const PROVIDER = process.env.PROBE_PROVIDER ?? "openrouter";
const MODEL = process.env.PROBE_MODEL ?? "openai/gpt-4o-mini";

/**
 * SPEC §6.0 — Auth Agent (C3). Turns the接入方's natural-language auth
 * description into a structured injection rule stored on Project.authConfig and
 * consumed by resolveAuth at run time. Replaces a rigid authConfig schema with a
 * forgiving NL front-end.
 */

export interface CompiledAuthRule {
  injectAs: "header" | "cookie" | "query";
  headerName?: string;
  cookieName?: string;
  queryParam?: string;
  tokenPrefix: string;
  tokenSource: {
    /** self-sign = platform signs an HS256 JWT with the given secret (P1 supported). */
    kind: "self-sign" | "static" | "login-flow";
    secret?: string;
    staticToken?: string;
    tokenEndpoint?: string;
    fields?: Record<string, string>;
  };
}

export interface CompileAuthInput {
  description: string;
}

export async function compileAuth(input: CompileAuthInput): Promise<{ injectionRule: CompiledAuthRule; raw: string }> {
  const model = getModel(PROVIDER as never, MODEL);

  const systemPrompt = [
    "You compile a service-under-test's authentication description into a structured injection rule.",
    "The platform reads this rule to inject credentials into test runs. Output ONLY JSON:",
    '{"injectAs":"header"|"cookie"|"query","headerName"?: string,"cookieName"?: string,"queryParam"?: string,"tokenPrefix": string,"tokenSource":{"kind":"self-sign"|"static"|"login-flow","secret"?: string,"staticToken"?: string,"tokenEndpoint"?: string,"fields"?: object}}',
    "Rules:",
    '- "Bearer JWT signed with secret X" → self-sign, headerName "Authorization", tokenPrefix "Bearer ", tokenSource.kind "self-sign", secret "X".',
    '- "API key XYZ in X-API-Key header" → static, headerName "X-API-Key", tokenPrefix "", tokenSource.kind "static", staticToken "XYZ".',
    '- "POST username/password to /login, take token from response" → login-flow, tokenSource.kind "login-flow", tokenEndpoint "/login", fields {username,password}.',
    "No prose. No markdown fences.",
  ].join("\n");

  let out = "";
  const agent = createAgent({ systemPrompt, model, tools: [], onAssistantText: (t: string) => (out = t) });

  await agent.prompt(`Auth description:\n${input.description}`);

  const m = out.match(/\{[\s\S]*\}/);
  if (!m) throw new Error("auth agent produced no JSON");
  try {
    const rule = JSON.parse(m[0]) as CompiledAuthRule;
    return { injectionRule: rule, raw: out };
  } catch {
    throw new Error("auth agent produced invalid JSON");
  }
}
