import jwt from "jsonwebtoken";
import type { AuthInjection } from "@ai-verify/executor";

/**
 * SPEC §6.6 — self-sign a test JWT (HS256) with the shared secret. The service
 * under test verifies it. P1 single path; Auth Agent (natural-language → rule)
 * lands in P2.
 */
export function signTestJwt(secret: string): AuthInjection {
  const token = jwt.sign({ sub: "ai-verify-runner", scope: "test" }, secret, {
    algorithm: "HS256",
  });
  return { headerName: "Authorization", tokenPrefix: "Bearer ", token };
}
