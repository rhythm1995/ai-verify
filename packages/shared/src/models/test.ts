/** Test categories (BE). See SPEC §4. */
export type TestCategory =
  | "functional"
  | "auth"
  | "error"
  | "boundary"
  | "security";

/** Role in the BE dependency DAG. See SPEC §6.5. */
export type SetupRole = "setup" | "test" | "teardown";

/** An executable test (Python requests+pytest). */
export interface Test {
  testId: string;
  projectId: string;
  name: string;
  /** Generated Python source. */
  code: string;
  /** Optimistic-concurrency etag. */
  codeVersion: string;
  /** Endpoint this test targets (best-effort). */
  endpoint?: string;
  category: TestCategory;
  /** Variables this test produces for downstream consumers. */
  produces: string[];
  /** Variables this test needs from upstream producers. */
  needs: string[];
  setup: SetupRole;
  createdAt: string;
  updatedAt: string;
}
