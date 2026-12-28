const $ = (id) => document.getElementById(id);
let token = localStorage.getItem("taskflow_token") || "";
let currentUser = JSON.parse(localStorage.getItem("taskflow_user") || "null");
let tasks = [];
let activeFilter = "All";
let editingId = null;
let authMode = "login";

async function api(url, options = {}) {
  const response = await fetch(url, {
    ...options,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(options.headers || {}) }
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    if (response.status === 401 && token) logout(false);
    throw new Error(data.error || "Something went wrong.");
  }
  return data;
}
function setAuthMode(mode) {
  authMode = mode;
  $("loginTab").classList.toggle("active", mode === "login");
  $("registerTab").classList.toggle("active", mode === "register");
  $("nameField").classList.toggle("hidden", mode === "login");
  $("authSubmit").textContent = mode === "login" ? "Login" : "Create account";
  $("password").autocomplete = mode === "login" ? "current-password" : "new-password";
  $("authMessage").textContent = "";
}
$("loginTab").onclick = () => setAuthMode("login");
$("registerTab").onclick = () => setAuthMode("register");

$("authForm").onsubmit = async (e) => {
  e.preventDefault();
  $("authSubmit").disabled = true;
  $("authMessage").textContent = "";
  try {
    const body = { email: $("email").value, password: $("password").value };
    if (authMode === "register") body.name = $("name").value;
    const result = await api(`/api/auth/${authMode === "login" ? "login" : "register"}`, { method: "POST", body: JSON.stringify(body) });
    token = result.token; currentUser = result.user;
    localStorage.setItem("taskflow_token", token);
    localStorage.setItem("taskflow_user", JSON.stringify(currentUser));
    showApp();
  } catch (err) { $("authMessage").textContent = err.message; }
  finally { $("authSubmit").disabled = false; }
};

function showApp() {
  $("authView").classList.add("hidden");
  $("appView").classList.remove("hidden");
  $("userName").textContent = currentUser?.name || "User";
  $("userEmail").textContent = currentUser?.email || "";
  $("avatar").textContent = (currentUser?.name || "U").charAt(0).toUpperCase();
  loadTasks();
}
function logout(showMessage = true) {
  token = ""; currentUser = null; tasks = [];
  localStorage.removeItem("taskflow_token"); localStorage.removeItem("taskflow_user");
  $("appView").classList.add("hidden"); $("authView").classList.remove("hidden");
  if (showMessage) $("authMessage").textContent = "You have logged out.";
}
$("logoutBtn").onclick = () => logout();

async function loadTasks() {
  try { tasks = await api("/api/tasks"); render(); }
  catch (err) { toast(err.message); }
}
function render() {
  $("totalCount").textContent = tasks.length;
  $("pendingCount").textContent = tasks.filter(t => t.status === "Pending").length;
  $("progressCount").textContent = tasks.filter(t => t.status === "In Progress").length;
  $("completedCount").textContent = tasks.filter(t => t.status === "Completed").length;
  const query = $("searchInput").value.toLowerCase();
  const visible = tasks.filter(t => (activeFilter === "All" || t.status === activeFilter) &&
    (t.title.toLowerCase().includes(query) || (t.description || "").toLowerCase().includes(query)));
  $("listTitle").textContent = activeFilter === "All" ? "All tasks" : activeFilter;
  $("taskList").innerHTML = visible.map(task => {
    const statusClass = task.status.replaceAll(" ", "-");
    return `<article class="task-card">
      <div class="task-main">
        <div class="task-title-row"><span class="task-title">${escapeHTML(task.title)}</span>
          <span class="pill status-${statusClass}">${escapeHTML(task.status)}</span></div>
        ${task.description ? `<p class="task-desc">${escapeHTML(task.description)}</p>` : ""}
        <div class="task-meta"><span class="pill priority-${task.priority}">${escapeHTML(task.priority)} priority</span>
          ${task.due_date ? `<span class="pill">Due: ${escapeHTML(task.due_date)}</span>` : ""}
        </div>
      </div>
      <div class="task-actions"><button class="small-action" data-edit="${task.id}">Edit</button><button class="small-action" data-delete="${task.id}">Delete</button></div>
    </article>`;
  }).join("");
  $("emptyState").classList.toggle("hidden", visible.length > 0);
  $("taskList").classList.toggle("hidden", visible.length === 0);
  document.querySelectorAll("[data-edit]").forEach(btn => btn.onclick = () => openModal(Number(btn.dataset.edit)));
  document.querySelectorAll("[data-delete]").forEach(btn => btn.onclick = () => deleteTask(Number(btn.dataset.delete)));
}
function escapeHTML(value) {
  return String(value).replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c]));
}
function setFilter(filter) {
  activeFilter = filter;
  document.querySelectorAll(".filter-chip").forEach(b => b.classList.toggle("active", b.dataset.filter === filter));
  document.querySelectorAll(".nav-item[data-filter]").forEach(b => b.classList.toggle("selected", b.dataset.filter === filter));
  $("allNav").classList.toggle("selected", filter === "All");
  render();
}
document.querySelectorAll(".filter-chip").forEach(b => b.onclick = () => setFilter(b.dataset.filter));
document.querySelectorAll(".nav-item[data-filter]").forEach(b => b.onclick = () => setFilter(b.dataset.filter));
$("allNav").onclick = () => setFilter("All");
$("searchInput").oninput = render;

function openModal(id = null) {
  editingId = id;
  const task = tasks.find(t => t.id === id);
  $("modalTitle").textContent = task ? "Edit task" : "Create a task";
  $("taskTitle").value = task?.title || "";
  $("taskDescription").value = task?.description || "";
  $("taskStatus").value = task?.status || "Pending";
  $("taskPriority").value = task?.priority || "Medium";
  $("taskDue").value = task?.due_date || "";
  $("taskMessage").textContent = "";
  $("taskModal").classList.remove("hidden");
  $("taskTitle").focus();
}
function closeModal() { $("taskModal").classList.add("hidden"); }
$("addTaskBtn").onclick = () => openModal();
$("emptyAddBtn").onclick = () => openModal();
$("closeModal").onclick = closeModal;
$("cancelModal").onclick = closeModal;
$("taskModal").onclick = e => { if (e.target === $("taskModal")) closeModal(); };
$("taskForm").onsubmit = async e => {
  e.preventDefault();
  const body = {
    title: $("taskTitle").value, description: $("taskDescription").value,
    status: $("taskStatus").value, priority: $("taskPriority").value, due_date: $("taskDue").value
  };
  $("saveTaskBtn").disabled = true;
  try {
    await api(editingId ? `/api/tasks/${editingId}` : "/api/tasks", { method: editingId ? "PUT" : "POST", body: JSON.stringify(body) });
    closeModal(); await loadTasks(); toast(editingId ? "Task updated!" : "Task created!");
  } catch (err) { $("taskMessage").textContent = err.message; }
  finally { $("saveTaskBtn").disabled = false; }
};
async function deleteTask(id) {
  if (!confirm("Delete this task? This cannot be undone.")) return;
  try { await api(`/api/tasks/${id}`, { method: "DELETE" }); await loadTasks(); toast("Task deleted."); }
  catch (err) { toast(err.message); }
}
let toastTimer;
function toast(message) {
  $("toast").textContent = message; $("toast").classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => $("toast").classList.remove("show"), 2400);
}

// Lightweight polling keeps task lists fresh across open browser sessions.
setInterval(() => { if (token && !$("appView").classList.contains("hidden")) loadTasks(); }, 15000);

if (token && currentUser) showApp();
else setAuthMode("login");
