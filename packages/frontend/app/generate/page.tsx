"use client";

import { useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  CircleAlert,
  Copy,
  LoaderCircle,
  Sparkles,
} from "lucide-react";
import { apiPost, ApiError, type GenerateResult } from "@/lib/api";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { cn } from "@/lib/utils";

type Status = "idle" | "loading" | "error";

export default function GeneratePage() {
  const [projectId, setProjectId] = useState("");
  const [intent, setIntent] = useState("");
  const [endpoint, setEndpoint] = useState("");
  const [type, setType] = useState<"backend" | "frontend">("backend");

  const [result, setResult] = useState<GenerateResult | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const canSubmit = projectId.trim() && intent.trim() && status !== "loading";

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setStatus("loading");
    setError(null);
    setResult(null);
    setCopied(false);
    try {
      const r = await apiPost<GenerateResult>("/api/v1/tests/generate", {
        projectId: projectId.trim(),
        intent: intent.trim(),
        endpoint: endpoint.trim() || undefined,
        type,
      });
      setResult(r);
      setStatus("idle");
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Generation failed.");
      setStatus("error");
    }
  }

  async function copyResult() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(result, null, 2));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard unavailable */
    }
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <Link href="/" className={cn(buttonVariants({ variant: "ghost", size: "sm" }), "w-fit -ml-2")}>
        <ArrowLeft />
        Projects
      </Link>

      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Generate tests from intent</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          The Codegen Agent turns a natural-language intent into Python tests, guard-validated before they land.
        </p>
      </div>

      <Card>
<form onSubmit={onSubmit}>
          <CardHeader>
            <CardTitle className="text-base">New generation</CardTitle>
            <CardDescription>Describe what the endpoint should do. Keep it to one behavior per request.</CardDescription>
          </CardHeader>
          <CardContent className="flex flex-col gap-5">
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="projectId">Project ID</Label>
              <Input
                id="projectId"
                value={projectId}
                onChange={(e) => setProjectId(e.target.value)}
                placeholder="proj_..."
                autoComplete="off"
                spellCheck={false}
              />
              <p className="text-xs text-muted-foreground">Find it on the Projects list, or the value you passed to POST /api/v1/projects.</p>
            </div>

            <div className="flex flex-col gap-1.5">
              <Label htmlFor="intent">Intent</Label>
              <Textarea
                id="intent"
                value={intent}
                onChange={(e) => setIntent(e.target.value)}
                rows={3}
                className="font-mono"
                placeholder="POST /todos creates a todo and returns 201"
                spellCheck={false}
              />
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="endpoint">
                  Endpoint <span className="text-muted-foreground">(optional)</span>
                </Label>
                <Input
                  id="endpoint"
                  value={endpoint}
                  onChange={(e) => setEndpoint(e.target.value)}
                  className="font-mono"
                  placeholder="POST /todos"
                  autoComplete="off"
                  spellCheck={false}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <Label>Target</Label>
                <div className="inline-flex h-9 w-full items-center rounded-md border border-input bg-background/50 p-0.5">
                  {(["backend", "frontend"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setType(t)}
                      aria-pressed={type === t}
                      className={cn(
                        "h-full flex-1 rounded-[5px] px-3 text-xs font-medium capitalize transition-colors",
                        type === t
                          ? "bg-primary text-primary-foreground shadow-sm"
                          : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center gap-3 pt-1">
              <button
                type="submit"
                disabled={!canSubmit}
                className={cn(buttonVariants({ variant: "default" }))}
              >
                {status === "loading" ? <LoaderCircle className="animate-spin" /> : <Sparkles />}
                Generate
              </button>
              <span className="text-xs text-muted-foreground">Guard-validated before save.</span>
            </div>
          </CardContent>
</form>
      </Card>

      {status === "error" && error && (
        <Alert variant="destructive">
          <CircleAlert />
          <div>
            <AlertTitle>Generation failed</AlertTitle>
            <AlertDescription>{error}</AlertDescription>
          </div>
        </Alert>
      )}

      {result && (
        <Card>
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-3">
              <div>
                <CardTitle className="text-base">Result</CardTitle>
                <CardDescription>Raw response from the Codegen Agent.</CardDescription>
              </div>
              <button
                type="button"
                onClick={copyResult}
                className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
              >
                {copied ? <Check /> : <Copy />}
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
          </CardHeader>
          <CardContent>
            <pre className="max-h-[28rem] overflow-auto rounded-md border border-border bg-background/60 p-4 font-mono text-xs leading-relaxed text-foreground/90">
              {JSON.stringify(result, null, 2)}
            </pre>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
