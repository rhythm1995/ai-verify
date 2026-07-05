"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  CircleAlert,
  FlaskConical,
  FolderOpen,
  LoaderCircle,
  MousePointerClick,
  Play,
  Plus,
} from "lucide-react";
import {
  apiGet,
  apiPost,
  ApiError,
  type Project,
  type Run,
  type Test,
} from "@/lib/api";
import { categoryTone, relativeTime, runStatusTone, shortId } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { cn } from "@/lib/utils";

type Load<T> =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "error"; error: string }
  | { status: "data"; data: T[] };

export default function HomePage() {
  const router = useRouter();
  const [projects, setProjects] = useState<Load<Project>>({ status: "loading" });
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [tests, setTests] = useState<Load<Test>>({ status: "idle" });
  const [triggering, setTriggering] = useState<string | null>(null);
  const [triggerError, setTriggerError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setProjects({ status: "loading" });
    apiGet<Project[]>("/api/v1/projects")
      .then((data) => !cancelled && setProjects({ status: "data", data: data ?? [] }))
      .catch((e: ApiError) => !cancelled && setProjects({ status: "error", error: e.message }));
    return () => {
      cancelled = true;
    };
  }, []);

  const openProject = useCallback((id: string) => {
    setSelectedId(id);
    setTriggerError(null);
    setTests({ status: "loading" });
    apiGet<Test[]>(`/api/v1/tests?projectId=${encodeURIComponent(id)}`)
      .then((data) => setTests({ status: "data", data: data ?? [] }))
      .catch((e: ApiError) => setTests({ status: "error", error: e.message }));
  }, []);

  async function triggerRun(testId: string) {
    setTriggerError(null);
    setTriggering(testId);
    try {
      const run = await apiPost<Run>(`/api/v1/tests/${testId}/runs`, {});
      router.push(`/runs/${run.runId}`);
    } catch (e) {
      setTriggerError(e instanceof ApiError ? e.message : "Failed to trigger run.");
      setTriggering(null);
    }
  }

  const selectedProject =
    projects.status === "data" ? projects.data.find((p) => p.projectId === selectedId) : undefined;

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Projects</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Services under test. Pick one to browse its generated tests and trigger runs.
        </p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(280px,360px)_1fr]">
        <Card className="self-start">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between">
              <CardTitle className="text-sm">Projects</CardTitle>
              {projects.status === "data" && (
                <span className="tabular text-xs text-muted-foreground">
                  {projects.data.length}
                </span>
              )}
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <ProjectList state={projects} selectedId={selectedId} onSelect={openProject} />
          </CardContent>
        </Card>

        <div className="min-w-0">
          {selectedProject ? (
            <>
            <Card>
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <CardTitle className="truncate text-base">{selectedProject.name}</CardTitle>
                    <CardDescription className="truncate font-mono text-xs">
                      {selectedProject.baseUrl}
                    </CardDescription>
                  </div>
                  <Badge variant="outline" className="shrink-0 font-mono">
                    {selectedProject.teamId}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="p-0">
                <TestList
                  state={tests}
                  triggering={triggering}
                  onTrigger={triggerRun}
                />
                {triggerError && (
                  <div className="px-5 pb-5 sm:px-6 sm:pb-6">
                    <Alert variant="destructive">
                      <CircleAlert />
                      <div>
                        <AlertTitle>Could not trigger run</AlertTitle>
                        <AlertDescription>{triggerError}</AlertDescription>
                      </div>
                    </Alert>
                  </div>
                )}
              </CardContent>
            </Card>
            <RunHistory projectId={selectedProject.projectId} />
            </>
          ) : (
            <EmptyDetail projectsState={projects} />
          )}
        </div>
      </div>
    </div>
  );
}

function ProjectList({
  state,
  selectedId,
  onSelect,
}: {
  state: Load<Project>;
  selectedId: string | null;
  onSelect: (id: string) => void;
}) {
  if (state.status === "loading") {
    return (
      <div className="flex flex-col gap-1 p-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex items-center gap-3 rounded-md p-2">
            <Skeleton className="size-8 rounded-md" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3 w-2/3" />
              <Skeleton className="h-2.5 w-1/2" />
            </div>
          </div>
        ))}
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div className="p-4 pt-0">
        <Alert variant="destructive">
          <CircleAlert />
          <div>
            <AlertTitle>Failed to load projects</AlertTitle>
            <AlertDescription>{state.error}</AlertDescription>
          </div>
        </Alert>
      </div>
    );
  }

  if (state.status === "data" && state.data.length === 0) {
    return (
      <EmptyState
        icon={<FolderOpen className="size-5" />}
        title="No projects yet"
        description="Create one with POST /api/v1/projects, then reload to see it here."
      />
    );
  }

  return (
    <ul role="list" className="flex flex-col gap-0.5 p-2">
      {state.status === "data" &&
        state.data.map((p) => {
          const active = p.projectId === selectedId;
          return (
            <li key={p.projectId}>
              <button
                type="button"
                onClick={() => onSelect(p.projectId)}
                aria-current={active ? "true" : undefined}
                className={cn(
                  "flex w-full items-center gap-3 rounded-md p-2 text-left transition-colors",
                  active ? "bg-accent text-accent-foreground" : "hover:bg-accent/60",
                )}
              >
                <span
                  className={cn(
                    "flex size-8 shrink-0 items-center justify-center rounded-md border border-border",
                    active && "border-primary/40 bg-primary/10 text-primary",
                  )}
                >
                  <FlaskConical className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{p.name}</span>
                  <span className="block truncate font-mono text-xs text-muted-foreground">
                    {p.baseUrl}
                  </span>
                </span>
                <span className="tabular shrink-0 text-[11px] text-muted-foreground">
                  {relativeTime(p.createdAt)}
                </span>
              </button>
            </li>
          );
        })}
    </ul>
  );
}

function TestList({
  state,
  triggering,
  onTrigger,
}: {
  state: Load<Test>;
  triggering: string | null;
  onTrigger: (id: string) => void;
}) {
  if (state.status === "idle") return null;

  if (state.status === "loading") {
    return (
      <div className="flex flex-col divide-y divide-border">
        {Array.from({ length: 3 }).map((_, i) => (
          <div key={i} className="flex items-center gap-3 p-4 sm:p-5">
            <div className="flex-1 space-y-2">
              <Skeleton className="h-3.5 w-1/3" />
              <Skeleton className="h-2.5 w-1/2" />
            </div>
            <Skeleton className="h-8 w-16" />
          </div>
        ))}
      </div>
    );
  }

  if (state.status === "error") {
    return (
      <div className="p-4 pt-0">
        <Alert variant="destructive">
          <CircleAlert />
          <div>
            <AlertTitle>Failed to load tests</AlertTitle>
            <AlertDescription>{state.error}</AlertDescription>
          </div>
        </Alert>
      </div>
    );
  }

  if (state.data.length === 0) {
    return (
      <EmptyState
        icon={<Plus className="size-5" />}
        title="No tests in this project"
        description="Generate tests from intent on the Generate page, or via POST /api/v1/tests/generate."
      />
    );
  }

  return (
    <ul role="list" className="divide-y divide-border">
      {state.data.map((t) => (
        <li key={t.testId} className="flex items-start gap-3 p-4 sm:p-5">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-medium">{t.name}</span>
              <Badge variant={categoryTone(t.category)} className="font-mono lowercase">
                {t.category}
              </Badge>
              {t.setup !== "test" && (
                <Badge variant="outline" className="font-mono lowercase">
                  {t.setup}
                </Badge>
              )}
            </div>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
              {t.endpoint && <span className="font-mono">{t.endpoint}</span>}
              <span className="font-mono">{shortId(t.testId, 14)}</span>
            </div>
            {(t.produces.length > 0 || t.needs.length > 0) && (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {t.produces.map((v) => (
                  <Badge key={`p${v}`} variant="success" className="font-mono">
                    +{v}
                  </Badge>
                ))}
                {t.needs.map((v) => (
                  <Badge key={`n${v}`} variant="warning" className="font-mono">
                    needs {v}
                  </Badge>
                ))}
              </div>
            )}
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => onTrigger(t.testId)}
            disabled={triggering !== null}
            className="shrink-0"
          >
            {triggering === t.testId ? (
              <LoaderCircle className="animate-spin" />
            ) : (
              <Play />
            )}
            Run
          </Button>
        </li>
      ))}
    </ul>
  );
}

function RunHistory({ projectId }: { projectId: string }) {
  const router = useRouter();
  const [runs, setRuns] = useState<Load<Run>>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    setRuns({ status: "loading" });
    apiGet<Run[]>(`/api/v1/runs?projectId=${projectId}&limit=15`)
      .then((d) => !cancelled && setRuns({ status: "data", data: d ?? [] }))
      .catch((e: ApiError) => !cancelled && setRuns({ status: "error", error: e.message }));
    return () => {
      cancelled = true;
    };
  }, [projectId]);

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm">Recent runs</CardTitle>
        <CardDescription>Execution history for this project. Click a row to inspect.</CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        {runs.status === "loading" && (
          <div className="p-4 text-sm text-muted-foreground">Loading…</div>
        )}
        {runs.status === "error" && (
          <div className="p-4 text-sm text-destructive">{runs.error}</div>
        )}
        {runs.status === "data" && runs.data.length === 0 && (
          <div className="p-4 text-sm text-muted-foreground">No runs yet — trigger a test above.</div>
        )}
        {runs.status === "data" && runs.data.length > 0 && (
          <ul role="list" className="divide-y divide-border">
            {runs.data.map((r) => (
              <li key={r.runId}>
                <button
                  type="button"
                  onClick={() => router.push(`/runs/${r.runId}`)}
                  className="flex w-full items-center gap-3 p-3 text-left transition-colors hover:bg-accent/60"
                >
                  <Badge variant={runStatusTone(r.status)} className="font-mono lowercase">
                    {r.status}
                  </Badge>
                  <span className="font-mono text-xs text-muted-foreground">{shortId(r.runId, 14)}</span>
                  <span className="ml-auto text-xs text-muted-foreground">{relativeTime(r.createdAt)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

function EmptyDetail({ projectsState }: { projectsState: Load<Project> }) {
  const noProjects = projectsState.status === "data" && projectsState.data.length === 0;
  return (
    <Card className="flex min-h-[16rem] items-center justify-center border-dashed">
      <CardContent className="flex flex-col items-center gap-2 py-16 text-center">
        <span className="flex size-9 items-center justify-center rounded-md bg-muted text-muted-foreground">
          {noProjects ? <FolderOpen className="size-5" /> : <MousePointerClick className="size-5" />}
        </span>
        <p className="text-sm font-medium">
          {noProjects ? "Nothing to show yet" : "Select a project"}
        </p>
        <p className="max-w-sm text-xs text-muted-foreground">
          {noProjects
            ? "Once a project exists, pick it here to browse and run its tests."
            : "Choose a project on the left to see its generated tests and trigger runs."}
        </p>
      </CardContent>
    </Card>
  );
}

function EmptyState({
  icon,
  title,
  description,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
}) {
  return (
    <div className="flex flex-col items-center gap-2 px-6 py-10 text-center">
      <span className="flex size-9 items-center justify-center rounded-md bg-muted text-muted-foreground">
        {icon}
      </span>
      <p className="text-sm font-medium">{title}</p>
      <p className="max-w-sm text-xs text-muted-foreground">{description}</p>
    </div>
  );
}
