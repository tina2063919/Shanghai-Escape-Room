// 進入點：分頁切換、把各功能接起來並啟動。各功能的程式在 js/ 資料夾
import { FIREBASE_CONFIG } from "./firebase-config.js";
import { $, $$, setStatus } from "./js/utils.js";
import { createLocalStore, createFirebaseStore } from "./js/store.js";
import { store, setStore, setState } from "./js/state.js";
import { bindAuth } from "./js/auth.js";
import { renderPolls, bindPolls } from "./js/polls.js";
import { renderItinerary, bindItinerary } from "./js/itinerary.js";
import { renderTodos, bindTodos } from "./js/todos.js";
import { renderRooms, bindRooms } from "./js/rooms.js";
import { renderExpenseList, renderLedgerForm, bindLedger, cancelExpenseEdit, dropDeletedExpenseEdit } from "./js/ledger.js";
import { renderSettle, bindSettle } from "./js/settle.js";
import { renderSettings, bindSettings } from "./js/settings.js";

function showTab() {
  const tab = (location.hash || "#itinerary").slice(1);
  const valid = ["polls", "itinerary", "ledger", "settle", "lists"].includes(tab) ? tab : "itinerary";
  $$(".tabs a").forEach((a) => a.classList.toggle("active", a.dataset.tab === valid));
  $$(".tab-panel").forEach((p) => p.classList.toggle("active", p.id === "tab-" + valid));
}
window.addEventListener("hashchange", showTab);

/* ───────────────────────── 啟動 ───────────────────────── */
function renderAll() {
  renderPolls();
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
  bindPolls();
  bindItinerary();
  bindLedger();
  bindSettle();
  bindSettings();
  bindAuth({
    onChange: () => { if (store) renderAll(); },
    onLogout: cancelExpenseEdit,
  });
  bindTodos();
  bindRooms();

  if (FIREBASE_CONFIG) {
    try {
      setStore(await createFirebaseStore(FIREBASE_CONFIG));
    } catch (err) {
      console.error(err);
      setStatus("Firebase 載入失敗，改用本機模式", "err");
      setStore(createLocalStore());
    }
  } else {
    setStore(createLocalStore());
  }
  if (store.mode === "local") {
    $("#localBanner").hidden = false;
    if (FIREBASE_CONFIG == null) setStatus("本機模式", "warn");
  }

  store.subscribe((raw) => {
    setState(raw);
    dropDeletedExpenseEdit();
    renderAll();
  });
}

init();
