// 管理員登入／登出
import { ADMIN_HASH, ADMIN_KEY } from "./constants.js";
import { $, toast } from "./utils.js";

export let isAdmin = localStorage.getItem(ADMIN_KEY) === ADMIN_HASH;
let pendingAdminAction = null;
let onAdminChange = () => {};

async function sha256(text) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// 需要管理員權限的動作：已登入就直接執行，否則先跳出登入視窗，成功後再執行
export function requireAdmin(action) {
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
  onAdminChange();
}

function renderAuth() {
  document.body.classList.toggle("is-admin", isAdmin);
  const btn = $("#authBtn");
  btn.textContent = isAdmin ? "🔓 管理員 · 登出" : "🔒 登入編輯";
  btn.title = isAdmin ? "登出管理員" : "登入後才能編輯或刪除資料";
  $("#settingsLockNote").hidden = isAdmin;
}

// onChange：登入狀態改變後重畫畫面；onLogout：登出前的清理
export function bindAuth({ onChange, onLogout }) {
  onAdminChange = onChange;
  renderAuth();
  $("#authBtn").addEventListener("click", () => {
    if (!isAdmin) return requireAdmin(() => toast("已登入，可以編輯與刪除"));
    if (!confirm("登出管理員？登出後只能新增資料。")) return;
    onLogout();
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
