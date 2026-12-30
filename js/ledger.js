// ② 記帳頁
import { TRIP_DAYS, CATEGORIES, METHODS, REPAY } from "./constants.js";
import { $, $$, esc, dayLabel, fmtCents, fmtAmount, toast, fillSelect } from "./utils.js";
import { store, state } from "./state.js";
import { memberLabel, memberText, memberLabels } from "./members.js";
import { toBaseCents, splitCents, allPeople, sortExpenses } from "./calc.js";
import { isAdmin, requireAdmin } from "./auth.js";

let editingExpenseId = null;
let lastDate = TRIP_DAYS[0];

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

export function renderExpenseList() {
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

export function renderLedgerForm() {
  const f = $("#expenseForm");
  fillSelect(f.category, [...CATEGORIES, REPAY]);
  fillSelect(f.payer, state.settings.members, true, memberText);
  fillSelect(f.method, METHODS);
  renderSplitBoxes();
}

export function bindLedger() {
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

// 登出時放棄編輯中的帳目
export function cancelExpenseEdit() {
  if (editingExpenseId) resetExpenseForm();
}

// 正在編輯的帳目被別人刪掉時，退出編輯狀態
export function dropDeletedExpenseEdit() {
  if (editingExpenseId && !state.expenses.some((e) => e.id === editingExpenseId)) {
    toast("你正在編輯的帳目已被刪除");
    resetExpenseForm();
  }
}
