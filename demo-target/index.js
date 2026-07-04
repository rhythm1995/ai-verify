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

// Minimal UI for FE (Playwright) tests — SPEC-FE demo target.
app.get("/", (_req, res) => {
  res.set("Content-Type", "text/html").send(`<!doctype html><html><head><meta charset="utf-8"><title>Todos</title></head>
<body style="font-family:sans-serif;max-width:480px;margin:40px auto">
<h1>Todos</h1>
<form id="f"><input id="t" placeholder="title"/><button type="submit">Add</button></form>
<ul id="list"></ul>
<script>
const token = new URLSearchParams(location.search).get('token');
const h = token ? {Authorization:'Bearer '+token, 'Content-Type':'application/json'} : {'Content-Type':'application/json'};
document.getElementById('f').addEventListener('submit', async (e)=>{
  e.preventDefault();
  const v = document.getElementById('t').value;
  await fetch('/todos',{method:'POST',headers:h,body:JSON.stringify({title:v})});
  const r = await fetch('/todos',{headers:h});
  const list = await r.json();
  document.getElementById('list').innerHTML = list.map(x=>'<li>'+x.title+'</li>').join('');
});
</script></body></html>`);
});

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
