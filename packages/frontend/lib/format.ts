import type { RunStatus } from "./api";

export type StatusTone = "success" | "warning" | "destructive" | "info" | "neutral";

/** Map a run status to a badge tone. */
export function runStatusTone(s: RunStatus | string | undefined): StatusTone {
  switch (s) {
    case "passed":
      return "success";
    case "failed":
      return "destructive";
    case "running":
      return "info";
    case "blocked":
      return "warning";
    case "queued":
    case "cancelled":
      return "neutral";
    default:
      return "neutral";
  }
}

/** Map a test category to a badge tone. */
export function categoryTone(c: string): StatusTone {
  switch (c) {
    case "auth":
      return "info";
    case "error":
      return "destructive";
    case "boundary":
      return "warning";
    case "security":
      return "info";
    default:
      return "neutral"; // functional
  }
}

const MIN = 60_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;

/** "3m ago" / "2h ago" / "4d ago", or "N/A" when missing/invalid. */
export function relativeTime(iso?: string): string {
  if (!iso) return "N/A";
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return "N/A";
  const diff = Date.now() - t;
  const abs = Math.abs(diff);
  if (abs < MIN) return "just now";
  if (abs < HOUR) return `${Math.round(diff / MIN)}m ago`;
  if (abs < DAY) return `${Math.round(diff / HOUR)}h ago`;
  return `${Math.round(diff / DAY)}d ago`;
}

/** Fixed-format absolute timestamp for hover/secondary display. */
export function formatDateTime(iso?: string): string {
  if (!iso) return "N/A";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Shorten an id for display: `run_abc123…` → `run_abc123`. */
export function shortId(id?: string, head = 12): string {
  if (!id) return "N/A";
  return id.length > head ? `${id.slice(0, head)}` : id;
}
