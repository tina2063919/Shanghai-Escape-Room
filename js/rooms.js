// 清單頁：想玩的密室（不需登入）
import { $, esc, uid, toast } from "./utils.js";
import { store, state } from "./state.js";

let roomPending = false;
export function renderRooms() {
  const list = $("#roomList");
  if (list.contains(document.activeElement) && document.activeElement.matches("input")) {
    roomPending = true;
    return;
  }
  roomPending = false;
  const rooms = [...state.rooms].sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
  $("#roomCount").textContent = rooms.length ? `${rooms.length} 間` : "";
  list.innerHTML = rooms.length ? rooms.map((r) => `
    <li class="room" data-id="${esc(r.id)}">
      <div class="room-body">
        <input type="text" class="room-name" data-room-field="name" value="${esc(r.name)}" maxlength="60" aria-label="密室名稱" />
        <input type="text" class="room-note" data-room-field="note" value="${esc(r.note || "")}" maxlength="120" placeholder="＋ 備註" aria-label="備註" />
      </div>
      <button type="button" class="todo-del" data-room-del title="刪除" aria-label="刪除">✕</button>
    </li>`).join("") : `<li class="empty">還沒有想玩的密室，輸入名稱加入吧！</li>`;
}

export function bindRooms() {
  const list = $("#roomList");
  $("#roomForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    const name = f.name.value.trim();
    if (!name) return;
    if (state.rooms.some((r) => r.name.trim() === name)) return toast("清單裡已經有這間密室了");
    try {
      await store.setItem("rooms", uid(), { name, note: f.note.value.trim(), createdAt: Date.now() });
      f.reset();
      f.name.focus();
    } catch (err) { console.error(err); toast("新增失敗：" + err.message); }
  });
  list.addEventListener("change", (e) => {
    const field = e.target.dataset.roomField;
    const id = e.target.closest(".room")?.dataset.id;
    if (!field || !id) return;
    const value = e.target.value.trim();
    if (field === "name" && !value) {
      e.target.value = state.rooms.find((r) => r.id === id)?.name || "";
      return;
    }
    store.patchItem("rooms", id, { [field]: value });
  });
  list.addEventListener("keydown", (e) => {
    if (e.target.matches("[data-room-field]") && e.key === "Enter") e.target.blur();
  });
  list.addEventListener("click", (e) => {
    if (!e.target.closest("[data-room-del]")) return;
    const id = e.target.closest(".room")?.dataset.id;
    const r = state.rooms.find((x) => x.id === id);
    if (r && confirm(`從清單移除「${r.name}」？`)) store.removeItem("rooms", id);
  });
  list.addEventListener("focusout", () => setTimeout(() => roomPending && renderRooms(), 0));
}
