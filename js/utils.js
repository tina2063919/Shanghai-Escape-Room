// 共用小工具：DOM 選取、跳脫、日期與金額格式、提示訊息
import { SYMBOL, WEEK } from "./constants.js";

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const uid = () => (crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2));
export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
export const dayLabel = (iso) => {
  const d = new Date(iso + "T00:00:00");
  if (isNaN(d)) return esc(iso);
  return `${d.getMonth() + 1}/${d.getDate()}（${WEEK[d.getDay()]}）`;
};
export const fmtCents = (cents, cur) => {
  const v = (cents / 100).toLocaleString("zh-TW", { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  return `${SYMBOL[cur] || ""}${v}`;
};
export const fmtAmount = (amount, cur) =>
  `${SYMBOL[cur] || ""}${Number(amount).toLocaleString("zh-TW", { maximumFractionDigits: 2 })}`;

let toastTimer;
export function toast(msg) {
  const t = $("#toast");
  t.textContent = msg;
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (t.hidden = true), 2200);
}

export function setStatus(text, kind) {
  const el = $("#syncStatus");
  el.textContent = text;
  el.className = "badge " + (kind || "");
}

// 重填下拉選單選項，盡量保留目前選取的值
export function fillSelect(sel, values, keep = true, label = (v) => v) {
  const cur = sel.value;
  sel.innerHTML = values.map((v) => `<option value="${esc(v)}">${esc(label(v))}</option>`).join("");
  if (keep && values.includes(cur)) sel.value = cur;
}
