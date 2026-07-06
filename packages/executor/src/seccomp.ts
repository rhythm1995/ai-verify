import { join } from "node:path";
import { existsSync } from "node:fs";

/** Resolve the seccomp profile path for a runner type. Returns null if absent. */
const SECCOMP_DIR = join(__dirname, "..", "seccomp");

export function seccompProfilePath(type: "be" | "fe"): string | null {
  const file = join(SECCOMP_DIR, type === "fe" ? "aiverify-fe.json" : "aiverify-be.json");
  return existsSync(file) ? file : null;
}
