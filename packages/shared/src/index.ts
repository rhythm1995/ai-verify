/**
 * @ai-verify/shared — pure types & contracts.
 *
 * Task 1.1: minimal Project type for the monorepo smoke test.
 * Full data models (Team/Test/Run/Step/Snapshot) land in Task 1.3.
 */

/** A service under test. Maps to one backend codebase + its public API. */
export interface Project {
  id: string;
  name: string;
  /** Base URL of the service under test (resolved at run time). */
  baseUrl: string;
}
