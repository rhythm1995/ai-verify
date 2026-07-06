import type { AuthInjection } from "@ai-Verify/executor";
import { signTestJwt } from "./jwt-signer";

/**
 * SPEC §6.6 — resolve a Project.authConfig into a concrete AuthInjection the
 * executor pushes into the container env. P1 supports the `self-sign` rule
 * (Auth Agent produces richer rules — C3). Shared by runs.service (run path)
 * and tests.service (guard smoke path).
 */
export interface InjectionRule {
  injectAs: string;
  headerName: string;
  tokenPrefix: string;
  tokenSource?: { kind: string; secret?: string };
}

export function resolveAuth(authConfig: unknown): AuthInjection | undefined {
  if (!authConfig || typeof authConfig !== "object") return undefined;
  const rule = (authConfig as { injectionRule?: InjectionRule }).injectionRule;
  if (!rule || rule.tokenSource?.kind !== "self-sign" || !rule.tokenSource.secret) return undefined;
  return signTestJwt(rule.tokenSource.secret);
}
