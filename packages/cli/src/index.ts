#!/usr/bin/env node
import { Command } from "commander";
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { apiClient } from "./client";
import { VERIFY_SKILL } from "./skill-template";

const program = new Command();
program
  .name("ai-verify")
  .description("Internal AI code verification platform CLI (SPEC §5.2)")
  .version("0.1.0")
  .option("--output <mode>", "json|text (text mode P3 later)", "json")
  .option("--api-url <url>", "API base URL (default $AI_VERIFY_API_URL)");

type Opts = Record<string, string | boolean | undefined>;

async function exec(fn: () => Promise<unknown>): Promise<void> {
  try {
    const data = await fn();
    process.stdout.write(JSON.stringify(data, null, 2) + "\n");
    process.exit(0);
  } catch (e) {
    const err = e as Error & { statusCode?: number; body?: unknown };
    process.stderr.write(`Error: ${err.message}\n`);
    if (err.body) process.stderr.write(JSON.stringify(err.body) + "\n");
    process.exit(1);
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
    const targets: Record<string, { path: string; wrap?: (s: string) => string }> = {
      claude: { path: ".claude/skills/ai-verify-verify/SKILL.md" },
      cursor: { path: ".cursor/rules/ai-verify-verify.mdc", wrap: (s) => "---\ndescription: " + s.split("\n")[1] + "\nalwaysApply: false\n---\n" + s },
      cline: { path: ".clinerules/ai-verify-verify.md" },
      antigravity: { path: ".agents/skills/ai-verify-verify/SKILL.md" },
      codex: { path: "AGENTS.md" },
    };
    const t = targets[target];
    if (!t) {
      process.stderr.write(`unknown target: ${target}\n`);
      process.exit(5);
    }
    const full = `${dir}/${t.path}`;
    const body = t.wrap ? t.wrap(VERIFY_SKILL) : VERIFY_SKILL;
    mkdirSync(full.split("/").slice(0, -1).join("/"), { recursive: true });
    writeFileSync(full, body);
    process.stdout.write(`installed ai-verify-verify skill -> ${full}\n`);
    process.exit(0);
  });

program.parseAsync(process.argv);
