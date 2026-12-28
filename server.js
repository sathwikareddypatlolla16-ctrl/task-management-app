const express = require("express");
const path = require("path");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const Database = require("better-sqlite3");

const app = express();
const PORT = process.env.PORT || 3000;
const SECRET = process.env.JWT_SECRET || "replace-this-secret-before-deployment";
const db = new Database("tasks.db");

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TEXT DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS tasks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    description TEXT DEFAULT '',
    status TEXT NOT NULL DEFAULT 'Pending',
    priority TEXT NOT NULL DEFAULT 'Medium',
    due_date TEXT DEFAULT '',
    created_at TEXT DEFAULT CURRENT_TIMESTAMP,
    updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY(user_id) REFERENCES users(id)
  );
`);

app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

function authenticate(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  if (!token) return res.status(401).json({ error: "Please log in first." });
  try {
    req.user = jwt.verify(token, SECRET);
    next();
  } catch {
    return res.status(401).json({ error: "Session expired. Please log in again." });
  }
}

function cleanTask(body) {
  const title = String(body.title || "").trim();
  const description = String(body.description || "").trim();
  const status = ["Pending", "In Progress", "Completed"].includes(body.status) ? body.status : "Pending";
  const priority = ["Low", "Medium", "High"].includes(body.priority) ? body.priority : "Medium";
  const due_date = String(body.due_date || "").slice(0, 10);
  if (!title) throw new Error("Task title is required.");
  if (title.length > 100) throw new Error("Title must be 100 characters or fewer.");
  if (description.length > 1000) throw new Error("Description must be 1000 characters or fewer.");
  return { title, description, status, priority, due_date };
}

app.post("/api/auth/register", (req, res) => {
  const name = String(req.body.name || "").trim();
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = String(req.body.password || "");
  if (!name || !email || password.length < 8) {
    return res.status(400).json({ error: "Enter your name, a valid email, and a password with at least 8 characters." });
  }
  try {
    const hash = bcrypt.hashSync(password, 12);
    const result = db.prepare("INSERT INTO users (name,email,password_hash) VALUES (?,?,?)").run(name, email, hash);
    const user = { id: result.lastInsertRowid, name, email };
    const token = jwt.sign(user, SECRET, { expiresIn: "7d" });
    res.status(201).json({ token, user });
  } catch (err) {
    res.status(409).json({ error: "An account with this email may already exist." });
  }
});

app.post("/api/auth/login", (req, res) => {
  const email = String(req.body.email || "").trim().toLowerCase();
  const password = String(req.body.password || "");
  const row = db.prepare("SELECT id,name,email,password_hash FROM users WHERE email=?").get(email);
  if (!row || !bcrypt.compareSync(password, row.password_hash)) {
    return res.status(401).json({ error: "Incorrect email or password." });
  }
  const user = { id: row.id, name: row.name, email: row.email };
  const token = jwt.sign(user, SECRET, { expiresIn: "7d" });
  res.json({ token, user });
});

app.get("/api/tasks", authenticate, (req, res) => {
  const tasks = db.prepare("SELECT * FROM tasks WHERE user_id=? ORDER BY created_at DESC").all(req.user.id);
  res.json(tasks);
});

app.post("/api/tasks", authenticate, (req, res) => {
  try {
    const task = cleanTask(req.body);
    const result = db.prepare(`
      INSERT INTO tasks (user_id,title,description,status,priority,due_date)
      VALUES (@user_id,@title,@description,@status,@priority,@due_date)
    `).run({ user_id: req.user.id, ...task });
    res.status(201).json(db.prepare("SELECT * FROM tasks WHERE id=? AND user_id=?").get(result.lastInsertRowid, req.user.id));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

app.put("/api/tasks/:id", authenticate, (req, res) => {
  try {
    const task = cleanTask(req.body);
    const result = db.prepare(`
      UPDATE tasks SET title=@title, description=@description, status=@status,
      priority=@priority, due_date=@due_date, updated_at=CURRENT_TIMESTAMP
      WHERE id=@id AND user_id=@user_id
    `).run({ ...task, id: Number(req.params.id), user_id: req.user.id });
    if (!result.changes) return res.status(404).json({ error: "Task not found." });
    res.json(db.prepare("SELECT * FROM tasks WHERE id=? AND user_id=?").get(Number(req.params.id), req.user.id));
  } catch (err) { res.status(400).json({ error: err.message }); }
});

app.delete("/api/tasks/:id", authenticate, (req, res) => {
  const result = db.prepare("DELETE FROM tasks WHERE id=? AND user_id=?").run(Number(req.params.id), req.user.id);
  if (!result.changes) return res.status(404).json({ error: "Task not found." });
  res.json({ message: "Task deleted." });
});

app.get("*", (req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));
app.listen(PORT, () => console.log(`Task Manager running at http://localhost:${PORT}`));
