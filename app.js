import { FIREBASE_CONFIG, TRIP_ID } from "./firebase-config.js";

/* ───────────────────────── 常數 ───────────────────────── */
const TRIP_DAYS = ["2027-04-03", "2027-04-04", "2027-04-05", "2027-04-06", "2027-04-07"];
const DEFAULT_SETTINGS = {
  members: ["夏夏", "慷", "ROSE", "Daisy", "柚柚"],
  baseCurrency: "CNY",
  rate: 4.5, // 1 CNY = ? TWD
  dayTitles: {},
  // 同行夥伴 icon（成員名稱 → emoji；空字串代表不顯示）
  memberIcons: { "夏夏": "🩵", "慷": "🦊", "ROSE": "🌹", "Daisy": "🌼", "柚柚": "🍐" },
};
const CATEGORIES = ["密室門票", "餐飲", "交通", "住宿", "景點娛樂", "購物", "其他"];
const METHODS = ["現金", "信用卡", "支付寶", "微信支付", "銀行轉帳", "其他"];
const REPAY = "還款轉帳";
const SYMBOL = { CNY: "¥", TWD: "NT$" };
const WEEK = ["日", "一", "二", "三", "四", "五", "六"];
// 管理員密碼的 SHA-256（只有登入後才能編輯／刪除；新增不需登入）
const ADMIN_HASH = "577fba0b80d791636e583ebc868cf72baf53b9c32e18d501355f2a4fca8820cd";
const ADMIN_KEY = "sh-escape:admin";
const FIREBASE_SDK = "https://www.gstatic.com/firebasejs/10.12.2/";

/* ───────────────────────── 工具 ───────────────────────── */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const memberIcon = (name) => String(state.settings.memberIcons?.[name] || "").trim();
// 回傳已跳脫的「icon + 名字」HTML
const memberLabel = (name, cls = "m-ico") => {
  const ico = memberIcon(name);
  return (ico ? `<span class="${cls}">${esc(ico)}</span>` : "") + esc(name);
};
// 純文字版（給 <option>、複製文字用，未跳脫）
const memberText = (name) => (memberIcon(name) ? `${memberIcon(name)} ${name}` : name);
const memberLabels = (names) => names.map((n) => memberLabel(n)).join("、");
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const dayLabel = (iso) => {
  const d = new Date(iso + "T00:00:00");
  if (isNaN(d)) return esc(iso);
  return `${d.getMonth() + 1}/${d.getDate()}（${WEEK[d.getDay()]}）`;
};
const fmtCents = (cents, cur) => {
  const v = (cents / 100).toLocaleString("zh-TW", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  return `${SYMBOL[cur] || ""}${v}`;
};
const fmtAmount = (amount, cur) =>
  `${SYMBOL[cur] || ""}${Number(amount).toLocaleString("zh-TW", { maximumFractionDigits: 2 })}`;

let toastTimer;
function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 2200);
}

function setStatus(text, kind) {
  const el = $("#syncStatus");
  el.textContent = text;
  el.className = "badge " + (kind || "");
}

/* ───────────────────────── 資料儲存層 ───────────────────────── */
// 兩種後端提供相同介面：subscribe / add / update / remove / saveSettings
function createLocalStore() {
  const KEY = "sh-escape:" + TRIP_ID;
  const load = () => {
    let d;
    try { d = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { d = {}; }
    d.settings ||= null;
    d.expenses ||= [];
    d.itinerary ||= [];
    d.todos ||= {};
    d.rooms ||= {};
    return d;
  };
  let data = load();
  const listeners = [];
  const emit = () => listeners.forEach((f) => f(structuredClone(data)));
  const save = () => { localStorage.setItem(KEY, JSON.stringify(data)); emit(); };
  window.addEventListener("storage", (e) => { if (e.key === KEY) { data = load(); emit(); } });
  return {
    mode: "local",
    subscribe(f) { listeners.push(f); f(structuredClone(data)); },
    async add(coll, obj) { data[coll].push({ ...obj, id: uid() }); save(); },
    async update(coll, id, patch) {
      const item = data[coll].find((x) => x.id === id);
      if (item) Object.assign(item, patch);
      save();
    },
    async remove(coll, id) { data[coll] = data[coll].filter((x) => x.id !== id); save(); },
    async setItem(field, id, obj) { data[field][id] = obj; save(); },
    async patchItem(field, id, patch) { if (data[field][id]) Object.assign(data[field][id], patch); save(); },
    async removeItem(field, id) { delete data[field][id]; save(); },
    async saveSettings(patch) {
      data.settings = { ...(data.settings || DEFAULT_SETTINGS), ...patch };
      if (patch.dayTitles) data.settings.dayTitles = { ...(data.settings.dayTitles || {}), ...patch.dayTitles };
      save();
    },
  };
}

async function createFirebaseStore(cfg) {
  const { initializeApp } = await import(FIREBASE_SDK + "firebase-app.js");
  const fs = await import(FIREBASE_SDK + "firebase-firestore.js");
  const app = initializeApp(cfg);
  const db = fs.getFirestore(app);
  const tripRef = fs.doc(db, "trips", TRIP_ID);
  const data = { settings: null, expenses: [], itinerary: [], todos: {}, rooms: {} };
  const ready = { settings: false, expenses: false, itinerary: false };
  const listeners = [];
  const emit = () => {
    if (Object.values(ready).every(Boolean)) listeners.forEach((f) => f(structuredClone(data)));
  };
  const onErr = (err) => {
    console.error(err);
    setStatus(err.code === "permission-denied" ? "無權限：請檢查 Firestore 規則" : "連線錯誤", "err");
  };

  fs.onSnapshot(tripRef, { includeMetadataChanges: true }, (snap) => {
    if (!snap.exists() && !snap.metadata.fromCache) {
      fs.setDoc(tripRef, { settings: DEFAULT_SETTINGS }, { merge: true }).catch(onErr);
    }
    data.settings = snap.exists() ? snap.data().settings || null : null;
    data.todos = snap.exists() ? snap.data().todos || {} : {};
    data.rooms = snap.exists() ? snap.data().rooms || {} : {};
    ready.settings = true;
    if (snap.metadata.hasPendingWrites) setStatus("同步中…", "warn");
    else if (snap.metadata.fromCache) setStatus("離線（重新連線後會自動同步）", "warn");
    else setStatus("已即時同步", "ok");
    emit();
  }, onErr);

  for (const coll of ["expenses", "itinerary"]) {
    fs.onSnapshot(fs.collection(tripRef, coll), (snap) => {
      data[coll] = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      ready[coll] = true;
      emit();
    }, onErr);
  }

  return {
    mode: "cloud",
    subscribe(f) { listeners.push(f); emit(); },
    add: (coll, obj) => fs.addDoc(fs.collection(tripRef, coll), obj),
    update: (coll, id, patch) => fs.updateDoc(fs.doc(tripRef, coll, id), patch),
    remove: (coll, id) => fs.deleteDoc(fs.doc(tripRef, coll, id)),
    saveSettings: (patch) => fs.setDoc(tripRef, { settings: patch }, { merge: true }),
    // 待辦（todos）與想玩的密室（rooms）存在旅程文件的 map 欄位，
    // 逐項以欄位路徑更新，多人同時編輯也不會互相覆蓋
    setItem: (field, id, obj) => fs.setDoc(tripRef, { [field]: { [id]: obj } }, { merge: true }),
    patchItem: (field, id, patch) => fs.updateDoc(tripRef, ...Object.entries(patch).flatMap(([k, v]) => [new fs.FieldPath(field, id, k), v])),
    removeItem: (field, id) => fs.updateDoc(tripRef, new fs.FieldPath(field, id), fs.deleteField()),
  };
}

/* ───────────────────────── 狀態 ───────────────────────── */
let store;
let state = { settings: { ...DEFAULT_SETTINGS }, expenses: [], itinerary: [], todos: [], rooms: [] };
let editingExpenseId = null;
let editingItinId = null;
let lastDate = TRIP_DAYS[0];

function normalize(raw) {
  const settings = { ...DEFAULT_SETTINGS, ...(raw.settings || {}) };
  settings.dayTitles = { ...(settings.dayTitles || {}) };
  settings.memberIcons = { ...DEFAULT_SETTINGS.memberIcons, ...((raw.settings || {}).memberIcons || {}) };
  settings.rate = Number(settings.rate) > 0 ? Number(settings.rate) : DEFAULT_SETTINGS.rate;
  if (!Array.isArray(settings.members) || !settings.members.length) settings.members = [...DEFAULT_SETTINGS.members];
  const mapToList = (m) => Object.entries(m || {})
    .filter(([, t]) => t && typeof t === "object")
    .map(([id, t]) => ({ ...t, id }));
  return {
    settings, expenses: raw.expenses || [], itinerary: raw.itinerary || [],
    todos: mapToList(raw.todos), rooms: mapToList(raw.rooms),
  };
}

/* ───────────────────────── 計算 ───────────────────────── */
function toBaseCents(exp, s) {
  let amt = Number(exp.amount) || 0;
  const cur = exp.currency || "CNY";
  if (cur !== s.baseCurrency) amt = cur === "CNY" ? amt * s.rate : amt / s.rate;
  return Math.round(amt * 100);
}

// 平均分攤，分不完的「分」依序分配給前面的人，確保總和完全相等
function splitCents(total, people) {
  const n = people.length;
  if (!n) return [];
  const base = Math.floor(total / n);
  const rem = total - base * n;
  return people.map((p, i) => [p, base + (i < rem ? 1 : 0)]);
}

function allPeople(s, expenses) {
  const set = new Set(s.members);
  for (const e of expenses) {
    if (e.payer) set.add(e.payer);
    (e.splitWith || []).forEach((p) => set.add(p));
  }
  return [...set];
}

function computeBalances(s, expenses) {
  const people = allPeople(s, expenses);
  const z = () => Object.fromEntries(people.map((p) => [p, 0]));
  const paid = z(), share = z(), sent = z(), received = z();
  for (const e of expenses) {
    const cents = toBaseCents(e, s);
    const split = splitCents(cents, e.splitWith || []);
    if (!split.length) continue;
    if (e.category === REPAY) {
      sent[e.payer] += cents;
      split.forEach(([p, c]) => (received[p] += c));
    } else {
      paid[e.payer] += cents;
      split.forEach(([p, c]) => (share[p] += c));
    }
  }
  const net = Object.fromEntries(people.map((p) => [p, paid[p] - share[p] + sent[p] - received[p]]));
  return { people, paid, share, sent, received, net };
}

// 最少轉帳次數：把人分成「淨額總和為 0」的最多組，每組 k 人只需 k-1 筆轉帳。
function minTransfers(net) {
  const entries = Object.entries(net).filter(([, v]) => v !== 0);
  const n = entries.length;
  if (!n) return [];
  const greedy = (group) => {
    const cred = group.filter(([, v]) => v > 0).map(([p, v]) => ({ p, v })).sort((a, b) => b.v - a.v);
    const debt = group.filter(([, v]) => v < 0).map(([p, v]) => ({ p, v: -v })).sort((a, b) => b.v - a.v);
    const out = [];
    let i = 0, j = 0;
    while (i < cred.length && j < debt.length) {
      const amt = Math.min(cred[i].v, debt[j].v);
      if (amt > 0) out.push({ from: debt[j].p, to: cred[i].p, cents: amt });
      cred[i].v -= amt; debt[j].v -= amt;
      if (cred[i].v === 0) i++;
      if (debt[j].v === 0) j++;
    }
    return out;
  };
  if (n > 14) return greedy(entries);

  const full = (1 << n) - 1;
  const sum = new Array(full + 1).fill(0);
  for (let m = 1; m <= full; m++) {
    const low = m & -m;
    sum[m] = sum[m ^ low] + entries[31 - Math.clz32(low)][1];
  }
  // best[m] = m 能切成「總和為 0 的子集合」的最多組數；choice 記錄取哪一組
  const best = new Array(full + 1).fill(-1);
  const choice = new Array(full + 1).fill(0);
  best[0] = 0;
  for (let m = 1; m <= full; m++) {
    if (sum[m] !== 0) continue;
    const low = m & -m;
    const rest = m ^ low;
    // 列舉包含最低位元的子集合 sub
    for (let r = rest; ; r = (r - 1) & rest) {
      const sub = r | low;
      if (sum[sub] === 0 && best[m ^ sub] >= 0 && best[m ^ sub] + 1 > best[m]) {
        best[m] = best[m ^ sub] + 1;
        choice[m] = sub;
      }
      if (r === 0) break;
    }
  }
  const out = [];
  let m = full;
  while (m) {
    const sub = choice[m];
    out.push(...greedy(entries.filter((_, i) => sub & (1 << i))));
    m ^= sub;
  }
  return out;
}

/* ───────────────────────── 管理員登入 ───────────────────────── */
let isAdmin = localStorage.getItem(ADMIN_KEY) === ADMIN_HASH;
let pendingAdminAction = null;

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// 需要管理員權限的動作：已登入就直接執行，否則先跳出登入視窗，成功後再執行
function requireAdmin(action) {
  if (isAdmin) return action();
  pendingAdminAction = action;
  const dlg = $("#loginDialog");
  $("#loginForm").reset();
  $("#loginError").hidden = true;
  dlg.showModal();
}

function setAdmin(on) {
  isAdmin = on;
  if (on) localStorage.setItem(ADMIN_KEY, ADMIN_HASH);
  else localStorage.removeItem(ADMIN_KEY);
  renderAuth();
  if (store) renderAll();
}

function renderAuth() {
  document.body.classList.toggle("is-admin", isAdmin);
  const btn = $("#authBtn");
  btn.textContent = isAdmin ? "🔓 管理員 · 登出" : "🔒 登入編輯";
  btn.title = isAdmin ? "登出管理員" : "登入後才能編輯或刪除資料";
  $("#settingsLockNote").hidden = isAdmin;
}

function bindAuth() {
  renderAuth();
  $("#authBtn").addEventListener("click", () => {
    if (!isAdmin) return requireAdmin(() => toast("已登入，可以編輯與刪除"));
    if (!confirm("登出管理員？登出後只能新增資料。")) return;
    if (editingExpenseId) resetExpenseForm();
    setAdmin(false);
    toast("已登出");
  });
  $("#settingsDialog").addEventListener("click", (e) => {
    if (e.target.closest("[data-login]")) requireAdmin(() => toast("已登入，可以編輯與刪除"));
  });
  $("#loginForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const ok = (await sha256(e.target.password.value.trim())) === ADMIN_HASH;
    if (!ok) {
      $("#loginError").hidden = false;
      e.target.password.select();
      return;
    }
    $("#loginDialog").close();
    setAdmin(true);
    const action = pendingAdminAction;
    pendingAdminAction = null;
    if (action) action();
  });
  $("#loginDialog").addEventListener("close", () => (pendingAdminAction = null));
}

/* ───────────────────────── 分頁 ───────────────────────── */
function showTab() {
  const tab = (location.hash || "#itinerary").slice(1);
  const valid = ["itinerary", "ledger", "settle", "lists"].includes(tab) ? tab : "itinerary";
  $$(".tabs a").forEach((a) => a.classList.toggle("active", a.dataset.tab === valid));
  $$(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === "tab-" + valid));
}
window.addEventListener("hashchange", showTab);

/* ───────────────────────── ① 行程 ───────────────────────── */
let itinPending = false;
function renderItinerary() {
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
              <div class="itin-time">${esc(i.time || "—")}</div>
              <div>
                <div class="itin-title">${esc(i.title)}</div>
                ${i.place ? `<div class="itin-meta">📍 ${esc(i.place)}</div>` : ""}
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
  f.title.value = item?.title || "";
  f.place.value = item?.place || "";
  f.link.value = item?.link || "";
  f.note.value = item?.note || "";
  $("#itinDialogTitle").textContent = item ? "編輯行程" : "新增行程";
  $("#itinDelete").hidden = !item;
  $("#itinDialog").showModal();
}

function bindItinerary() {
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

  $("#itinForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const f = e.target;
    const obj = {
      date: f.date.value,
      time: f.time.value,
      title: f.title.value.trim(),
      place: f.place.value.trim(),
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

/* ───────────────────────── 待辦清單（不需登入） ───────────────────────── */
let todoPending = false;
function renderTodos() {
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

function bindTodos() {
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

/* ───────────────────────── 想玩的密室（不需登入） ───────────────────────── */
let roomPending = false;
function renderRooms() {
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

function bindRooms() {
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

/* ───────────────────────── ② 記帳 ───────────────────────── */
function fillSelect(sel, values, keep = true, label = (v) => v) {
  const cur = sel.value;
  sel.innerHTML = values.map((v) => `<option value="${esc(v)}">${esc(label(v))}</option>`).join("");
  if (keep && values.includes(cur)) sel.value = cur;
}

function renderSplitBoxes() {
  const box = $("#splitBoxes");
  const checked = new Set($$("input", box).filter((i) => i.checked).map((i) => i.value));
  const first = !box.children.length;
  box.innerHTML = state.settings.members.map((m) => `
    <label class="chip-check"><input type="checkbox" value="${esc(m)}" ${first || checked.has(m) ? "checked" : ""} /><span>${memberLabel(m)}</span></label>`).join("");
  updateSplitPreview();
}

function updateSplitPreview() {
  const f = $("#expenseForm");
  const people = $$("#splitBoxes input:checked").map((i) => i.value);
  const amt = Number(f.amount.value);
  const el = $("#splitPreview");
  if (!people.length) el.textContent = "請至少選一位分攤對象";
  else if (amt > 0) {
    const each = splitCents(Math.round(amt * 100), people)[0][1];
    el.textContent = `${people.length} 人平均分攤，每人約 ${fmtCents(each, f.currency.value)}`;
  } else el.textContent = `${people.length} 人平均分攤`;
}

function resetExpenseForm() {
  const f = $("#expenseForm");
  editingExpenseId = null;
  f.reset();
  f.date.value = lastDate;
  f.currency.value = "CNY";
  $$("#splitBoxes input").forEach((i) => (i.checked = true));
  $("#formTitle").textContent = "新增一筆";
  $("#submitBtn").textContent = "新增";
  $("#cancelEdit").hidden = true;
  updateSplitPreview();
  renderExpenseList();
}

function startEditExpense(id) {
  const e = state.expenses.find((x) => x.id === id);
  if (!e) return;
  const f = $("#expenseForm");
  editingExpenseId = id;
  // 若資料中有不在選單裡的值（例如被移除的成員），暫時加入選項
  for (const [name, val] of [["category", e.category], ["payer", e.payer], ["method", e.method]]) {
    if (val && ![...f[name].options].some((o) => o.value === val)) f[name].add(new Option(val, val));
    f[name].value = val;
  }
  f.date.value = e.date;
  f.name.value = e.name;
  f.amount.value = e.amount;
  f.currency.value = e.currency || "CNY";
  f.note.value = e.note || "";
  const split = new Set(e.splitWith || []);
  $$("#splitBoxes input").forEach((i) => (i.checked = split.has(i.value)));
  $("#formTitle").textContent = "編輯帳目";
  $("#submitBtn").textContent = "儲存修改";
  $("#cancelEdit").hidden = false;
  updateSplitPreview();
  renderExpenseList();
  f.scrollIntoView({ behavior: "smooth", block: "start" });
}

function expenseCard(e) {
  const s = state.settings;
  const isRepay = e.category === REPAY;
  const split = e.splitWith || [];
  const allMembers = split.length === s.members.length && s.members.every((m) => split.includes(m));
  const splitText = isRepay ? `收款：${memberLabels(split)}` : `分攤：${allMembers ? "全員" : memberLabels(split)}（${split.length} 人）`;
  return `
    <div class="exp ${editingExpenseId === e.id ? "editing" : ""}" data-id="${esc(e.id)}">
      <div>
        <span class="tag ${isRepay ? "repay" : ""}">${esc(e.category)}</span>
        <span class="exp-name">${esc(e.name)}</span>
      </div>
      <div class="exp-amt">${fmtAmount(e.amount, e.currency || "CNY")}</div>
      <div class="exp-meta">
        ${dayLabel(e.date)} · <b>${memberLabel(e.payer)}</b> ${isRepay ? "轉帳" : "墊付"} · ${esc(e.method)}<br />
        ${splitText}${e.note ? ` · ${esc(e.note)}` : ""}
      </div>
      <div class="exp-actions">
        <button class="btn small" data-edit="${esc(e.id)}">編輯</button>
        <button class="btn small danger" data-del="${esc(e.id)}">刪除</button>
      </div>
    </div>`;
}

function sortExpenses(list) {
  return [...list].sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
}

function renderExpenseList() {
  const fd = $("#filterDate"), fp = $("#filterPerson");
  const dates = [...new Set([...TRIP_DAYS, ...state.expenses.map((e) => e.date)])].sort();
  const people = allPeople(state.settings, state.expenses);
  const dv = fd.value, pv = fp.value;
  fd.innerHTML = `<option value="">全部日期</option>` + dates.map((d) => `<option value="${esc(d)}">${dayLabel(d)}</option>`).join("");
  fp.innerHTML = `<option value="">全部人</option>` + people.map((p) => `<option value="${esc(p)}">${esc(memberText(p))}</option>`).join("");
  if (dates.includes(dv)) fd.value = dv;
  if (people.includes(pv)) fp.value = pv;

  const list = sortExpenses(state.expenses).filter((e) =>
    (!fd.value || e.date === fd.value) &&
    (!fp.value || e.payer === fp.value || (e.splitWith || []).includes(fp.value)));
  const s = state.settings;
  const spend = list.filter((e) => e.category !== REPAY).reduce((t, e) => t + toBaseCents(e, s), 0);
  $("#ledgerSummary").textContent = `共 ${list.length} 筆 · 消費合計 ${fmtCents(spend, s.baseCurrency)}`;
  $("#expenseList").innerHTML = list.length ? list.map(expenseCard).join("") : `<div class="empty">還沒有帳目</div>`;
}

function renderLedgerForm() {
  const f = $("#expenseForm");
  fillSelect(f.category, [...CATEGORIES, REPAY]);
  fillSelect(f.payer, state.settings.members, true, memberText);
  fillSelect(f.method, METHODS);
  renderSplitBoxes();
}

function bindLedger() {
  const f = $("#expenseForm");
  f.date.value = lastDate;
  f.addEventListener("input", (e) => {
    if (e.target.name === "amount" || e.target.name === "currency" || e.target.closest("#splitBoxes")) updateSplitPreview();
  });
  f.addEventListener("change", (e) => {
    if (e.target.name === "currency" || e.target.closest("#splitBoxes")) updateSplitPreview();
  });
  $$("[data-split]", f).forEach((b) => b.addEventListener("click", () => {
    $$("#splitBoxes input").forEach((i) => (i.checked = b.dataset.split === "all"));
    updateSplitPreview();
  }));
  f.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const splitWith = $$("#splitBoxes input:checked").map((i) => i.value);
    if (!splitWith.length) return toast("請至少選一位分攤對象");
    const amount = Math.round(Number(f.amount.value) * 100) / 100;
    if (!(amount > 0)) return toast("請輸入金額");
    const obj = {
      date: f.date.value,
      category: f.category.value,
      payer: f.payer.value,
      method: f.method.value,
      name: f.name.value.trim(),
      amount,
      currency: f.currency.value,
      splitWith,
      note: f.note.value.trim(),
    };
    lastDate = obj.date;
    try {
      if (editingExpenseId) {
        if (!isAdmin) { resetExpenseForm(); return toast("請先登入才能修改帳目"); }
        await store.update("expenses", editingExpenseId, obj);
        toast("已更新");
      } else {
        await store.add("expenses", { ...obj, createdAt: Date.now() });
        toast("已新增");
      }
      resetExpenseForm();
    } catch (err) { console.error(err); toast("儲存失敗：" + err.message); }
  });
  $("#cancelEdit").addEventListener("click", resetExpenseForm);
  $("#filterDate").addEventListener("change", renderExpenseList);
  $("#filterPerson").addEventListener("change", renderExpenseList);
  $("#expenseList").addEventListener("click", async (e) => {
    const ed = e.target.closest("[data-edit]");
    if (ed) return requireAdmin(() => startEditExpense(ed.dataset.edit));
    const del = e.target.closest("[data-del]");
    if (del) {
      requireAdmin(async () => {
        const item = state.expenses.find((x) => x.id === del.dataset.del);
        if (!item || !confirm(`確定刪除「${item.name}」？`)) return;
        await store.remove("expenses", item.id);
        if (editingExpenseId === item.id) resetExpenseForm();
        toast("已刪除");
      });
    }
  });
}

/* ───────────────────────── ③ 結算 ───────────────────────── */
let lastTransfers = [];
function renderSettle() {
  const s = state.settings;
  const cur = s.baseCurrency;
  const b = computeBalances(s, state.expenses);
  const transfers = minTransfers(b.net);
  lastTransfers = transfers;

  $("#settleCurrencyHint").textContent =
    `所有金額換算為${cur === "CNY" ? "人民幣" : "台幣"}結算（匯率 1 人民幣 = ${s.rate} 台幣，可在右上角 ⚙ 修改）。`;

  $("#transferList").innerHTML = !state.expenses.length
    ? `<div class="empty">還沒有帳目</div>`
    : transfers.length
      ? transfers.map((t, i) => `
        <div class="transfer">
          <span class="who">${memberLabel(t.from)}</span><span class="arrow">→ 轉給 →</span><span class="who">${memberLabel(t.to)}</span>
          <span class="amt">${fmtCents(t.cents, cur)}</span>
          <button class="btn small" data-settle="${i}">標記已轉帳</button>
        </div>`).join("")
      : `<div class="done-msg">🎉 大家都結清了！</div>`;

  const sum = (o) => b.people.reduce((t, p) => t + o[p], 0);
  const hasRepay = b.people.some((p) => b.sent[p] || b.received[p]);
  $("#balanceTable").innerHTML = `
    <thead><tr><th>成員</th><th>墊付總額</th><th>應分攤</th>${hasRepay ? "<th>已轉出</th><th>已收到</th>" : ""}<th>結算</th></tr></thead>
    <tbody>${b.people.map((p) => {
      const n = b.net[p];
      return `<tr>
        <td>${memberLabel(p)}</td>
        <td>${fmtCents(b.paid[p], cur)}</td>
        <td>${fmtCents(b.share[p], cur)}</td>
        ${hasRepay ? `<td>${fmtCents(b.sent[p], cur)}</td><td>${fmtCents(b.received[p], cur)}</td>` : ""}
        <td class="${n > 0 ? "pos" : n < 0 ? "neg" : ""}">${n > 0 ? "應收 " : n < 0 ? "應付 " : ""}${fmtCents(Math.abs(n), cur)}</td>
      </tr>`;
    }).join("")}</tbody>
    <tfoot><tr><td>合計</td><td>${fmtCents(sum(b.paid), cur)}</td><td>${fmtCents(sum(b.share), cur)}</td>${hasRepay ? `<td>${fmtCents(sum(b.sent), cur)}</td><td>${fmtCents(sum(b.received), cur)}</td>` : ""}<td></td></tr></tfoot>`;

  // 每日明細（不含還款）
  const spends = state.expenses.filter((e) => e.category !== REPAY);
  const dates = [...new Set(spends.map((e) => e.date))].sort();
  const byDate = Object.fromEntries(dates.map((d) => [d, spends.filter((e) => e.date === d)]));
  const dayShare = (list) => {
    const o = Object.fromEntries(b.people.map((p) => [p, 0]));
    for (const e of list) splitCents(toBaseCents(e, s), e.splitWith || []).forEach(([p, c]) => (o[p] += c));
    return o;
  };

  if (!dates.length) {
    $("#dailyMatrix").innerHTML = `<tbody><tr><td class="empty">還沒有消費</td></tr></tbody>`;
    $("#dailyDetail").innerHTML = `<div class="empty">還沒有消費</div>`;
  } else {
    const shares = Object.fromEntries(dates.map((d) => [d, dayShare(byDate[d])]));
    const total = (d) => byDate[d].reduce((t, e) => t + toBaseCents(e, s), 0);
    $("#dailyMatrix").innerHTML = `
      <thead><tr><th>日期</th>${b.people.map((p) => `<th>${memberLabel(p)}</th>`).join("")}<th>當日合計</th></tr></thead>
      <tbody>${dates.map((d) => `<tr><td>${dayLabel(d)}</td>${b.people.map((p) => `<td>${shares[d][p] ? fmtCents(shares[d][p], cur) : "–"}</td>`).join("")}<td><b>${fmtCents(total(d), cur)}</b></td></tr>`).join("")}</tbody>
      <tfoot><tr><td>總計</td>${b.people.map((p) => `<td>${fmtCents(b.share[p], cur)}</td>`).join("")}<td>${fmtCents(sum(b.share), cur)}</td></tr></tfoot>`;

    $("#dailyDetail").innerHTML = dates.map((d) => {
      const list = byDate[d].sort((a, b2) => (a.createdAt || 0) - (b2.createdAt || 0));
      const cats = {};
      list.forEach((e) => (cats[e.category] = (cats[e.category] || 0) + toBaseCents(e, s)));
      const idx = TRIP_DAYS.indexOf(d);
      return `
        <details class="daycard" open>
          <summary>
            <b>${idx >= 0 ? "Day " + (idx + 1) + " · " : ""}${dayLabel(d)}</b>
            <span class="muted">${esc(s.dayTitles[d] || "")} ${list.length} 筆</span>
            <span class="total">${fmtCents(total(d), cur)}</span>
          </summary>
          <div class="inner">
            <div class="cat-chips">${Object.entries(cats).map(([c, v]) => `<span class="tag">${esc(c)} ${fmtCents(v, cur)}</span>`).join("")}</div>
            <div class="table-wrap"><table class="table">
              <thead><tr><th>項目</th><th class="left">類別</th><th class="left">墊付人</th><th class="left">付款方式</th><th>金額</th><th class="left">分攤對象</th></tr></thead>
              <tbody>${list.map((e) => `<tr>
                <td class="left">${esc(e.name)}${e.note ? `<div class="muted">${esc(e.note)}</div>` : ""}</td>
                <td class="left">${esc(e.category)}</td>
                <td class="left">${memberLabel(e.payer)}</td>
                <td class="left">${esc(e.method)}</td>
                <td>${fmtAmount(e.amount, e.currency || "CNY")}${(e.currency || "CNY") !== cur ? `<div class="muted">≈ ${fmtCents(toBaseCents(e, s), cur)}</div>` : ""}</td>
                <td class="left">${memberLabels(e.splitWith || [])}</td>
              </tr>`).join("")}</tbody>
            </table></div>
          </div>
        </details>`;
    }).join("");
  }

  const repays = sortExpenses(state.expenses.filter((e) => e.category === REPAY));
  $("#repayCard").hidden = !repays.length;
  $("#repayList").innerHTML = repays.map((e) => `
    <div class="transfer">
      <span class="muted">${dayLabel(e.date)}</span>
      <span class="who">${memberLabel(e.payer)}</span><span class="arrow">→</span><span class="who">${memberLabels(e.splitWith || [])}</span>
      <span class="amt">${fmtAmount(e.amount, e.currency || "CNY")}</span>
      <button class="btn small danger" data-unsettle="${esc(e.id)}">撤銷</button>
    </div>`).join("");
}

function settleText() {
  const s = state.settings;
  const cur = s.baseCurrency;
  const b = computeBalances(s, state.expenses);
  const lines = ["【上海密室遊 2027 分帳結算】", ""];
  if (!lastTransfers.length) lines.push("大家都結清了 🎉");
  else lastTransfers.forEach((t) => lines.push(`${memberText(t.from)} → ${memberText(t.to)}：${fmtCents(t.cents, cur)}`));
  lines.push("", "— 每人收支 —");
  b.people.forEach((p) => {
    const n = b.net[p];
    lines.push(`${memberText(p)}：墊付 ${fmtCents(b.paid[p], cur)}／分攤 ${fmtCents(b.share[p], cur)}／${n > 0 ? "應收" : n < 0 ? "應付" : "結清"} ${n ? fmtCents(Math.abs(n), cur) : ""}`.trim());
  });
  if (cur === "CNY" || state.expenses.some((e) => (e.currency || "CNY") !== cur)) lines.push("", `匯率：1 人民幣 = ${s.rate} 台幣`);
  lines.push(location.href.split("#")[0]);
  return lines.join("\n");
}

function bindSettle() {
  $("#transferList").addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-settle]");
    if (!btn) return;
    const t = lastTransfers[Number(btn.dataset.settle)];
    if (!t) return;
    const cur = state.settings.baseCurrency;
    if (!confirm(`確認 ${t.from} 已轉 ${fmtCents(t.cents, cur)} 給 ${t.to}？\n（會新增一筆「還款轉帳」紀錄）`)) return;
    await store.add("expenses", {
      date: todayISO(),
      category: REPAY,
      payer: t.from,
      method: "銀行轉帳",
      name: `${t.from} → ${t.to} 結算轉帳`,
      amount: t.cents / 100,
      currency: cur,
      splitWith: [t.to],
      note: "",
      createdAt: Date.now(),
    });
    toast("已標記轉帳");
  });
  $("#repayList").addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-unsettle]");
    if (!btn) return;
    requireAdmin(async () => {
      if (!confirm("撤銷這筆轉帳紀錄？")) return;
      await store.remove("expenses", btn.dataset.unsettle);
      toast("已撤銷");
    });
  });
  $("#copySettle").addEventListener("click", async () => {
    const text = settleText();
    try { await navigator.clipboard.writeText(text); toast("已複製，可直接貼到群組"); }
    catch { prompt("複製以下文字：", text); }
  });
}

/* ───────────────────────── 設定 ───────────────────────── */
function isUsed(name) {
  return state.expenses.some((e) => e.payer === name || (e.splitWith || []).includes(name));
}

function renderSettings() {
  const s = state.settings;
  $("#memberCount").innerHTML =
    s.members.map((m, i) => `<span class="crew-chip c${i % 8}">${memberLabel(m, "crew-ico")}</span>`).join("") +
    `<span class="crew-count">共 ${s.members.length} 人</span>`;
  const list = $("#memberList");
  if (!list.contains(document.activeElement)) {
    list.innerHTML = s.members.map((m, i) => `
      <li>
        <input class="icon-input" ${isAdmin ? "" : "disabled"} value="${esc(memberIcon(m))}" data-icon="${i}" maxlength="8" placeholder="🙂" aria-label="${esc(m)} 的 icon" title="輸入一個 emoji 當作 icon" />
        <input value="${esc(m)}" data-rename="${i}" maxlength="20" aria-label="成員名稱" ${isAdmin ? "" : "disabled"} />
        <button class="btn small danger" data-remove="${i}" ${!isAdmin ? "disabled title='登入後才能移除'" : isUsed(m) ? "disabled title='已有帳目使用，無法移除'" : ""}>移除</button>
      </li>`).join("");
  }
  if (document.activeElement !== $("#rateInput")) $("#rateInput").value = s.rate;
  $("#rateInput").disabled = !isAdmin;
  $("#baseCurrency").disabled = !isAdmin;
  $("#baseCurrency").value = s.baseCurrency;
  $("#modeInfo").textContent = store.mode === "cloud"
    ? `已連線 Firebase（旅程 ID：${TRIP_ID}），所有人看到同一份資料。`
    : "本機模式：資料只存在這台裝置。設定 Firebase 後才能多人共用。";
}

function bindSettings() {
  const dlg = $("#settingsDialog");
  $("#openSettings").addEventListener("click", () => { renderSettings(); dlg.showModal(); });
  $$("[data-close]").forEach((b) => b.addEventListener("click", (e) => { e.preventDefault(); b.closest("dialog").close(); }));

  $("#addMemberForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const name = e.target.name.value.trim();
    const icon = e.target.icon.value.trim();
    if (!name) return;
    if (state.settings.members.includes(name)) return toast("已有同名成員");
    await store.saveSettings({
      members: [...state.settings.members, name],
      memberIcons: { ...state.settings.memberIcons, [name]: icon },
    });
    e.target.reset();
    toast(`已新增 ${name}`);
  });

  $("#memberList").addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-remove]");
    if (!btn || !isAdmin) return;
    const name = state.settings.members[Number(btn.dataset.remove)];
    if (state.settings.members.length <= 1) return toast("至少需要一位成員");
    if (isUsed(name)) return toast("已有帳目使用此成員，無法移除");
    if (!confirm(`移除成員「${name}」？`)) return;
    await store.saveSettings({ members: state.settings.members.filter((m) => m !== name) });
  });

  $("#memberList").addEventListener("change", async (e) => {
    if (!isAdmin) return renderSettings();
    const iconInput = e.target.closest("[data-icon]");
    if (iconInput) {
      const name = state.settings.members[Number(iconInput.dataset.icon)];
      await store.saveSettings({ memberIcons: { ...state.settings.memberIcons, [name]: iconInput.value.trim() } });
      iconInput.blur();
      return toast(`已更新 ${name} 的 icon`);
    }
    const input = e.target.closest("[data-rename]");
    if (!input) return;
    const oldName = state.settings.members[Number(input.dataset.rename)];
    const newName = input.value.trim();
    if (!newName || newName === oldName) { input.value = oldName; return; }
    if (state.settings.members.includes(newName)) { toast("已有同名成員"); input.value = oldName; return; }
    if (!confirm(`把「${oldName}」改名為「${newName}」？所有相關帳目會一起更新。`)) { input.value = oldName; return; }
    const affected = state.expenses.filter((x) => x.payer === oldName || (x.splitWith || []).includes(oldName));
    await store.saveSettings({
      members: state.settings.members.map((m) => (m === oldName ? newName : m)),
      memberIcons: { ...state.settings.memberIcons, [newName]: memberIcon(oldName), [oldName]: "" },
    });
    await Promise.all(affected.map((x) => store.update("expenses", x.id, {
      payer: x.payer === oldName ? newName : x.payer,
      splitWith: (x.splitWith || []).map((p) => (p === oldName ? newName : p)),
    })));
    input.blur();
    toast("已改名");
  });

  $("#rateInput").addEventListener("change", (e) => {
    const r = Number(e.target.value);
    if (r > 0 && isAdmin) store.saveSettings({ rate: r });
    else e.target.value = state.settings.rate;
  });
  $("#baseCurrency").addEventListener("change", (e) => {
    if (isAdmin) store.saveSettings({ baseCurrency: e.target.value });
    else e.target.value = state.settings.baseCurrency;
  });
}

/* ───────────────────────── 啟動 ───────────────────────── */
function renderAll() {
  renderItinerary();
  renderTodos();
  renderRooms();
  renderLedgerForm();
  renderExpenseList();
  renderSettle();
  renderSettings();
}

async function init() {
  showTab();
  bindItinerary();
  bindLedger();
  bindSettle();
  bindSettings();
  bindAuth();
  bindTodos();
  bindRooms();

  if (FIREBASE_CONFIG) {
    try {
      store = await createFirebaseStore(FIREBASE_CONFIG);
    } catch (err) {
      console.error(err);
      setStatus("Firebase 載入失敗，改用本機模式", "err");
      store = createLocalStore();
    }
  } else {
    store = createLocalStore();
  }
  if (store.mode === "local") {
    $("#localBanner").hidden = false;
    if (FIREBASE_CONFIG == null) setStatus("本機模式", "warn");
  }

  store.subscribe((raw) => {
    state = normalize(raw);
    // 正在編輯的帳目被別人刪掉時，退出編輯狀態
    if (editingExpenseId && !state.expenses.some((e) => e.id === editingExpenseId)) {
      toast("你正在編輯的帳目已被刪除");
      resetExpenseForm();
    }
    renderAll();
  });
}

init();
