// 全站共用狀態：目前的資料（state）與儲存後端（store）
import { DEFAULT_SETTINGS } from "./constants.js";

// 其他檔案 import 後可直接讀取最新值；要換掉整個物件只能透過 setStore / setState
export let store;
export let state = { settings: { ...DEFAULT_SETTINGS }, expenses: [], itinerary: [], todos: [], rooms: [], polls: [] };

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
    // 刪除的同時有人投票，可能留下只有票數的殘骸，略過不顯示
    polls: mapToList(raw.polls).filter((p) => p.question && Array.isArray(p.options)),
  };
}

export function setStore(next) { store = next; }
export function setState(raw) { state = normalize(raw); }
