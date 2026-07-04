/**
 * P1 demo service under test. CRUD /todos behind HS256 JWT (SPEC §6.6 test
 * auth channel). The platform self-signs a JWT with the same DEMO_JWT_SECRET.
 */
const express = require("express");
const jwt = require("jsonwebtoken");

const app = express();
app.use(express.json());

const SECRET = process.env.DEMO_JWT_SECRET || "dev-demo-secret-change-me";
const todos = [];

function auth(req, res, next) {
  const h = req.headers.authorization || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : null;
  if (!token) return res.status(401).json({ error: "missing token" });
  try {
    req.user = jwt.verify(token, SECRET);
    next();
  } catch {
    return res.status(401).json({ error: "invalid token" });
  }
}

app.get("/health", (_req, res) => res.json({ status: "ok" }));

app.post("/todos", auth, (req, res) => {
  const title = req.body && req.body.title;
  if (!title) return res.status(400).json({ error: "title required" });
  const todo = { id: todos.length + 1, title };
  todos.push(todo);
  res.status(201).json(todo);
});

app.get("/todos", auth, (_req, res) => res.json(todos));

app.delete("/todos/:id", auth, (req, res) => {
  const i = todos.findIndex((t) => String(t.id) === String(req.params.id));
  if (i >= 0) todos.splice(i, 1);
  res.status(204).end();
});

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => console.log(`[demo] listening on :${port}`));
