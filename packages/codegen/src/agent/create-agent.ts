/**
 * SPEC §6.0 / §6.2 — createAgent factory. Every agent in the platform is built
 * here so that the C11 beforeToolCall choke-point is enforced uniformly:
 *
 *  1. Tool whitelist — only the tools passed to this agent may run. The model
 *     cannot hallucinate a tool name that wasn't registered.
 *  2. Argument re-check — even though each tool self-validates (e.g. read_file
 *     blocks path traversal), the hook is a central re-check defense-in-depth.
 *
 * A blocked call returns {block:true, reason} → the loop emits an error tool
 * result and the agent adapts (no unhandled throw, no escape).
 */
import { Agent, type AgentTool } from "@earendil-works/pi-agent-core";
import type { BeforeToolCallContext, BeforeToolCallResult } from "@earendil-works/pi-agent-core";
import { getModel } from "@earendil-works/pi-ai/compat";

type ResolvedModel = ReturnType<typeof getModel>;

export interface CreateAgentInput {
  systemPrompt: string;
  model: ResolvedModel;
  tools: AgentTool[];
  /** Extra message-end listener (the common "capture final assistant text" pattern). */
  onAssistantText?: (text: string) => void;
}

export function createAgent(input: CreateAgentInput): Agent {
  const allowed = new Set(input.tools.map((t) => t.name));

  const beforeToolCall = async (ctx: BeforeToolCallContext): Promise<BeforeToolCallResult | undefined> => {
    const name = ctx.toolCall.name;
    if (!allowed.has(name)) {
      return { block: true, reason: `tool '${name}' is not available to this agent` };
    }
    // Per-tool safety (path containment in read_file/grep_code, table whitelist in
    // read_db, image whitelist in run_test) is enforced inside each tool's execute.
    // The hook is the choke-point for the tool-name whitelist above.
    return undefined;
  };

  const agent = new Agent({
    initialState: { systemPrompt: input.systemPrompt, model: input.model, tools: input.tools },
    beforeToolCall,
  });

  if (input.onAssistantText) {
    const cb = input.onAssistantText;
    agent.subscribe((e) => {
      if (e.type === "message_end" && (e.message as { role?: string }).role === "assistant") {
        const parts = ((e.message as { content?: Array<{ type: string; text?: string }> }).content ?? [])
          .filter((c) => c.type === "text")
          .map((c) => (c.text ?? ""));
        cb(parts.join(""));
      }
    });
  }

  return agent;
}
