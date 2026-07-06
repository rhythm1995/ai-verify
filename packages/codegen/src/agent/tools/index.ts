/**
 * SPEC §6.0 — shared Agent tool set. Each tool is a factory over a ToolsCtx;
 * agents pick the subset they need via buildTools(). Tools are pure TS (no LLM),
 * so they are deterministic and sandboxable.
 *
 * C11 beforeToolCall lives in createAgent (../create-agent.ts) and re-checks the
 * safety invariants (path containment, table whitelist, image whitelist) before
 * each execute — defense in depth on top of the per-tool checks here.
 */
import { Type } from "@earendil-works/pi-ai/compat";
import type { AgentTool } from "@earendil-works/pi-agent-core";
import { readFile } from "node:fs/promises";
import { relative, resolve, sep } from "node:path";
import { spawn } from "node:child_process";

export interface ToolsCtx {
  /** Repo root for read_file/grep_code. Tools refuse paths outside this. */
  projectRoot?: string;
  /** OpenAPI document text (read_openapi). */
  openapi?: string;
  /** Read-only DB access (read_db). */
  db?: { allowedTables: string[]; query: (table: string, filter: Record<string, unknown>, limit: number) => Promise<unknown[]> };
  /** Run a test once — codegen self-iteration (run_test). */
  executor?: { allowedImages: string[]; run: (spec: Record<string, unknown>) => Promise<{ status: string; rawOutput: string }> };
  /** Read a minio artifact by snapshotId (read_artifact). */
  artifactReader?: (snapshotId: string, name: string) => Promise<string>;
}

/** Reject path traversal: resolved path must stay under root. Returns null if escapes. */
export function safePath(root: string, p: string): string | null {
  const resolved = resolve(root, p);
  const rel = relative(root, resolved);
  // relative() returns a path starting with ".." iff `resolved` is outside `root`.
  if (rel === ".." || rel.startsWith(`..${sep}`)) return null;
  return resolved;
}

/** read_file — read a file under projectRoot (path-traversal blocked). */
export function readFileTool(root: string): AgentTool {
  return {
    name: "read_file",
    label: "Read File",
    description: "Read a UTF-8 text file under the project root. Path is relative to the project root; traversal outside is blocked.",
    parameters: Type.Object({
      path: Type.String({ description: "project-relative path, e.g. src/routes/users.ts" }),
      maxBytes: Type.Optional(Type.Number({ description: "cap bytes read (default 64KB)" })),
    }),
    execute: async (_id, params) => {
      const { path, maxBytes } = params as { path: string; maxBytes?: number };
      const full = safePath(root, path);
      if (!full) return { content: [{ type: "text", text: `blocked: path escapes project root` }], details: { blocked: true } };
      try {
        const buf = await readFile(full, { encoding: "utf8" });
        const cap = maxBytes ?? 65536;
        const text = buf.length > cap ? buf.slice(0, cap) + "\n[...truncated]" : buf;
        return { content: [{ type: "text", text }], details: { path } };
      } catch (e) {
        return { content: [{ type: "text", text: `read failed: ${e instanceof Error ? e.message : String(e)}` }], details: {} };
      }
    },
  };
}

/** grep_code — ripgrep the project root for a pattern (route/code scanning). */
export function grepCodeTool(root: string): AgentTool {
  return {
    name: "grep_code",
    label: "Grep Code",
    description: "Search the project source with ripgrep. Use to find route definitions, handler symbols, etc. Returns matching lines with file:line.",
    parameters: Type.Object({
      pattern: Type.String({ description: "ripgrep regex, e.g. '@Controller|app\\.get|@app\\.route'" }),
      glob: Type.Optional(Type.String({ description: "file glob, e.g. '*.ts' or 'src/**/*.py'" })),
      maxMatches: Type.Optional(Type.Number({ description: "cap (default 50)" })),
    }),
    execute: async (_id, params) => {
      const { pattern, glob, maxMatches } = params as { pattern: string; glob?: string; maxMatches?: number };
      const args = ["--no-heading", "-n", "--max-filesize", "2M", "-e", pattern];
      if (glob) args.push("-g", glob);
      args.push(root);
      const out = await new Promise<string>((resolveP) => {
        const child = spawn("rg", args, { cwd: root });
        let stdout = "";
        child.stdout.on("data", (d) => (stdout += d.toString()));
        child.on("error", () => resolveP("")); // rg missing
        child.on("close", () => resolveP(stdout));
      });
      if (!out) return { content: [{ type: "text", text: "(ripgrep unavailable or no matches; install rg or broaden pattern)" }], details: {} };
      const lines = out.split("\n").filter(Boolean).slice(0, maxMatches ?? 50);
      return { content: [{ type: "text", text: lines.join("\n") }], details: { matches: lines.length } };
    },
  };
}

/** read_openapi — hand the agent the OpenAPI text (no path traversal — in-memory). */
export function readOpenapiTool(openapi: string): AgentTool {
  return {
    name: "read_openapi",
    label: "Read OpenAPI",
    description: "Read the project's OpenAPI document. No parameters.",
    parameters: Type.Object({}),
    execute: async () => ({ content: [{ type: "text", text: openapi.slice(0, 12000) }], details: {} }),
  };
}

/** read_db — read-only query against a whitelisted table set. */
export function readDbTool(db: NonNullable<ToolsCtx["db"]>): AgentTool {
  return {
    name: "read_db",
    label: "Read DB",
    description: "Read-only SELECT on a whitelisted table. Writes are blocked.",
    parameters: Type.Object({
      table: Type.String({ description: "table name (must be in whitelist)" }),
      filter: Type.Optional(Type.Record(Type.String(), Type.Unknown())),
      limit: Type.Optional(Type.Number({ description: "row cap (default 10, max 50)" })),
    }),
    execute: async (_id, params) => {
      const { table, filter, limit } = params as { table: string; filter?: Record<string, unknown>; limit?: number };
      if (!db.allowedTables.includes(table)) {
        return { content: [{ type: "text", text: `blocked: table '${table}' not in whitelist` }], details: { blocked: true } };
      }
      const rows = await db.query(table, filter ?? {}, Math.min(limit ?? 10, 50));
      return { content: [{ type: "text", text: JSON.stringify(rows, null, 2) }], details: { rows: rows.length } };
    },
  };
}

/** run_test — codegen self-iteration: run a candidate test in the sandbox once. */
export function runTestTool(exec: NonNullable<ToolsCtx["executor"]>): AgentTool {
  return {
    name: "run_test",
    label: "Run Test",
    description: "Run a candidate test once in the sandbox executor for self-iteration. Image must be whitelisted.",
    parameters: Type.Object({
      code: Type.String({ description: "python test source" }),
      targetUrl: Type.String(),
      image: Type.Optional(Type.String()),
    }),
    execute: async (_id, params) => {
      const { code, targetUrl, image } = params as { code: string; targetUrl: string; image?: string };
      if (image && !exec.allowedImages.includes(image)) {
        return { content: [{ type: "text", text: `blocked: image '${image}' not whitelisted` }], details: { blocked: true } };
      }
      const res = await exec.run({ code, targetUrl, image });
      return { content: [{ type: "text", text: `status=${res.status}\n${res.rawOutput.slice(0, 4000)}` }], details: { status: res.status } };
    },
  };
}

/** read_artifact — read a minio artifact (screenshot/trace/etc) by snapshotId. */
export function readArtifactTool(reader: NonNullable<ToolsCtx["artifactReader"]>): AgentTool {
  return {
    name: "read_artifact",
    label: "Read Artifact",
    description: "Read a stored artifact (trace, DOM snapshot, etc) by snapshotId + name.",
    parameters: Type.Object({
      snapshotId: Type.String(),
      name: Type.String({ description: "artifact name, e.g. 'trace.txt' or 'dom.html'" }),
    }),
    execute: async (_id, params) => {
      const { snapshotId, name } = params as { snapshotId: string; name: string };
      try {
        const text = await reader(snapshotId, name);
        return { content: [{ type: "text", text: text.slice(0, 12000) }], details: {} };
      } catch (e) {
        return { content: [{ type: "text", text: `read failed: ${e instanceof Error ? e.message : String(e)}` }], details: {} };
      }
    },
  };
}

/** Build a tool subset from ctx — only tools whose required ctx slot is present. */
export function buildTools(ctx: ToolsCtx): AgentTool[] {
  const tools: AgentTool[] = [];
  if (ctx.projectRoot) {
    tools.push(readFileTool(ctx.projectRoot));
    tools.push(grepCodeTool(ctx.projectRoot));
  }
  if (ctx.openapi) tools.push(readOpenapiTool(ctx.openapi));
  if (ctx.db) tools.push(readDbTool(ctx.db));
  if (ctx.executor) tools.push(runTestTool(ctx.executor));
  if (ctx.artifactReader) tools.push(readArtifactTool(ctx.artifactReader));
  return tools;
}
