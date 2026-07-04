/** A team — multi-team isolation boundary. */
export interface Team {
  teamId: string;
  name: string;
  /** Member user ids. */
  members: string[];
  createdAt: string;
}
