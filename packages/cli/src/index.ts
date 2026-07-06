#!/usr/bin/env node
import { Command } from "commander";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { apiClient } from "./client";
import { VERIFY_SKILL, ONBOARD_SKILL } from "./skill-template";
import { ExitCode } from "@ai-verify/shared";

const program = new Command();
program
  .name("ai-verify")
  .description("Internal AI code verification platform CLI (SPEC §5.2)")
  .version("0.1.0")
  .option("--output <mode>", "json|text (text mode P3 later)", "json")
  .option("--api-url <url>", "API base URL (default $AI_VERIFY_API_URL)");

type Opts = Record<string, string | boolean | undefined>;

/**
 * C18 — exit-code contract. CLI mirrors API HTTP semantics:
 *   passed/success → 0, failed → 1, not-found → 4, validation/guard-blocked → 5,
 *   conflict → 6, timeout → 7, LLM-unreachable/codegen-failed → 12.
 * A run result's `status` field also drives the exit code so the agent verify
 * loop can branch on `$?`.
 */
function exitForError(err: Error & { statusCode?: number; body?: unknown }): number {
  switch (err.statusCode) {
    case 404: return ExitCode.NotFound;
    case 400: return ExitCode.ValidationError; // guard-blocked surfaces as 400
    case 409: return ExitCode.Conflict;
    case 504:
    case 408: return ExitCode.Timeout;
    case 503: return ExitCode.NonRetriable; // LLM gateway unreachable
    default: return ExitCode.Failed;
  }
}

function exitForResult(data: unknown): number {
  if (data && typeof data === "object" && "status" in data) {
    const s = (data as { status?: string }).status;
    if (s === "passed") return ExitCode.Success;
    if (s === "blocked") return ExitCode.ValidationError;
    if (s === "failed") return ExitCode.Failed;
  }
  return ExitCode.Success;
}

async function exec(fn: () => Promise<unknown>): Promise<void> {
  try {
    const data = await fn();
    process.stdout.write(JSON.stringify(data, null, 2) + "\n");
    process.exit(exitForResult(data));
  } catch (e) {
    const err = e as Error & { statusCode?: number; body?: unknown };
    process.stderr.write(`Error: ${err.message}\n`);
    if (err.body) process.stderr.write(JSON.stringify(err.body) + "\n");
    process.exit(exitForError(err));
  }
}

// ---- projects ----
const projects = program.command("projects").description("manage projects");
projects.command("list").action(async () => exec(() => apiClient().get("/projects")));
projects
  .command("create")
  .requiredOption("--team <id>")
  .requiredOption("--name <n>")
  .requiredOption("--url <base>")
  .option("--auth-secret <secret>", "HS256 self-sign secret")
  .action(async (o: Opts) => exec(() => apiClient().post("/projects", { teamId: o.team, name: o.name, baseUrl: o.url, authSecret: o.authSecret })));

// ---- tests ----
const tests = program.command("tests").description("manage tests");
tests.command("list").requiredOption("--project <id>").action(async (o: Opts) => exec(() => apiClient().get(`/tests?projectId=${o.project}`)));
tests
  .command("create")
  .requiredOption("--project <id>")
  .requiredOption("--name <n>")
  .requiredOption("--code-file <path>")
  .action(async (o: Opts) =>
    exec(() => apiClient().post("/tests", { projectId: o.project, name: o.name, code: readFileSync(String(o["codeFile"]), "utf8") })),
  );
tests
  .command("generate")
  .requiredOption("--project <id>")
  .requiredOption("--intent <text>")
  .action(async (o: Opts) => exec(() => apiClient().post("/tests/generate", { projectId: o.project, intent: o.intent })));

// ---- runs ----
const runs = program.command("runs").description("manage runs");
runs.command("trigger").requiredOption("--test <id>").action(async (o: Opts) => exec(() => apiClient().post(`/tests/${o.test}/runs`, {})));
runs.command("batch").requiredOption("--project <id>").action(async (o: Opts) => exec(() => apiClient().post("/runs/batch", { projectId: o.project })));
runs.command("get").requiredOption("--run <id>").action(async (o: Opts) => exec(() => apiClient().get(`/runs/${o.run}`)));
runs.command("rerun").requiredOption("--run <id>").action(async (o: Opts) => exec(() => apiClient().post(`/runs/${o.run}/rerun`, {})));
runs.command("failure").requiredOption("--run <id>").action(async (o: Opts) => exec(() => apiClient().get(`/runs/${o.run}/failure`)));

// ---- agent install (SPEC §5.3) ----
const agent = program.command("agent").description("install skills for coding agents");
agent
  .command("install")
  .argument("<target>", "claude | cursor | codex | cline | antigravity")
  .option("--dir <path>", "project root to install into", ".")
  .action((target: string, o: Opts) => {
    const dir = String(o.dir ?? ".");
    const skills = [
      { slug: "verify", name: "ai-verify-verify", body: VERIFY_SKILL },
      { slug: "onboard", name: "ai-verify-onboard", body: ONBOARD_SKILL },
    ];
    // target → per-skill output path + optional wrapper.
    const pathFor = (t: string, skillName: string): { path: string; wrap?: (s: string) => string } | null => {
      const descLine = (body: string) => (body.split("\n")[1] ?? "").replace(/^description:\s*/, "");
      switch (t) {
        case "claude": return { path: `.claude/skills/${skillName}/SKILL.md` };
        case "cursor": return { path: `.cursor/rules/${skillName}.mdc`, wrap: (s) => `---\ndescription: ${descLine(s)}\nalwaysApply: false\n---\n${s}` };
        case "cline": return { path: `.clinerules/${skillName}.md` };
        case "antigravity": return { path: `.agents/skills/${skillName}/SKILL.md` };
        case "codex": return { path: "AGENTS.md" }; // single aggregate file
        default: return null;
      }
    };
    if (!pathFor(target, "x")) {
      process.stderr.write(`unknown target: ${target}\n`);
      process.exit(ExitCode.ValidationError);
    }
    const written: string[] = [];
    if (target === "codex") {
      // codex uses one AGENTS.md — concatenate both skills.
      const full = `${dir}/AGENTS.md`;
      mkdirSync(dir, { recursive: true });
      writeFileSync(full, skills.map((s) => s.body).join("\n\n---\n\n"));
      written.push(full);
    } else {
      for (const s of skills) {
        const t = pathFor(target, s.name)!;
        const full = `${dir}/${t.path}`;
        const body = t.wrap ? t.wrap(s.body) : s.body;
        mkdirSync(full.split("/").slice(0, -1).join("/"), { recursive: true });
        writeFileSync(full, body);
        written.push(full);
      }
    }
    process.stdout.write(`installed ${skills.length} ai-verify skills [${target}] ->\n  ${written.join("\n  ")}\n`);
    process.exit(0);
  });

program.parseAsync(process.argv);
