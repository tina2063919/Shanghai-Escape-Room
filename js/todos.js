// 清單頁：待辦清單（不需登入）
import { $, esc, uid, toast, fillSelect } from "./utils.js";
import { store, state } from "./state.js";
import { memberText } from "./members.js";

let todoPending = false;
export function renderTodos() {
  const list = $("#todoList");
  const form = $("#todoForm");
  fillSelect(form.who, ["", ...state.settings.members], true, (m) => (m ? memberText(m) : "負責人"));
  // 正在編輯某項時先不重畫，離開欄位後再更新
  if (list.contains(document.activeElement) && document.activeElement.matches("input[type=text],select")) {
    todoPending = true;
    return;
  }
  todoPending = false;
  const todos = [...state.todos].sort((a, b) => (a.done - b.done) || (a.createdAt || 0) - (b.createdAt || 0));
  const done = todos.filter((t) => t.done).length;
  $("#todoCount").textContent = todos.length ? `${done} / ${todos.length} 完成` : "";
  $("#todoBar").style.width = todos.length ? `${(done / todos.length) * 100}%` : "0";
  $("#todoClearDone").hidden = !done;
  const opts = (who) => ["", ...new Set([...state.settings.members, ...(who ? [who] : [])])]
    .map((m) => `<option value="${esc(m)}" ${m === (who || "") ? "selected" : ""}>${m ? esc(memberText(m)) : "—"}</option>`).join("");
  list.innerHTML = todos.length ? todos.map((t) => `
    <li class="todo ${t.done ? "done" : ""}" data-id="${esc(t.id)}">
      <label class="todo-check"><input type="checkbox" data-todo-toggle ${t.done ? "checked" : ""} aria-label="完成" /><span></span></label>
      <input type="text" class="todo-text" data-todo-text value="${esc(t.text)}" maxlength="100" aria-label="待辦內容" />
      <select class="todo-who" data-todo-who aria-label="負責人">${opts(t.who)}</select>
      <button type="button" class="todo-del" data-todo-del title="刪除" aria-label="刪除">✕</button>
    </li>`).join("") : `<li class="empty">還沒有待辦事項</li>`;
}

export function bindTodos() {
  const list = $("#todoList");
  $("#todoForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    const text = f.text.value.trim();
    if (!text) return;
    try {
      await store.setItem("todos", uid(), { text, who: f.who.value, done: false, createdAt: Date.now() });
      f.text.value = "";
      f.text.focus();
    } catch (err) { console.error(err); toast("新增失敗：" + err.message); }
  });
  const idOf = (el) => el.closest(".todo")?.dataset.id;
  list.addEventListener("change", (e) => {
    const id = idOf(e.target);
    if (!id) return;
    if (e.target.matches("[data-todo-toggle]")) store.patchItem("todos", id, { done: e.target.checked });
    else if (e.target.matches("[data-todo-who]")) store.patchItem("todos", id, { who: e.target.value });
    else if (e.target.matches("[data-todo-text]")) {
      const text = e.target.value.trim();
      if (text) store.patchItem("todos", id, { text });
      else e.target.value = state.todos.find((t) => t.id === id)?.text || "";
    }
  });
  list.addEventListener("keydown", (e) => {
    if (e.target.matches("[data-todo-text]") && e.key === "Enter") e.target.blur();
  });
  list.addEventListener("click", (e) => {
    if (!e.target.closest("[data-todo-del]")) return;
    const id = idOf(e.target);
    const t = state.todos.find((x) => x.id === id);
    if (t && confirm(`刪除待辦「${t.text}」？`)) store.removeItem("todos", id);
  });
  list.addEventListener("focusout", () => setTimeout(() => todoPending && renderTodos(), 0));
  $("#todoClearDone").addEventListener("click", async () => {
    const done = state.todos.filter((t) => t.done);
    if (!done.length || !confirm(`清除 ${done.length} 項已完成的待辦？`)) return;
    await Promise.all(done.map((t) => store.removeItem("todos", t.id)));
    toast("已清除");
  });
}
