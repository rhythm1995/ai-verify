"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  ArrowLeft,
  Ban,
  CircleAlert,
  CircleCheck,
  Clock,
  ExternalLink,
  Hourglass,
  LoaderCircle,
  Play,
  TriangleAlert,
} from "lucide-react";
import { apiGet, ApiError, type FailureBundle, type Run, type RunStatus } from "@/lib/api";
import { formatDateTime, relativeTime, runStatusTone, shortId } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Separator } from "@/components/ui/separator";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { cn } from "@/lib/utils";

type Single =
  | { status: "loading" }
  | { status: "error"; error: string }
  | { status: "data"; data: Run | null };

type BundleState =
  | { status: "loading" }
  | { status: "data"; data: FailureBundle | null }
  | { status: "none" };

export default function RunPage() {
  const params = useParams<{ id: string }>();
  const id = params.id;

  const [run, setRun] = useState<Single>({ status: "loading" });
  const [bundle, setBundle] = useState<BundleState>({ status: "loading" });
  const [logs, setLogs] = useState<string>("");

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setRun({ status: "loading" });
    setBundle({ status: "loading" });

    async function poll() {
      try {
        const data = await apiGet<Run>(`/api/v1/runs/${id}`);
        if (cancelled) return;
        setRun({ status: "data", data: data ?? null });
        apiGet<{ logs: string }>(`/api/v1/runs/${id}/logs`)
          .then((l) => !cancelled && setLogs(l.logs ?? ""))
          .catch(() => {});
        const st = data?.status;
        if (data && (st === "queued" || st === "running")) {
          // keep refreshing until terminal
          timer = setTimeout(poll, 1500);
        } else if (data?.status === "failed") {
          apiGet<FailureBundle>(`/api/v1/runs/${id}/failure`)
            .then((b) => !cancelled && setBundle({ status: "data", data: b ?? null }))
            .catch(() => !cancelled && setBundle({ status: "none" }));
        } else {
          setBundle({ status: "none" });
        }
      } catch (e) {
        if (!cancelled) setRun({ status: "error", error: (e as ApiError).message });
      }
    }
    poll();

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [id]);

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <Link href="/" className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "w-fit -ml-2")}>
        <ArrowLeft />
        Projects
      </Link>

      {run.status === "loading" ? (
        <RunSkeleton />
      ) : run.status === "error" ? (
        <Alert variant="destructive">
          <CircleAlert />
          <div>
            <AlertTitle>Failed to load run</AlertTitle>
            <AlertDescription>{run.error}</AlertDescription>
          </div>
        </Alert>
      ) : !run.data ? (
        <EmptyState title="Run not found" description={`No run with id ${shortId(id, 16)}.`} />
      ) : (
        <RunDetail run={run.data} bundle={bundle} logs={logs} />
      )}
    </div>
  );
}

function RunDetail({ run, bundle, logs }: { run: Run; bundle: BundleState; logs: string }) {
  return (
    <>
      <Card>
        <CardHeader className="pb-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <CardTitle className="flex items-center gap-2 text-base">
                <span className="text-muted-foreground">Run</span>
                <span className="truncate font-mono text-sm">{shortId(run.runId, 20)}</span>
              </CardTitle>
              <CardDescription className="mt-1">
                Created {relativeTime(run.createdAt)}
              </CardDescription>
            </div>
            <div className="flex items-center gap-2">
              <StatusBadge status={run.status} />
              <Badge variant="outline" className="font-mono lowercase">
                {run.source}
              </Badge>
            </div>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3">
            <MetaItem label="Created" value={formatDateTime(run.createdAt)} />
            <MetaItem label="Started" value={formatDateTime(run.startedAt)} />
            <MetaItem label="Finished" value={formatDateTime(run.finishedAt)} />
            <MetaItem label="Test" value={shortId(run.testId, 18)} mono />
            <MetaItem label="Code version" value={shortId(run.codeVersion, 14)} mono />
            <MetaItem label="Snapshot" value={shortId(run.snapshotId, 14)} mono />
          </dl>

          {run.error && (
            <Alert variant="destructive">
              <CircleAlert />
              <div>
                <AlertTitle>Run error</AlertTitle>
                <AlertDescription className="font-mono">{run.error}</AlertDescription>
              </div>
            </Alert>
          )}
        </CardContent>
      </Card>

      <LogsCard logs={logs} status={run.status} />

      {bundle.status === "loading" && run.status === "failed" && (
        <Card>
          <CardHeader className="pb-3">
            <Skeleton className="h-4 w-40" />
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </CardContent>
        </Card>
      )}

      {bundle.status === "data" && bundle.data && bundle.data.verdict === "failed" && (
        <FailureBundleCard bundle={bundle.data} />
      )}
    </>
  );
}

function FailureBundleCard({ bundle }: { bundle: FailureBundle }) {
  const failedStep = bundle.failedStep;
  return (
    <Card className="border-destructive/30">
      <CardHeader className="pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle className="text-base">Failure bundle</CardTitle>
            <CardDescription>Self-consistent diagnosis for this run.</CardDescription>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant="destructive" className="font-mono lowercase">
              {bundle.failureKind}
            </Badge>
            <Badge variant="outline" className="font-mono lowercase">
              {bundle.confidence} confidence
            </Badge>
          </div>
        </div>
      </CardHeader>
      <CardContent className="flex flex-col gap-5">
        <section className="flex flex-col gap-1.5">
          <h3 className="text-xs font-medium text-muted-foreground">Root cause</h3>
          <p className="text-sm leading-relaxed">{bundle.rootCause}</p>
        </section>

        <Separator />

        <section className="flex flex-col gap-1.5">
          <h3 className="text-xs font-medium text-muted-foreground">Recommended fix</h3>
          <p className="text-sm leading-relaxed">{bundle.recommendedFix}</p>
        </section>

        {failedStep && (
          <>
            <Separator />
            <section className="flex flex-col gap-2">
              <h3 className="text-xs font-medium text-muted-foreground">
                Failing step <span className="tabular font-mono">#{failedStep.stepIndex}</span>
              </h3>
              {failedStep.assertion && (
                <div>
                  <span className="text-xs text-muted-foreground">Assertion</span>
                  <pre className="mt-1 overflow-auto rounded-md border border-border bg-background/60 p-3 font-mono text-xs">
                    {failedStep.assertion}
                  </pre>
                </div>
              )}
              {failedStep.actual !== undefined && (
                <div>
                  <span className="text-xs text-muted-foreground">Actual</span>
                  <pre className="mt-1 max-h-64 overflow-auto rounded-md border border-border bg-background/60 p-3 font-mono text-xs">
                    {safeJson(failedStep.actual)}
                  </pre>
                </div>
              )}
            </section>
          </>
        )}

        <Separator />

        <section className="flex flex-col gap-1.5">
          <h3 className="text-xs font-medium text-muted-foreground">Test source</h3>
          <pre className="max-h-80 overflow-auto rounded-md border border-border bg-background/60 p-4 font-mono text-xs leading-relaxed">
            {bundle.testSource}
          </pre>
        </section>

        {bundle.traceUrl && (
          <a
            href={bundle.traceUrl}
            target="_blank"
            rel="noreferrer"
            className={cn(buttonVariants({ variant: "outline", size: "sm" }), "w-fit")}
          >
            Open trace
            <ExternalLink />
          </a>
        )}
      </CardContent>
    </Card>
  );
}

function LogsCard({ logs, status }: { logs: string; status: RunStatus }) {
  const live = status === "queued" || status === "running";
  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="text-sm">Execution logs</CardTitle>
            <CardDescription>
              {live ? "Live stdout/stderr from the test runner." : "Captured output from the run."}
            </CardDescription>
          </div>
          {live && <LoaderCircle className="size-4 animate-spin text-muted-foreground" />}
        </div>
      </CardHeader>
      <CardContent>
        <pre className="max-h-96 overflow-auto rounded-md border border-border bg-background/60 p-4 font-mono text-xs leading-relaxed">
          {logs || "(waiting for output…)"}
        </pre>
      </CardContent>
    </Card>
  );
}

function StatusBadge({ status }: { status: RunStatus }) {
  const tone = runStatusTone(status);
  switch (status) {
    case "passed":
      return (
        <Badge variant="success" className="font-mono lowercase">
          <CircleCheck /> passed
        </Badge>
      );
    case "failed":
      return (
        <Badge variant="destructive" className="font-mono lowercase">
          <CircleAlert /> failed
        </Badge>
      );
    case "running":
      return (
        <Badge variant="info" className="font-mono lowercase">
          <LoaderCircle className="animate-spin" /> running
        </Badge>
      );
    case "queued":
      return (
        <Badge variant="neutral" className="font-mono lowercase">
          <Hourglass /> queued
        </Badge>
      );
    case "blocked":
      return (
        <Badge variant="warning" className="font-mono lowercase">
          <TriangleAlert /> blocked
        </Badge>
      );
    case "cancelled":
      return (
        <Badge variant="neutral" className="font-mono lowercase">
          <Ban /> cancelled
        </Badge>
      );
    default:
      return (
        <Badge variant="neutral" className="font-mono lowercase">
          <Play /> {String(status)}
        </Badge>
      );
  }
}

function MetaItem({
  label,
  value,
  mono,
}: {
  label: string;
  value?: React.ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className={cn("text-sm", mono && "font-mono", !value && "text-muted-foreground")}>
        {value ?? "N/A"}
      </dd>
    </div>
  );
}

function RunSkeleton() {
  return (
    <Card>
      <CardHeader className="pb-4">
        <div className="flex items-center justify-between">
          <div className="space-y-2">
            <Skeleton className="h-4 w-40" />
            <Skeleton className="h-3 w-24" />
          </div>
          <Skeleton className="h-5 w-20" />
        </div>
      </CardHeader>
      <CardContent>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="space-y-2">
              <Skeleton className="h-3 w-16" />
              <Skeleton className="h-4 w-28" />
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <Card className="border-dashed">
      <CardContent className="flex flex-col items-center gap-1 py-16 text-center">
        <p className="text-sm font-medium">{title}</p>
        <p className="max-w-sm text-xs text-muted-foreground">{description}</p>
      </CardContent>
    </Card>
  );
}

function safeJson(value: unknown): string {
  if (typeof value === "string") return value;
  try {
    return JSON.stringify(value, null, 2);
  } catch {
    return String(value);
  }
}
