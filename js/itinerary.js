// ① 行程頁
import { TRIP_DAYS } from "./constants.js";
import { $, $$, esc, dayLabel, fmtAmount, toast } from "./utils.js";
import { store, state } from "./state.js";
import { memberLabel } from "./members.js";
import { isAdmin, requireAdmin } from "./auth.js";

let editingItinId = null;
let itinPending = false;

// 行程的「參加者／費用」列；沒有相關資料的行程（例如搭機）不顯示
function itinExtras(i) {
  const people = i.participants || [];
  const cap = Number(i.capacity) || 0;
  const price = Number(i.price) || 0;
  let html = "";
  if (price) {
    html += `<div class="itin-meta">💰 ${fmtAmount(price, "CNY")}／人${cap ? ` × ${cap} 人 = ${fmtAmount(price * cap, "CNY")}` : ""}</div>`;
  }
  if (people.length || cap) {
    const off = cap && people.length !== cap;
    html += `<div class="itin-people">
      <span class="itin-count${off ? " off" : ""}">👥 ${people.length}${cap ? `／${cap}` : ""} 人</span>
      ${people.length ? people.map((p) => `<span class="itin-person">${memberLabel(p)}</span>`).join("") : `<span class="muted">尚未選參加者</span>`}
    </div>`;
  }
  return html;
}

function updateItinPeopleCount() {
  const n = $$("#itinPeople input:checked").length;
  const cap = Number($("#itinForm").capacity.value) || 0;
  const el = $("#itinPeopleCount");
  el.textContent = `已選 ${n}${cap ? `／${cap}` : ""} 人` + (cap && n > cap ? `，超出 ${n - cap} 人` : cap && n < cap ? `，還差 ${cap - n} 人` : "");
  el.classList.toggle("over", !!cap && n > cap);
}

export function renderItinerary() {
  const root = $("#itineraryDays");
  // 使用者正在打字時不重畫，避免游標跳掉；離開欄位後再更新
  if (root.contains(document.activeElement) && document.activeElement.matches("input,textarea,select")) {
    itinPending = true;
    return;
  }
  itinPending = false;
  const s = state.settings;
  const otherDates = [...new Set(state.itinerary.map((i) => i.date))].filter((d) => !TRIP_DAYS.includes(d)).sort();
  const days = [...TRIP_DAYS, ...otherDates];
  root.innerHTML = days.map((date) => {
    const idx = TRIP_DAYS.indexOf(date);
    const items = state.itinerary
      .filter((i) => i.date === date)
      .sort((a, b) => (a.time || "99").localeCompare(b.time || "99") || (a.createdAt || 0) - (b.createdAt || 0));
    return `
      <article class="day">
        <div class="day-head">
          <span class="day-num">${idx >= 0 ? "Day " + (idx + 1) : "其他"}</span>
          <span class="day-date">${dayLabel(date)}</span>
          <input class="day-title" data-date="${esc(date)}" value="${esc(s.dayTitles[date] || "")}" placeholder="${isAdmin ? "點此輸入當日主題" : "（登入後可設定當日主題）"}" maxlength="40" ${isAdmin ? "" : "readonly"} />
        </div>
        <ul class="itin-items">
          ${items.length ? items.map((i) => `
            <li class="itin-item" data-id="${esc(i.id)}" tabindex="0">
              <div class="itin-time">${esc(i.time || "—")}${i.time && i.endTime ? `<small>–${esc(i.endTime)}</small>` : ""}</div>
              <div>
                <div class="itin-title">${esc(i.title)}</div>
                ${i.place ? `<div class="itin-meta">📍 ${esc(i.place)}</div>` : ""}
                ${itinExtras(i)}
                ${i.note ? `<div class="itin-meta">${esc(i.note)}</div>` : ""}
                ${i.link && /^https?:\/\//i.test(i.link) ? `<div class="itin-meta"><a href="${esc(i.link)}" target="_blank" rel="noopener">🔗 連結</a></div>` : ""}
              </div>
            </li>`).join("") : `<li class="empty">尚無行程</li>`}
        </ul>
        <div class="day-foot"><button class="btn small" data-add-itin="${esc(date)}">＋ 新增</button></div>
      </article>`;
  }).join("");
}

function openItinDialog(date, item) {
  editingItinId = item ? item.id : null;
  const f = $("#itinForm");
  const dates = [...new Set([...TRIP_DAYS, item?.date].filter(Boolean))];
  f.date.innerHTML = dates.map((d) => `<option value="${esc(d)}">${dayLabel(d)}</option>`).join("");
  f.date.value = item ? item.date : date;
  f.time.value = item?.time || "";
  f.endTime.value = item?.endTime || "";
  f.price.value = item?.price || "";
  f.capacity.value = item?.capacity || "";
  f.title.value = item?.title || "";
  f.place.value = item?.place || "";
  f.link.value = item?.link || "";
  f.note.value = item?.note || "";
  // 已不在成員名單、但仍掛在此行程的人也列出，避免儲存時默默消失
  const going = new Set(item?.participants || []);
  $("#itinPeople").innerHTML = [...new Set([...state.settings.members, ...going])].map((m) => `
    <label class="chip-check"><input type="checkbox" value="${esc(m)}" ${going.has(m) ? "checked" : ""} /><span>${memberLabel(m)}</span></label>`).join("");
  updateItinPeopleCount();
  $("#itinDialogTitle").textContent = item ? "編輯行程" : "新增行程";
  $("#itinDelete").hidden = !item;
  $("#itinDialog").showModal();
}

export function bindItinerary() {
  const root = $("#itineraryDays");
  root.addEventListener("click", (e) => {
    const add = e.target.closest("[data-add-itin]");
    if (add) return openItinDialog(add.dataset.addItin);
    if (e.target.closest("a")) return;
    const li = e.target.closest(".itin-item");
    if (li) requireAdmin(() => openItinDialog(null, state.itinerary.find((i) => i.id === li.dataset.id)));
  });
  // 未登入時點當日主題 → 先登入，登入後自動聚焦該欄位
  root.addEventListener("mousedown", (e) => {
    const t = e.target.closest(".day-title");
    if (!t || isAdmin) return;
    e.preventDefault();
    const date = t.dataset.date;
    requireAdmin(() => $(`.day-title[data-date="${CSS.escape(date)}"]`)?.focus());
  });
  root.addEventListener("keydown", (e) => {
    const li = e.target.closest(".itin-item");
    if (li && e.key === "Enter") requireAdmin(() => openItinDialog(null, state.itinerary.find((i) => i.id === li.dataset.id)));
    if (e.target.matches(".day-title") && e.key === "Enter") e.target.blur();
  });
  root.addEventListener("change", (e) => {
    if (e.target.matches(".day-title") && isAdmin) {
      store.saveSettings({ dayTitles: { [e.target.dataset.date]: e.target.value.trim() } });
    }
  });
  root.addEventListener("focusout", () => setTimeout(() => itinPending && renderItinerary(), 0));

  $("#itinForm").addEventListener("input", (e) => {
    if (e.target.name === "capacity" || e.target.closest("#itinPeople")) updateItinPeopleCount();
  });
  $$("#itinForm [data-people]").forEach((b) => b.addEventListener("click", () => {
    $$("#itinPeople input").forEach((i) => (i.checked = b.dataset.people === "all"));
    updateItinPeopleCount();
  }));

  $("#itinForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    const obj = {
      date: f.date.value,
      time: f.time.value,
      endTime: f.endTime.value,
      title: f.title.value.trim(),
      place: f.place.value.trim(),
      price: Number(f.price.value) || 0,
      capacity: Number(f.capacity.value) || 0,
      participants: $$("#itinPeople input:checked").map((i) => i.value),
      link: f.link.value.trim(),
      note: f.note.value.trim(),
    };
    if (!obj.title) return;
    if (editingItinId && !isAdmin) return requireAdmin(() => f.requestSubmit());
    $("#itinDialog").close();
    try {
      if (editingItinId) await store.update("itinerary", editingItinId, obj);
      else await store.add("itinerary", { ...obj, createdAt: Date.now() });
      toast("行程已儲存");
    } catch (err) { console.error(err); toast("儲存失敗：" + err.message); }
  });
  $("#itinDelete").addEventListener("click", async () => {
    if (!editingItinId) return;
    if (!isAdmin) return requireAdmin(() => $("#itinDelete").click());
    if (!confirm("確定刪除這個行程？")) return;
    $("#itinDialog").close();
    await store.remove("itinerary", editingItinId);
    toast("已刪除");
  });
}
