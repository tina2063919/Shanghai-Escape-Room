// 設定視窗：成員、匯率、結算幣別
import { TRIP_ID } from "../firebase-config.js";
import { $, $$, esc, toast } from "./utils.js";
import { store, state } from "./state.js";
import { memberIcon, memberLabel } from "./members.js";
import { isAdmin } from "./auth.js";
import { syncPollMember } from "./polls.js";

function isUsed(name) {
  return state.expenses.some((e) => e.payer === name || (e.splitWith || []).includes(name));
}

export function renderSettings() {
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

export function bindSettings() {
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
    const joined = state.itinerary.filter((i) => (i.participants || []).includes(name));
    await store.saveSettings({ members: state.settings.members.filter((m) => m !== name) });
    await Promise.all(joined.map((i) => store.update("itinerary", i.id, { participants: i.participants.filter((p) => p !== name) })));
    await syncPollMember(name, "");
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
    if (!confirm(`把「${oldName}」改名為「${newName}」？所有相關帳目、行程與投票會一起更新。`)) { input.value = oldName; return; }
    const affected = state.expenses.filter((x) => x.payer === oldName || (x.splitWith || []).includes(oldName));
    const joined = state.itinerary.filter((i) => (i.participants || []).includes(oldName));
    await store.saveSettings({
      members: state.settings.members.map((m) => (m === oldName ? newName : m)),
      memberIcons: { ...state.settings.memberIcons, [newName]: memberIcon(oldName), [oldName]: "" },
    });
    await Promise.all(affected.map((x) => store.update("expenses", x.id, {
      payer: x.payer === oldName ? newName : x.payer,
      splitWith: (x.splitWith || []).map((p) => (p === oldName ? newName : p)),
    })));
    await Promise.all(joined.map((i) => store.update("itinerary", i.id, {
      participants: i.participants.map((p) => (p === oldName ? newName : p)),
    })));
    await syncPollMember(oldName, newName);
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
