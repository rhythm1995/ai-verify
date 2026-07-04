/**
 * How the platform authenticates against a protected service under test.
 * The integrating team writes a natural-language `authDescription`;
 * the Auth Agent derives a structured `injectionRule` (cached).
 * See SPEC §4 / §6.6.
 */

export type TokenSource =
  | {
      kind: "self-sign";
      algorithm: "HS256";
      secret: string;
      claims: Record<string, string>;
    }
  | { kind: "static"; token: string }
  | { kind: "fetch"; url: string };

export type InjectionPoint = "authorization-header" | "custom-header" | "cookie";

export interface InjectionRule {
  injectAs: InjectionPoint;
  headerName: string;
  tokenPrefix: string;
  tokenSource: TokenSource;
}

export interface AuthConfig {
  /** Natural-language description from the integrating team. */
  authDescription: string;
  /** Structured rule derived by the Auth Agent; cached on the project. */
  injectionRule?: InjectionRule;
}

export interface DiscoveryConfig {
  openapiUrl?: string;
  codeRepo?: string;
  probeEnabled: boolean;
}

/** A service under test. */
export interface Project {
  projectId: string;
  teamId: string;
  name: string;
  /** Base URL of the service under test. */
  baseUrl: string;
  authConfig: AuthConfig;
  discoveryConfig?: DiscoveryConfig;
  createdAt: string;
}
