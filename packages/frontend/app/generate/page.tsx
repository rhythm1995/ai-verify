"use client";
import { useState } from "react";

const API = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

export default function GeneratePage() {
  const [projectId, setProjectId] = useState("");
  const [intent, setIntent] = useState("");
  const [result, setResult] = useState<Record<string, any> | null>(null);
  const [busy, setBusy] = useState(false);

  async function go() {
    setBusy(true);
    setResult(null);
    try {
      const r = await fetch(`${API}/api/v1/tests/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ projectId, intent }),
      });
      setResult(await r.json());
    } catch (e) {
      setResult({ error: String(e) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ padding: 24, maxWidth: 900, margin: "0 auto" }}>
      <a href="/" style={{ color: "#58a6ff" }}>← back</a>
      <h1 style={{ fontSize: 20 }}>Generate tests from intent</h1>
      <p style={{ color: "#9aa4b2" }}>Codegen Agent turns a natural-language intent into Python tests (guard-validated).</p>
      <label style={{ display: "block", margin: "12px 0 4px" }}>Project ID</label>
      <input value={projectId} onChange={(e) => setProjectId(e.target.value)} style={inputStyle} placeholder="proj_..." />
      <label style={{ display: "block", margin: "12px 0 4px" }}>Intent</label>
      <textarea value={intent} onChange={(e) => setIntent(e.target.value)} rows={3} style={{ ...inputStyle, fontFamily: "monospace" }} placeholder="POST /todos creates a todo and returns 201" />
      <div style={{ marginTop: 12 }}>
        <button onClick={go} disabled={busy || !projectId || !intent} style={btnStyle}>Generate</button>
      </div>
      {result && (
        <pre style={{ background: "#11161f", padding: 12, borderRadius: 6, marginTop: 16, overflow: "auto" }}>
          {JSON.stringify(result, null, 2)}
        </pre>
      )}
    </div>
  );
}

const inputStyle: React.CSSProperties = {
  width: "100%",
  padding: 8,
  background: "#11161f",
  color: "#e6edf3",
  border: "1px solid #1f2733",
  borderRadius: 4,
  boxSizing: "border-box",
};
const btnStyle: React.CSSProperties = {
  padding: "8px 16px",
  background: "#238636",
  color: "#fff",
  border: "none",
  borderRadius: 4,
  cursor: "pointer",
};
