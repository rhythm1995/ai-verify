"use client";
import { useEffect, useState } from "react";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

type Project = { id: string; name: string; baseUrl: string; teamId: string };

export default function Home() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [runs, setRuns] = useState<Record<string, any>[]>([]);

  useEffect(() => {
    fetch(`${API}/api/v1/projects`)
      .then((r) => r.json())
      .then(setProjects)
      .catch(() => {});
  }, []);

  function openProject(id: string) {
    setSelected(id);
    fetch(`${API}/api/v1/tests?projectId=${id}`)
      .then((r) => r.json())
      .then(setRuns)
      .catch(() => {});
  }

  return (
    <div style={{ padding: 24, maxWidth: 900, margin: "0 auto" }}>
      <h1 style={{ fontSize: 22 }}>AI-Verify</h1>
      <p style={{ color: "#9aa4b2" }}>Internal AI code verification platform</p>
      <p><a href="/generate" style={{ color: "#58a6ff" }}>Generate tests from intent →</a></p>
      <h2 style={{ fontSize: 16, marginTop: 24 }}>Projects</h2>
      <ul style={{ listStyle: "none", padding: 0 }}>
        {projects.length === 0 && <li style={{ color: "#9aa4b2" }}>No projects yet.</li>}
        {projects.map((p) => (
          <li key={p.id} style={{ padding: "8px 0", borderBottom: "1px solid #1f2733" }}>
            <a style={{ color: "#58a6ff", cursor: "pointer" }} onClick={() => openProject(p.id)}>
              {p.name}
            </a>{" "}
            <span style={{ color: "#9aa4b2" }}>{p.baseUrl}</span>
          </li>
        ))}
      </ul>

      {selected && (
        <>
          <h2 style={{ fontSize: 16, marginTop: 24 }}>Tests in project</h2>
          <ul style={{ listStyle: "none", padding: 0 }}>
            {runs.map((t) => (
              <li key={t.id} style={{ padding: "6px 0" }}>
                <a style={{ color: "#58a6ff" }} href={`/runs/${t.id}`}>{t.name}</a>
                <span style={{ color: "#9aa4b2" }}> — {t.category} — run: trigger then visit /runs/&lt;runId&gt;</span>
              </li>
            ))}
            {runs.length === 0 && <li style={{ color: "#9aa4b2" }}>No tests.</li>}
          </ul>
          <p style={{ color: "#9aa4b2", fontSize: 13 }}>
            Tip: <code>ai-verify runs trigger --test &lt;id&gt;</code> then open <code>/runs/&lt;runId&gt;</code>.
          </p>
        </>
      )}
    </div>
  );
}
