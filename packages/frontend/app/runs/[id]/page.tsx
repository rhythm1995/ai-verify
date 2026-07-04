"use client";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

export default function RunPage() {
  const params = useParams<{ id: string }>();
  const [run, setRun] = useState<Record<string, any> | null>(null);
  const [bundle, setBundle] = useState<Record<string, any> | null>(null);

  useEffect(() => {
    fetch(`${API}/api/v1/runs/${params.id}`)
      .then((r) => r.json())
      .then(setRun)
      .catch(() => {});
    fetch(`${API}/api/v1/runs/${params.id}/failure`)
      .then((r) => r.json())
      .then(setBundle)
      .catch(() => {});
  }, [params.id]);

  return (
    <div style={{ padding: 24, maxWidth: 900, margin: "0 auto" }}>
      <a href="/" style={{ color: "#58a6ff" }}>← back</a>
      <h1 style={{ fontSize: 20 }}>Run {params.id}</h1>
      {run && (
        <pre style={{ background: "#11161f", padding: 12, borderRadius: 6, overflow: "auto" }}>
          {JSON.stringify(run, null, 2)}
        </pre>
      )}
      {bundle && bundle.verdict === "failed" && (
        <>
          <h2 style={{ fontSize: 16, marginTop: 24, color: "#ff7b72" }}>Failure bundle</h2>
          <pre style={{ background: "#11161f", padding: 12, borderRadius: 6, overflow: "auto" }}>
            {JSON.stringify(bundle, null, 2)}
          </pre>
        </>
      )}
    </div>
  );
}
